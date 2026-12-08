// Forte de Copacabana as plain data (tested in fort.test.js): the walled point at the west end of Copacabana beach,
// its ground shaped in terrain.js (FORT: the outline, the level grounds, the square outside the gate). Laid out in the
// point's own frame: u metres along the axis from the gate toward the tip, v metres across it (+v the west side,
// toward Arpoador and the Praia do Diabo; -v the east, Copacabana's side). Through the gate in the north wall a road
// lined with palms runs down the point to the fortress; the army museum (a two-storey colonial building) stands on
// the west lawn, the café with its terrace over Copacabana on the east, old cannons on the lawns facing the sea,
// benches along the parapets; at the tip the fortress itself, an octagon of concrete with steps up its landward
// face to the roof, where the steel domes of its gun turrets stand, the big twin gun pointing out to sea, and
// binoculars at the parapet. Rocks round the foot of its sea walls. fortMeshes.js draws it; its solids, benches,
// café tables, lamps and palms join the city's in City.jsx.
import { FORT, fortDist, heightAt, mulberry32 } from '../terrain.js'

/** The fortress: an octagon `R` to its corners, `H` high (the steps up are 0.28 m each), at (u, v) on the axis. */
export const FORTRESS = { u: 86, v: -1, R: 16, H: 7, step: 0.28, run: 0.42 }
/** The parapet round the point, the north wall either side of the gate, the gate's opening. */
export const WALLS = { parapet: 1.0, north: 3.0, gate: 3.2 }

export function planFort() {
  const Y = FORT.y, G = FORT.gate, T = FORT.tip
  const L = Math.hypot(T.x - G.x, T.z - G.z)
  const f = { x: (T.x - G.x) / L, z: (T.z - G.z) / L }, lat = { x: -f.z, z: f.x }
  const RX = Math.atan2(-f.z, f.x) // turns a box's local +x along the axis, +z across it (+v)
  const at = (u, v, y = Y) => ({ x: G.x + f.x * u + lat.x * v, y, z: G.z + f.z * u + lat.z * v })
  const solids = [], rnd = mulberry32(1914)
  const solid = (u, v, su, sv, top, kind = 'prop', ry = RX) => {
    const p = at(u, v)
    solids.push({ x: p.x, z: p.z, sx: su, sz: sv, ry, top, kind })
  }

  // ---- the walls: the parapet round the point, the north wall with the gate --------------------------------
  const o = FORT.outline
  const edges = o.map((a, i) => {
    const b = o[(i + 1) % o.length]
    const mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2
    // over the sea (rocks at the foot, a tall sea wall) or over the beach
    return { a: { x: a[0], z: a[1] }, b: { x: b[0], z: b[1] }, sea: heightAt(mx, mz, true) < 0.4 }
  })
  const walls = []
  const wall = (a, b, top, kind) => {
    const len = Math.hypot(b.x - a.x, b.z - a.z)
    if (len < 0.2) return
    walls.push({ a, b, top, kind })
    solids.push({ x: (a.x + b.x) / 2, z: (a.z + b.z) / 2, sx: len, sz: 0.6, ry: Math.atan2(-(b.z - a.z), b.x - a.x), top, kind: 'wall' })
  }
  // the north wall, edge 0, open at the gate where the axis crosses it
  const n0 = edges[0], ex = n0.b.x - n0.a.x, ez = n0.b.z - n0.a.z, elen = Math.hypot(ex, ez)
  const gt = ((G.x - n0.a.x) * ex + (G.z - n0.a.z) * ez) / (elen * elen)
  const gw = WALLS.gate / elen
  const gateAt = (t) => ({ x: n0.a.x + ex * t, z: n0.a.z + ez * t })
  wall(n0.a, gateAt(gt - gw), Y + WALLS.north, 'north')
  wall(gateAt(gt + gw), n0.b, Y + WALLS.north, 'north')
  const gate = { ...gateAt(gt), y: Y, ry: Math.atan2(-ez, ex), w: WALLS.gate * 2, dir: { x: ex / elen, z: ez / elen } }
  // the portal's pillars, a guard's booth inside it
  for (const s of [-1, 1]) {
    const p = gateAt(gt + s * (gw + 0.75 / elen))
    solids.push({ x: p.x, z: p.z, sx: 1.5, sz: 1.5, ry: gate.ry, top: Y + 5.2, kind: 'wall' })
  }
  for (let i = 1; i < edges.length; i++) wall(edges[i].a, edges[i].b, Y + WALLS.parapet, 'parapet')
  const booth = { ...at(5, -6.5), ry: RX, w: 2.2, d: 2.2, h: 2.7 }
  solid(5, -6.5, 2.2, 2.2, Y + 2.7, 'wall')
  const flag = { ...at(9, -10), h: 13 }
  solid(9, -10, 0.5, 0.5, Y + 13)

  // ---- the road down the point, the paths --------------------------------------------------------------------
  const F = FORTRESS
  const face = F.u - F.R * Math.cos(Math.PI / 8) // the fortress's landward face
  const paths = [
    { u0: -1, u1: face, v0: -3, v1: 3, kind: 'road' },
    { u0: 26, u1: 30, v0: 3, v1: 12, kind: 'path' }, // to the museum's portico
    { u0: 43, u1: 47, v0: -6, v1: -3, kind: 'path' }, // to the café
  ]

  // ---- the museum: two storeys, colonial, its portico on the road -----------------------------------------
  const museum = { ...at(28, 18), u: 28, v: 18, L: 28, W: 12, H: 8.6, ry: RX, roof: 3.2 }
  solid(28, 18, museum.L, museum.W, Y + museum.H + museum.roof, 'wall')
  const portico = { ...at(28, 11.2), ry: RX, w: 8, d: 1.6, h: 6.2 }
  solid(28, 11.2, 8, 1.6, Y + 6.2, 'wall')

  // ---- the café: a glass pavilion, its terrace over Copacabana --------------------------------------------
  const cafe = { ...at(46, -9), u: 46, v: -9, L: 12, W: 6, H: 3.6, ry: RX }
  solid(46, -9, cafe.L, cafe.W, Y + cafe.H + 0.3, 'wall')
  const tables = [], chairs = [], parasols = []
  for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) {
    const u = 40 + i * 4, v = -14.2 - j * 3.2
    const p = at(u, v)
    tables.push({ x: p.x, y: Y, z: p.z, sx: 1, sy: 1, sz: 1, ry: RX + (rnd() - 0.5) * 0.3, c: 0xf4f1ea })
    parasols.push({ ...p })
    for (const s of [-1, 1]) {
      const q = at(u + s * 0.72, v)
      chairs.push({ x: q.x, y: Y, z: q.z, sx: 1, sy: 1, sz: 1, ry: Math.atan2(p.x - q.x, p.z - q.z) + (rnd() - 0.5) * 0.3, c: 0xf4f1ea })
    }
  }

  // ---- cannons on the lawns, facing the sea either side; benches along the parapets ----------------------
  const cannons = []
  for (const u of [50, 57, 64]) cannons.push({ ...at(u, 20), ry: Math.atan2(lat.x, lat.z) }) // toward the Praia do Diabo
  for (const u of [58, 65]) cannons.push({ ...at(u, -17.5), ry: Math.atan2(-lat.x, -lat.z) }) // toward Copacabana
  for (const c of cannons) solids.push({ x: c.x, z: c.z, sx: 1.4, sz: 1.4, ry: 0, top: Y + 1.3, kind: 'prop' })
  const benches = []
  for (const [u, v, s] of [[14, 25.5, 1], [20, 26, 1], [46, 23.5, 1], [16, -17.5, -1], [24, -17.5, -1], [32, -17.5, -1]]) {
    // facing out over the parapet
    const p = at(u, v)
    benches.push({ x: p.x, y: Y, z: p.z, ry: Math.atan2(lat.x * s, lat.z * s), sx: 1, sy: 1, sz: 1, c: 0x7a5232 })
  }

  // ---- palms down the road, lamps between them ------------------------------------------------------------
  const palms = [], lamps = []
  const stairFoot = face - Math.round(FORTRESS.H / FORTRESS.step) * FORTRESS.run - 2 // clear of the fortress's steps
  for (let u = 8; u <= stairFoot; u += 8) for (const v of [-5.5, 5.5]) {
    const p = at(u + (rnd() - 0.5) * 0.6, v)
    palms.push({ x: p.x, y: Y, z: p.z, ry: rnd() * Math.PI * 2, s: 0.85 + rnd() * 0.3, species: 'palm' })
    solids.push({ x: p.x, z: p.z, sx: 0.6, sz: 0.6, ry: 0, top: Y + 3, kind: 'tree' })
  }
  for (let u = 12; u <= stairFoot; u += 16) for (const v of [-4.2, 4.2]) {
    const p = at(u, v)
    lamps.push({ x: p.x, y: Y, z: p.z, ry: 0, sx: 1, sy: 1, sz: 1, c: 0x23352a })
    solids.push({ x: p.x, z: p.z, sx: 0.4, sz: 0.4, ry: 0, top: Y + 3.5, kind: 'prop' })
  }

  // ---- the fortress -------------------------------------------------------------------------------------------
  const C = at(F.u, F.v), top = Y + F.H
  const corners = []
  for (let k = 0; k < 8; k++) {
    const a = Math.PI / 8 + (k * Math.PI) / 4
    corners.push(at(F.u + F.R * Math.cos(a), F.v + F.R * Math.sin(a), top))
  }
  // its body, walked on along the top: an octagon is exactly four strips, flat to flat by an edge wide, at 0°, 45°, 90°, 135°
  const across = 2 * F.R * Math.cos(Math.PI / 8), edge = 2 * F.R * Math.sin(Math.PI / 8)
  for (let k = 0; k < 4; k++) solids.push({ x: C.x, z: C.z, sx: across, sz: edge, ry: RX + (k * Math.PI) / 4, top, kind: 'floor' })
  // steps up its landward face, beside the door
  const steps = []
  const n = Math.round(F.H / F.step)
  const stairV = F.v - 4.5, stairW = 3
  for (let k = 1; k <= n; k++) {
    const u = face - (n - k + 0.5) * F.run
    const p = at(u, stairV)
    steps.push({ ...p, y: Y + k * F.step, w: stairW, ry: RX })
    solids.push({ x: p.x, z: p.z, sx: F.run, sz: stairW, ry: RX, top: Y + k * F.step, kind: 'floor' })
  }
  // a wall along the steps' open side
  const s0 = at(face - n * F.run, stairV - stairW / 2 - 0.2), s1 = at(face, stairV - stairW / 2 - 0.2)
  solids.push({ x: (s0.x + s1.x) / 2, z: (s0.z + s1.z) / 2, sx: n * F.run, sz: 0.3, ry: RX, top: Y + F.H + 1, kind: 'wall' })
  const door = { ...at(face - 0.02, F.v + 3), ry: RX, w: 3.2, h: 3.6 }
  // the parapet round the roof, open where the steps arrive
  const roofRails = []
  for (let k = 0; k < 8; k++) {
    const a = corners[k], b = corners[(k + 1) % 8]
    const inset = (p) => ({ x: p.x + (C.x - p.x) * 0.03, y: top, z: p.z + (C.z - p.z) * 0.03 })
    const A = inset(a), B = inset(b)
    // the landward edge (between corners 3 and 4): broken by the steps
    if (k === 3) {
      const gapA = at(face + 0.4, stairV + stairW / 2 + 0.1, top), gapB = at(face + 0.4, stairV - stairW / 2 - 0.1, top)
      // corners run anticlockwise in (u, v): corner 3 is at +v, corner 4 at -v
      roofRails.push({ a: A, b: gapA }, { a: gapB, b: B })
    } else roofRails.push({ a: A, b: B })
  }
  for (const { a, b } of roofRails) {
    const len = Math.hypot(b.x - a.x, b.z - a.z)
    solids.push({ x: (a.x + b.x) / 2, z: (a.z + b.z) / 2, sx: len, sz: 0.5, ry: Math.atan2(-(b.z - a.z), b.x - a.x), top: top + 1.0, kind: 'wall' })
  }
  // the turrets: the big twin 305 in the middle, two 190s landward of it, an observation cupola
  const turrets = [
    { ...at(F.u + 3, F.v, top), r: 5.2, guns: 2, len: 13, bore: 0.36 },
    { ...at(F.u - 6, F.v + 8, top), r: 3.2, guns: 1, len: 8, bore: 0.24 },
    { ...at(F.u - 6, F.v - 8.5, top), r: 3.2, guns: 1, len: 8, bore: 0.24 },
    { ...at(F.u + 4, F.v + 10.5, top), r: 1.4, guns: 0 },
  ]
  for (const t of turrets) {
    t.ry = Math.atan2(f.x, f.z) // all trained on the sea, down the axis
    solids.push({ x: t.x, z: t.z, sx: t.r * 1.7, sz: t.r * 1.7, ry: RX, top: top + t.r * 0.5 + 0.4, kind: 'wall' })
  }
  // binoculars at the roof's seaward parapet
  const viewers = [-0.7, 0, 0.7].map((a) => {
    const p = at(F.u + (F.R - 2.4) * Math.cos(a), F.v + (F.R - 2.4) * Math.sin(a), top)
    return { ...p, ry: Math.atan2(f.x * Math.cos(a) + lat.x * Math.sin(a), f.z * Math.cos(a) + lat.z * Math.sin(a)) }
  })
  for (const v of viewers) solids.push({ x: v.x, z: v.z, sx: 0.4, sz: 0.4, ry: 0, top: v.y + 1.3, kind: 'prop' })
  // a paved apron round its foot
  const apron = []
  for (let k = 0; k < 8; k++) {
    const a = Math.PI / 8 + (k * Math.PI) / 4
    apron.push(at(F.u + (F.R + 4) * Math.cos(a), F.v + (F.R + 4) * Math.sin(a)))
  }

  // ---- rocks round the foot of the sea walls ------------------------------------------------------------------
  const rocks = []
  for (const e of edges) {
    if (!e.sea) continue
    const len = Math.hypot(e.b.x - e.a.x, e.b.z - e.a.z)
    const nx = (e.b.z - e.a.z) / len, nz = -(e.b.x - e.a.x) / len // outward, for an anticlockwise-on-screen outline...
    const out = fortDist(((e.a.x + e.b.x) / 2) + nx, ((e.a.z + e.b.z) / 2) + nz) > 0 ? 1 : -1 // ...whichever way it runs
    for (let s = 0; s < len; s += 2.6) {
      const t = (s + rnd() * 1.5) / len
      const d = 1 + rnd() * 3.5
      rocks.push({ x: e.a.x + (e.b.x - e.a.x) * t + nx * out * d, z: e.a.z + (e.b.z - e.a.z) * t + nz * out * d, y: -1.2 + rnd() * 1.6, s: 1.2 + rnd() * 2.4, ry: rnd() * 6.28, rx: rnd() * 0.6 })
    }
  }

  return {
    Y, G, T, f, lat, RX, at, outline: o, edges, walls, gate, booth, flag, paths, museum, portico, cafe, tables, chairs, parasols,
    cannons, benches, palms, lamps, fortress: { ...F, C, top, corners, face, steps, door, roofRails, apron, stairV, stairW }, turrets,
    viewers, rocks, solids, plaza: FORT.plaza,
  }
}

let plan = null
/** The fort, planned once. */
export function fort() {
  if (!plan) plan = planFort()
  return plan
}
