import * as THREE from 'three'

/**
 * The near shadow cascade (Rio-Revamp.md P2). The sun's own shadow map covers a kilometre round the rider
 * and is redrawn only every 64 m of riding, so nothing moving can cast into it. A second directional light
 * (Lights.jsx), with no light of its own (intensity 0), carries a small, sharp shadow map a few dozen metres
 * across that follows the rider every frame and holds only the things on NEAR_LAYER: the bike and its rider,
 * the courier, the traffic, the parked cars and bikes. Its shadow is multiplied into the sun's in three's
 * light loop (the chunk patched below), so the sun is still counted once and lights nothing twice.
 *
 * The far map's camera sees layer 0 only and the near one NEAR_LAYER only; the main camera sees both
 * (Lights.jsx enables it).
 */
export const NEAR_LAYER = 5
// Static depth meshes for the beach share the near map without a second colour draw.
export const BEACH_SHADOW_LAYER = 6
export const NEAR_SHADOW_DEPTH = 499
export const beachShadowTexel = { value: new THREE.Vector2() }

export const BEACH_SHADOW_GLSL = /* glsl */ `
#if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 1
  uniform vec2 uBeachShadowTexel;

  vec4 beachBlockers(sampler2D map, vec2 uv, float tx, float depth) {
    vec4 samples = vec4(
      unpackRGBAToDepth(texture2D(map, uv - vec2(tx, 0.0))),
      unpackRGBAToDepth(texture2D(map, uv)),
      unpackRGBAToDepth(texture2D(map, uv + vec2(tx, 0.0))),
      unpackRGBAToDepth(texture2D(map, uv + vec2(2.0 * tx, 0.0)))
    );
    return max(depth - samples, 0.0);
  }

  float beachNearShadow(sampler2D map, DirectionalLightShadow light, vec4 coord) {
    vec3 p = coord.xyz / coord.w;
    float edge = min(min(p.x, p.y), 1.0 - max(p.x, p.y));
    if (edge <= 0.004 || p.z > 1.0) return 1.0;
    vec2 texel = 1.0 / light.shadowMapSize;
    vec2 pos = p.xy * light.shadowMapSize - 0.5;
    vec2 offset = fract(pos);
    vec2 uv = (floor(pos) + 0.5) * texel;
    float depth = p.z - 0.075 / ${NEAR_SHADOW_DEPTH}.0;
    // Reuse the same depth taps to estimate blocker distance and filter the
    // shadow. Weights go to zero at the edge of the kernel to avoid texel jumps.
    mat4 distances = mat4(
      beachBlockers(map, uv - vec2(0.0, texel.y), texel.x, depth),
      beachBlockers(map, uv, texel.x, depth),
      beachBlockers(map, uv + vec2(0.0, texel.y), texel.x, depth),
      beachBlockers(map, uv + vec2(0.0, 2.0 * texel.y), texel.x, depth)
    );
    mat4 blocked = mat4(sign(distances[0]), sign(distances[1]), sign(distances[2]), sign(distances[3]));
    const vec4 taps = vec4(-1.0, 0.0, 1.0, 2.0);
    vec4 dx = abs(taps - offset.x), dy = abs(taps - offset.y);
    vec4 searchX = max(1.0 - 0.5 * dx, 0.0), searchY = max(1.0 - 0.5 * dy, 0.0);
    float hit = dot(searchX, blocked * searchY);
    if (hit <= 0.0) return 1.0;
    float gap = dot(searchX, distances * searchY) * (${NEAR_SHADOW_DEPTH}.0 / hit);
    vec2 radius = min(vec2(2.0), 1.18 + 0.012 * gap / uBeachShadowTexel);
    vec4 wx = 1.0 - smoothstep(vec4(0.0), vec4(radius.x), dx);
    vec4 wy = 1.0 - smoothstep(vec4(0.0), vec4(radius.y), dy);
    float shadow = dot(wx, blocked * wy) / (dot(wx, vec4(1.0)) * dot(wy, vec4(1.0)));
    return 1.0 - shadow * light.shadowIntensity * smoothstep(0.004, 0.10, edge);
  }
#endif
`

/** Put a moving thing's meshes into the near cascade (not the transparent ones: glass, blob shadows, glows). */
export function castNear(object) {
  object.traverse((o) => {
    if (!o.isMesh) return
    const mats = Array.isArray(o.material) ? o.material : [o.material]
    if (mats.some((m) => m.transparent || m.depthWrite === false || m.isMeshBasicMaterial)) return
    o.castShadow = true
    o.layers.set(NEAR_LAYER)
  })
  return object
}

// three's directional light loop: the sun (index 0) also takes the near light's shadow, and the near light
// (index 1) adds no light and costs no BRDF. Lights are ordered as in the scene (both cast shadows, so
// three's sort keeps them so): Lights.jsx puts the sun first. Only when two directional shadows exist
// (the game); the labs' single light is untouched.
const SHADOW_LINE = 'directLight.color *= ( directLight.visible && receiveShadow ) ? getShadow( directionalShadowMap[ i ], directionalLightShadow.shadowMapSize, directionalLightShadow.shadowIntensity, directionalLightShadow.shadowBias, directionalLightShadow.shadowRadius, vDirectionalShadowCoord[ i ] ) : 1.0;'
const chunk = THREE.ShaderChunk.lights_fragment_begin
const start = chunk.indexOf('for ( int i = 0; i < NUM_DIR_LIGHTS; i ++ )')
const end = chunk.indexOf('#pragma unroll_loop_end', start)
if (start >= 0 && end > start && chunk.indexOf(SHADOW_LINE, start) > 0 && chunk.indexOf(SHADOW_LINE, start) < end) {
  let loop = chunk.slice(start, end)
  loop = loop.replace(SHADOW_LINE, /* glsl */ `
		#if NUM_DIR_LIGHT_SHADOWS > 1 && UNROLLED_LOOP_INDEX == 1
		#else
		${SHADOW_LINE}
		#endif
		#if NUM_DIR_LIGHT_SHADOWS > 1 && UNROLLED_LOOP_INDEX == 0
		#ifdef BEACH_SHADOW_RECEIVER
		directLight.color *= ( directLight.visible && receiveShadow ) ? beachNearShadow( directionalShadowMap[ 1 ], directionalLightShadows[ 1 ], vDirectionalShadowCoord[ 1 ] ) : 1.0;
		#else
		directLight.color *= ( directLight.visible && receiveShadow ) ? getShadow( directionalShadowMap[ 1 ], directionalLightShadows[ 1 ].shadowMapSize, directionalLightShadows[ 1 ].shadowIntensity, directionalLightShadows[ 1 ].shadowBias, directionalLightShadows[ 1 ].shadowRadius, vDirectionalShadowCoord[ 1 ] ) : 1.0;
		#endif
		#endif`)
  loop = loop.replace(/RE_Direct\( directLight,[^;]*;/, (call) => `
		#if !defined( USE_SHADOWMAP ) || NUM_DIR_LIGHT_SHADOWS < 2 || UNROLLED_LOOP_INDEX != 1
		${call}
		#endif`)
  THREE.ShaderChunk.lights_fragment_begin = chunk.slice(0, start) + loop + chunk.slice(end)
} else {
  console.warn('nearShadow: three\'s light loop has changed; the near shadow cascade is off')
}
