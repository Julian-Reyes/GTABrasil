import * as THREE from 'three'

// The rider's headlight is the game's only spot light (Bike.jsx). Lit
// physically, a lamp under a metre off the ground is hopeless: a wall two
// metres away gets hundreds of times the light of the road twenty metres on
// (nearer, and facing the lamp where the road is lit at a grazing angle), so the
// wall burns white and blooms over the screen while the road ahead stays dark.
// So the spot light is shaped here, for every lit material at once, by patching
// three's light loop: a wide fan (the spot's own cone is opened right up) with a low beam's cutoff just above its axis (walls get a
// lit band at lamp height, not a white sheet), falling off as 1/√distance and no
// brighter than at 6 m closer in, and the grazing-angle loss on the road softened (n·l to the power 0.4).
// The light itself has decay 0 and fades out at its `distance`.
// `HEAD` carries the same lamp in world space for the light pools
// (lightPools.js), which must know how lit the ground under them already is.

export const HEAD_GLSL = /* glsl */ `
  // The share of the headlight's intensity a surface at p with normal n gets
  // from a lamp at lamp aimed along axis (unit vectors, any one space).
  float headShape(vec3 lamp, vec3 axis, vec3 up, vec3 p, vec3 n) {
    vec3 v = p - lamp;
    float d = max(length(v), 1e-3);
    vec3 dir = v / d;
    vec3 lampUp = normalize(up - axis * dot(up, axis));
    float e = dot(dir, lampUp); // above (+) or below the axis
    float side = abs(dot(dir, cross(axis, lampUp))); // and to the side: a low beam is a wide, flat fan
    // a low beam: brightest just under its cutoff (a degree or two above the axis), fading out toward your
    // feet and to the sides over a long way, so the pool has no edge
    float beam = mix(0.12, 1.0, smoothstep(-0.5, -0.02, e)) * mix(1.0, 0.05, smoothstep(0.02, 0.05, e));
    beam *= 1.0 - smoothstep(0.05, 1.0, side); // a wide fan, weaker the further out to the side
    float fall = min(1.0, sqrt(6.0 / d));
    float nl = max(dot(n, -dir), 1e-3);
    return beam * fall * pow(nl, -0.6);
  }
`

/** The lamp in world space, as uniforms (Bike.jsx keeps them up to date). */
export const HEAD = {
  uHeadPos: { value: new THREE.Vector3() },
  uHeadAxis: { value: new THREE.Vector3(0, 0, 1) },
  uHeadI: { value: 0 },
  uHeadCone: { value: new THREE.Vector2(1, 1) }, // cos of the cone's edge, cos where the penumbra ends
  uHeadRange: { value: 1 },
}

/** Copy a SpotLight (aimed at its target) into `HEAD`. */
export function syncHead(light) {
  HEAD.uHeadPos.value.copy(light.position)
  HEAD.uHeadAxis.value.subVectors(light.target.position, light.position).normalize()
  HEAD.uHeadI.value = light.intensity
  HEAD.uHeadCone.value.set(Math.cos(light.angle), Math.cos(light.angle * (1 - light.penumbra)))
  HEAD.uHeadRange.value = light.distance
}

const chunks = THREE.ShaderChunk
if (!chunks.lights_pars_begin.includes('headShape')) {
  chunks.lights_pars_begin += HEAD_GLSL
  const call = 'getSpotLightInfo( spotLight, geometryPosition, directLight );'
  if (!chunks.lights_fragment_begin.includes(call)) console.warn('headlight: three changed its spot light loop')
  chunks.lights_fragment_begin = chunks.lights_fragment_begin.replace(
    call,
    `${call}
    directLight.color *= headShape( spotLight.position, -spotLight.direction, normalize( ( viewMatrix * vec4( 0.0, 1.0, 0.0, 0.0 ) ).xyz ), geometryPosition, geometryNormal );`,
  )
}
