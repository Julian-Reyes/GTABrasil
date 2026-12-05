import * as THREE from 'three'
import { mergeGeometries, toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { skyEnvironment } from '../world/skyEnvironment.js'
import { onTimeChange } from '../world/env.js'

// Geometry and materials shared by the bike models (bikeModel.js, sportBike.js):
// one merged mesh per material, coloured by vertex, smooth-shaded with creases.

const { Vector3 } = THREE
export const v = (x, y, z) => new Vector3(x, y, z)

// ---- level of detail ----------------------------------------------------------------------
// The player's bike is built at full detail. The parked bikes (parkedBikes.js)
// are built inside withDetail(): every helper's segment counts shrink by
// `detail`, and parts smaller than `minPart` metres across are left out.

let DETAIL = 1
let MIN_PART = 0
export function withDetail(detail, minPart, build) {
  const d = DETAIL, m = MIN_PART
  DETAIL = detail
  MIN_PART = minPart
  try { return build() } finally { DETAIL = d; MIN_PART = m }
}
/** A segment count at the current detail, never under `min`. */
export const seg = (n, min = 3) => (DETAIL >= 1 ? n : Math.max(min, Math.round(n * DETAIL)))
const tooSmall = (geometry) => {
  if (!MIN_PART) return false
  geometry.computeBoundingBox()
  const b = geometry.boundingBox
  return Math.hypot(b.max.x - b.min.x, b.max.y - b.min.y, b.max.z - b.min.z) < MIN_PART
}

// ---- materials ----------------------------------------------------------------------

let materials = null
export function bikeMaterials() {
  if (materials) return materials
  const env = typeof document !== 'undefined' ? skyEnvironment() : null
  const make = (o) => new THREE.MeshStandardMaterial({ vertexColors: true, envMap: env, ...o })
  materials = {
    paint: make({ roughness: 0.28, metalness: 0.15, envMapIntensity: 0.9 }), // lacquer
    matte: make({ roughness: 0.85, metalness: 0, envMapIntensity: 0.25 }), // rubber, plastic, cloth, skin
    metal: make({ roughness: 0.22, metalness: 0.9, envMapIntensity: 1.1 }), // chrome and polished alloy
    satin: make({ roughness: 0.5, metalness: 0.6, envMapIntensity: 0.7 }), // cast alloy, frame, engine
    glass: make({ roughness: 0.06, metalness: 0.3, envMapIntensity: 1.3 }), // lenses, the visor, mirrors
    lamp: make({ roughness: 0.15, metalness: 0, emissive: 0xffffff, emissiveIntensity: 0.35, envMapIntensity: 1 }), // lit lenses
    red: make({ roughness: 0.2, metalness: 0, emissive: 0xff1808, emissiveIntensity: 0.9, envMapIntensity: 0.8 }), // the tail light
    // a tinted, see-through windscreen
    screen: new THREE.MeshPhysicalMaterial({ vertexColors: true, envMap: env, roughness: 0.08, metalness: 0, transparent: true, opacity: 0.38, envMapIntensity: 0.22, specularIntensity: 0.4, depthWrite: false }),
    // metallic paint under a clear coat (the sport bike's bodywork)
    clear: new THREE.MeshPhysicalMaterial({ vertexColors: true, envMap: env, roughness: 0.34, metalness: 0.25, clearcoat: 1, clearcoatRoughness: 0.04, envMapIntensity: 1.05 }),
  }
  // the lamps shine at night
  onTimeChange((t) => { materials.lamp.emissiveIntensity = t === 'night' ? 1.4 : 0.35 })
  return materials
}

// ---- geometry helpers ----------------------------------------------------------------------

/** Paint a geometry one colour; non-indexed, uvs dropped, normals creased so curves are smooth and edges sharp. */
export function paint(geometry, color, crease = 0.6) {
  let g = geometry.index ? geometry.toNonIndexed() : geometry
  if (g.attributes.uv) g.deleteAttribute('uv')
  if (g.attributes.uv1) g.deleteAttribute('uv1')
  if (crease) g = toCreasedNormals(g, crease)
  const c = new THREE.Color(color)
  const n = g.getAttribute('position').count
  const colors = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) colors.set([c.r, c.g, c.b], i * 3)
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  return g
}

/** Collects parts by material, then merges each material's parts into one mesh. */
export class Parts {
  constructor() {
    this.by = {}
  }
  add(material, geometry, color, crease) {
    if (tooSmall(geometry)) return this
    ;(this.by[material] ||= []).push(paint(geometry, color, crease))
    return this
  }
  /** A geometry that already has its colours and normals (hull(), surface()). */
  raw(material, geometry) {
    if (tooSmall(geometry)) return this
    ;(this.by[material] ||= []).push(geometry)
    return this
  }
  group() {
    const group = new THREE.Group()
    const mats = bikeMaterials()
    for (const [key, list] of Object.entries(this.by)) {
      const geometry = mergeGeometries(list)
      if (!geometry) throw new Error('Could not merge bike geometry: ' + key)
      const mesh = new THREE.Mesh(geometry, mats[key])
      mesh.receiveShadow = true
      group.add(mesh)
    }
    return group
  }
}

export const box = (w, h, d, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => {
  const g = new THREE.BoxGeometry(w, h, d)
  g.rotateX(rx).rotateY(ry).rotateZ(rz)
  return g.translate(x, y, z)
}

/** A box with rounded edges: a rounded rectangle (w × h, in y–z) extruded across x. */
export function roundedBox(w, h, d, r, x = 0, y = 0, z = 0, rx = 0) {
  const s = new THREE.Shape()
  const hw = d / 2 - r, hh = h / 2 - r
  s.moveTo(-hw, -h / 2)
  s.lineTo(hw, -h / 2)
  s.quadraticCurveTo(d / 2, -h / 2, d / 2, -hh)
  s.lineTo(d / 2, hh)
  s.quadraticCurveTo(d / 2, h / 2, hw, h / 2)
  s.lineTo(-hw, h / 2)
  s.quadraticCurveTo(-d / 2, h / 2, -d / 2, hh)
  s.lineTo(-d / 2, -hh)
  s.quadraticCurveTo(-d / 2, -h / 2, -hw, -h / 2)
  const b = Math.min(r, w / 2) * 0.8
  const g = new THREE.ExtrudeGeometry(s, { depth: w - 2 * b, bevelEnabled: true, bevelThickness: b, bevelSize: b * 0.6, bevelSegments: seg(2, 1), curveSegments: seg(3, 1) })
  g.translate(0, 0, -(w - 2 * b) / 2)
  g.rotateY(Math.PI / 2) // extrusion along x; shape's x becomes -z
  g.rotateX(rx)
  return g.translate(x, y, z)
}

/** A side profile [[z, y], ...] extruded across x, `width` wide, with a generous rounded bevel. */
export function profile(points, width, bevel, x = 0) {
  const s = new THREE.Shape(points.map(([z, y]) => new THREE.Vector2(z, y)))
  const depth = Math.max(0.001, width - 2 * bevel)
  const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel * 0.85, bevelSegments: seg(4, 1), curveSegments: seg(8, 2) })
  g.translate(0, 0, -depth / 2)
  // shape x is the bike's z; the extrusion becomes the bike's -x
  g.rotateY(-Math.PI / 2)
  return g.translate(x, 0, 0)
}

/** A round tube between two points. */
export function tube(from, to, r, sides = 10, r2 = r) {
  const axis = new Vector3().subVectors(to, from)
  const g = new THREE.CylinderGeometry(r2, r, axis.length(), seg(sides, 4))
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(v(0, 1, 0), axis.clone().normalize()))
  const mid = new Vector3().addVectors(from, to).multiplyScalar(0.5)
  return g.translate(mid.x, mid.y, mid.z)
}

/** A tube bent along a smooth curve through the points. */
export function bent(points, r, segments = 32, sides = 10) {
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), seg(segments, 3), r, seg(sides, 3), false)
}

/** A cylinder lying along x (a hub, a cover), centred at (x, y, z). */
export function drum(r, width, x, y, z, segments = 24) {
  return new THREE.CylinderGeometry(r, r, width, seg(segments, 5)).rotateZ(Math.PI / 2).translate(x, y, z)
}

/** A cylinder along z (a lamp, a silencer), centred at (x, y, z). */
export function lamp(r, depth, x, y, z, segments = 20, r2 = r) {
  return new THREE.CylinderGeometry(r2, r, depth, seg(segments, 5)).rotateX(Math.PI / 2).translate(x, y, z)
}

export function ball(r, x, y, z, sx = 1, sy = 1, sz = 1, w = 16, h = 12) {
  return new THREE.SphereGeometry(r, seg(w, 5), seg(h, 3)).scale(sx, sy, sz).translate(x, y, z)
}

/** A solid of revolution about x: profile [[radius, offset along x], ...]. */
export function lathe(points, segments = 36) {
  return new THREE.LatheGeometry(points.map(([r, a]) => new THREE.Vector2(r, a)), seg(segments, 6)).rotateZ(-Math.PI / 2)
}

/** A curved band round the x axis (a mudguard): radius r, width w, from angle a0 to a1 (0 = forward, up positive). */
export function arcBand(r, w, thick, a0, a1, segments = 18) {
  segments = seg(segments, 4)
  const pos = []
  const P = (a, rr, x) => [x, Math.sin(a) * rr, Math.cos(a) * rr]
  for (let i = 0; i < segments; i++) {
    const a = a0 + ((a1 - a0) * i) / segments, b = a0 + ((a1 - a0) * (i + 1)) / segments
    for (const [rr, flip] of [[r + thick, false], [r, true]]) {
      // a gentle crown across the band
      const quad = [P(a, rr, -w / 2), P(b, rr, -w / 2), P(b, rr + 0.012, 0), P(a, rr + 0.012, 0), P(a, rr, w / 2), P(b, rr, w / 2)]
      const tris = [[0, 1, 2], [0, 2, 3], [3, 2, 5], [3, 5, 4]]
      for (const t of tris) for (const k of flip ? [t[0], t[2], t[1]] : t) pos.push(...quad[k])
    }
    for (const x of [-w / 2, w / 2]) {
      const q = [P(a, r, x), P(b, r, x), P(b, r + thick, x), P(a, r + thick, x)]
      const order = x < 0 ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3]
      for (const k of order) pos.push(...q[k])
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.computeVertexNormals()
  return g
}

/** A coil spring between two points: a helix of `turns` round a radius. */
export function spring(from, to, radius, wire, turns) {
  const axis = new Vector3().subVectors(to, from)
  const len = axis.length()
  const q = new THREE.Quaternion().setFromUnitVectors(v(0, 1, 0), axis.normalize())
  const pts = []
  const N = turns * 12
  for (let i = 0; i <= N; i++) {
    const a = (i / 12) * Math.PI * 2
    pts.push(v(Math.cos(a) * radius, (i / N) * len, Math.sin(a) * radius).applyQuaternion(q).add(from))
  }
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), seg(N * 2, 8), wire, seg(5, 3), false)
}

/** A toothed sprocket in the y–z plane, centred at (x, y, z). */
export function sprocket(r, teeth, thick, x, y, z) {
  teeth = seg(teeth, 10)
  const s = new THREE.Shape()
  for (let i = 0; i < teeth * 2; i++) {
    const a = (i / (teeth * 2)) * Math.PI * 2
    const rr = i % 2 ? r : r - 0.012
    i === 0 ? s.moveTo(Math.cos(a) * rr, Math.sin(a) * rr) : s.lineTo(Math.cos(a) * rr, Math.sin(a) * rr)
  }
  const hole = new THREE.Path()
  hole.absarc(0, 0, r * 0.45, 0, Math.PI * 2, true)
  s.holes.push(hole)
  const g = new THREE.ExtrudeGeometry(s, { depth: thick, bevelEnabled: false, curveSegments: seg(8, 3) })
  return g.translate(0, 0, -thick / 2).rotateY(Math.PI / 2).translate(x, y, z)
}


/**
 * Elliptical cross-sections through a chain of points, joined into a smooth
 * body (torso, neck). `sections`: [[point, width, depth], ...].
 */
export function loft(sections, sides = 14, power = 2) {
  sides = seg(sides, 6)
  const pos = [], nrm = []
  // superelliptical when power > 2: squarer shoulders and a flatter back
  const e = 2 / power
  const rings = sections.map(([c, w, d], i) => {
    const prev = sections[Math.max(0, i - 1)][0], next = sections[Math.min(sections.length - 1, i + 1)][0]
    const axis = new Vector3().subVectors(next, prev).normalize()
    const side = v(1, 0, 0).addScaledVector(axis, -axis.x).normalize()
    const front = new Vector3().crossVectors(side, axis).normalize()
    return Array.from({ length: sides }, (_, k) => {
      const a = (k / sides) * Math.PI * 2
      const ca = Math.cos(a), sa = Math.sin(a)
      const cx = Math.sign(ca) * Math.abs(ca) ** e, cz = Math.sign(sa) * Math.abs(sa) ** e
      const p = c.clone().addScaledVector(side, cx * w / 2).addScaledVector(front, cz * d / 2)
      const gx = Math.sign(ca) * Math.abs(ca) ** (2 - e), gz = Math.sign(sa) * Math.abs(sa) ** (2 - e)
      const n = side.clone().multiplyScalar(gx / w).addScaledVector(front, gz / d).normalize()
      return [p, n]
    })
  })
  for (let i = 0; i < rings.length - 1; i++) {
    for (let k = 0; k < sides; k++) {
      const a = rings[i][k], b = rings[i][(k + 1) % sides], c = rings[i + 1][(k + 1) % sides], d = rings[i + 1][k]
      for (const q of [a, c, b, a, d, c]) {
        pos.push(q[0].x, q[0].y, q[0].z)
        nrm.push(q[1].x, q[1].y, q[1].z)
      }
    }
  }
  // close the ends
  for (const [ring, centre, flip] of [[rings[0], sections[0][0], true], [rings[rings.length - 1], sections[sections.length - 1][0], false]]) {
    const n = new Vector3().subVectors(centre, sections[flip ? 1 : sections.length - 2][0]).normalize()
    for (let k = 0; k < sides; k++) {
      const a = ring[k][0], b = ring[(k + 1) % sides][0]
      for (const q of flip ? [centre, a, b] : [centre, b, a]) {
        pos.push(q.x, q.y, q.z)
        nrm.push(n.x, n.y, n.z)
      }
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3))
  return g
}

