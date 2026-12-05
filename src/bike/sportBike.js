import * as THREE from 'three'
import { toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { v, seg, Parts, box, roundedBox, tube, bent, drum, ball, lathe, arcBand, spring, sprocket, loft } from './bikeGeometry.js'

// The sport bike: a 600 cc inline-four supersport, no brand. Full fairing
// with twin slit headlights, a ram-air intake and a smoked screen, side panels
// with vents, a belly pan; an aluminium twin-spar frame, a sculpted tank with
// knee grips, a split seat under a sharp upswept tail with an LED light and a
// hanging plate holder; an upside-down fork with twin floating discs and
// radial calipers, clip-ons, a TFT dash; split five-spoke wheels with red rim
// stripes on fat sport tyres; a gull-arm swingarm on a monoshock, the chain on
// the left, a short hexagonal silencer on the right, rear-sets.
//
// The bodywork is lofted hulls (`hull()`): cross-sections along the bike,
// interpolated smoothly, painted triangle by triangle by a livery function
// that picks material and colour (gloss black, dark graphite, red accents, matte black
// vents and knee pads, lit lenses), so panels, vents and lights fall where
// the shapes are. Same axes as bikeModel.js: +z forward, y up, origin on the
// ground between the wheels; life size, scaled by BIKE_SCALE in the game.

const { Vector3 } = THREE

const R = 0.305 // both wheels: 120/70 and 180/55 on 17" rims
export const SPORT = {
  wheelRadius: R,
  frontAxle: v(0, R, 0.7),
  rearAxle: v(0, R, -0.7),
  head: v(0, 0.86, 0.455),
  pivot: v(0, 0.44, -0.17),
}

const PAINT = 0x131418 // gloss black, the bodywork
const LOWER = 0x26282d // dark graphite, the lower panels
const RED = 0xc8141c // the accents
const BLACK = 0x0e0f11
const GRAPHITE = 0x2e3136
const MATTE = 0x16171a
const ALLOY = 0xa9adb2
const TITANIUM = 0x55585e // the fork's outer tubes
const DLC = 0x222326
const RUBBER = 0x111111
const STEEL = 0xc8cbcf
const LENS = 0xf1f5ff
const TAIL_RED = 0xff2a14
const AMBER = 0xff9a1a

// ---- lofted bodywork ------------------------------------------------------------------------

/**
 * Stations [z, y0, y1, wb, wm, wt, power]: at each z along the bike a
 * superelliptical section from y0 to y1, its half width wb near the bottom,
 * wm at mid height and wt near the top. Values are interpolated (Catmull-Rom)
 * between stations, so a few describe a smooth body.
 */
function stationAt(st, s) {
  const i = Math.min(st.length - 2, Math.floor(s))
  const t = s - i
  const p0 = st[Math.max(0, i - 1)], p1 = st[i], p2 = st[i + 1], p3 = st[Math.min(st.length - 1, i + 2)]
  return p1.map((_, k) => {
    const a = p0[k] ?? 2.6, b = p1[k] ?? 2.6, c = p2[k] ?? 2.6, d = p3[k] ?? 2.6
    return 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (-a + 3 * b - 3 * c + d) * t * t * t)
  })
}

function sectionPoint([z, y0, y1, wb, wm, wt, p = 2.6], a, out) {
  const e = 2 / p
  const ca = Math.cos(a), sa = Math.sin(a)
  const cx = Math.sign(ca) * Math.abs(ca) ** e, cy = Math.sign(sa) * Math.abs(sa) ** e
  const half = (y1 - y0) / 2
  const w = cy < 0 ? wm + (wb - wm) * cy * cy : wm + (wt - wm) * cy * cy
  return out.set(cx * w, y0 + half + cy * half, z)
}

/** The section of a hull at a given z, linearly between stations (for things fitted to it). */
function sectionAtZ(st, z) {
  for (let i = 0; i < st.length - 1; i++) {
    const a = st[i], b = st[i + 1]
    if (z <= a[0] && z >= b[0]) {
      const t = (a[0] - z) / (a[0] - b[0])
      return a.map((x, k) => x + ((b[k] ?? 2.6) - x) * t)
    }
  }
  return z > st[0][0] ? st[0] : st[st.length - 1]
}

/**
 * A closed lofted body through the stations, front to back, with end caps.
 * `rules`: the livery, a list of [field(p, n), material, colour] and a last
 * [material, colour] for everything else. A rule paints where its field is
 * positive (p the point, n the surface normal there), earlier rules first.
 * Triangles are cut exactly along each field's zero line, so the edges of
 * panels, stripes, vents and lights are clean lines, not stair-steps.
 * Returns a Parts-ready list of [material, geometry].
 */
function hull(st, rules, { rings = 64, around = 48, crease = 0.55 } = {}) {
  rings = seg(rings, 8)
  around = seg(around, 10)
  const grid = []
  const mids = []
  for (let k = 0; k < rings; k++) {
    const sec = stationAt(st, (k / (rings - 1)) * (st.length - 1))
    mids.push(new Vector3(0, (sec[1] + sec[2]) / 2, sec[0]))
    const row = []
    for (let j = 0; j < around; j++) row.push({ p: sectionPoint(sec, (j / around) * Math.PI * 2 - Math.PI / 2, new Vector3()), n: new Vector3() })
    grid.push(row)
  }
  // vertex normals from the grid's neighbours, pointing out
  const du = new Vector3(), dv = new Vector3()
  for (let k = 0; k < rings; k++) {
    for (let j = 0; j < around; j++) {
      const q = grid[k][j]
      du.subVectors(grid[k][(j + 1) % around].p, grid[k][(j + around - 1) % around].p)
      dv.subVectors(grid[Math.min(rings - 1, k + 1)][j].p, grid[Math.max(0, k - 1)][j].p)
      q.n.crossVectors(du, dv).normalize()
      if (q.n.dot(du.subVectors(q.p, mids[k])) < 0) q.n.negate()
    }
  }
  const fallback = rules[rules.length - 1]
  const buckets = {}
  const emit = (tri, mat, color) => {
    const bucket = (buckets[mat] ||= { pos: [], col: [] })
    const col = new THREE.Color(color)
    for (const q of tri) {
      bucket.pos.push(q.p.x, q.p.y, q.p.z)
      bucket.col.push(col.r, col.g, col.b)
    }
  }
  const lerpV = (a, b, t) => ({ p: a.p.clone().lerp(b.p, t), n: a.n.clone().lerp(b.n, t).normalize() })
  // paint a triangle with the first rule whose field covers it, cutting it where a field crosses zero
  const paintTri = (tri, i) => {
    if (i === rules.length - 1) return emit(tri, fallback[0], fallback[1])
    const [field, mat, color] = rules[i]
    const f = tri.map((q) => field(q.p, q.n))
    if (f.every((x) => x >= 0)) return emit(tri, mat, color)
    if (f.every((x) => x < 0)) return paintTri(tri, i + 1)
    const pos = [], neg = []
    for (let a = 0; a < 3; a++) {
      const b = (a + 1) % 3
      ;(f[a] >= 0 ? pos : neg).push(tri[a])
      if ((f[a] >= 0) !== (f[b] >= 0)) {
        const cut = lerpV(tri[a], tri[b], f[a] / (f[a] - f[b]))
        pos.push(cut)
        neg.push(cut)
      }
    }
    for (let k = 1; k < pos.length - 1; k++) emit([pos[0], pos[k], pos[k + 1]], mat, color)
    for (let k = 1; k < neg.length - 1; k++) paintTri([neg[0], neg[k], neg[k + 1]], i + 1)
  }
  const ab = new Vector3(), ac = new Vector3(), nn = new Vector3()
  const face = (a, b, c, out) => {
    // wind each triangle to face away from `out`
    nn.crossVectors(ab.subVectors(b.p, a.p), ac.subVectors(c.p, a.p))
    if (nn.dot(ab.copy(a.p).add(b.p).add(c.p).divideScalar(3).sub(out)) < 0) [b, c] = [c, b]
    paintTri([a, b, c], 0)
  }
  for (let k = 0; k < rings - 1; k++) {
    const mid = new Vector3().addVectors(mids[k], mids[k + 1]).multiplyScalar(0.5)
    for (let j = 0; j < around; j++) {
      const a = grid[k][j], b = grid[k][(j + 1) % around], c = grid[k + 1][(j + 1) % around], d = grid[k + 1][j]
      face(a, b, c, mid)
      face(a, c, d, mid)
    }
  }
  // the caps: a fan from each end's centre, facing out along the bike
  for (const [k, dir] of [[0, 1], [rings - 1, -1]]) {
    const n = new Vector3(0, 0, dir)
    const centre = { p: mids[k], n }
    const ring = grid[k].map((q) => ({ p: q.p, n }))
    const inside = mids[k].clone().add(new Vector3(0, 0, -dir))
    for (let j = 0; j < around; j++) face(centre, ring[j], ring[(j + 1) % around], inside)
  }
  return Object.entries(buckets).map(([mat, { pos, col }]) => {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
    return [mat, toCreasedNormals(g, crease)]
  })
}

/** A smooth sheet through fn(u, v) for u, v in 0..1, both faces, one colour (the screen). */
function surface(fn, nu, nv, color, thickness = 0.003) {
  nu = seg(nu, 3)
  nv = seg(nv, 3)
  const pos = []
  const P = []
  for (let i = 0; i <= nu; i++) {
    P.push([])
    for (let j = 0; j <= nv; j++) P[i].push(fn(i / nu, j / nv))
  }
  const normalAt = (i, j) => {
    const du = new Vector3().subVectors(P[Math.min(nu, i + 1)][j], P[Math.max(0, i - 1)][j])
    const dv = new Vector3().subVectors(P[i][Math.min(nv, j + 1)], P[i][Math.max(0, j - 1)])
    return new Vector3().crossVectors(du, dv).normalize()
  }
  const N = P.map((row, i) => row.map((_, j) => normalAt(i, j)))
  const nrm = []
  for (const side of [1, -1]) {
    for (let i = 0; i < nu; i++) {
      for (let j = 0; j < nv; j++) {
        const quad = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]]
        const order = side > 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]
        for (const q of order) {
          const [a, b] = quad[q]
          const p = P[a][b], nn = N[a][b]
          pos.push(p.x + nn.x * thickness * side, p.y + nn.y * thickness * side, p.z + nn.z * thickness * side)
          nrm.push(nn.x * side, nn.y * side, nn.z * side)
        }
      }
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3))
  const c = new THREE.Color(color)
  g.setAttribute('color', new THREE.Float32BufferAttribute(new Array(pos.length / 3).fill(0).flatMap(() => [c.r, c.g, c.b]), 3))
  return g
}

// The bodywork's stations: [z, y0, y1, wb, wm, wt, power]
const COWL = [
  [1.07, 0.838, 0.858, 0.012, 0.012, 0.006, 2.2],
  [1.045, 0.814, 0.884, 0.044, 0.038, 0.022, 2.3],
  [0.995, 0.786, 0.918, 0.088, 0.076, 0.042, 2.5],
  [0.925, 0.758, 0.944, 0.128, 0.11, 0.064, 2.7],
  [0.845, 0.734, 0.964, 0.16, 0.14, 0.082, 2.8],
  [0.755, 0.718, 0.98, 0.184, 0.164, 0.094, 2.9],
  [0.665, 0.708, 0.992, 0.196, 0.178, 0.1, 3],
  [0.58, 0.704, 0.998, 0.2, 0.182, 0.102, 3],
  [0.52, 0.704, 0.998, 0.2, 0.182, 0.102, 3],
]
const SIDE = [
  [0.63, 0.7, 0.93, 0.15, 0.15, 0.11, 3.2],
  [0.54, 0.64, 0.87, 0.19, 0.19, 0.14, 3.4],
  [0.45, 0.53, 0.81, 0.205, 0.205, 0.155, 3.6],
  [0.36, 0.38, 0.75, 0.2, 0.212, 0.162, 3.6],
  [0.26, 0.32, 0.7, 0.19, 0.212, 0.162, 3.6],
  [0.14, 0.33, 0.655, 0.18, 0.204, 0.158, 3.4],
  [0.04, 0.38, 0.625, 0.16, 0.184, 0.148, 3.2],
  [-0.02, 0.44, 0.605, 0.14, 0.158, 0.138, 3],
]
const BELLY = [
  [0.37, 0.21, 0.35, 0.09, 0.14, 0.16],
  [0.24, 0.155, 0.36, 0.11, 0.165, 0.18],
  [0.04, 0.15, 0.36, 0.115, 0.165, 0.175],
  [-0.1, 0.19, 0.34, 0.095, 0.135, 0.15],
]
const TANK = [
  [0.385, 0.84, 0.97, 0.11, 0.13, 0.09],
  [0.33, 0.82, 1.055, 0.155, 0.178, 0.128],
  [0.22, 0.81, 1.108, 0.178, 0.2, 0.152],
  [0.1, 0.81, 1.114, 0.17, 0.196, 0.152],
  [0.0, 0.81, 1.078, 0.14, 0.168, 0.134],
  [-0.08, 0.81, 1.0, 0.118, 0.138, 0.118],
  [-0.14, 0.82, 0.92, 0.106, 0.118, 0.098],
]
const SEAT = [
  [-0.09, 0.78, 0.872, 0.098, 0.118, 0.098, 3],
  [-0.18, 0.76, 0.842, 0.118, 0.134, 0.12, 3],
  [-0.32, 0.76, 0.826, 0.118, 0.134, 0.124, 3],
  [-0.44, 0.78, 0.842, 0.1, 0.118, 0.104, 3],
  [-0.5, 0.8, 0.866, 0.078, 0.094, 0.08, 3],
]
const TAIL = [
  [-0.06, 0.6, 0.8, 0.128, 0.148, 0.12],
  [-0.2, 0.62, 0.79, 0.118, 0.138, 0.118],
  [-0.35, 0.65, 0.8, 0.1, 0.128, 0.114],
  [-0.5, 0.7, 0.862, 0.08, 0.108, 0.094],
  [-0.62, 0.75, 0.938, 0.065, 0.094, 0.08],
  [-0.76, 0.8, 0.978, 0.05, 0.074, 0.06],
  [-0.88, 0.86, 0.994, 0.038, 0.057, 0.044],
  [-0.97, 0.908, 0.99, 0.024, 0.035, 0.028],
  [-1.0, 0.938, 0.974, 0.012, 0.016, 0.012],
]

// ---- livery: which material and colour each triangle of the bodywork gets ---------------------------

// Fields: positive inside. min() of several is "all of them"; w − |d| is a band of half width w.
const all = (...f) => Math.min(...f)
const band = (d, w) => w - Math.abs(d)
const lid = (ax) => 0.806 + (ax - 0.03) * 0.34 // the headlights' lower edge, swept up and out
const COWL_LIVERY = [
  // twin slit headlights, a light strip over each, the ram-air intake between them
  [(p, n) => all(n.z - 0.15, Math.abs(p.x) - 0.03, 0.112 - Math.abs(p.x), p.y - lid(Math.abs(p.x)), lid(Math.abs(p.x)) + 0.024 - p.y), 'lamp', LENS],
  [(p, n) => all(n.z - 0.15, Math.abs(p.x) - 0.036, 0.108 - Math.abs(p.x), band(p.y - lid(Math.abs(p.x)) - 0.034, 0.0035)), 'lamp', 0xffffff],
  [(p, n) => all(n.z - 0.15, Math.abs(p.x) - 0.024, 0.12 - Math.abs(p.x), p.y - lid(Math.abs(p.x)) + 0.007, lid(Math.abs(p.x)) + 0.043 - p.y), 'matte', 0x08090a],
  [(p, n) => all(n.z - 0.3, 0.02 - Math.abs(p.x), p.y - 0.772, 0.85 - p.y), 'matte', 0x050505],
  [(p) => 0.762 - p.y, 'clear', LOWER], // the chin
  [(p, n) => all(n.y - 0.7, 0.92 - p.z), 'matte', MATTE], // the top, under the screen
  [(p, n) => -0.6 - n.z, 'matte', MATTE], // inside the cockpit
  // a red flash sweeping back from each headlight along the flank
  [(p, n) => all(Math.abs(n.x) - 0.3, band(p.y - (0.8 + (0.98 - p.z) * 0.12), 0.018 + (0.98 - p.z) * 0.02)), 'clear', RED],
  ['clear', PAINT],
]
const sideLow = (z) => 0.47 + (0.36 - z) * 0.18
const ventU = (p) => p.z + (p.y - 0.5) * 0.7
const vent = (p, n) => all(Math.abs(n.x) - 0.5, p.y - 0.535, 0.665 - p.y, ventU(p) - 0.17, 0.355 - ventU(p))
const SIDE_LIVERY = [
  [(p, n) => -0.6 - n.z, 'matte', MATTE], // the panel's open back edge
  // seen from the front, the radiator between the panels: its fins, and the dark around it
  [(p, n) => all(n.z - 0.35, 0.14 - Math.abs(p.x), p.y - 0.4, Math.sin(p.y * 2 * Math.PI * 60)), 'satin', 0x2a2b2e],
  [(p, n) => all(n.z - 0.35, 0.165 - Math.abs(p.x)), 'matte', 0x0b0b0c],
  [(p) => sideLow(p.z) - p.y, 'clear', LOWER],
  [(p) => band(p.y - sideLow(p.z) - 0.012, 0.005), 'clear', RED], // a pinstripe
  // the vent: a slanted gill on each flank, louvres in it
  [(p, n) => all(vent(p, n), Math.sin(ventU(p) * 2 * Math.PI * 34)), 'satin', GRAPHITE],
  [vent, 'matte', 0x060606],
  ['clear', PAINT],
]
const TANK_LIVERY = [
  [(p) => 0.872 - p.y, 'clear', LOWER],
  [(p, n) => all(Math.abs(n.x) - 0.6, 0.06 - p.z, 1.02 - p.y), 'matte', 0x1b1c1e], // knee grips
  [(p, n) => all(n.y - 0.5, band(Math.abs(p.x) - 0.042, 0.007)), 'clear', RED], // twin stripes over the top
  ['clear', PAINT],
]
const tailLine = (z) => 0.7 + (-z - 0.06) * 0.25
const TAIL_LIVERY = [
  [(p) => -0.962 - p.z, 'red', TAIL_RED],
  [(p, n) => -0.35 - n.y, 'clear', LOWER], // the underside
  [(p) => tailLine(p.z) - p.y, 'clear', LOWER], // two-tone: graphite low, a black blade rising to the tip
  [(p) => band(p.y - tailLine(p.z) - 0.01, 0.005), 'clear', RED],
  ['clear', PAINT],
]
const plain = (mat, color) => [[mat, color]]

// ---- the bike ------------------------------------------------------------------------------------

/** A wheel: a round sport tyre, a black rim with a red stripe, split five-spoke, discs or sprocket. */
export function sportWheel(front) {
  const p = new Parts()
  const w = front ? 0.12 : 0.18
  const rim = 0.216
  p.add('matte', lathe([[rim, -w * 0.4], [0.236, -w * 0.5], [0.262, -w * 0.5], [0.282, -w * 0.45], [0.296, -w * 0.33], [0.303, -w * 0.17], [R, 0],
    [0.303, w * 0.17], [0.296, w * 0.33], [0.282, w * 0.45], [0.262, w * 0.5], [0.236, w * 0.5], [rim, w * 0.4]], 48), RUBBER, 1.2)
  // the rim: a black well with a red stripe round each lip
  const half = w * 0.4
  p.add('satin', lathe([[rim + 0.002, -half], [rim - 0.008, -half + 0.006], [rim - 0.012, -half * 0.4], [rim - 0.012, half * 0.4], [rim - 0.008, half - 0.006], [rim + 0.002, half]], 48), BLACK)
  for (const s of [-1, 1]) p.add('clear', lathe([[rim - 0.006, s * (half + 0.0005)], [rim - 0.0005, s * (half + 0.0005)]], 48), RED, 0)
  // split five-spoke: each spoke forks in two towards the rim
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + (front ? 0 : 0.4)
    const at = (ang, r) => v(0, Math.sin(ang) * r, Math.cos(ang) * r)
    const root = at(a, 0.06), fork = at(a, 0.12)
    p.add('satin', tube(root, fork, 0.017, 7, 0.013), BLACK)
    for (const d of [-0.17, 0.17]) p.add('satin', tube(fork, at(a + d, rim - 0.01), 0.011, 6, 0.008), BLACK)
  }
  p.add('satin', lathe([[0.03, -0.07], [0.058, -0.064], [0.064, -0.03], [0.064, 0.03], [0.058, 0.064], [0.03, 0.07]], 24), BLACK)
  p.add('metal', drum(0.017, front ? 0.16 : 0.22, 0, 0, 0, 12), STEEL)
  if (front) {
    // twin floating discs, drilled, on red carriers with their buttons
    for (const s of [-1, 1]) {
      const x = s * 0.072
      p.add('metal', drum(0.155, 0.005, x, 0, 0, 48).translate(0, 0, 0), STEEL)
      p.add('satin', drum(0.098, 0.0055, x, 0, 0, 36), 0x55585c)
      p.add('satin', drum(0.07, 0.008, x, 0, 0, 24), RED)
      for (let k = 0; k < 24; k++) {
        const a = (k / 24) * Math.PI * 2
        const r = k % 2 ? 0.128 : 0.14
        p.add('matte', drum(0.0045, 0.0062, x, Math.sin(a) * r, Math.cos(a) * r, 6), 0x1a1a1a, 0)
      }
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2
        p.add('metal', drum(0.006, 0.01, x, Math.sin(a) * 0.098, Math.cos(a) * 0.098, 8), STEEL, 0)
      }
    }
  } else {
    // the disc on the right (-x), a big alloy sprocket on the left
    p.add('metal', drum(0.11, 0.005, -0.075, 0, 0, 40), STEEL)
    p.add('satin', drum(0.068, 0.006, -0.075, 0, 0, 24), BLACK)
    p.add('satin', sprocket(0.118, 42, 0.007, 0.1, 0, 0), 0x6c6f74)
  }
  return p.group()
}

/** Everything that turns with the bars, about the steering head with -y down the fork to the axle. */
export function sportFrontEnd(forkLength) {
  const p = new Parts()
  // upside-down fork: titanium-coated outer tubes clamped in the yokes, dark inner tubes into the axle feet
  for (const s of [-1, 1]) {
    const x = s * 0.1
    p.add('metal', tube(v(x, 0.1, 0), v(x, -0.36, 0), 0.03, 18), TITANIUM)
    p.add('metal', tube(v(x, 0.1, 0), v(x, 0.112, 0), 0.024, 16), RED) // preload adjuster
    p.add('metal', tube(v(x, -0.36, 0), v(x, -forkLength + 0.05, 0), 0.023, 16), DLC)
    p.add('satin', roundedBox(0.05, 0.1, 0.06, 0.015, x, -forkLength + 0.02, 0.005), BLACK)
    // radial four-piston caliper behind each leg, over its disc
    p.add('satin', roundedBox(0.032, 0.11, 0.05, 0.012, s * 0.072, -forkLength + 0.1, -0.075, -0.6), RED)
    p.add('metal', drum(0.008, 0.04, s * 0.085, -forkLength + 0.13, -0.06, 8), STEEL)
  }
  // the yokes and the steering stem nut
  p.add('satin', roundedBox(0.27, 0.028, 0.085, 0.02, 0, 0.075, -0.01), ALLOY)
  p.add('satin', roundedBox(0.27, 0.04, 0.09, 0.02, 0, -0.1, -0.005), BLACK)
  p.add('metal', new THREE.CylinderGeometry(0.02, 0.02, 0.014, 16).translate(0, 0.095, -0.01), STEEL)
  // clip-ons under the top yoke, grips, bar ends, levers, the reservoir and switchgear
  for (const s of [-1, 1]) {
    const clamp = v(s * 0.1, 0.035, 0), grip0 = v(s * 0.24, 0.022, -0.035), grip1 = v(s * 0.34, 0.014, -0.062)
    p.add('satin', roundedBox(0.05, 0.045, 0.06, 0.012, s * 0.1, 0.035, 0), BLACK)
    p.add('satin', tube(clamp, grip0, 0.012, 10), BLACK)
    p.add('matte', tube(grip0, grip1, 0.018, 12), 0x1d1d1d)
    p.add('satin', tube(grip1, grip1.clone().add(v(s * 0.018, -0.002, -0.006)), 0.017, 12, 0.014), RED)
    p.add('matte', roundedBox(0.045, 0.04, 0.045, 0.012, s * 0.215, 0.028, -0.025), MATTE)
    p.add('satin', bent([v(s * 0.2, 0.03, 0.02), v(s * 0.28, 0.026, 0.035), v(s * 0.355, 0.016, -0.015)], 0.006, 12, 6), ALLOY)
  }
  p.add('satin', roundedBox(0.036, 0.035, 0.034, 0.008, -0.17, 0.075, -0.035), BLACK) // brake reservoir
  p.add('glass', roundedBox(0.03, 0.02, 0.026, 0.006, -0.17, 0.098, -0.035), 0x3a2a1a)
  // a short front mudguard, a red stripe over black
  p.add('clear', arcBand(0.335, 0.11, 0.006, -0.05, Math.PI * 0.56, 22).translate(0, -forkLength, 0), PAINT)
  p.add('clear', arcBand(0.342, 0.06, 0.004, 0.25, Math.PI * 0.5, 16).translate(0, -forkLength, 0), RED)
  return p.group()
}

/** The frame, engine, exhaust, swingarm and shock, bodywork, cockpit, seat, tail and plate. */
export function sportFrame() {
  const p = new Parts()
  const { head, pivot, rearAxle } = SPORT
  const fork = SPORT.frontAxle.clone().sub(head).normalize()

  // the twin-spar frame: the steering head, polished spars round the engine down to the pivot
  p.add('satin', tube(head.clone().addScaledVector(fork, -0.07), head.clone().addScaledVector(fork, 0.08), 0.034, 14), ALLOY)
  for (const s of [-1, 1]) {
    const pts = [v(s * 0.05, 0.84, 0.43), v(s * 0.13, 0.8, 0.31), v(s * 0.168, 0.765, 0.13), v(s * 0.168, 0.725, -0.03), v(s * 0.152, 0.6, -0.15), v(s * 0.142, pivot.y, pivot.z)]
    const curve = new THREE.CatmullRomCurve3(pts)
    const sections = []
    for (let i = 0; i <= 16; i++) {
      const t = i / 16
      sections.push([curve.getPoint(t), 0.046, 0.12 - 0.02 * Math.sin(t * Math.PI)])
    }
    p.add('satin', loft(sections, 16, 5), ALLOY, 0.7)
    p.add('metal', drum(0.03, 0.02, s * 0.152, pivot.y, pivot.z, 16), STEEL) // pivot bolt
    // the rear subframe under the tail
    p.add('satin', bent([v(s * 0.12, 0.74, -0.06), v(s * 0.1, 0.72, -0.35), v(s * 0.075, 0.78, -0.62)], 0.013, 16, 6), BLACK)
  }

  // the engine: a wide inline-four crankcase, the cylinder block leaning forward, the head and cam cover
  p.add('satin', roundedBox(0.38, 0.25, 0.42, 0.06, 0, 0.36, 0.03), 0x3b3d41)
  p.add('satin', roundedBox(0.34, 0.2, 0.15, 0.03, 0, 0.55, 0.2, -0.5), 0x34363a)
  p.add('satin', roundedBox(0.33, 0.07, 0.15, 0.03, 0, 0.66, 0.25, -0.5), 0x2a2c30)
  p.add('satin', drum(0.11, 0.035, -0.192, 0.37, -0.06, 32), 0x4a4d52) // clutch cover, right
  p.add('metal', drum(0.06, 0.006, -0.211, 0.37, -0.06, 24), STEEL)
  p.add('satin', drum(0.09, 0.03, 0.19, 0.38, 0.06, 28), 0x4a4d52) // alternator cover, left
  p.add('satin', roundedBox(0.03, 0.12, 0.15, 0.03, 0.18, 0.34, -0.12), BLACK) // front sprocket cover
  p.add('satin', roundedBox(0.2, 0.08, 0.1, 0.03, 0, 0.21, 0.12), 0x2a2c30) // sump

  // the exhaust: four headers tucked away under the fairing, a link pipe to a short hexagonal silencer on the right
  for (let k = 0; k < 4; k++) {
    const x = -0.12 + k * 0.08
    p.add('metal', bent([v(x, 0.6, 0.31), v(x * 0.9, 0.44, 0.37), v(x * 0.6, 0.2, 0.3), v(x * 0.25, 0.14, 0.12), v(-0.04, 0.15, -0.02)], 0.018, 20, 8), 0x8a7a66)
  }
  const link = [v(-0.04, 0.15, -0.02), v(-0.1, 0.17, -0.14), v(-0.16, 0.22, -0.22)]
  p.add('metal', bent(link, 0.028, 16, 10), 0x8f8a84)
  const m0 = v(-0.185, 0.235, -0.25), m1 = v(-0.215, 0.36, -0.56)
  p.add('satin', tube(m0, m1, 0.058, 6, 0.062), 0x5e6166)
  p.add('matte', tube(m1, m1.clone().add(v(-0.003, 0.012, -0.03)), 0.062, 6, 0.054), 0x151515) // carbon end cap
  p.add('metal', tube(m1.clone().add(v(-0.003, 0.012, -0.03)), m1.clone().add(v(-0.004, 0.016, -0.04)), 0.022, 12), STEEL)
  p.add('satin', tube(m0.clone().lerp(m1, 0.12), m0.clone().lerp(m1, 0.14), 0.064, 6), STEEL) // a clamp band

  // the swingarm: a straight arm on the left, a gull arm on the right over the silencer, a cross brace, stand spools
  for (const s of [-1, 1]) {
    const mid = s > 0 ? v(0.148, 0.39, -0.44) : v(-0.15, 0.43, -0.44)
    const curve = new THREE.CatmullRomCurve3([v(s * 0.142, pivot.y, pivot.z), mid, v(s * 0.146, rearAxle.y, rearAxle.z)])
    const sections = []
    for (let i = 0; i <= 12; i++) sections.push([curve.getPoint(i / 12), 0.042, 0.12 - 0.058 * (i / 12)])
    p.add('satin', loft(sections, 14, 4), ALLOY, 0.7)
    p.add('satin', roundedBox(0.02, 0.04, 0.06, 0.008, s * 0.17, rearAxle.y, rearAxle.z), BLACK) // chain adjuster
    p.add('metal', drum(0.012, 0.03, s * 0.175, 0.37, -0.5, 10), STEEL)
    p.add('satin', drum(0.016, 0.012, s * 0.195, 0.37, -0.5, 12), RED) // stand spools
  }
  p.add('satin', roundedBox(0.3, 0.06, 0.06, 0.02, 0, 0.42, -0.28), ALLOY)
  p.add('metal', drum(0.02, 0.36, 0, rearAxle.y, rearAxle.z, 12), STEEL)
  // the monoshock: from the brace up to the frame, a red spring
  const lo = v(0, 0.42, -0.29), hi = v(0, 0.72, -0.17)
  p.add('metal', tube(lo, hi, 0.014, 10), STEEL)
  p.add('clear', spring(lo.clone().lerp(hi, 0.15), lo.clone().lerp(hi, 0.75), 0.034, 0.007, 7), RED, 0)
  p.add('satin', tube(lo.clone().lerp(hi, 0.7), hi, 0.026, 12), 0x2c2e33)
  // the chain on the left, and its guard
  const chain = []
  const fr = v(0.115, 0.34, -0.12)
  for (let i = 0; i <= 12; i++) {
    const a = Math.PI / 2 - (i / 12) * Math.PI
    chain.push(v(0.115, fr.y + Math.sin(a) * 0.042, fr.z + Math.cos(a) * 0.042))
  }
  for (let i = 0; i <= 12; i++) {
    const a = -Math.PI / 2 - (i / 12) * Math.PI
    chain.push(v(0.115, rearAxle.y + Math.sin(a) * 0.118, rearAxle.z + Math.cos(a) * 0.118))
  }
  p.add('satin', new THREE.TubeGeometry(new THREE.CatmullRomCurve3(chain, true), seg(90, 12), 0.007, seg(4, 3), true), 0x3a3b3e, 0)
  p.add('matte', box(0.03, 0.01, 0.34, 0.118, 0.425, -0.42, -0.2), MATTE, 0)
  // the hugger over the rear tyre
  p.add('matte', arcBand(0.335, 0.16, 0.006, Math.PI * 0.55, Math.PI * 0.9, 18).translate(0, rearAxle.y, rearAxle.z), MATTE)

  // rear-sets: hanger plates, knurled pegs, the gear lever (left) and brake pedal (right), the side stand
  for (const s of [-1, 1]) {
    p.add('satin', roundedBox(0.012, 0.15, 0.13, 0.03, s * 0.168, 0.47, -0.22), ALLOY)
    p.add('satin', drum(0.013, 0.075, s * 0.205, 0.42, -0.25, 12), ALLOY)
    p.add('matte', drum(0.0135, 0.04, s * 0.215, 0.42, -0.25, 12), 0x202020)
    p.add('satin', tube(v(s * 0.18, 0.42, -0.25), v(s * 0.2, 0.39, -0.11), 0.007, 6), BLACK)
    p.add('satin', drum(0.01, 0.04, s * 0.215, 0.39, -0.11, 8), ALLOY)
  }
  p.add('satin', tube(v(0.16, 0.3, -0.12), v(0.25, 0.06, -0.2), 0.011, 6), BLACK)

  // the bodywork
  for (const [mat, g] of hull(COWL, COWL_LIVERY, { rings: 56 })) p.raw(mat, g)
  for (const [mat, g] of hull(SIDE, SIDE_LIVERY, { rings: 56 })) p.raw(mat, g)
  for (const [mat, g] of hull(BELLY, plain('clear', LOWER), { rings: 20, around: 32 })) p.raw(mat, g)
  for (const [mat, g] of hull(TANK, TANK_LIVERY, { rings: 44 })) p.raw(mat, g)
  for (const [mat, g] of hull(SEAT, plain('matte', 0x151515), { rings: 24, around: 36 })) p.raw(mat, g)
  for (const [mat, g] of hull(TAIL, TAIL_LIVERY, { rings: 60 })) p.raw(mat, g)
  p.add('metal', new THREE.CylinderGeometry(0.038, 0.038, 0.01, 20).translate(0, 1.112, 0.13), 0x6a6d72) // filler cap

  // the smoked screen, arched over the cowl from the nose back to the cockpit
  p.raw('screen', surface((u, vv) => {
    const z = 0.94 - 0.42 * vv
    const sec = sectionAtZ(COWL, z)
    const base = sectionPoint(sec, Math.PI / 2 - 0.62, new Vector3()) // a point on the cowl's upper side
    const crown = sec[2] + 0.012 + 0.11 * vv ** 1.1
    const x = (u * 2 - 1) * base.x * (1 + 0.08 * vv)
    const k = 1 - (u * 2 - 1) ** 2
    return new Vector3(x, base.y + (crown - base.y) * Math.sqrt(k), z)
  }, 16, 14, 0x1d2630, 0.001))
  // the cockpit: a TFT dash and the mirrors on the fairing, with their indicators
  p.add('matte', roundedBox(0.18, 0.1, 0.03, 0.012, 0, 1.0, 0.505, 0.75), MATTE)
  p.add('lamp', box(0.15, 0.072, 0.004, 0, 1.006, 0.492, 0.75), 0x3a5a78, 0)
  p.add('lamp', box(0.06, 0.012, 0.005, -0.03, 1.02, 0.49, 0.75), 0xff3a2a, 0)
  for (const s of [-1, 1]) {
    p.add('satin', bent([v(s * 0.17, 0.975, 0.64), v(s * 0.22, 1.01, 0.63), v(s * 0.265, 1.026, 0.608)], 0.007, 8, 6), BLACK)
    p.add('clear', ball(1, s * 0.29, 1.03, 0.6, 0.058, 0.03, 0.036, 16, 10), BLACK)
    p.add('glass', new THREE.CircleGeometry(1, 16).scale(0.053, 0.026, 1).rotateY(Math.PI).translate(s * 0.29, 1.03, 0.566), 0xa8b8c4, 0)
    p.add('lamp', box(0.042, 0.007, 0.01, s * 0.3, 1.03, 0.634), AMBER, 0)
  }
  // the plate holder hanging from the tail: a black arm, the Mercosul plate, its indicators
  p.add('satin', bent([v(0, 0.85, -0.84), v(0, 0.8, -0.92), v(0, 0.74, -0.965)], 0.012, 10, 6), BLACK)
  p.add('matte', roundedBox(0.16, 0.05, 0.05, 0.012, 0, 0.83, -0.88), MATTE)
  p.add('matte', box(0.2, 0.15, 0.006, 0, 0.66, -0.985, 0.25), 0xf5f5f2, 0)
  p.add('matte', box(0.2, 0.03, 0.007, 0, 0.723, -1.002, 0.25), 0x1c3f94, 0)
  for (const s of [-1, 1]) {
    p.add('satin', tube(v(s * 0.05, 0.82, -0.9), v(s * 0.12, 0.83, -0.91), 0.006, 6), BLACK)
    p.add('lamp', ball(0.016, s * 0.13, 0.83, -0.912, 1.6, 0.7, 0.7, 10, 8), AMBER)
  }
  return p.group()
}

/** The courier's thermal backpack, for the bike with no box: in the rider's body frame (upright). */
export function backpack(color, trim, reflective) {
  const p = new Parts()
  p.add('paint', roundedBox(0.36, 0.38, 0.24, 0.045, 0, 1.22, -0.41), color)
  p.add('paint', roundedBox(0.37, 0.028, 0.25, 0.012, 0, 1.385, -0.41), trim)
  p.add('matte', box(0.365, 0.032, 0.004, 0, 1.16, -0.532), reflective, 0)
  for (const s of [-1, 1]) {
    // the straps, up from the bottom of the bag over each shoulder
    p.add('matte', bent([v(s * 0.12, 1.06, -0.3), v(s * 0.14, 1.2, -0.27), v(s * 0.15, 1.36, -0.24), v(s * 0.12, 1.46, -0.15), v(s * 0.1, 1.4, -0.02)], 0.016, 16, 6).scale(1, 1, 1), 0x161616)
  }
  return p.group()
}
