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

