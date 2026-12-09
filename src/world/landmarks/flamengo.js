// Flamengo and Botafogo as plain data (tested in flamengo.test.js; own stream 1965, the year the park opened): the
// Aterro do Flamengo along its line (ATERRO in terrain.js) from Botafogo's beach round the seawall under Morro da
// Viúva and up Flamengo to the Glória marina: its road, Burle Marx's paths over its lawns, the calçadão and the bike
// path along the beach, the 40 m lamp towers, football pitches, footbridges over the road, trees in clumps; the MAM
// on its pilotis by the water, the Monumento aos Pracinhas, the Marina da Glória's pontoons and boats, the yachts
// moored in Botafogo's cove, and the Igreja da Glória on its hill with a stair up from the Aterro. flamengoMeshes.js
// draws it; City.jsx registers its solids, trees, lamps and people.
//
// The Aterro's frame: t along its line (from Botafogo), s across it (positive toward the bay), n metres in from the
// bay's shore. aterroSurface() says what the ground is at a point; AREA_GLSL in flamengoMeshes.js is its twin.
import { aterroLine, aterroAt, aterroReach, bayDist, bayShore, SHORE, QUAY, runwayDist, heightAt, mulberry32, GLORIA_TOP, gloriaY } from '../terrain.js'
import { terrainAt } from '../terrainGrid.js'
import { POSE, FLAG } from '../../people/peoplePlan.js'
import { signalPost } from '../streetSigns.js'

// ---- the layout, in the Aterro's frame ----
/** Burle Marx's paths: each wanders along beside the road, `side` of it, `base` metres off its edge. */
export const PATHS = [
  { side: -1, base: 20, amp: 8, wave: 170, ph: 0.0, w: 3.6 },
  { side: -1, base: 42, amp: 6, wave: 130, ph: 1.3, w: 3.0 },
  { side: 1, base: 13, amp: 5, wave: 150, ph: 0.6, w: 3.0 },
]
/** Footbridges over the road (t), each with a straight path across the park from the city to the beach. */
export const BRIDGES = [1010, 1290, 1560]
/**
 * A footbridge, in its own straight frame at its t (u along the road, s across): the deck `w` wide over the road from
 * kerb to kerb and `margin` beyond, `clear` metres over the road, a square landing at each end and from each landing a
 * ramp `ramp` metres long down beside the road toward -t (about 1 in 6.5: steep, but the bike rides up it), all railed.
 */
export const BRIDGE = { w: 3.2, margin: 3, clear: 6.2, ramp: 40, rail: 1.1 }
/** Signalled zebra crossings over the road (t): the traffic stops for them at the stop line `stop` metres short. */
export const CROSSINGS = [340, 700, 1850]
export const CROSSING = { half: 2, stop: 4 }
/** Where a crossing's lights are in their cycle (0..1); the traffic reads it too. */
export const crossingOffset = (t) => Math.abs((Math.sin(t * 7.233) * 24634.6345) % 1)
/** Where a bridge's ramp runs, for the ground: its band across (the landing's) and how far back along it reaches. */
export function bridgeBand(half) {
  const e0 = half + BRIDGE.margin
  return { e0, e1: e0 + BRIDGE.w, back: BRIDGE.w / 2 + BRIDGE.ramp + 8 }
}
/** Football pitches on the landward lawns: t0..t1 along, s0..s1 across. */
export const PITCHES = [
  { t0: 1080, t1: 1124, s0: -40, s1: -16 },
  { t0: 1180, t1: 1224, s0: -40, s1: -16 },
  { t0: 1380, t1: 1424, s0: -40, s1: -16 },
]
/** The calçadão and bike path: on a beach they run along its top, by a seawall behind the quay's deck. */
export const PROMENADE = { beach: { c0: 56, c1: 63, b1: 65.6 }, quay: { c0: QUAY.back - 0.5, c1: QUAY.back - 0.5, b1: QUAY.back + 2.2 } }
/** The MAM, by the water near the airport: its long block along the road, the school block behind its west end. */
export const MAM = { t: 1934, s: 31, L: 84, D: 22, H: 13.4, frames: 14, school: { u: -24, w: -21, L: 36, D: 13, H: 7.4 } }
/** The Monumento Nacional aos Mortos da Segunda Guerra (os Pracinhas), on its platform by the marina. */
export const PRACINHAS = { t: 1772, s: 33, L: 44, D: 26, plinth: 1.6, pillar: 31, gap: 7.5 }
/** The Marina da Glória's pontoons, out from the quay's wall (t along the Aterro). */
export const MARINA = { t: [1612, 1644, 1676, 1708, 1740], len: 52, w: 2.4, berth: 7.2 }
/** Paved squares in the park: the Pracinhas' and the MAM's forecourts (t0, t1, s0, s1, kind). */
export const PLAZAS = [
  { t0: PRACINHAS.t - 30, t1: PRACINHAS.t + 30, s0: 14, s1: PRACINHAS.s + PRACINHAS.D / 2 + 4, kind: 0 },
  { t0: MAM.t - MAM.L / 2 - 6, t1: MAM.t + MAM.L / 2 + 6, s0: 14, s1: MAM.s - MAM.D / 2 - 1, kind: 1 },
]
/** The lamp towers, every TOWER.step metres, alternating sides. */
export const TOWER = { step: 115, H: 40, s: 14, from: 860, to: 1900 }

/** A path's offset across the Aterro at t, for a road of half width `half`. */
export function pathS(p, t, half) {
  return p.side * (half + p.base + p.amp * Math.sin((t / p.wave) * Math.PI * 2 + p.ph))
}

/** Where the Aterro's frame point (t, s) is in the world: { x, z, tx, tz } (tx, tz the direction along t). */
export function aterroToWorld(t, s) {
  const A = aterroLine(), i = Math.max(0, Math.min(A.pts.length - 1, Math.round(t / 2))), p = A.pts[i]
  const dt = t - p.t
  return { x: p.x + p.tx * dt - p.tz * s, z: p.z + p.tz * dt + p.tx * s, tx: p.tx, tz: p.tz }
}

/** The promenade's bands at a point, by the shore it is on. */
export function promenadeAt(x, z) {
  return bayShore(x, z) === SHORE.quay ? PROMENADE.quay : PROMENADE.beach
}

/**
 * What the Aterro's ground is at (x, z): 'road', 'median', 'kerb', 'path', 'pitch', 'plaza', 'calcadao', 'bike', 'lawn',
 * or null (not the Aterro's: the beach, the city, the airport). `cityGap` is how far the city's sidewalk is (metres;
 * negative inside it): the park stops there. Mirrors AREA_GLSL.
 */
export function aterroSurface(x, z, cityGap = Infinity) {
  const f = aterroAt(x, z, 110)
  if (!f) return null
  const L = aterroLine().length
  if (f.t < 0 || f.t > L) return null
  const { park, half } = aterroReach(f.t)
  const as = Math.abs(f.s)
  if (as < half) return as < 2 && half > 9 && !CROSSINGS.some((c) => Math.abs(f.t - c) < CROSSING.half + 0.5) ? 'median' : 'road'
  if (as < half + 0.4) return 'kerb'
  if (as > park + 6) return null
  // by the airport, its own ground on the runway's side
  if (f.s > 0 && runwayDist(x, z) < 150) return null
  if (cityGap < 0) return null
  const n = bayDist(x, z), P = promenadeAt(x, z)
  if (n < P.c0) return null
  if (n < P.c1) return 'calcadao'
  if (n < P.b1) return 'bike'
  if (heightAt(x, z) > 4.2) return null // Morro da Viúva's slope
  for (const q of PLAZAS) if (f.t > q.t0 && f.t < q.t1 && f.s > q.s0 && f.s < q.s1) return 'plaza'
  for (const q of PITCHES) if (f.t > q.t0 && f.t < q.t1 && f.s > q.s0 && f.s < q.s1) return 'pitch'
  for (const t0 of BRIDGES) {
    if (Math.abs(f.t - t0) < 1.6) return 'path'
    // under the ramp and on from its foot
    const b = bridgeBand(half)
    if (f.t > t0 - b.back && f.t < t0 && as > b.e0 - 0.6 && as < b.e1 + 0.6) return 'path'
  }
  for (const t0 of CROSSINGS) if (Math.abs(f.t - t0) < 1.6) return 'path'
  for (const p of PATHS) {
    if (p.side > 0 && n < P.b1 + 6) continue
    if (Math.abs(f.s - pathS(p, f.t, half)) < p.w / 2) return 'path'
  }
  return 'lawn'
}

// ---- the plan ----
let PLAN = null
export function flamengo() {
  if (!PLAN) PLAN = planFlamengo()
  return PLAN
}

const g = (x, z) => terrainAt(x, z)

export function planFlamengo() {
  const rnd = mulberry32(1965)
  const A = aterroLine(), L = A.length
  const solids = [], towers = [], trees = [], benches = [], lamps = [], crowd = [], goals = [], bridges = []
  const signals = { lightPoles: [], arms: [], heads: [], signs: [], solids }
  const free = (x, z, pad = 1.5) => {
    for (const [dx, dz] of [[0, 0], [pad, 0], [-pad, 0], [0, pad], [0, -pad]]) if (aterroSurface(x + dx, z + dz) !== 'lawn') return false
    return true
  }
  const stand = (x, y, z, ry, setting, day, night, flags = 0, pose = POSE.stand) => crowd.push({ x, y, z, ry, pose, setting, day, night, pace: 0.7 + rnd() * 0.6, flags })

  // the lamp towers: on the lawns either side of the road, alternating
  for (let t = TOWER.from, k = 0; t <= TOWER.to; t += TOWER.step, k++) {
    const { half } = aterroReach(t), side = k % 2 ? 1 : -1
    for (let ds = 0; ds < 12; ds += 2) {
      const p = aterroToWorld(t, side * (half + TOWER.s + ds))
      if (!free(p.x, p.z, 2.5)) continue
      towers.push({ x: p.x, y: g(p.x, p.z), z: p.z })
      solids.push({ x: p.x, z: p.z, sx: 1.2, sz: 1.2, ry: 0, top: g(p.x, p.z) + TOWER.H, kind: 'wall' })
      break
    }
  }

  // trees in clumps over the lawns: almond trees and flamboyants, ipês, sibipirunas, coconut palms by the beach
  const SPECIES = ['amendoeira', 'amendoeira', 'flamboyant', 'sibipiruna', 'ipe', 'flamboyant', 'sibipiruna']
  for (let t = 30; t < L - 20; t += 7) {
    for (let s = -78; s <= 60; s += 7) {
      const x0 = rnd(), z0 = rnd(), keep = rnd(), sp = rnd(), turn = rnd(), size = rnd()
      const clump = Math.sin(t * 0.021 + Math.sin(s * 0.05) * 2) + Math.sin(t * 0.0137 + s * 0.031 + 1.7)
      if (keep > 0.16 + 0.32 * Math.max(0, clump)) continue
      const p = aterroToWorld(t + (x0 - 0.5) * 6, s + (z0 - 0.5) * 6)
      if (!free(p.x, p.z, 2.4)) continue
      if (towers.some((w) => Math.hypot(w.x - p.x, w.z - p.z) < 6)) continue
      const n = bayDist(p.x, p.z), byBeach = n < promenadeAt(p.x, p.z).b1 + 14
      const species = byBeach ? 'palm' : SPECIES[Math.floor(sp * SPECIES.length)]
      const y = g(p.x, p.z)
      trees.push({ x: p.x, y, z: p.z, ry: turn * 6.28, s: species === 'palm' ? 1.0 + size * 0.25 : 0.95 + size * 0.5, species })
      solids.push({ x: p.x, z: p.z, sx: 0.6, sz: 0.6, ry: 0, top: y + 4, kind: 'tree' })
    }
  }
  // the imperial palms down the MAM's forecourt
  for (let u = -MAM.L / 2; u <= MAM.L / 2; u += 12) {
    const p = aterroToWorld(MAM.t + u, 16.5), y = g(p.x, p.z)
    trees.push({ x: p.x, y, z: p.z, ry: rnd() * 6.28, s: 1.3, species: 'palm' })
    solids.push({ x: p.x, z: p.z, sx: 0.6, sz: 0.6, ry: 0, top: y + 4, kind: 'tree' })
  }

  // benches along the paths, facing them; park lamps along the calçadão and the paths
  for (const p of PATHS) {
    for (let t = 60; t < L - 60; t += 34 + rnd() * 20) {
      const { half } = aterroReach(t), s = pathS(p, t, half), side = rnd() < 0.5 ? -1 : 1
      const q = aterroToWorld(t, s + side * (p.w / 2 + 0.9))
      if (!free(q.x, q.z, 1.0)) continue
      const ry = Math.atan2(-q.tz, q.tx) + (side > 0 ? Math.PI : 0)
      const y = g(q.x, q.z)
      benches.push({ x: q.x, y, z: q.z, ry })
      solids.push({ x: q.x, z: q.z, sx: 1.8, sz: 0.6, ry, top: y + 0.8, kind: 'prop' })
      if (rnd() < 0.55) crowd.push({ x: q.x, y, z: q.z, ry: ry + Math.PI, pose: POSE.sit, setting: 'park', day: 0.55, night: 0.15, flags: 0 })
    }
  }
  for (let t = 20; t < L - 20; t += 30) {
    // the calçadão's lamps, on its landward edge
    for (let s = 0; s < 140; s += 1) {
      const q = aterroToWorld(t, s)
      const n = bayDist(q.x, q.z), P = promenadeAt(q.x, q.z)
      if (n > P.b1 + 1.2 || n < P.b1 + 0.6) continue
      if (aterroSurface(q.x, q.z) !== 'lawn') break
      lamps.push({ x: q.x, y: g(q.x, q.z), z: q.z, ry: 0 })
      break
    }
  }

  // the pitches: goals at their ends, a game on most of them by day
  for (const q of PITCHES) {
    const sm = (q.s0 + q.s1) / 2
    for (const [t, face] of [[q.t0 + 1, 1], [q.t1 - 1, -1]]) {
      const p = aterroToWorld(t, sm)
      goals.push({ x: p.x, y: g(p.x, p.z), z: p.z, ry: Math.atan2(-p.tz, p.tx) + (face > 0 ? 0 : Math.PI) })
    }
    for (let k = 0; k < 10; k++) {
      const p = aterroToWorld(q.t0 + 4 + rnd() * (q.t1 - q.t0 - 8), q.s0 + 2 + rnd() * (q.s1 - q.s0 - 4))
      stand(p.x, g(p.x, p.z), p.z, rnd() * 6.28, 'beach', 0.7, 0.25, 0, POSE.play)
    }
  }

  // people about the lawns and the calçadão
  for (let k = 0; k < 120; k++) {
    const p = aterroToWorld(40 + rnd() * (L - 400), -70 + rnd() * 130)
    const what = aterroSurface(p.x, p.z)
    if (what !== 'lawn' && what !== 'calcadao' && what !== 'path') continue
    const group = 1 + Math.floor(rnd() * 3), ry0 = rnd() * 6.28
    for (let i = 0; i < group; i++) {
      const a = ry0 + (i / group) * Math.PI * 2, x = p.x + Math.cos(a) * 0.6, z = p.z + Math.sin(a) * 0.6
      stand(x, g(x, z), z, Math.atan2(p.x - x, p.z - z), 'park', 0.6, 0.12, rnd() < 0.2 ? FLAG.bottle : 0)
    }
  }

  // footbridges over the road: the deck from landing to landing, a ramp down from each beside the road; ridden and
  // walked on (the deck a slab the traffic passes under, the ramps sloping roofs), railed all round but where they join
  for (const t of BRIDGES) {
    const { half } = aterroReach(t), O = aterroToWorld(t, 0), tx = O.tx, tz = O.tz, ry = Math.atan2(-tz, tx)
    const at = (u, s) => ({ x: O.x + tx * u - tz * s, z: O.z + tz * u + tx * s })
    const W = BRIDGE.w, R = BRIDGE.ramp, { e0, e1 } = bridgeBand(half), em = (e0 + e1) / 2
    let road = -Infinity
    for (let s = -e1; s <= e1; s += 2) road = Math.max(road, g(at(0, s).x, at(0, s).z))
    const y = road + BRIDGE.clear
    // a box in the bridge's frame: u0..u1 along, s0..s1 across, its roof `top` (at u1, for a ramp rising `rise` to it)
    const put = (u0, u1, s0, s1, top, shape = {}) => {
      const c = at((u0 + u1) / 2, (s0 + s1) / 2)
      solids.push({ x: c.x, z: c.z, sx: u1 - u0, sz: s1 - s0, ry, top, kind: 'bridge', ...shape })
    }
    const rail = 0.15, ru = W / 2
    put(-ru, ru, -e0, e0, y, { bottom: y - 0.6 }) // the deck
    for (const u of [-ru, ru - rail]) put(u, u + rail, -e0, e0, y + BRIDGE.rail, { bottom: y }) // its rails
    put(-0.5, 0.5, -0.6, 0.6, y - 0.6) // the pier on the median
    const feet = []
    for (const side of [-1, 1]) {
      const lo = side < 0 ? -e1 : e0, hi = side < 0 ? -e0 : e1, out = side < 0 ? lo : hi - rail
      const foot = at(-ru - R, side * em), gy = g(foot.x, foot.z)
      feet.push(gy)
      put(-ru, ru, lo, hi, y) // the landing
      put(-ru, ru, out, out + rail, y + BRIDGE.rail) // its rail on the far side
      put(ru - rail, ru, lo, hi, y + BRIDGE.rail) // and along its end
      put(-ru - R, -ru, lo, hi, y, { rise: y - gy }) // the ramp
      for (const s of [lo, hi - rail]) put(-ru - R, -ru, s, s + rail, y + BRIDGE.rail, { rise: y - gy })
    }
    bridges.push({ t, half, y, x: O.x, z: O.z, tx, tz, e0, e1, feet })
    // someone leaning on the rail looking at the traffic now and then
    if (rnd() < 0.7) { const p = at(ru - 0.5, (rnd() - 0.5) * 2 * half); stand(p.x, y, p.z, Math.atan2(tx, tz), 'promenade', 0.5, 0.15) }
  }

  // the crossings' lights: for each carriageway a pole at the kerb before the zebra, its arm over the lanes, and a post
  // on the median; the traffic stops at the line in front of them (trafficNet.js), on the same cycle
  for (const c of CROSSINGS) {
    const { half } = aterroReach(c), lw = (half - 2.8) / 3, off = crossingOffset(c)
    for (const d of [1, -1]) {
      const t = c - d * (CROSSING.half + 0.9), O = aterroToWorld(t, 0)
      const face = Math.atan2(-d * O.tx, -d * O.tz) // toward the drivers coming
      const pole = aterroToWorld(t, d * (half + 0.9)), py = g(pole.x, pole.z)
      // the arm reaches in from the kerb (-s for the bay side's lanes) to over the middle lane
      signalPost(signals, pole.x, py, pole.z, face, half + 0.9 - (2.4 + 1.5 * lw), d * O.tz, -d * O.tx, 0, off)
      const m = aterroToWorld(t, d * 1.1)
      signalPost(signals, m.x, g(m.x, m.z), m.z, face, 0, d * O.tz, -d * O.tx, 0, off, 3.4)
    }
    // a few people waiting to cross
    for (let k = 0; k < 3; k++) {
      const side = rnd() < 0.5 ? -1 : 1, p = aterroToWorld(c + (rnd() - 0.5) * 3, side * (half + 1.2 + rnd() * 1.5))
      if (rnd() < 0.6) stand(p.x, g(p.x, p.z), p.z, Math.atan2(side * p.tz, -side * p.tx), 'promenade', 0.5, 0.15)
    }
  }

  // ---- the MAM: the long block on its leaning frames, the school block behind ----
  const mam = (() => {
    const c = aterroToWorld(MAM.t, MAM.s), ry = Math.atan2(-c.tz, c.tx), y = Math.max(g(c.x, c.z), 2.5)
    // the ground floor is open but for the glazed lobby and the cores; the frames' feet stand along both sides
    const at = (u, w) => ({ x: c.x + u * Math.cos(ry) + w * Math.sin(ry), z: c.z - u * Math.sin(ry) + w * Math.cos(ry) })
    const lobby = at(0, 0)
    solids.push({ x: lobby.x, z: lobby.z, sx: MAM.L * 0.42, sz: MAM.D - 6, ry, top: y + MAM.H, kind: 'wall' })
    const step = MAM.L / (MAM.frames - 1)
    for (let k = 0; k < MAM.frames; k++) for (const side of [-1, 1]) {
      const p = at(-MAM.L / 2 + k * step, side * (MAM.D / 2 - 1.6))
      solids.push({ x: p.x, z: p.z, sx: 1.0, sz: 1.0, ry, top: y + 3.4, kind: 'wall' })
    }
    const S = MAM.school, sc = at(S.u, S.w)
    solids.push({ x: sc.x, z: sc.z, sx: S.L, sz: S.D, ry, top: y + S.H, kind: 'wall' })
    for (let k = 0; k < 18; k++) {
      const p = at(-MAM.L / 2 + rnd() * MAM.L, -MAM.D / 2 - 3 - rnd() * 6)
      if (aterroSurface(p.x, p.z) === 'plaza') stand(p.x, g(p.x, p.z), p.z, rnd() * 6.28, 'promenade', 0.45, 0.05)
    }
    return { x: c.x, z: c.z, y, ry }
  })()

  // ---- the Monumento aos Pracinhas: its platform, the two pillars and the curved slab between their tops ----
  const pracinhas = (() => {
    const c = aterroToWorld(PRACINHAS.t, PRACINHAS.s), ry = Math.atan2(-c.tz, c.tx), y = g(c.x, c.z), P = PRACINHAS
    const at = (u, w) => ({ x: c.x + u * Math.cos(ry) + w * Math.sin(ry), z: c.z - u * Math.sin(ry) + w * Math.cos(ry) })
    const top = y + P.plinth
    solids.push({ x: c.x, z: c.z, sx: P.L, sz: P.D, ry, top, kind: 'floor' })
    // eight steps up its landward face, the whole width
    const steps = []
    for (let k = 0; k < 8; k++) {
      const w = -P.D / 2 - 3.2 + k * 0.4, sy = y + ((k + 1) * P.plinth) / 8, p = at(0, w + 0.2)
      steps.push({ w, y: sy })
      solids.push({ x: p.x, z: p.z, sx: P.L - 4, sz: 0.41, ry, top: sy, kind: 'floor' })
    }
    for (const u of [-P.gap / 2, P.gap / 2]) {
      const p = at(u, 2)
      solids.push({ x: p.x, z: p.z, sx: 1.4, sz: 2.6, ry, top: top + P.pillar, kind: 'wall' })
    }
    const tomb = at(0, 2), metal = at(-14, 0), group = at(13, -4)
    solids.push({ x: tomb.x, z: tomb.z, sx: 2.6, sz: 1.4, ry, top: top + 0.8, kind: 'prop' })
    solids.push({ x: metal.x, z: metal.z, sx: 2.4, sz: 2.4, ry, top: top + 10, kind: 'wall' })
    solids.push({ x: group.x, z: group.z, sx: 3.2, sz: 2.0, ry, top: top + 4, kind: 'wall' })
    // the guard of honour at the tomb, visitors on the platform
    for (const u of [-2.4, 2.4]) { const p = at(u, -0.4); stand(p.x, top, p.z, ry + Math.PI, 'promenade', 0.9, 0.9) }
    for (let k = 0; k < 10; k++) { const p = at((rnd() - 0.5) * (P.L - 6), (rnd() - 0.5) * (P.D - 6)); stand(p.x, top, p.z, rnd() * 6.28, 'promenade', 0.5, 0.05) }
    return { x: c.x, z: c.z, y, top, ry, steps }
  })()

  // ---- the Marina da Glória: pontoons out from the quay's wall, boats moored along both sides ----
  const pontoons = [], boats = []
  for (const t of MARINA.t) {
    // from the wall out into the basin, straight across the Aterro's frame
    let s0 = 0
    for (let s = 0; s < 200; s += 0.5) { const p = aterroToWorld(t, s); if (bayDist(p.x, p.z) < QUAY.wall + 0.5) { s0 = s; break } }
    if (!s0) continue
    const a = aterroToWorld(t, s0), b = aterroToWorld(t, s0 + MARINA.len), ry = Math.atan2(-a.tz, a.tx)
    pontoons.push({ a, b, ry, t, s0 })
    for (let s = s0 + 5; s < s0 + MARINA.len - 2; s += MARINA.berth) for (const side of [-1, 1]) {
      if (rnd() < 0.12) continue
      const sail = rnd() < 0.55, len = sail ? 9 + rnd() * 4 : 10 + rnd() * 6
      const p = aterroToWorld(t + side * (MARINA.w / 2 + 2.2), s)
      boats.push({ x: p.x, z: p.z, ry: ry + Math.PI / 2 + (rnd() - 0.5) * 0.06, len, sail, c: Math.floor(rnd() * 5) })
    }
  }
  // the yachts moored in Botafogo's cove, all swung to the same breeze, Pão de Açúcar behind them
  for (let k = 0; k < 900 && boats.filter((b) => b.cove).length < 46; k++) {
    const x = 1450 + rnd() * 360, z = -800 + rnd() * 200, sail = rnd() < 0.6, len = sail ? 8 + rnd() * 5 : 9 + rnd() * 7, swing = rnd(), c = Math.floor(rnd() * 5)
    if (bayDist(x, z) > -28 || heightAt(x, z) > -2.5) continue
    if (boats.some((b) => Math.hypot(b.x - x, b.z - z) < 13)) continue
    boats.push({ x, z, ry: 2.4 + (swing - 0.5) * 0.4, len, sail, c, cove: true })
  }

  // ---- the Igreja da Glória on its hill, the stair up to it from the Aterro's side ----
  const gloria = (() => {
    const G = GLORIA_TOP, y = gloriaY()
    const ry = 0.35 // the front toward the bay (local +x faces east-north-east)
    const at = (u, w) => ({ x: G.x + u * Math.cos(ry) + w * Math.sin(ry), z: G.z - u * Math.sin(ry) + w * Math.cos(ry) })
    const nave = at(0, 0), tower = at(10, 0)
    solids.push({ x: nave.x, z: nave.z, sx: 20, sz: 10, ry, top: y + 11, kind: 'wall' })
    solids.push({ x: tower.x, z: tower.z, sx: 4.4, sz: 4.4, ry, top: y + 24, kind: 'wall' })
    // the terrace's balustrade round the hilltop, open where the stair arrives
    const rails = []
    for (let k = 0; k < 20; k++) {
      const a = (k / 20) * Math.PI * 2, b = ((k + 1) / 20) * Math.PI * 2, am = (a + b) / 2
      if (Math.abs(Math.atan2(Math.sin(am), Math.cos(am))) < 0.22) continue // the stair's gap (east, +x)
      const x0 = G.x + Math.cos(a) * G.r, z0 = G.z + Math.sin(a) * G.r, x1 = G.x + Math.cos(b) * G.r, z1 = G.z + Math.sin(b) * G.r
      rails.push([x0, z0, x1, z1])
      solids.push({ x: (x0 + x1) / 2, z: (z0 + z1) / 2, sx: Math.hypot(x1 - x0, z1 - z0) + 0.3, sz: 0.4, ry: Math.atan2(-(z1 - z0), x1 - x0), top: y + 1.0, kind: 'prop' })
    }
    // the stair: from the terrace's edge east down the hill, a tread at a time, a landing every 12 risers
    const steps = [], W = 3.2
    const hi = (x) => Math.max(g(x, G.z - W / 2), g(x, G.z), g(x, G.z + W / 2))
    let x = G.x + G.r - 0.5, sy = y, run = 0
    while (sy > 3.0 && steps.length < 300) {
      const x1 = x + 0.4, want = hi(x1 + 0.2) + 0.05
      let drop = Math.max(0, Math.min(0.2, sy - want))
      if (run >= 12 && drop > 0) { drop = 0; run = 0 } else if (drop > 0) run++
      sy -= drop
      steps.push({ x0: x, x1, y: sy })
      x = x1
      if (drop === 0 && want > sy - 0.05 && steps.length > 20 && hi(x + 3) >= sy - 0.25) break
    }
    for (const st of steps) solids.push({ x: (st.x0 + st.x1) / 2, z: G.z, sx: st.x1 - st.x0 + 0.01, sz: W, ry: 0, top: st.y, kind: 'floor' })
    // its side walls where it stands proud of the hill
    const walls = []
    for (let k = 0; k < steps.length; k += 4) {
      const st = steps[k], end = steps[Math.min(steps.length - 1, k + 3)]
      for (const side of [-1, 1]) {
        const z = G.z + side * (W / 2 + 0.15)
        walls.push({ x0: st.x0, x1: end.x1, z, y0: Math.min(g(st.x0, z), g(end.x1, z)) - 0.5, y1: Math.max(st.y, end.y) + 0.9 })
        solids.push({ x: (st.x0 + end.x1) / 2, z, sx: end.x1 - st.x0, sz: 0.3, ry: 0, top: st.y + 0.9, kind: 'prop' })
      }
    }
    for (let k = 0; k < 8; k++) { const p = at(-6 + rnd() * 6, (rnd() < 0.5 ? -1 : 1) * (7 + rnd() * 3)); stand(p.x, y, p.z, rnd() * 6.28, 'promenade', 0.35, 0.05) }
    return { x: G.x, z: G.z, y, ry, steps, walls, rails, W }
  })()

  return { solids, towers, trees, benches, lamps, crowd, goals, bridges, signals, mam, pracinhas, pontoons, boats, gloria }
}
