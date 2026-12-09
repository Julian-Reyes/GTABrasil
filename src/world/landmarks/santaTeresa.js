// Santa Teresa (tested in santaTeresa.test.js, own stream 1896): the old neighbourhood along the ridge from
// Corcovado's shoulder down to Lapa, its winding cobbled streets lined with colonial houses in gardens.
//
// The streets are in the favelas' road format (favelaPlan.js), so they share their ground patches, collision,
// drawing, potholes and maps (favelaWorld.js plans them after the favelas, before the edge roads, which keep off
// the hill):
//  - Rua Almirante Alexandrino: from the Largo do Curvelo, where the tram stops, winding west up the ridge to the
//    Largo dos Guimarães, the neighbourhood's heart, and on toward the top;
//  - a branch down the north side to the Largo das Neves;
//  - streets up from the city on both sides (the grid's ends facing the hill), each joining the ones above;
//  - side lanes off them along the slope, ending in turning pads.
// Then, once the ground is built (its `clearance()` is the distance to any road's edge), the houses along them:
// rows of sobrados by the largos, casarões set back behind garden walls along the main street, smaller houses down
// the lanes, each turned to its street, on a foundation where the hill falls away; trees in the gardens, colonial
// lamps, and bars with their tables out on the Largo dos Guimarães. santaTeresaMeshes.js draws them.
import { SANTA_TERESA, LARGO_CURVELO, curveloY, mulberry32 } from '../terrain.js'
import { terrainAt } from '../terrainGrid.js'
import { Field, makeMask, searchPath, relax as relaxPath, resample, smoothPath, lengths } from '../favelas/roadDesign.js'
import { Network } from '../favelas/favelaPlan.js'
import { edgeEntries } from '../favelas/edgeRoads.js'
import { nearLandmark } from './landmarks.js'
import { POSE } from '../../people/peoplePlan.js'

export const ST_AREA = 'Santa Teresa'
/** The search's box over the hill, and its cell. */
const BOX = { x0: 1440, x1: 2440, z0: -2110, z1: -1550 }
const CELL = 5
// the lattice's zigzags eased, but not so much the hairpins are averaged away (the street would lose the length it climbs by)
const RELAX = 6
const LAUNCH = 12 // a street up from the city starts its search this far out from the kerb
/** The largos: Guimarães on the crest, Neves down the north side (the tram's Curvelo is LARGO_CURVELO). */
export const GUIMARAES = { x: 2000, z: -1812, r: 11 }
export const NEVES = { x: 1858, z: -1912, r: 9 }
const WEST_END = { x: 1705, z: -1795 }
// the streets up from the city, named by the side of the hill they climb (north: from the centre and Lapa; south: Glória)
const CLIMBS = { north: ['Ladeira de Santa Teresa', 'Rua Francisco Muratori', 'Ladeira do Castro'], south: ['Rua Cândido Mendes', 'Rua Joaquim Murtinho', 'Rua Hermenegildo de Barros'] }
const LANES = ['Rua Áurea', 'Rua Dias de Barros', 'Rua Monte Alegre', 'Rua Felício dos Santos', 'Rua Oriente', 'Rua Murtinho Nobre', 'Rua Gomes Lopes', 'Rua Santa Cristina']

/**
 * A path relaxed only a little (the lattice's zigzags eased, the hairpins kept, or the street would lose the length it
 * climbs by), then its bends eased wherever they are tighter than `MIN_R`, a few points at a time, so the hairpins
 * stay hairpins a bike can turn round.
 */
const MIN_R = 4.8
export function relax(path, end, hold) {
  let p = resample(smoothPath(relaxPath(path, end, hold), 3), 2)
  for (let pass = 0; pass < 30; pass++) {
    const cum = lengths(p)
    let worst = Infinity, wi = -1
    for (let i = 2, a = 0, b = 0; i < p.length - 2; i++) {
      while (cum[i] - cum[a] > 4) a++
      while (b < p.length - 1 && cum[b] - cum[i] < 4) b++
      const ux = p[i].x - p[a].x, uz = p[i].z - p[a].z, vx = p[b].x - p[i].x, vz = p[b].z - p[i].z
      const turn = Math.abs(Math.atan2(ux * vz - uz * vx, ux * vx + uz * vz))
      const r = turn > 1e-3 ? (cum[b] - cum[a]) / turn : Infinity
      if (r < worst && cum[i] > hold && cum.at(-1) - cum[i] > end) { worst = r; wi = i }
    }
    if (worst >= MIN_R) break
    const q = p.map((v) => ({ ...v }))
    for (let i = Math.max(1, wi - 5); i <= Math.min(p.length - 2, wi + 5); i++) q[i] = { x: (p[i - 1].x + p[i].x + p[i + 1].x) / 3, z: (p[i - 1].z + p[i].z + p[i + 1].z) / 3 }
    p = q
  }
  return p
}

/** Distance from the ridge's line (east of Corcovado's shoulder) and the ridge's height there. */
function ridge(x, z) {
  let best = Infinity, h = 0
  for (let k = 1; k < SANTA_TERESA.length - 1; k++) {
    const [ax, az, ah] = SANTA_TERESA[k], [bx, bz, bh] = SANTA_TERESA[k + 1]
    const ex = bx - ax, ez = bz - az
    const t = Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez)))
    const d = Math.hypot(x - ax - ex * t, z - az - ez * t)
    if (d < best) { best = d; h = ah + (bh - ah) * t }
  }
  return { d: best, h }
}
/** Whether (x, z) is Santa Teresa's hillside: near the ridge, east of where it climbs into the forest. */
export function stArea(x, z, pad = 0) {
  return x > 1470 - pad && x < 2430 + pad && ridge(x, z).d < 240 + pad
}

/**
 * The streets: { roads, pads, arms }, the roads' ids following on from `existing` (the favelas' roads). `built` and
 * `streets` are the city's (one entry per block; planStreets()), `why` blockSites()'s, `city` favelaPlan's cityMask().
 */
export function planSantaTeresaRoads({ built, why, streets, city, existing = [] }) {
  const field = new Field(BOX, CELL, terrainAt)
  const net = new Network(field)
  net.roads = [...existing]
  for (const r of existing) field.mark(r.pts, r.half, r.id)
  const L = LARGO_CURVELO, ly = curveloY()
  const inLargo = (x, z, pad = 0) => Math.hypot(x - L.x, z - L.z) < L.r + pad
  // (the largo itself is kept clear: the main street leaves its edge, the others join the main street)
  const mask = makeMask(field, (x, z) => {
    if (inLargo(x, z, 3)) return false
    if (city(x, z, 4.5) || nearLandmark(x, z, 5)) return false
    return stArea(x, z)
  })
  const free = (p) => { const a = field.at(p.x, p.z); return a >= 0 && mask[a] === 1 }
  const ours = (c) => field.near[c] < 0.5 && field.id[c] >= existing.length
  const roads = () => net.roads.slice(existing.length)
  const arms = new Set()
  const stats = {}
  const no = (why) => { stats[why] = (stats[why] || 0) + 1; return null }
  const add = (kind, name, path, opts) => net.add(kind, name, path, { area: ST_AREA, maxCut: 7, ...opts }) ?? no(net.failed || 'add')
  const goalAt = (P, r) => (c) => {
    const i = c % field.cols, x = field.x(i), z = field.z((c - i) / field.cols)
    return Math.hypot(x - P.x, z - P.z) < r
  }

  // the main streets' search: turns may climb only twice the grade, so the street winds round the slope in long
  // curves instead of zigzagging straight up the crest
  const WIND = { maxGrade: 0.12, mask, turnCost: 1.2, turnGrade: 2, maxNodes: 4000000 }
  // ---- Rua Almirante Alexandrino: out of the Largo do Curvelo, winding west up the ridge to Guimarães ----
  // the Largo do Curvelo itself, where the tram stops: cobbled at its level
  net.pads.push({ x: L.x, y: ly, z: L.z, r: L.r - 1, kind: 'bairro', largo: 'Largo do Curvelo' })
  // (leaving from the largo's north-west edge, straight out, so it doesn't climb along the largo's side)
  const out = { x: -0.55, z: -0.835 }
  const start = { x: L.x + out.x * (L.r - 1.5), z: L.z + out.z * (L.r - 1.5) }
  const path1 = searchPath(field, { x: start.x + out.x * 6, z: start.z + out.z * 6 }, GUIMARAES, { ...WIND, startDir: out, dirSlack: 0.5, goal: goalAt(GUIMARAES, 6) })
  if (!path1) return { roads: [], pads: [], arms, stats: { ...stats, main: 'none' } }
  const main = add('bairro', 'Rua Almirante Alexandrino', relax([start, ...path1, GUIMARAES], 6, 8), { from: { y: ly, level: 3 } }) // (its height, not a kerb's: the coarse terrain mesh there isn't the largo)
  if (!main) return { roads: [], pads: [], arms, stats: { ...stats, main: net.failed } }
  const gy = main.pts.at(-1).y
  net.pads.push({ x: GUIMARAES.x, y: gy, z: GUIMARAES.z, r: GUIMARAES.r, kind: 'bairro', largo: 'Largo dos Guimarães' })
  // and on west from Guimarães toward the top
  const last = { road: main, i: main.pts.length - 1, p: main.pts.at(-1) }
  // (tried a few ways: the search a little gentler, or ending a little lower, until one can be ridden)
  let upper = null
  for (const [grade, rise] of [[0.12, 22], [0.11, 22], [0.12, 16], [0.11, 14], [0.1, 12]]) {
    const high = (c) => { const i = c % field.cols; return mask[c] === 1 && field.x(i) < WEST_END.x + 90 && field.h[c] > gy + rise && field.near[c] > 20 }
    field.best = null
    const path2 = searchPath(field, GUIMARAES, WEST_END, { ...WIND, maxGrade: grade, startDir: { x: -1, z: 0.2 }, dirSlack: 1.4, clear: 14, free: 16, goal: high })
    upper = path2 && add('bairro', 'Rua Almirante Alexandrino', relax([GUIMARAES, ...path2], 0, 8), { from: last })
    if (upper) break
  }
  if (upper) { const e = upper.pts.at(-1); net.pad(e.x, e.y, e.z, 8); net.pads.at(-1).kind = 'bairro' }
  // down the north side to the Largo das Neves
  field.best = null
  const path3 = searchPath(field, GUIMARAES, NEVES, { ...WIND, startDir: { x: -0.6, z: -0.8 }, dirSlack: 1.6, clear: 14, free: 16, goal: goalAt(NEVES, 5) })
  const neves = path3 && add('bairro', 'Rua Progresso', relax([GUIMARAES, ...path3, NEVES], 4, 8), { from: last })
  if (neves) net.pads.push({ x: NEVES.x, y: neves.pts.at(-1).y, z: NEVES.z, r: NEVES.r, kind: 'bairro', largo: 'Largo das Neves' })

  // ---- streets up from the city: the grid's ends facing the hill, a few each side, spread out ----
  const entries = edgeEntries(built, why, streets)
    .map((e) => ({ ...e, launch: { x: e.x + e.dir.x * LAUNCH, z: e.z + e.dir.z * LAUNCH } }))
    .filter((e) => {
      const r = ridge(e.x, e.z)
      return e.x > 1520 && e.x < 2400 && r.d > 60 && r.d < 340 && free(e.launch)
    })
  // the first metres lie on the terrain mesh, which the street can't dip under: gentler than its grade
  const gentle = (e) => {
    for (let d = 4; d <= 16; d += 4) if (Math.abs(terrainAt(e.x + e.dir.x * d, e.z + e.dir.z * d) - e.y) > 0.125 * d) return false
    return true
  }
  // each tried in turn, west to east, kept unless one already climbs from within 150 m of it
  const done = []
  let climbs = 0
  for (const e of entries.filter(gentle).sort((a, b) => a.x - b.x)) {
    if (done.some((c) => Math.hypot(c.x - e.x, c.z - e.z) < 150)) continue
    field.best = null
    // up to one of Santa Teresa's streets, or to the Largo do Curvelo's edge
    const ring = (c) => { const i = c % field.cols, d = Math.hypot(field.x(i) - L.x, field.z((c - i) / field.cols) - L.z); return d > L.r + 3 && d < L.r + 7 }
    const path = searchPath(field, e.launch, e.launch, { ...WIND, turnGrade: 3, startDir: e.dir, dirSlack: 1.05, clear: 18, free: 14, maxNodes: 1500000, goal: (c) => ours(c) || ring(c), near: { ...e.launch, r: 420 } })
    if (!path) { no('noClimb'); continue }
    const end = path.at(-1), toLargo = !inLargo(end.x, end.z, 8) ? null : (() => {
      const d = Math.hypot(end.x - L.x, end.z - L.z)
      return { x: L.x + ((end.x - L.x) / d) * (L.r - 1.5), z: L.z + ((end.z - L.z) / d) * (L.r - 1.5) }
    })()
    const to = toLargo ? { y: ly, level: 3 } : net.meet(path)
    if (!to) { no('noMeet'); continue }
    const side = e.z < SANTA_TERESA[3][1] ? 'north' : 'south', names = CLIMBS[side]
    if (!names.length) continue
    const road = add('bairro', names[0], relax([{ x: e.x, z: e.z }, ...path, toLargo ?? { x: to.p.x, z: to.p.z }], toLargo ? 8 : 0, LAUNCH), { from: { p: { x: e.x, z: e.z, y: e.y }, level: 3 }, to, pinEnds: true })
    if (!road) continue
    names.shift()
    arms.add(e.arm)
    done.push(e)
    climbs++
  }

  // ---- side lanes off them along the slope, ending in turning pads ----
  let lanes = 0
  const hosts = roads().filter((r) => r.kind === 'bairro')
  for (const host of hosts) {
    for (let i = 20; i < host.pts.length - 20 && lanes < LANES.length; i += 34) {
      const p = host.pts[i]
      if (Math.hypot(p.x - GUIMARAES.x, p.z - GUIMARAES.z) < 30 || inLargo(p.x, p.z, 20)) continue
      const a = host.pts[i - 2], b = host.pts[i + 2], tl = Math.hypot(b.x - a.x, b.z - a.z)
      // out to the side the hill falls away on, so the lane runs along the slope below the street
      const nx = -(b.z - a.z) / tl, nz = (b.x - a.x) / tl
      const side = terrainAt(p.x + nx * 12, p.z + nz * 12) < terrainAt(p.x - nx * 12, p.z - nz * 12) ? 1 : -1
      const out = { x: p.x + nx * side * (host.half + 3), z: p.z + nz * side * (host.half + 3) }
      if (!free(out)) continue
      const goal = (c) => {
        if (!mask[c] || field.near[c] < 22) return false
        const ci = c % field.cols, x = field.x(ci), z = field.z((c - ci) / field.cols), d = Math.hypot(x - p.x, z - p.z)
        return d > 70 && d < 130 && Math.abs(field.h[c] - p.y) < 9
      }
      const path = searchPath(field, out, out, { maxGrade: 0.16, mask, startDir: { x: nx * side, z: nz * side }, dirSlack: 1.3, clear: 16, free: 10, turnCost: 0.8, turnGrade: 3, maxNodes: 60000, goal, near: { ...p, r: 160 } })
      if (!path) continue
      const lane = add('ladeira', LANES[lanes], relax([{ x: p.x, z: p.z }, ...path], 0, 4), { from: { road: host, i, p } })
      if (!lane) continue
      const e = lane.pts.at(-1)
      net.pad(e.x, e.y, e.z, 5)
      net.pads.at(-1).kind = 'ladeira'
      lanes++
    }
  }
  return { roads: roads(), pads: net.pads, arms, stats: { ...stats, entries: entries.length, gentle: entries.filter(gentle).length, climbs, lanes } }
}

// ---- the houses ----------------------------------------------------------------------------------------------------

/** House paint: Santa Teresa's ochres, terracottas, pinks, blues and greens, and whites. */
export const PAINTS = ['#d9a441', '#c96f4a', '#e3a3a0', '#8fb8d0', '#a8cfb0', '#efd88a', '#efe9dc', '#b9a6c9', '#4f7fa6', '#6f9e72', '#e8c39a', '#d98b6a', '#f0e2c4']
const SHUTTERS = ['#2f5d3a', '#3d5f80', '#7a3b2a', '#4a4a48', '#8a6a3a', '#efe9dc']
const STOREY = 3.6 // sobrado()'s storey
const SPECIES = ['sibipiruna', 'flamboyant', 'amendoeira', 'ipe', 'sibipiruna', 'flamboyant']

/**
 * The houses, walls, trees, lamps and the Largo dos Guimarães' bars, along Santa Teresa's roads (`roads`, `pads`:
 * planSantaTeresaRoads()'s), once `ground` (favelaGround.js) is built. `city(x, z, m)` keeps them off the grid.
 */
export function planSantaTeresa(roads, pads, ground, city) {
  const rnd = mulberry32(1897)
  const houses = [], walls = [], trees = [], lamps = [], solids = [], crowd = [], tables = [], chairs = [], foundations = []
  const placed = [] // footprints, for the overlap test
  const largos = pads.filter((p) => p.largo)
  const nearLargo = (x, z, r) => largos.some((l) => Math.hypot(x - l.x, z - l.z) < l.r + r)
  const groundAt = (x, z) => { const g = ground.patchAt(x, z); return g === g ? g : terrainAt(x, z) }
  const clearOfRoads = (x, z, m) => ground.clearance(x, z) > m && !pads.some((p) => Math.hypot(x - p.x, z - p.z) < p.r + m)
  // a turned rectangle's sample points: corners, edge middles, centre
  const samples = (f) => {
    const c = Math.cos(f.ry), s = Math.sin(f.ry), out = []
    for (const u of [-1, 0, 1]) for (const v of [-1, 0, 1]) {
      const lx = u * f.hx, lz = v * f.hz
      out.push([f.x + c * lx + s * lz, f.z - s * lx + c * lz])
    }
    return out
  }
  const fits = (f, margin) => {
    for (const [x, z] of samples(f)) {
      if (!clearOfRoads(x, z, margin) || city(x, z, 2) || nearLandmark(x, z, 3) || !stArea(x, z, 40)) return false
    }
    const r = Math.hypot(f.hx, f.hz)
    for (const o of placed) if (Math.hypot(o.x - f.x, o.z - f.z) < o.r + r && sat(o, f)) return false
    return true
  }
  const take = (f) => { placed.push({ ...f, r: Math.hypot(f.hx, f.hz) }) }

  for (const road of roads) {
    const main = road.kind === 'bairro'
    for (const side of [-1, 1]) {
      let t = 8 + rnd() * 6
      while (t < road.length - 8) {
        const i = Math.min(road.pts.length - 3, Math.max(2, Math.round(t / 2)))
        const p = road.pts[i], a = road.pts[i - 2], b = road.pts[i + 2]
        const tl = Math.hypot(b.x - a.x, b.z - a.z) || 1
        const tx = (b.x - a.x) / tl, tz = (b.z - a.z) / tl
        const nx = -tz * side, nz = tx * side // out from the road on this side
        const byLargo = nearLargo(p.x, p.z, 45)
        // what stands here: a row of sobrados by the largos, casarões behind walls on the main street, houses on the lanes
        const roll = rnd()
        const kind = byLargo ? 'sobrado' : main ? (roll < 0.45 ? 'casarao' : roll < 0.8 ? 'sobrado' : 'casa') : roll < 0.7 ? 'casa' : 'sobrado'
        const spec = kind === 'casarao' ? { w: 11 + rnd() * 5, d: 9 + rnd() * 4, floors: 2, set: 4 + rnd() * 4 }
          : kind === 'sobrado' ? { w: 6 + rnd() * 3, d: 9 + rnd() * 3, floors: byLargo ? 2 + (rnd() < 0.4 ? 1 : 0) : 2, set: 0.6 + rnd() * 0.6 }
          : { w: 7.5 + rnd() * 3.5, d: 7.5 + rnd() * 3, floors: rnd() < 0.55 ? 1 : 2, set: 1.5 + rnd() * 3 }
        const front = road.half + spec.set
        const f = { x: p.x + nx * (front + spec.d / 2), z: p.z + nz * (front + spec.d / 2), hx: spec.w / 2, hz: spec.d / 2, ry: Math.atan2(-nx, -nz) }
        // the floor at the street's level (a step up); the hill behind may rise into the back, or fall away under it
        const y = p.y + 0.25
        let lo = Infinity, hi = -Infinity
        for (const [sx, sz] of samples(f)) { const g = groundAt(sx, sz); lo = Math.min(lo, g); hi = Math.max(hi, g) }
        const ok = hi < y + spec.floors * STOREY - 1.2 && y - lo < 9 && fits(f, 0.6)
        if (!ok) { t += 3 + rnd() * 3; continue }
        take(f)
        const h = spec.floors * STOREY + (kind === 'casarao' ? 0.6 : 0)
        const paint = PAINTS[Math.floor(rnd() * PAINTS.length)]
        const house = {
          x: f.x, z: f.z, y, ry: f.ry, w: spec.w, d: spec.d, h, floors: spec.floors, paint, kind,
          shutter: SHUTTERS[Math.floor(rnd() * SHUTTERS.length)],
          roof: kind !== 'sobrado' || rnd() < 0.55,
          balcony: spec.floors > 1 && rnd() < (kind === 'casarao' ? 0.7 : 0.45),
          shop: kind === 'sobrado' && byLargo && rnd() < 0.6,
          faces: kind === 'sobrado' ? [0, 2] : [0, 1, 2, 3],
          seed: Math.floor(rnd() * 1e6),
        }
        houses.push(house)
        solids.push({ x: f.x, z: f.z, sx: spec.w, sz: spec.d, ry: f.ry, top: y + h + (house.roof ? 2.4 : 0.9), kind: 'wall' })
        if (y - lo > 0.4) foundations.push({ x: f.x, z: f.z, w: spec.w + 0.2, d: spec.d + 0.2, ry: f.ry, y0: lo - 1, y1: y - 0.05, seed: house.seed })
        // the casarão's garden wall along the street, a gate in its middle, a tree or two in the garden
        if (kind === 'casarao' || (kind === 'casa' && spec.set > 2.8)) {
          const wy = p.y, wd = road.half + 0.6, wh = kind === 'casarao' ? 2.1 : 1.4
          const gate = 3.2
          for (const s of [-1, 1]) {
            const len = (spec.w - gate) / 2 + 0.3
            const off = s * (gate / 2 + len / 2)
            walls.push({ x: p.x + nx * wd + tx * off, z: p.z + nz * wd + tz * off, y: wy - 0.6, sx: len, sy: wh + 0.6, sz: 0.3, ry: f.ry, paint: rnd() < 0.5 ? paint : '#efe9dc' })
            solids.push({ x: p.x + nx * wd + tx * off, z: p.z + nz * wd + tz * off, sx: len, sz: 0.3, ry: f.ry, top: wy + wh, kind: 'wall' })
          }
          walls.push({ x: p.x + nx * wd, z: p.z + nz * wd, y: wy, sx: gate, sy: wh - 0.2, sz: 0.08, ry: f.ry, gate: true, paint: '#2b2d2c' })
          solids.push({ x: p.x + nx * wd, z: p.z + nz * wd, sx: gate, sz: 0.3, ry: f.ry, top: wy + wh, kind: 'prop' })
          // the garden: from the wall to the house; a tree off to one side
          if (spec.set > 3.4) {
            const s = rnd() < 0.5 ? -1 : 1, mid = road.half + 0.6 + (spec.set - 0.6) / 2
            const gx = p.x + nx * mid + tx * s * (spec.w / 2 - 1.6), gz = p.z + nz * mid + tz * s * (spec.w / 2 - 1.6)
            trees.push({ x: gx, y: groundAt(gx, gz), z: gz, ry: rnd() * 6.28, s: 0.7 + rnd() * 0.3, species: SPECIES[Math.floor(rnd() * SPECIES.length)] })
          }
        }
        // a tree behind, in the back garden, where the hill falls away
        if (rnd() < 0.55) {
          const back = front + spec.d + 3 + rnd() * 5, lat = (rnd() - 0.5) * spec.w
          const bx = p.x + nx * back + tx * lat, bz = p.z + nz * back + tz * lat
          const tf = { x: bx, z: bz, hx: 1.2, hz: 1.2, ry: 0 }
          if (fits(tf, 2.5)) trees.push({ x: bx, y: groundAt(bx, bz), z: bz, ry: rnd() * 6.28, s: 0.85 + rnd() * 0.45, species: SPECIES[Math.floor(rnd() * SPECIES.length)] })
        }
        // the next lot: wall to wall in a row, a gap now and then (a garden, a path down the hill)
        t += spec.w + (kind === 'sobrado' ? 0.2 : 1 + rnd() * 3) + (rnd() < 0.15 ? 6 + rnd() * 8 : 0)
      }
    }
    // colonial lamps down the street, every 28 m, on alternate sides at the kerb
    for (let t = 10, k = 0; t < road.length - 6; t += main ? 28 : 34, k++) {
      const i = Math.round(t / 2), p = road.pts[i], a = road.pts[Math.max(0, i - 2)], b = road.pts[Math.min(road.pts.length - 1, i + 2)]
      const tl = Math.hypot(b.x - a.x, b.z - a.z) || 1, s = k % 2 ? 1 : -1
      const x = p.x - ((b.z - a.z) / tl) * s * (road.half + 0.5), z = p.z + ((b.x - a.x) / tl) * s * (road.half + 0.5)
      if (!clearOfRoads(x, z, 0.25) || placed.some((o) => Math.hypot(o.x - x, o.z - z) < o.r + 0.5 && sat(o, { x, z, hx: 0.3, hz: 0.3, ry: 0 }))) continue
      lamps.push({ x, y: groundAt(x, z), z, ry: Math.atan2(b.x - a.x, b.z - a.z) })
      solids.push({ x, z, sx: 0.3, sz: 0.3, ry: 0, top: groundAt(x, z) + 3.5, kind: 'prop' })
    }
  }
  // the Largo dos Guimarães' bars: tables out on the largo in front of the sobrados' open shops, full at night
  const G = pads.find((p) => p.largo === 'Largo dos Guimarães')
  if (G) {
    const shops = houses.filter((h) => h.shop && Math.hypot(h.x - G.x, h.z - G.z) < 60)
    for (const h of shops.slice(0, 4)) {
      const fx = Math.sin(h.ry), fz = Math.cos(h.ry), lx = Math.cos(h.ry), lz = -Math.sin(h.ry)
      for (const k of [-1, 1]) {
        const x = h.x + fx * (h.d / 2 + 2.2) + lx * k * (h.w / 4), z = h.z + fz * (h.d / 2 + 2.2) + lz * k * (h.w / 4)
        if (ground.clearance(x, z) > -0.5 && !pads.some((p) => Math.hypot(x - p.x, z - p.z) < p.r)) continue
        const ty = groundAt(x, z)
        tables.push({ x, y: ty, z, ry: h.ry })
        for (const [cx, cz, ry] of [[lx * 0.75, lz * 0.75, h.ry - Math.PI / 2], [-lx * 0.75, -lz * 0.75, h.ry + Math.PI / 2]]) chairs.push({ x: x + cx, y: ty, z: z + cz, ry })
      }
    }
    // people standing about the largo, more at night
    for (let k = 0; k < 18; k++) {
      const a = rnd() * 6.28, r = rnd() * (G.r - 1.5)
      crowd.push({ x: G.x + Math.cos(a) * r, y: G.y, z: G.z + Math.sin(a) * r, ry: rnd() * 6.28, pose: POSE.stand, setting: 'bar', day: 0.25, night: 0.75, pace: 0.8 + rnd() * 0.6 })
    }
  }
  for (const t of trees) solids.push({ x: t.x, z: t.z, sx: 0.6, sz: 0.6, ry: 0, top: t.y + 3, kind: 'tree' })
  return { houses, walls, foundations, trees, lamps, solids, crowd, tables, chairs }
}

/** Whether two turned rectangles { x, z, hx, hz, ry } overlap (separating axes; ry turns local +z to (sin, cos)). */
function sat(a, b) {
  for (const t of [a.ry, a.ry + Math.PI / 2, b.ry, b.ry + Math.PI / 2]) {
    const ax = Math.sin(t), az = Math.cos(t)
    const extent = (r) => Math.abs(Math.cos(r.ry - t)) * r.hz + Math.abs(Math.sin(r.ry - t)) * r.hx
    if (Math.abs((b.x - a.x) * ax + (b.z - a.z) * az) > extent(a) + extent(b)) return false
  }
  return true
}

/** Santa Teresa as planned with the favelas' world (favelaWorld.js sets it). */
let planned = null
export const santaTeresa = () => planned
export const setSantaTeresa = (st) => { planned = st }
