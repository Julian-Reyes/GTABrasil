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
		directLight.color *= ( directLight.visible && receiveShadow ) ? getShadow( directionalShadowMap[ 1 ], directionalLightShadows[ 1 ].shadowMapSize, directionalLightShadows[ 1 ].shadowIntensity, directionalLightShadows[ 1 ].shadowBias, directionalLightShadows[ 1 ].shadowRadius, vDirectionalShadowCoord[ 1 ] ) : 1.0;
		#endif`)
  loop = loop.replace(/RE_Direct\( directLight,[^;]*;/, (call) => `
		#if !defined( USE_SHADOWMAP ) || NUM_DIR_LIGHT_SHADOWS < 2 || UNROLLED_LOOP_INDEX != 1
		${call}
		#endif`)
  THREE.ShaderChunk.lights_fragment_begin = chunk.slice(0, start) + loop + chunk.slice(end)
} else {
  console.warn('nearShadow: three\'s light loop has changed; the near shadow cascade is off')
}
