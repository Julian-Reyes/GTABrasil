// Pools of light on the ground under the street lamps, for night mode: one
// flat disc per lamp head, laid on the ground where its light falls and
// tilted with it, that brightens whatever ground is under it (the blend
// multiplies: dst × (1 + light)), so asphalt, mosaic and sand each stay
// themselves, only lit. Old sodium orange up the favelas, warm LED white in
// the city and along the seafront, a warmer white in the squares, floodlights
// over the beach. Hidden by day.
import * as THREE from 'three'
import { NIGHT, onTimeChange } from './env.js'

const LED = [1.0, 0.86, 0.66]
const SEAFRONT = [0.95, 0.9, 0.8]
const PARK = [1.0, 0.74, 0.46]
const SODIUM = [1.0, 0.55, 0.22]
const FLOOD = [0.85, 0.9, 1.0]

/**
 * Where the lamps' light lands: { x, z, r, c, k } per head, from the lamp lists
 * (each { x, z, ry }, local +z the way its arm reaches): r the pool's radius,
 * c its colour, k its strength.
 */
export function planLightPools({ streetLights = [], promenadeLamps = [], seaLamps = [], cityLamps = [], parkLamps = [], favelaLamps = [], masts = [] }) {
  const out = []
  const at = (l, ahead, r, c, k = 1) => out.push({ x: l.x + Math.sin(l.ry || 0) * ahead, z: l.z + Math.cos(l.ry || 0) * ahead, r, c, k })
  for (const l of streetLights) at(l, 2.6, 12.5, LED)
  for (const l of promenadeLamps) { at(l, 3.4, 10, SEAFRONT); at(l, -3.4, 10, SEAFRONT) }
  for (const l of cityLamps) at(l, 2.8, 10, SEAFRONT)
  for (const l of seaLamps) { at(l, 2.6, 9.5, SEAFRONT); at(l, -3.5, 8, SEAFRONT, 0.8) }
  for (const l of parkLamps) at(l, 0, 6.5, PARK, 0.9)
  for (const l of favelaLamps) at(l, 2.4, 8.5, SODIUM, 1.1)
  for (const l of masts) at(l, 16, 20, FLOOD, 0.7)
  return out
}

const UP = new THREE.Vector3(0, 1, 0)

/** The pools as one instanced mesh; `pools` have y and the ground's normal (nx, ny, nz) filled in. */
export function lightPoolMesh(pools) {
  const geometry = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2)
  const material = new THREE.ShaderMaterial({
    // how many times brighter than the night's ambient light the ground under a lamp gets
    uniforms: { uNight: NIGHT, uGain: { value: 55 } },
    vertexShader: /* glsl */ `
      attribute float aStrength;
      varying vec2 vP;
      varying vec3 vCol;
      varying float vFade;
      void main() {
        vP = position.xz;
        vCol = instanceColor * aStrength;
        vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.0);
        vFade = 1.0 - smoothstep(380.0, 700.0, distance(w.xyz, cameraPosition));
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uNight, uGain;
      varying vec2 vP;
      varying vec3 vCol;
      varying float vFade;
      void main() {
        float d = length(vP);
        if (d > 1.0) discard;
        float f = 1.0 - d;
        f = f * f * (0.55 + 0.45 * f) + 0.25 * (1.0 - smoothstep(0.0, 0.35, d)); // soft edge, a hot spot under the lamp
        gl_FragColor = vec4(vCol * f * uGain * vFade * uNight, 1.0);
      }`,
    transparent: true,
    depthWrite: false,
    blending: THREE.CustomBlending,
    blendEquation: THREE.AddEquation,
    blendSrc: THREE.DstColorFactor,
    blendDst: THREE.OneFactor,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -4,
    fog: false,
  })
  const n = Math.max(1, pools.length)
  const mesh = new THREE.InstancedMesh(geometry, material, n)
  const strength = new Float32Array(n)
  const dummy = new THREE.Object3D(), normal = new THREE.Vector3(), color = new THREE.Color()
  pools.forEach((p, i) => {
    normal.set(p.nx ?? 0, p.ny ?? 1, p.nz ?? 0).normalize()
    dummy.quaternion.setFromUnitVectors(UP, normal)
    // a little above the ground, so the light reaches up over kerbs and steps
    dummy.position.set(p.x, p.y + 0.22, p.z)
    dummy.scale.set(p.r, 1, p.r)
    dummy.updateMatrix()
    mesh.setMatrixAt(i, dummy.matrix)
    mesh.setColorAt(i, color.setRGB(p.c[0], p.c[1], p.c[2]))
    strength[i] = p.k
  })
  geometry.setAttribute('aStrength', new THREE.InstancedBufferAttribute(strength, 1))
  mesh.count = pools.length
  mesh.frustumCulled = false
  mesh.renderOrder = 3 // after the ground and the potholes
  onTimeChange(() => { mesh.visible = NIGHT.value > 0 })
  if (import.meta.env?.DEV && typeof window !== 'undefined') window.__pools = mesh
  return mesh
}
