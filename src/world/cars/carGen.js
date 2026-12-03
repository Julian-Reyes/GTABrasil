// Builds a parked car's geometry for one model at one level of detail: a
// smooth body lofted through cross-sections along its length (carModels.js
// `section()`: the arches over the wheels are cut out of its underside), tyres
// and alloy wheels, mirrors, and per model roof rails or the taxi's roof
// light. One geometry per model and level, all mapped onto one texture atlas
// (carAtlas.js) by projecting each face onto the side, plan, front or rear
// drawing it faces most; the material comes from the atlas too, so a car is a
// single draw call. Vertex colours carry baked ambient occlusion: darker low
// down, in the arches and underneath.
import * as THREE from 'three'
import { CAR_MODELS, section, glasshouse, archRadius } from './carModels.js'
import { TILES, WHEEL, SIGN, SWATCH, swatchRect, tileUV } from './carAtlas.js'

/** Per level: station spacing along the body and through the arches, points per side of a section, wheel segments, small parts. */
export const LODS = [
  { step: 0.2, arch: 0.075, ring: 'fine', wheel: 16, details: true },
  { step: 0.6, arch: 0.19, ring: 'control', wheel: 10, details: true },
  { step: 2, arch: 0.38, ring: 'coarse', wheel: 6, details: false },
]

const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}
const lerp = (a, b, t) => a + (b - a) * t

/** Half a cross-section, bottom middle round the side to the top middle, as [x, y] points. */
function halfSection(s) {
  const { yb, yt, belt, w, corner } = s
  const g = glasshouse(s)
  const sh = lerp(yt - 0.05, belt, g) // the shoulder
  const mix = (a, b) => [lerp(a[0], b[0], g), lerp(a[1], b[1], g)]
  // widest just under the waist, the doors curving in below it toward the
  // sill (so the lower body falls into shade, as a real car's does), a
  // narrow shelf at the waist, then the glass leaning in to the roof
  return [
    [0, yb],
    [0.78 * w, yb],
    [0.925 * w, yb + 0.04],
    [0.972 * w, yb + 0.42 * (sh - yb)],
    [w, sh - 0.09],
    mix([0.93 * w, yt - 0.012], [0.965 * w, sh + 0.015]),
    mix([0.8 * w, yt], [corner, yt - 0.045]),
    mix([0.45 * w, yt + 0.012], [0.9 * corner, yt - 0.004]),
    [0, yt + 0.018 * (1 - g)],
  ]
}

/** Catmull-Rom through the control points, `sub` points per span. */
function spline(pts, sub) {
  if (sub <= 1) return pts
  const out = []
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(pts.length - 1, i + 2)]
    for (let k = 0; k < sub; k++) {
      const t = k / sub, t2 = t * t, t3 = t2 * t
      out.push([0, 1].map((j) => 0.5 * (2 * p1[j] + (-p0[j] + p2[j]) * t + (2 * p0[j] - 5 * p1[j] + 4 * p2[j] - p3[j]) * t2 + (-p0[j] + 3 * p1[j] - 3 * p2[j] + p3[j]) * t3)))
    }
  }
  out.push(pts[pts.length - 1])
  return out
}

function ringPoints(s, kind) {
  const half = halfSection(s)
  const pts = kind === 'fine' ? spline(half, 2) : kind === 'control' ? half : [0, 2, 3, 4, 6, 8].map((i) => half[i])
  // the right half up, then the left half back down (mirrored), without repeating the middles
  return [...pts, ...pts.slice(1, -1).reverse().map(([x, y]) => [-x, y])]
}

/** Stations along the body: the profile's corners, an even spacing, and close together through the arches. */
function stations(m, lod) {
  const L2 = m.length / 2
  const zs = m.top.map(([z]) => z)
  for (let z = -L2; z < L2; z += lod.step) zs.push(z)
  const R = archRadius(m)
  for (const az of m.axles) {
    for (let z = az - R; z <= az + R; z += lod.arch) zs.push(z)
    zs.push(az - R - 0.004, az - R, az + R, az + R + 0.004) // the arch's edges stand nearly vertical
  }
  zs.push(-L2, L2)
  zs.sort((a, b) => a - b)
  const out = []
  for (const z of zs) if (z >= -L2 && z <= L2 && (!out.length || z - out[out.length - 1] > 0.003)) out.push(z)
  return out
}

// ---- accumulating triangles ----------------------------------------------------------

class Acc {
  constructor() {
    this.p = []
    this.n = []
    this.uv = []
    this.c = []
  }
  vert(p, n, uv, ao) {
    this.p.push(p[0], p[1], p[2])
    this.n.push(n[0], n[1], n[2])
    this.uv.push(uv[0], uv[1])
    this.c.push(ao, ao, ao)
  }
  geometry() {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3))
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3))
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2))
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3))
    g.computeBoundingSphere()
    return g
  }
}

const swatchUV = (k) => {
  const r = swatchRect(k)
  return tileUV(r, 0.5, 0.5)
}

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const norm = (v) => {
  const l = Math.hypot(v[0], v[1], v[2]) || 1
  return [v[0] / l, v[1] / l, v[2] / l]
}

/**
 * Which drawing a body face takes its texture from, and where: underneath
 * and the arches' ends are plain underbody; faces looking along the car at
 * its ends take the front or rear; faces looking sideways the side; the rest
 * (bonnet, windscreen, roof, boot) the plan.
 */
function bodyUV(m, tiles, n, c, p) {
  const L2 = m.length / 2, W = m.width / 2, H = m.height
  const ax = Math.abs(n[0]), ay = Math.abs(n[1]), az = Math.abs(n[2])
  if (n[1] < -0.85) return null
  if (az > ax && az > ay && Math.abs(c[2]) > L2 - 0.6) {
    const front = c[2] > 0
    return tileUV(front ? tiles.front : tiles.rear, front ? (p[0] + W) / (2 * W) : (W - p[0]) / (2 * W), p[1] / H)
  }
  // the side, and anything well below the bonnet, roof or boot (round the arches, say)
  if (ax >= 0.9 * ay || c[1] < section(m, c[2]).yt - 0.15) return tileUV(tiles.side, (p[2] + L2) / m.length, p[1] / H)
  return tileUV(tiles.top, (p[0] + W) / (2 * W), (p[2] + L2) / m.length)
}

function body(acc, m, tiles, lod) {
  const zs = stations(m, lod)
  const rings = zs.map((z) => ringPoints(section(m, z), lod.ring).map(([x, y]) => [x, y, z]))
  const R = rings[0].length, S = zs.length
  // the ring's segments from the bottom middle out to the lower edge of the
  // side, both halves: the floor and the dark lip along the body's foot and
  // round the arches
  const lip = lod.ring === 'fine' ? 4 : lod.ring === 'control' ? 2 : 1
  const isFloor = (j) => j < lip || j >= R - lip
  // smooth normals: area-weighted face normals summed at each grid vertex
  const normals = rings.map((r) => r.map(() => [0, 0, 0]))
  const faces = []
  for (let i = 0; i < S - 1; i++) {
    for (let j = 0; j < R; j++) {
      const j1 = (j + 1) % R
      faces.push([[i, j], [i, j1], [i + 1, j]], [[i, j1], [i + 1, j1], [i + 1, j]])
    }
  }
  const P = ([i, j]) => rings[i][j]
  for (const f of faces) {
    const fn = cross(sub(P(f[1]), P(f[0])), sub(P(f[2]), P(f[0])))
    for (const [i, j] of f) {
      const v = normals[i][j]
      v[0] += fn[0]
      v[1] += fn[1]
      v[2] += fn[2]
    }
  }
  const N = ([i, j]) => norm(normals[i][j])
  const archDist = (p) => Math.min(...m.axles.map((az) => Math.hypot(p[2] - az, p[1] - m.wheel[0])))
  const ao = (p, n) => {
    if (n[1] < -0.6) return 0.35
    let a = 0.6 + 0.4 * smooth(0.12, 0.8, p[1])
    a *= 0.55 + 0.45 * smooth(archRadius(m) - 0.02, archRadius(m) + 0.28, archDist(p))
    return a
  }
  // each quad (two triangles) takes one drawing, decided by its own normal
  // and middle, so the boundaries between drawings follow the grid cleanly
  for (let q = 0; q < faces.length; q += 2) {
    const quad = [faces[q][0], faces[q][1], faces[q + 1][1], faces[q][2]].map(P)
    const qn = norm(cross(sub(quad[2], quad[0]), sub(quad[3], quad[1])))
    if (!Number.isFinite(qn[0])) continue
    const c = [0, 1, 2].map((k) => (quad[0][k] + quad[1][k] + quad[2][k] + quad[3][k]) / 4)
    const under = isFloor(faces[q][0][1]) || bodyUV(m, tiles, qn, c, c) === null
    for (const f of [faces[q], faces[q + 1]]) {
      const pts = f.map(P)
      const fn = cross(sub(pts[1], pts[0]), sub(pts[2], pts[0]))
      if (fn[0] === 0 && fn[1] === 0 && fn[2] === 0) continue // a sliver where the section closes
      f.forEach((v, k) => {
        const p = pts[k]
        const uv = under ? swatchUV(SWATCH.under) : bodyUV(m, tiles, qn, c, p)
        acc.vert(p, N(v), uv, under ? 0.35 : ao(p, qn))
      })
    }
  }
  // the end caps behind the bumpers' faces, flat
  for (const [i, dir] of [[S - 1, 1], [0, -1]]) {
    const r = rings[i]
    const cx = 0, cy = r.reduce((a, p) => a + p[1], 0) / R, z = zs[i]
    const centre = [cx, cy, z]
    const tile = dir > 0 ? tiles.front : tiles.rear
    const W = m.width / 2
    const uvOf = (p) => tileUV(tile, dir > 0 ? (p[0] + W) / (2 * W) : (W - p[0]) / (2 * W), p[1] / m.height)
    for (let j = 0; j < R; j++) {
      const a = r[j], b = r[(j + 1) % R]
      const tri = dir > 0 ? [centre, a, b] : [centre, b, a]
      for (const p of tri) acc.vert(p, [0, 0, dir], uvOf(p), 0.85)
    }
  }
}

/** Add a three.js geometry's triangles, placed by `matrix`, mapped by uvFn(faceNormal, localPoint, ownUV). */
function addGeometry(acc, geometry, matrix, uvFn, ao = 1) {
  // the primitive's own normals (smooth on a tyre or a mirror, flat on a box), turned with it
  const g = geometry.index ? geometry.toNonIndexed() : geometry.clone()
  if (!g.attributes.normal) g.computeVertexNormals()
  const own = g.attributes.uv ? g.attributes.uv.array.slice() : null
  const local = g.attributes.position.array.slice()
  g.applyMatrix4(matrix)
  const p = g.attributes.position.array, n = g.attributes.normal.array
  for (let t = 0; t < p.length / 9; t++) {
    const v = [0, 1, 2].map((k) => [p[t * 9 + k * 3], p[t * 9 + k * 3 + 1], p[t * 9 + k * 3 + 2]])
    const fn = norm(cross(sub(v[1], v[0]), sub(v[2], v[0])))
    for (let k = 0; k < 3; k++) {
      const vi = t * 3 + k
      const uv = uvFn(fn, [local[vi * 3], local[vi * 3 + 1], local[vi * 3 + 2]], own ? [own[vi * 2], own[vi * 2 + 1]] : [0, 0])
      acc.vert(v[k], [n[vi * 3], n[vi * 3 + 1], n[vi * 3 + 2]], uv, typeof ao === 'function' ? ao(v[k]) : ao)
    }
  }
}

const place = (x, y, z, rx = 0, ry = 0, rz = 0) =>
  new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(1, 1, 1))

function wheels(acc, m, lod) {
  const [R, rim, tw] = m.wheel
  const seg = lod.wheel
  const profile = lod.ring === 'fine'
    ? [[rim, -tw * 0.4], [R * 0.93, -tw * 0.5], [R * 0.99, -tw * 0.42], [R, -tw * 0.22], [R, tw * 0.22], [R * 0.99, tw * 0.42], [R * 0.93, tw * 0.5], [rim, tw * 0.4]]
    : [[rim, -tw * 0.45], [R, -tw * 0.45], [R, tw * 0.45], [rim, tw * 0.45]]
  const tyre = new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), seg)
  const face = new THREE.CircleGeometry(rim, seg)
  const lip = lod.ring === 'fine' ? new THREE.CylinderGeometry(rim, rim, tw * 0.12, seg, 1, true) : null
  const x0 = m.width / 2 - tw / 2 - 0.015
  for (const z of m.axles) {
    for (const side of [-1, 1]) {
      const x = side * x0
      // the tyre, its axis across the car
      addGeometry(acc, tyre, place(x, R, z, 0, 0, Math.PI / 2), () => swatchUV(SWATCH.rubber), (p) => 0.7 + 0.3 * smooth(0, R * 1.6, p[1]))
      // the wheel's face, set in from the sidewall, and its rim lip
      const out = x + side * tw * 0.3
      addGeometry(acc, face, place(out, R, z, 0, side * Math.PI / 2, 0), (n, l) => tileUV(WHEEL, 0.5 + (side * l[0]) / (2 * rim), 0.5 + l[1] / (2 * rim)))
      if (lip) addGeometry(acc, lip, place(x + side * tw * 0.36, R, z, 0, 0, Math.PI / 2), () => swatchUV(SWATCH.chrome), 0.8)
      // and its back, dark, so nothing shows through from underneath
      addGeometry(acc, face, place(x - side * tw * 0.3, R, z, 0, -side * Math.PI / 2, 0), () => swatchUV(SWATCH.under), 0.4)
    }
  }
}

function details(acc, m) {
  // door mirrors at the foot of the A pillars: a rounded housing in the body
  // colour, its glass facing back, on a black arm from the door
  const zm = m.glass.front[0] - 0.16
  const s = section(m, zm)
  const housing = new THREE.SphereGeometry(1, 8, 5).scale(0.085, 0.055, 0.05)
  const glass = new THREE.CircleGeometry(1, 8).scale(0.07, 0.042, 1)
  for (const side of [-1, 1]) {
    const x = side * (s.w * 0.95 + 0.075), y = s.belt + 0.075
    addGeometry(acc, housing, place(x, y, zm), () => swatchUV(SWATCH.paint), 0.9)
    addGeometry(acc, glass, place(x, y, zm - 0.051, 0, Math.PI, 0), () => swatchUV(SWATCH.mirror), 1)
    addGeometry(acc, new THREE.BoxGeometry(0.07, 0.03, 0.06), place(side * (s.w * 0.95 + 0.01), y - 0.03, zm + 0.02), () => swatchUV(SWATCH.trim), 0.8)
  }
  const H = m.height
  if (m.rails) {
    // roof rails
    const z0 = m.glass.rear[0] + 0.15, z1 = m.glass.front[1] - 0.05
    const sr = section(m, (z0 + z1) / 2)
    for (const side of [-1, 1]) {
      addGeometry(acc, new THREE.BoxGeometry(0.04, 0.05, z1 - z0), place(side * sr.corner * 0.72, H + 0.025, (z0 + z1) / 2), () => swatchUV(SWATCH.trim), 0.9)
      for (const z of [z0 + 0.05, z1 - 0.05]) addGeometry(acc, new THREE.BoxGeometry(0.05, 0.05, 0.08), place(side * sr.corner * 0.72, H + 0.005, z), () => swatchUV(SWATCH.trim), 0.9)
    }
  }
  if (m.taxi) {
    // the roof light: TAXI front and back, white elsewhere
    const zs = (m.glass.front[1] + m.glass.rear[0]) / 2
    addGeometry(acc, new THREE.BoxGeometry(0.56, 0.15, 0.2), place(0, H + 0.085, zs), (n, l) => (Math.abs(n[2]) > 0.7 ? tileUV(SIGN, (n[2] > 0 ? l[0] : -l[0]) / 0.56 + 0.5, l[1] / 0.15 + 0.5) : swatchUV(SWATCH.sign)), 1)
    addGeometry(acc, new THREE.BoxGeometry(0.5, 0.02, 0.16), place(0, H + 0.005, zs), () => swatchUV(SWATCH.trim), 0.8)
  }
}

const cache = new Map()
/** The geometry of model `index` (CAR_MODELS) at level `lod` (0 close up, 1, 2 far), shared and cached. */
export function buildCar(index, lod) {
  const key = `${index}|${lod}`
  if (cache.has(key)) return cache.get(key)
  const m = CAR_MODELS[index]
  const level = LODS[lod]
  const acc = new Acc()
  body(acc, m, TILES[index], level)
  wheels(acc, m, level)
  if (level.details) details(acc, m)
  const geometry = acc.geometry()
  const out = { geometry, triangles: acc.p.length / 9 }
  cache.set(key, out)
  return out
}
