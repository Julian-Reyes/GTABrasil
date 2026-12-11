// Draws the potholes (potholes.js) as one InstancedMesh of decals lying on
// the road, each turned to the ground under it: a ragged hole, dark and
// gritty, with a ring of broken asphalt round it fading into the road. The
// shape comes from the fragment shader (a per-instance seed bends the
// outline), so no two are alike. A couple of thousand quads in one draw call.
import * as THREE from 'three'
import { patchWetGround } from './ground/wetGround.js'

const UP = new THREE.Vector3(0, 1, 0)

export function potholeMesh(potholes) {
  const n = Math.max(1, potholes.length)
  const geometry = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2)
  const seeds = new Float32Array(n)
  const material = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, metalness: 0, transparent: true, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 })
  material.onBeforeCompile = (shader, renderer) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aSeed;\nvarying float vSeed;\nvarying vec2 vP;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSeed = aSeed;\nvP = position.xz * 2.0;')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', /* glsl */ `#include <common>
        varying float vSeed;
        varying vec2 vP;
        float ph(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7)) + vSeed * 91.7) * 43758.5453); }`)
      .replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
        float a = atan(vP.y, vP.x), s = vSeed * 6.2832;
        // a ragged outline, different for every hole
        float edge = 0.6 + 0.11 * sin(3.0 * a + s) + 0.07 * sin(5.0 * a + s * 1.7) + 0.04 * sin(11.0 * a + s * 2.3);
        float d = length(vP) / edge;
        float grit = ph(floor(vP * 26.0));
        // inside: dark, gritty, a puddle-dark middle, the far wall catching a little light
        vec3 hole = vec3(0.03, 0.03, 0.032) * (0.7 + 0.6 * grit) * (0.75 + 0.25 * smoothstep(0.2, 0.9, d));
        hole += vec3(0.05) * smoothstep(0.55, 1.0, d) * max(0.0, -vP.y);
        // round it: broken asphalt, grey and crumbled, cracks running out
        float crack = smoothstep(0.92, 1.0, ph(floor(vec2(a * 9.0, d * 4.0)))) * (1.0 - smoothstep(1.0, 1.5, d));
        vec3 rim = vec3(0.2, 0.195, 0.185) * (0.75 + 0.5 * ph(floor(vP * 14.0))) * (1.0 - 0.6 * crack);
        // the broken lip catches the light: a pale ragged line round the hole
        rim = mix(rim, vec3(0.36, 0.35, 0.33), (1.0 - smoothstep(1.0, 1.09, d)) * (0.6 + 0.4 * grit));
        diffuseColor.rgb = d < 1.0 ? hole : rim;
        diffuseColor.a = d < 1.0 ? 1.0 : (1.0 - smoothstep(1.05, 1.55, d + 0.25 * grit)) * 0.9;
        if (diffuseColor.a < 0.01) discard;
        if (uWet > 0.0) {
          // A subset of holes holds water, leaving the jagged lip above it.
          float aa = clamp(fwidth(d), 0.025, 0.15);
          float fill = step(0.55, vSeed) * (1.0 - smoothstep(0.79 - aa, 0.79 + aa, d));
          groundWetness = fill;
          groundPuddle = fill;
        }`)
    patchWetGround(shader, renderer)
  }
  material.customProgramCacheKey = () => 'pothole'
  const mesh = new THREE.InstancedMesh(geometry, material, n)
  const dummy = new THREE.Object3D(), q = new THREE.Quaternion(), normal = new THREE.Vector3()
  potholes.forEach((p, i) => {
    normal.set(p.nx ?? 0, p.ny ?? 1, p.nz ?? 0).normalize()
    q.setFromUnitVectors(UP, normal)
    dummy.position.set(p.x, p.y + 0.02, p.z)
    dummy.quaternion.copy(q).multiply(new THREE.Quaternion().setFromAxisAngle(UP, p.ry + p.seed * 6.28))
    // a little longer than wide, the way they open along the wheel tracks
    dummy.scale.set(p.r * 2.6, 1, p.r * 3.1)
    dummy.updateMatrix()
    mesh.setMatrixAt(i, dummy.matrix)
    seeds[i] = p.seed
  })
  geometry.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 1))
  mesh.count = potholes.length
  mesh.receiveShadow = true
  mesh.renderOrder = 2 // after the ground (1)
  return mesh
}
