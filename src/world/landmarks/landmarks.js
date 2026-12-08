// The landmarks you can go up (tested in landmarks.test.js), as plain data: Pão de Açúcar by the cable car (the
// bondinho) from Praia Vermelha, by way of Morro da Urca; and Corcovado by the rack railway from Cosme Velho, to the
// terrace under the Christ. The ground for both is shaped in terrain.js (PRAIA_VERMELHA, COSME_VELHO, CORCOVADO).
//
// Each ride has a station at each end with a boarding point (on foot, F boards) and an exit point (where the courier
// steps off), and rides.js plays the trip between them as a short film. Everything that stands is here too: the
// stations' walls and floors, the terraces and their railings (solids the courier walks on and along), the cables,
// the track. landmarkMeshes.js draws them, Landmarks.jsx moves the cabins and the train.
import { mulberry32, favelaAt, landmarkSite, PRAIA_VERMELHA, COSME_VELHO, CORCOVADO } from '../terrain.js'
import { terrainAt } from '../terrainGrid.js'
import { Field, makeMask, searchPath, resample, smoothPath, lengths, fitProfile, relax } from '../favelas/roadDesign.js'
import { planBonde } from './bonde.js'

/** The bondinho's glass cabin (metres); it hangs `hang` under its cable, two cables to a span, `lane` either side. */
export const CABIN = { w: 3.2, l: 4.4, h: 2.7, hang: 2.6, lane: 2.6 }
/** The rack railway's train: two cars. Its track climbs at most `grade`. */
export const TRAIN = { cars: 2, car: 10.5, gap: 0.9, w: 2.6, h: 3.2, grade: 0.4 }
/** The Christ's terrace on the Corcovado summit: an octagon `half` across its flats, its top a little over the levelled summit. */
export const TERRACE = { half: 21, top: CORCOVADO.top + 0.4, pedestal: 4.6 }
/** Sugarloaf's dome (terrain.js sugarloaf()): centre, half axes, and where its railing runs (fraction of the axes). */
export const SUGARLOAF = { x: 2060, z: -70, ax: 187.5, az: 127.5, ring: 0.33 }
const RAIL = 1.1 // railing height

// the ground as walked on: the terrain mesh (on the steep domes its faces sit metres off heightAt)
const ground = (x, z) => terrainAt(x, z)

/**
 * A station: a box `L` along `f` (unit, horizontal), `W` across, `H` high, its floor level with the highest ground
 * under it. `open` is the side left open: 'front' (the long side toward `openTo`) or 'end' (the end at +f).
 */
function station(name, x, z, f, L, W, H, open, openTo = null) {
  let y = -Infinity
  for (const u of [-0.5, 0, 0.5]) for (const v of [-0.5, 0, 0.5]) y = Math.max(y, ground(x + f.x * u * L - f.z * v * W, z + f.z * u * L + f.x * v * W))
  const lat = { x: -f.z, z: f.x }
  let front = lat
  if (open === 'front' && openTo && (openTo.x - x) * lat.x + (openTo.z - z) * lat.z < 0) front = { x: -lat.x, z: -lat.z }
  return { name, x, z, y: y + 0.15, f, L, W, H, open, front, ry: Math.atan2(-f.z, f.x) }
}

/** The solids of a station: its floor (walked on) and its walls, all but the open side. */
function stationSolids(s, out) {
  const { x, z, y, f, L, W, H, ry } = s
  out.push({ x, z, sx: L, sz: W, ry, top: y, kind: 'floor' })
  const wall = (cx, cz, sx, sz) => out.push({ x: cx, z: cz, sx, sz, ry, top: y + H, kind: 'wall' })
  const t = 0.4
  const lat = { x: -f.z, z: f.x }
  // the long sides
  for (const side of [-1, 1]) {
    if (s.open === 'front' && side === Math.sign(s.front.x * lat.x + s.front.z * lat.z)) continue
    wall(x + lat.x * side * (W / 2 - t / 2), z + lat.z * side * (W / 2 - t / 2), L, t)
  }
  // the ends
  for (const end of [-1, 1]) {
    if (s.open === 'end' && end === 1) continue
    wall(x + f.x * end * (L / 2 - t / 2), z + f.z * end * (L / 2 - t / 2), t, W)
  }
}

/** A railing from a to b (world points with y = the floor it stands on): a solid the courier can't step over. */
function railing(a, b, out, solids) {
  const len = Math.hypot(b.x - a.x, b.z - a.z)
  if (len < 0.3) return
  out.push({ a, b })
  solids.push({ x: (a.x + b.x) / 2, z: (a.z + b.z) / 2, sx: len, sz: 0.2, ry: Math.atan2(-(b.z - a.z), b.x - a.x), top: Math.max(a.y, b.y) + RAIL, kind: 'rail' })
}

const unit = (x, z) => { const l = Math.hypot(x, z) || 1; return { x: x / l, z: z / l } }
const inBox = (s, x, z, pad = 0) => {
  const dx = x - s.x, dz = z - s.z
  return Math.abs(dx * s.f.x + dz * s.f.z) < s.L / 2 + pad && Math.abs(-dx * s.f.z + dz * s.f.x) < s.W / 2 + pad
}

// ---- Pão de Açúcar ------------------------------------------------------------------------------

/** The cable car: three stations, two spans, two cabins on each (lane +1 the courier's). */
export function planBondinho() {
  const B = { x: 1652, z: 102 }, U = { x: 1752, z: -98 }, S = { x: 1984, z: -84 }
  const f1 = unit(U.x - B.x, U.z - B.z), f2 = unit(S.x - U.x, S.z - U.z)
  const axis = { x: (PRAIA_VERMELHA.ax + PRAIA_VERMELHA.bx) / 2, z: B.z } // the plaza's middle, across from the station
  const base = station('Praia Vermelha', B.x, B.z, f1, 20, 13, 7, 'front', { x: axis.x - 40, z: B.z })
  const urca = station('Morro da Urca', U.x, U.z, unit(f1.x + f2.x, f1.z + f2.z), 26, 14, 7.5, 'none')
  const summit = station('Pão de Açúcar', S.x, S.z, f2, 20, 13, 7, 'end')
  const stations = [base, urca, summit]
  // where each span's cables meet a station: just inside the end facing the other station
  const dock = (s, toward) => {
    const d = unit(toward.x - s.x, toward.z - s.z)
    const k = s.L / 2 - CABIN.l / 2 - 0.9
    return { x: s.x + d.x * k, z: s.z + d.z * k, y: s.y + CABIN.h + CABIN.hang }
  }
  const spans = [[base, urca], [urca, summit]].map(([a, b]) => {
    const A = dock(a, b), Bd = dock(b, a)
    const len = Math.hypot(Bd.x - A.x, Bd.z - A.z)
    const dir = unit(Bd.x - A.x, Bd.z - A.z)
    return { a: A, b: Bd, dir, lat: { x: -dir.z, z: dir.x }, len, sag: len * 0.035 }
  })
  // the courier's lane: on the base station's open side
  const lane = Math.sign(spans[0].lat.x * base.front.x + spans[0].lat.z * base.front.z) || 1
  const solids = [], rails = []
  for (const s of stations) stationSolids(s, solids)
  // boarding: beside the waiting cabin at the bottom, in front of its door at the top
  const cabinAt = (k, u) => cabinPose(spans[k], lane, u)
  const c0 = cabinAt(0, 0), c1 = cabinAt(1, 1)
  const boardBase = { x: c0.x + base.front.x * (CABIN.w / 2 + 1.3), z: c0.z + base.front.z * (CABIN.w / 2 + 1.3), y: base.y }
  const boardTop = { x: c1.x + summit.f.x * (CABIN.l / 2 + 1.4), z: c1.z + summit.f.z * (CABIN.l / 2 + 1.4), y: summit.y }
  // out of the top station onto the summit: steps down to the ground wherever it lies lower than the floor
  const door = { x: summit.x + summit.f.x * summit.L / 2, z: summit.z + summit.f.z * summit.L / 2 }
  const steps = stepsDown(door, summit.f, summit.y, 4, solids)
  const exitTop = { x: steps.end.x + summit.f.x * 1.5, z: steps.end.z + summit.f.z * 1.5, heading: Math.atan2(summit.f.x, summit.f.z) }
  exitTop.y = ground(exitTop.x, exitTop.z)
  const exitBase = { x: boardBase.x + base.front.x * 2, z: boardBase.z + base.front.z * 2, y: base.y, heading: Math.atan2(base.front.x, base.front.z) }
  // the summit's railing: round the dome where it starts to fall away, broken by the station (its walls close it)
  const ring = []
  const N = 72
  for (let k = 0; k < N; k++) {
    const a = (k / N) * Math.PI * 2
    const x = SUGARLOAF.x + Math.cos(a) * SUGARLOAF.ax * SUGARLOAF.ring, z = SUGARLOAF.z + Math.sin(a) * SUGARLOAF.az * SUGARLOAF.ring
    ring.push({ x, z, y: ground(x, z) })
  }
  for (let k = 0; k < N; k++) {
    const a = ring[k], b = ring[(k + 1) % N]
    if (inBox(summit, a.x, a.z, 0.8) || inBox(summit, b.x, b.z, 0.8)) continue
    // and open in front of its door, the way out onto the summit
    const mx = (a.x + b.x) / 2 - door.x, mz = (a.z + b.z) / 2 - door.z
    if (Math.abs(mx * summit.f.z - mz * summit.f.x) < summit.W / 2 + 0.6 && mx * summit.f.x + mz * summit.f.z > -2 && mx * summit.f.x + mz * summit.f.z < 12) continue
    railing(a, b, rails, solids)
  }
  // lookouts on the railing: coin binoculars toward Copacabana, the bay and the Christ, the city
  const viewers = [Math.PI * 0.62, Math.PI * 1.35, Math.PI * 0.95].map((a) => {
    const x = SUGARLOAF.x + Math.cos(a) * (SUGARLOAF.ax * SUGARLOAF.ring - 1.4), z = SUGARLOAF.z + Math.sin(a) * (SUGARLOAF.az * SUGARLOAF.ring - 1.4)
    return { x, z, y: ground(x, z), ry: Math.atan2(Math.cos(a), Math.sin(a)) }
  })
  for (const v of viewers) solids.push({ x: v.x, z: v.z, sx: 0.4, sz: 0.4, ry: 0, top: v.y + 1.3, kind: 'prop' })
  return {
    id: 'bondinho', name: 'Bondinho do Pão de Açúcar', short: 'cable car', stations, spans, lane, solids, rails, viewers, steps: steps.list,
    ends: [
      { at: 'base', name: 'Praia Vermelha', board: boardBase, exit: exitBase, to: 'Pão de Açúcar' },
      { at: 'top', name: 'Pão de Açúcar', board: boardTop, exit: exitTop, to: 'Praia Vermelha' },
    ],
  }
}

/** Where a cabin hangs on span `span` (its lane, -1 or +1) at u (0 the lower station, 1 the upper): its centre and heading. */
export function cabinPose(span, lane, u, out = {}) {
  const ox = span.lat.x * lane * CABIN.lane, oz = span.lat.z * lane * CABIN.lane
  out.x = span.a.x + (span.b.x - span.a.x) * u + ox
  out.z = span.a.z + (span.b.z - span.a.z) * u + oz
  // the cable: a straight line sagging in the middle
  out.cable = span.a.y + (span.b.y - span.a.y) * u - span.sag * 4 * u * (1 - u)
  out.y = out.cable - CABIN.hang - CABIN.h / 2
  out.heading = Math.atan2(span.dir.x, span.dir.z)
  return out
}

/** Steps from a door (floor at `y`) out along `f`, each up to 0.3 m down, until they meet the ground. */
function stepsDown(door, f, y, width, solids) {
  const list = []
  let x = door.x - f.x * 0.21, z = door.z - f.z * 0.21, top = y // the first tread right against the door's sill
  for (let k = 0; k < 40; k++) {
    const g = ground(x + f.x * 0.25, z + f.z * 0.25)
    if (top - g <= 0.3) break
    top -= 0.28
    x += f.x * 0.42; z += f.z * 0.42
    list.push({ x, z, y: top, w: width, ry: Math.atan2(-f.z, f.x) })
    solids.push({ x, z, sx: 0.42, sz: width, ry: Math.atan2(-f.z, f.x), top, kind: 'floor' })
  }
  return { list, end: { x: x + f.x * 0.4, z: z + f.z * 0.4 } }
}

// ---- Corcovado ----------------------------------------------------------------------------------

/** The rack railway from Cosme Velho up the needle, and the Christ's terrace. */
export function planTrem() {
  const box = { x0: -150, x1: 1000, z0: -1800, z1: -780 }
  const field = new Field(box, 12, ground)
  const C = CORCOVADO, B = COSME_VELHO
  const dir = unit(C.x - B.x, C.z - B.z)
  // out of the station straight, toward the mountain
  const start = { x: B.x + dir.x * 40, z: B.z + dir.z * 40 }
  const mask = makeMask(field, (x, z) => !favelaAt(x, z, 25) && Math.hypot(x - C.x, z - C.z) > TERRACE.half + 5)
  // up to just under the terrace: the last metres by the lift
  const goal = (c) => {
    const i = c % field.cols, x = field.x(i), z = field.z((c - i) / field.cols)
    return field.h[c] > C.top - 22 && Math.hypot(x - C.x, z - C.z) < 48
  }
  const path = searchPath(field, start, start, { maxGrade: TRAIN.grade, mask, startDir: dir, dirSlack: 0.6, turnCost: 3, maxTurn: 2, turnGrade: 2, maxNodes: 600000, goal })
  if (!path) throw new Error('no way up Corcovado')
  // straightened at the end for the platform: the last cell's heading, 26 m on
  const last = path.at(-1), prev = path.at(-3)
  const endDir = unit(last.x - prev.x, last.z - prev.z)
  const pts = relax([{ x: B.x, z: B.z }, ...path, { x: last.x + endDir.x * 26, z: last.z + endDir.z * 26 }], 30, 40, 30)
  const line = resample(smoothPath(pts, 3), 2)
  const ys = fitProfile(line, ground, TRAIN.grade * 1.05, ground(B.x, B.z) + 0.3, undefined, { start: 26, end: 26 })
  const track = line.map((p, i) => ({ x: p.x, y: ys[i], z: p.z }))
  const cum = lengths(track)
  const length = cum.at(-1)
  const solids = [], rails = []
  // the stations: platforms beside the track's first and last 26 m (the train's length), roofed
  const platform = (fromEnd) => {
    const i0 = fromEnd ? track.length - 1 : 0, i1 = fromEnd ? track.length - 13 : 12
    const a = track[i0], b = track[i1]
    const f = unit(a.x - b.x, a.z - b.z) // toward the end of the line
    const lat = { x: -f.z, z: f.x }
    const mid = { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 }
    // the platform on the side away from the hill (the lower side)
    const side = ground(mid.x + lat.x * 6, mid.z + lat.z * 6) < ground(mid.x - lat.x * 6, mid.z - lat.z * 6) ? 1 : -1
    const off = TRAIN.w / 2 + 0.25 + 2
    const y = (a.y + b.y) / 2 + 0.9 // the platform's top, level with the cars' floors
    const p = { x: mid.x + lat.x * side * off, z: mid.z + lat.z * side * off, y, f, lat: { x: lat.x * side, z: lat.z * side }, L: 26, W: 4, ry: Math.atan2(-f.z, f.x) }
    solids.push({ x: p.x, z: p.z, sx: p.L, sz: p.W, ry: p.ry, top: y, kind: 'floor' })
    // a wall along the track's far side of the platform? no: the track itself, under a fence the courier can't cross
    railing({ x: p.x - f.x * 13 - p.lat.x * 2, z: p.z - f.z * 13 - p.lat.z * 2, y }, { x: p.x + f.x * 13 - p.lat.x * 2, z: p.z + f.z * 13 - p.lat.z * 2, y }, rails, solids)
    return p
  }
  const low = platform(false), high = platform(true)
  // the foot station's building over the platform, open to the forecourt; its walls
  const baseHall = { x: low.x + low.lat.x * 4, z: low.z + low.lat.z * 4, y: low.y, f: low.f, L: 28, W: 12, H: 6, ry: low.ry }
  // the Christ's terrace: an octagon (two squares, one turned 45°), the pedestal in the middle
  const T = TERRACE
  // (an octagon is exactly four strips, flat to flat by an edge wide, at 0°, 45°, 90°, 135°: two squares would make a star)
  for (let k = 0; k < 4; k++) solids.push({ x: C.x, z: C.z, sx: T.half * 2, sz: T.half * 2 * Math.tan(Math.PI / 8), ry: (k * Math.PI) / 4, top: T.top, kind: 'floor' })
  solids.push({ x: C.x, z: C.z, sx: T.pedestal * 2, sz: T.pedestal * 2, ry: 0, top: T.top + 9, kind: 'wall' })
  // the lift: a tower from the top platform's end up to the terrace's edge, and a bridge across
  const toC = unit(C.x - high.x, C.z - high.z)
  const R = T.half / Math.cos(Math.PI / 8) // the octagon's corner radius
  const lift = { x: C.x - toC.x * (R + 3.5), z: C.z - toC.z * (R + 3.5), bottom: high.y, top: T.top, ry: Math.atan2(-toC.z, toC.x) }
  solids.push({ x: lift.x, z: lift.z, sx: 4, sz: 4, ry: lift.ry, top: T.top + 3, kind: 'wall' })
  // the octagon's railing, open where the lift's bridge meets it
  const corners = []
  for (let k = 0; k < 8; k++) {
    const a = Math.PI / 8 + (k / 8) * Math.PI * 2
    corners.push({ x: C.x + Math.cos(a) * (R - 0.4), z: C.z + Math.sin(a) * (R - 0.4), y: T.top })
  }
  const gapAt = { x: C.x - toC.x * (T.half - 0.4), z: C.z - toC.z * (T.half - 0.4) }
  for (let k = 0; k < 8; k++) {
    const a = corners[k], b = corners[(k + 1) % 8]
    const mx = (a.x + b.x) / 2, mz = (a.z + b.z) / 2
    if (Math.hypot(mx - gapAt.x, mz - gapAt.z) < 6) {
      // this side holds the lift's door: a railing each side of it
      const ux = (b.x - a.x), uz = (b.z - a.z), ul = Math.hypot(ux, uz)
      const t = ((gapAt.x - a.x) * ux + (gapAt.z - a.z) * uz) / (ul * ul)
      const g = 1.6 / ul
      railing(a, { x: a.x + ux * (t - g), z: a.z + uz * (t - g), y: T.top }, rails, solids)
      railing({ x: a.x + ux * (t + g), z: a.z + uz * (t + g), y: T.top }, b, rails, solids)
    } else railing(a, b, rails, solids)
  }
  // binoculars at three corners
  const viewers = [1, 3, 6].map((k) => {
    const a = Math.PI / 8 + (k / 8) * Math.PI * 2
    return { x: C.x + Math.cos(a) * (R - 2), z: C.z + Math.sin(a) * (R - 2), y: T.top, ry: Math.atan2(Math.cos(a), Math.sin(a)) }
  })
  for (const v of viewers) solids.push({ x: v.x, z: v.z, sx: 0.4, sz: 0.4, ry: 0, top: v.y + 1.3, kind: 'prop' })
  // boarding at the bottom: on the platform beside the waiting train's door; at the top: the lift's door on the terrace
  const boardBase = { x: low.x - low.f.x * 6, z: low.z - low.f.z * 6, y: low.y }
  const boardTop = { x: gapAt.x + toC.x * 1.6, z: gapAt.z + toC.z * 1.6, y: T.top }
  const exitBase = { x: boardBase.x + low.lat.x * 1.2, z: boardBase.z + low.lat.z * 1.2, y: low.y, heading: Math.atan2(low.lat.x, low.lat.z) }
  // and steps down from the platform's open side to the forecourt, under the ticket hall's roof
  const stepDoor = { x: low.x - low.f.x * 4 + low.lat.x * low.W / 2, z: low.z - low.f.z * 4 + low.lat.z * low.W / 2 }
  const steps = stepsDown(stepDoor, low.lat, low.y, 6, solids)
  // the ticket office beside them, on the forecourt
  const office = { x: low.x + low.lat.x * 5.2 + low.f.x * 5.5, z: low.z + low.lat.z * 5.2 + low.f.z * 5.5, s: 5, ry: low.ry, top: low.y + 3.4 }
  solids.push({ x: office.x, z: office.z, sx: office.s, sz: office.s, ry: office.ry, top: office.top, kind: 'wall' })
  const exitTop = { x: boardTop.x + toC.x * 2, z: boardTop.z + toC.z * 2, y: T.top, heading: Math.atan2(toC.x, toC.z) }
  return {
    id: 'trem', name: 'Trem do Corcovado', short: 'train', track, cum, length, platforms: [low, high], baseHall, office, lift, solids, rails, viewers, steps: steps.list,
    ends: [
      { at: 'base', name: 'Cosme Velho', board: boardBase, exit: exitBase, to: 'Cristo Redentor' },
      { at: 'top', name: 'Cristo Redentor', board: boardTop, exit: exitTop, to: 'Cosme Velho' },
    ],
  }
}

/** Where a point of the track is, `s` metres along it: position and the direction it runs. */
export function trackAt(trem, s, out = {}) {
  const { track, cum } = trem
  s = Math.max(0, Math.min(trem.length, s))
  let lo = 0, hi = cum.length - 1
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (cum[m] <= s) lo = m; else hi = m }
  const a = track[lo], b = track[hi], t = (s - cum[lo]) / (cum[hi] - cum[lo] || 1)
  out.x = a.x + (b.x - a.x) * t; out.y = a.y + (b.y - a.y) * t; out.z = a.z + (b.z - a.z) * t
  const l = Math.hypot(b.x - a.x, b.z - a.z) || 1
  out.dx = (b.x - a.x) / l; out.dz = (b.z - a.z) / l; out.grade = (b.y - a.y) / l
  return out
}

// ---- both ---------------------------------------------------------------------------------------

let plan = null
/** Both landmarks, planned once. */
export function landmarks() {
  if (!plan) {
    const bondinho = planBondinho(), trem = planTrem(), bonde = planBonde()
    plan = {
      rides: [bondinho, trem, bonde], bondinho, trem, bonde,
      // the roads up to the stations from the city's edge (edgeRoads.js lays them)
      routes: [
        { name: 'Avenida Pasteur', near: { x: PRAIA_VERMELHA.ax - 60, z: PRAIA_VERMELHA.az }, to: { x: PRAIA_VERMELHA.ax + (PRAIA_VERMELHA.bx - PRAIA_VERMELHA.ax) * 0.82, z: PRAIA_VERMELHA.az + (PRAIA_VERMELHA.bz - PRAIA_VERMELHA.az) * 0.82 } },
        { name: 'Rua Cosme Velho', near: { x: COSME_VELHO.x, z: COSME_VELHO.z + 50 }, to: { x: COSME_VELHO.x, z: COSME_VELHO.z + 20 } },
      ],
    }
  }
  return plan
}

/** True near the track or a station, where roads and trees keep off. */
export function nearLandmark(x, z, pad = 6) {
  if (landmarkSite(x, z, pad)) return true
  const { trem, bondinho, bonde } = landmarks()
  for (const s of bondinho.stations) if (inBox(s, x, z, pad)) return true
  if (Math.hypot(x - trem.baseHall.x, z - trem.baseHall.z) < 16 + pad) return true
  if (!trackHash) {
    trackHash = new Map()
    for (const p of [...trem.track, ...bonde.track]) {
      const k = `${Math.floor(p.x / 16)},${Math.floor(p.z / 16)}`
      if (!trackHash.has(k)) trackHash.set(k, [])
      trackHash.get(k).push(p)
    }
  }
  const bi = Math.floor(x / 16), bj = Math.floor(z / 16), reach = Math.ceil((pad + 2) / 16)
  for (let j = bj - reach; j <= bj + reach; j++) for (let i = bi - reach; i <= bi + reach; i++) {
    const list = trackHash.get(`${i},${j}`)
    if (list) for (const p of list) if (Math.hypot(p.x - x, p.z - z) < pad + 2) return true
  }
  return false
}
let trackHash = null

/** Trees on Sugarloaf's summit, inside its railing, clear of the station (own stream). */
export function summitTrees() {
  const rnd = mulberry32(3131)
  const { bondinho } = landmarks()
  const out = []
  const S = SUGARLOAF
  for (let k = 0; k < 400 && out.length < 26; k++) {
    const a = rnd() * Math.PI * 2, r = Math.sqrt(rnd()) * (S.ring - 0.04)
    const x = S.x + Math.cos(a) * S.ax * r, z = S.z + Math.sin(a) * S.az * r
    if (bondinho.stations.some((s) => inBox(s, x, z, 5))) continue
    if (out.some((t) => Math.hypot(t.x - x, t.z - z) < 7)) continue
    // a clear walk round the inside of the railing
    if (r > S.ring - 0.09) continue
    out.push({ x, z, y: ground(x, z), ry: rnd() * 6.28, s: 0.8 + rnd() * 0.5, species: rnd() < 0.5 ? 'sibipiruna' : 'amendoeira' })
  }
  return out
}

