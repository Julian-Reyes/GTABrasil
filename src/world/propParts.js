// Geometry shared by the street and beach props: low-poly parts merged into one
// geometry per prop, each part with its own colour and a tint flag (tinted
// parts take the instance colour), and the material that reads them.
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { mulberry32 } from './terrain.js'

// A prop is a few low-poly parts merged into one geometry. Each part has its
// own vertex colour and a tint flag: tinted parts are multiplied by the
// instance colour (a table's plastic, a bike's paint), the rest keep their own
// colour (tyres, a seat, the orange of a bin).

export function part(geometry, hex, tint, { x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0 } = {}) {
  const g = geometry.index ? geometry.toNonIndexed() : geometry
  g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(1, 1, 1)))
  const n = g.attributes.position.count
  const c = new THREE.Color(hex)
  const colors = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) colors.set([c.r, c.g, c.b], i * 3)
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  g.setAttribute('aTint', new THREE.BufferAttribute(new Float32Array(n).fill(tint), 1))
  if (g.attributes.uv) g.deleteAttribute('uv')
  return g
}
export const box = (w, h, d) => new THREE.BoxGeometry(w, h, d)
export const cyl = (r, h, seg = 8) => new THREE.CylinderGeometry(r, r, h, seg)
export const WHITE = 0xffffff

/** A bar table, 0.7 m square: top and four legs, all in the instance's plastic colour. */
export function tableGeo() {
  const parts = [part(box(0.7, 0.04, 0.7), WHITE, 1, { y: 0.72 })]
  for (const [x, z] of [[-0.3, -0.3], [0.3, -0.3], [-0.3, 0.3], [0.3, 0.3]]) parts.push(part(box(0.04, 0.72, 0.04), WHITE, 1, { x, y: 0.36, z }))
  return mergeGeometries(parts)
}
/** A plastic chair facing +z. */
export function chairGeo() {
  const parts = [part(box(0.42, 0.04, 0.42), WHITE, 1, { y: 0.44 }), part(box(0.42, 0.42, 0.04), WHITE, 1, { y: 0.68, z: -0.2, rx: -0.12 })]
  for (const [x, z] of [[-0.18, -0.18], [0.18, -0.18], [-0.18, 0.18], [0.18, 0.18]]) parts.push(part(box(0.035, 0.44, 0.035), WHITE, 1, { x, y: 0.22, z }))
  return mergeGeometries(parts)
}
export function propMaterial() {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.75 })
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aTint;')
      .replace('#include <color_vertex>', /* glsl */ `
        vColor = vec3(1.0);
        vColor *= color;
        vColor = mix(vColor, vColor * instanceColor.xyz, aTint);`)
  }
  mat.customProgramCacheKey = () => 'street-prop'
  return mat
}

// Palm trunk: a thin tapered cylinder of unit height that curves toward +x.
// Instances scale x for how far it leans and y for height.
export const PALM_BEND = 0.18
export function palmTrunkGeo() {
  const g = new THREE.CylinderGeometry(0.022, 0.036, 1, 5, 5).translate(0, 0.5, 0)
  const p = g.attributes.position
  for (let i = 0; i < p.count; i++) p.setX(i, p.getX(i) + PALM_BEND * p.getY(i) ** 2)
  g.computeVertexNormals()
  return g
}

// Palm crown: arching fronds of unit length, each folded along its midrib so
// the two halves catch the light differently. About 130 triangles per palm.
export function palmCrownGeo() {
  const jitter = mulberry32(11)
  const pos = []
  const frond = (angle, len, rise, droop, width) => {
    const ca = Math.cos(angle), sa = Math.sin(angle)
    // midrib as [distance out, height], arching up then hanging down at the tip
    const rib = [[0, 0], [0.35 * len, rise], [0.72 * len, rise * 0.9 - droop * 0.35], [len, rise * 0.3 - droop]]
    const half = [width * 0.6, width, width * 0.75, 0]
    const P = (i, side) => {
      const [d, h] = rib[i]
      const o = half[i] * side
      return [ca * d - sa * o, h - Math.abs(o) * 0.45, sa * d + ca * o]
    }
    for (let i = 0; i < 3; i++) {
      for (const side of [-1, 1]) {
        if (half[i + 1] > 0) pos.push(...P(i, 0), ...P(i + 1, 0), ...P(i + 1, side))
        pos.push(...P(i, 0), ...P(i + 1, side), ...P(i, side))
      }
    }
  }
  const OUTER = 9, INNER = 5
  for (let k = 0; k < OUTER; k++) frond((k + jitter() * 0.6) * ((Math.PI * 2) / OUTER), 0.85 + jitter() * 0.15, 0.2, 0.45 + jitter() * 0.2, 0.2)
  for (let k = 0; k < INNER; k++) frond((k + jitter() * 0.6) * ((Math.PI * 2) / INNER) + 0.3, 0.55 + jitter() * 0.1, 0.42, 0.05, 0.15)
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.computeVertexNormals()
  return g
}


// ---- trees ------------------------------------------------------------------------
// Three of Rio's street and park trees, each a tapered trunk with a few
// branches and a crown of irregular leaf masses. The leaves are tinted by the
// instance colour (so one geometry serves every shade of green, or an ipê in
// bloom); their vertex colours carry the shading: darker underneath and inside,
// lighter on top. Heights are real metres; instances scale them.

/** A rough leaf mass: a jittered icosphere, its underside flattened a little. */
function leafMass(rnd, r, x, y, z, sy = 0.8, detail = 1) {
  const g = new THREE.IcosahedronGeometry(r, detail) // already non-indexed
  const p = g.attributes.position
  // jitter shared vertices the same way, so the mass stays closed
  const offsets = new Map()
  for (let i = 0; i < p.count; i++) {
    const key = `${p.getX(i).toFixed(3)},${p.getY(i).toFixed(3)},${p.getZ(i).toFixed(3)}`
    if (!offsets.has(key)) offsets.set(key, 0.82 + rnd() * 0.36)
    const k = offsets.get(key)
    const yy = p.getY(i) * k * sy
    p.setXYZ(i, p.getX(i) * k + x, (yy < -r * 0.35 * sy ? -r * 0.35 * sy + (yy + r * 0.35 * sy) * 0.3 : yy) + y, p.getZ(i) * k + z)
  }
  g.deleteAttribute('normal')
  g.deleteAttribute('uv')
  g.computeVertexNormals()
  // shade: dark underneath, bright on top, each mass a touch different
  const n = p.count
  const colors = new Float32Array(n * 3)
  const base = 0.85 + rnd() * 0.25
  let top = -Infinity, bottom = Infinity
  for (let i = 0; i < n; i++) {
    top = Math.max(top, p.getY(i))
    bottom = Math.min(bottom, p.getY(i))
  }
  for (let i = 0; i < n; i++) {
    const h = (p.getY(i) - bottom) / (top - bottom || 1)
    const s = base * (0.55 + 0.6 * h)
    colors.set([s, s, s], i * 3)
  }
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  g.setAttribute('aTint', new THREE.BufferAttribute(new Float32Array(n).fill(1), 1))
  return g
}

/** A tapered limb from a to b (trunk or branch), bark-coloured. */
function limb(a, b, r0, r1, color = 0x5a4634) {
  const axis = new THREE.Vector3().subVectors(b, a)
  const g = new THREE.CylinderGeometry(r1, r0, axis.length(), 6, 1, true)
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), axis.clone().normalize()))
  const mid = new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5)
  g.translate(mid.x, mid.y, mid.z)
  return part(g, color, 0)
}

const V = (x, y, z) => new THREE.Vector3(x, y, z)

/**
 * An amendoeira (Terminalia catappa), the almond tree of Rio's streets and
 * beaches: a straight trunk and branches spreading flat in tiers.
 */
export function almondTreeGeo(seed = 21) {
  const rnd = mulberry32(seed)
  const parts = [limb(V(0, 0, 0), V(0, 4.2, 0), 0.2, 0.12)]
  const tiers = [[2.6, 2.6], [3.5, 2.1], [4.3, 1.5]]
  for (const [y, spread] of tiers) {
    const n = 3
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2 + rnd() * 0.8 + y
      const tip = V(Math.cos(a) * spread * 0.8, y + 0.15, Math.sin(a) * spread * 0.8)
      parts.push(limb(V(0, y - 0.2, 0), tip, 0.07, 0.035))
      parts.push(leafMass(rnd, spread * 0.6, tip.x, y + 0.35, tip.z, 0.42, 0))
    }
    parts.push(leafMass(rnd, spread * 0.6, 0, y + 0.45, 0, 0.4))
  }
  return mergeGeometries(parts)
}

/** A dense round crown: an oiti or a fig, the shade trees of Rio's squares. */
export function roundTreeGeo(seed = 33) {
  const rnd = mulberry32(seed)
  const parts = [limb(V(0, 0, 0), V(0.1, 2.6, 0), 0.24, 0.16)]
  for (let k = 0; k < 3; k++) {
    const a = (k / 3) * Math.PI * 2 + rnd()
    parts.push(limb(V(0.1, 2.3, 0), V(Math.cos(a) * 1.1, 3.6, Math.sin(a) * 1.1), 0.11, 0.06))
  }
  parts.push(leafMass(rnd, 2.2, 0, 4.4, 0, 0.78))
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2 + rnd() * 0.6
    const r = 1.3 + rnd() * 0.5
    parts.push(leafMass(rnd, r, Math.cos(a) * 1.6, 3.9 + rnd() * 1.1, Math.sin(a) * 1.6, 0.75, 0))
  }
  parts.push(leafMass(rnd, 1.4, 0.2, 5.6, -0.1, 0.8))
  return mergeGeometries(parts)
}

/** An open, airy crown on a leaning trunk: an ipê (tinted yellow or pink when in bloom) or any loose-leaved tree. */
export function looseTreeGeo(seed = 47) {
  const rnd = mulberry32(seed)
  const top = V(0.35, 3.2, 0.1)
  const parts = [limb(V(0, 0, 0), top, 0.18, 0.1)]
  for (let k = 0; k < 5; k++) {
    const a = (k / 5) * Math.PI * 2 + rnd() * 0.7
    const tip = V(top.x + Math.cos(a) * (1.4 + rnd()), top.y + 1.0 + rnd() * 1.2, top.z + Math.sin(a) * (1.4 + rnd()))
    parts.push(limb(top, tip, 0.07, 0.03))
    parts.push(leafMass(rnd, 0.9 + rnd() * 0.5, tip.x, tip.y + 0.2, tip.z, 0.7, 0))
  }
  parts.push(leafMass(rnd, 1.1, top.x, top.y + 1.6, top.z, 0.75))
  return mergeGeometries(parts)
}

/** Tree species, their geometry and the instance colours they come in. */
export const TREE_SPECIES = {
  almond: { geo: almondTreeGeo, colors: [0x3e7a2e, 0x4a8834, 0x35702a, 0x4a8834, 0xa8442a, 0xc0662c] }, // a few turned red
  round: { geo: roundTreeGeo, colors: [0x2c5f26, 0x356b2c, 0x2f6630, 0x3b7432] },
  ipe: { geo: looseTreeGeo, colors: [0x4c8a36, 0x5a9440, 0xe8c21e, 0xd9609a] }, // some in bloom
}
