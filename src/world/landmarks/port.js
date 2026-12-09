// The old port as plain data (tested in port.test.js; own stream 1815): Praça Mauá and what stands round it, the
// Museu do Amanhã out on Píer Mauá, the Boulevard Olímpico's warehouses and their mural, and Pedra do Sal under the
// Morro da Conceição. portMeshes.js draws it; City.jsx registers its solids, lamps, palms and people.
//
// Praça Mauá (terrain.js MAUA) is a level granite square at the quays' height. On its west side the MAR, the Museu
// de Arte do Rio: the eclectic Palacete Dom João VI on the square and the modernist block behind it on pilotis, the
// two joined under one white canopy that ripples like the sea. At its south corner the A Noite building, Rio's first
// skyscraper, stepping back toward an art deco crown. In the middle Mauá on his column. Out east on the pier the Museu
// do Amanhã: a long glass body under a white roof whose ends reach out to points, spines along its back, pools of
// water round it. North-west along the port quay, warehouses with a mural of faces along the boulevard. Behind the
// MAR the Morro da Conceição with its old houses; on its west flank Pedra do Sal, the granite with steps cut into it
// where samba was born, and under it the Largo João da Baiana, crowded round a samba circle at night.
import { MAUA, mulberry32, DOWNTOWN_HILLS, BAY_SHORE } from '../terrain.js'
import { terrainAt } from '../terrainGrid.js'
import { DECK_Y } from '../quays.js'
import { POSE, FLAG } from '../../people/peoplePlan.js'

/** The pools' coping (its top above the pier) and the water's level under it. */
export const POOL = { coping: 0.55, water: 0.42, lip: 0.6 }
export const MUSEUM = { x0: 3062, x1: 3152, z: -2525, half: 12, H: 9.5, roof: { x0: 3026, x1: 3226, half: 19, edge: 10.5, ridge: 15 } }
export const MAR = {
  palacete: { x0: 2898, x1: 2926, z0: -2532, z1: -2488, H: 15 },
  modern: { x0: 2866, x1: 2896, z0: -2538, z1: -2482, H: 20, pilotis: 4.5 },
  canopy: { x0: 2862, x1: 2930, z0: -2542, z1: -2478, y: 22.5, wave: 1.4 },
}
export const A_NOITE = { x0: 2916, x1: 2944, z0: -2486, z1: -2458, tiers: [[0, 0], [58, 3], [76, 6], [88, 8.5]], top: 97 }
export const STATUE = { x: 2962, z: -2513, column: 12 }
export const PEDRA_DO_SAL = { largo: { x: 2724, z: -2556, r: 13 }, steps: { x0: 2733, x1: 2768, z: -2551, w: 3.2 }, rock: { x0: 2729, x1: 2776, z0: -2562, z1: -2540 } }

const ground = (x, z) => terrainAt(x, z)
/** The lowest ground under a rectangle (a building's floor goes there, its foundation down into the slope). */
function lowest(x0, x1, z0, z1) {
  let m = Infinity
  for (let i = 0; i <= 4; i++) for (let j = 0; j <= 4; j++) m = Math.min(m, ground(x0 + ((x1 - x0) * i) / 4, z0 + ((z1 - z0) * j) / 4))
  return m
}
function highest(x0, x1, z0, z1) {
  let m = -Infinity
  for (let i = 0; i <= 4; i++) for (let j = 0; j <= 4; j++) m = Math.max(m, ground(x0 + ((x1 - x0) * i) / 4, z0 + ((z1 - z0) * j) / 4))
  return m
}

const HOUSE_PAINT = ['#e9c46a', '#f4a6a0', '#8ecae6', '#b7d9a8', '#f1ece0', '#e78f5c', '#c9b3e6', '#f6dd8a', '#a8d5d1', '#efb7c8']
const SHUTTERS = ['#2f6b4f', '#24507a', '#6b4a2f', '#8a3b2c', '#2b5d7a']

/** The museum's roof at a fraction u of its length: half width, edge height and ridge height over the deck. */
export function roofAt(u) {
  const R = MUSEUM.roof, s = Math.sin(Math.PI * Math.min(1, Math.max(0, u)))
  const lift = (1 - s) * (u < 0.5 ? 3.5 : 5.5) // the tips reach up, the bay's further
  return { half: R.half * Math.pow(s, 0.55), edge: R.edge + lift, ridge: R.edge + lift + (R.ridge - R.edge) * Math.pow(s, 0.35) }
}

let PLAN = null
export function port() {
  if (!PLAN) PLAN = planPort()
  return PLAN
}

export function planPort() {
  const rnd = mulberry32(1815)
  const Y = DECK_Y
  const solids = [], palms = [], lamps = [], benches = [], crowd = [], chairs = [], tables = []
  const box = (x0, x1, z0, z1, top, kind = 'wall') => solids.push({ x: (x0 + x1) / 2, z: (z0 + z1) / 2, sx: x1 - x0, sz: z1 - z0, ry: 0, top, kind })

  // ---- Praça Mauá ----
  const P = MAUA
  box(STATUE.x - 2, STATUE.x + 2, STATUE.z - 2, STATUE.z + 2, Y + 2.2, 'prop')
  for (let x = P.x0 + 6; x <= P.x1 - 4; x += 12) {
    for (const z of [P.z0 + 3, P.z1 - 3]) {
      palms.push({ x, y: Y, z, ry: rnd() * 6.28, s: 0.95 + rnd() * 0.2, species: 'palm' })
      solids.push({ x, z, sx: 0.6, sz: 0.6, ry: 0, top: Y + 8, kind: 'tree' })
    }
  }
  for (let x = P.x0 + 12; x <= P.x1 - 10; x += 12) {
    for (const [z, ry] of [[P.z0 + 7, 0], [P.z1 - 7, Math.PI]]) {
      benches.push({ x, y: Y, z, ry })
      solids.push({ x, z, sx: 1.8, sz: 0.6, ry: 0, top: Y + 0.8, kind: 'prop' })
    }
  }
  for (let z = P.z0 + 10; z <= P.z1 - 8; z += 16) for (const x of [P.x0 + 2, P.x1 - 2]) lamps.push({ x, y: Y, z, ry: 0 })
  // people about the square by day, a few at night
  for (let k = 0; k < 22; k++) {
    const x = P.x0 + 8 + rnd() * (P.x1 - P.x0 - 16), z = P.z0 + 10 + rnd() * (P.z1 - P.z0 - 20)
    if (Math.hypot(x - STATUE.x, z - STATUE.z) < 4) continue
    crowd.push({ x, y: Y, z, ry: rnd() * 6.28, pose: POSE.stand, setting: 'park', day: 0.6, night: 0.15, pace: 0.7 + rnd() * 0.6 })
  }

  // ---- the Museu do Amanhã ----
  const M = MUSEUM
  box(M.x0, M.x1, M.z - M.half, M.z + M.half, Y + M.H)
  // its pools: either side of the body and under the bay's cantilever, a stone coping round each; walls to the rider
  const pools = [
    { x0: 3046, x1: 3212, z0: M.z - M.half - 17, z1: M.z - M.half - 3 },
    { x0: 3046, x1: 3212, z0: M.z + M.half + 3, z1: M.z + M.half + 17 },
    { x0: M.x1 + 4, x1: 3214, z0: M.z - M.half + 1, z1: M.z + M.half - 1 },
  ]
  for (const p of pools) box(p.x0, p.x1, p.z0, p.z1, Y + POOL.coping + 0.3, 'wall')
  // the garden between the square and the museum: palms along the pier's edges
  for (let x = 3016; x <= 3044; x += 7) {
    for (const z of [M.z - 20, M.z + 20]) {
      palms.push({ x, y: Y, z, ry: rnd() * 6.28, s: 0.9 + rnd() * 0.2, species: 'palm' })
      solids.push({ x, z, sx: 0.6, sz: 0.6, ry: 0, top: Y + 8, kind: 'tree' })
    }
  }
  for (let x = 3060; x <= 3200; x += 20) for (const z of [M.z - M.half - 19.5, M.z + M.half + 19.5]) lamps.push({ x, y: Y, z, ry: 0 })
  for (let x = 3050; x <= 3210; x += 16) {
    for (const [z, ry] of [[M.z - M.half - 18.2, Math.PI], [M.z + M.half + 18.2, 0]]) {
      benches.push({ x, y: Y, z, ry })
      solids.push({ x, z, sx: 1.8, sz: 0.6, ry: 0, top: Y + 0.8, kind: 'prop' })
    }
  }
  for (let k = 0; k < 26; k++) {
    const side = rnd() < 0.5 ? -1 : 1
    const x = 3010 + rnd() * 200, z = M.z + side * (x < 3044 ? M.half + 13 + rnd() * 5 : M.half + 19 + rnd() * 4)
    crowd.push({ x, y: Y, z, ry: rnd() * 6.28, pose: POSE.stand, setting: 'park', day: 0.55, night: 0.1, pace: 0.7 + rnd() * 0.6 })
  }

  // ---- the MAR ----
  const { palacete: pa, modern: mo, canopy: ca } = MAR
  const marY = lowest(mo.x0, pa.x1, mo.z0, mo.z1)
  box(pa.x0, pa.x1, pa.z0, pa.z1, marY + pa.H)
  box(mo.x0, mo.x1, mo.z0, mo.z1, marY + mo.H)
  // ---- A Noite ----
  const nY = lowest(A_NOITE.x0, A_NOITE.x1, A_NOITE.z0, A_NOITE.z1)
  box(A_NOITE.x0, A_NOITE.x1, A_NOITE.z0, A_NOITE.z1, nY + A_NOITE.top)

  // ---- the Boulevard Olímpico: warehouses along the port quay, the mural on their faces to the water ----
  const qi = BAY_SHORE.findIndex(([x, z]) => x === 2930 && z === -2620)
  const [ax, az] = BAY_SHORE[qi], [bx, bz] = BAY_SHORE[qi + 1]
  const qL = Math.hypot(bx - ax, bz - az), dx = (bx - ax) / qL, dz = (bz - az) / qL
  const nx = dz, nz = -dx // inland, to the left of the shore
  const warehouses = []
  for (let k = 0; k < 4; k++) {
    const s = 22 + k * 50, L = 44, D = 20, off = 42
    const cx = ax + dx * (s + L / 2) + nx * off, cz = az + dz * (s + L / 2) + nz * off
    const y = Math.max(2.2, lowest(cx - 12, cx + 12, cz - 12, cz + 12))
    // turned so its local x runs along the quay and its local +z faces the water (the mural's side)
    warehouses.push({ x: cx, z: cz, y, L, D, H: 9, ry: Math.atan2(-dz, dx), mural: k < 2 })
    solids.push({ x: cx, z: cz, sx: L, sz: D, ry: Math.atan2(-dz, dx), top: y + 9, kind: 'wall' })
  }

  // ---- Pedra do Sal and the Largo João da Baiana ----
  const S = PEDRA_DO_SAL, st = S.steps
  const steps = []
  {
    const h0 = ground(st.x0, st.z), h1 = ground(st.x1, st.z)
    const n = Math.ceil((h1 - h0) / 0.26), run = (st.x1 - st.x0) / n
    let y = h0
    for (let i = 0; i < n; i++) {
      const x = st.x0 + (i + 0.5) * run
      // each step cut into the rock: never under the hillside beside it
      y = Math.max(y + (h1 - h0) / n, ground(x, st.z) + 0.05)
      steps.push({ x, z: st.z, run, w: st.w, y })
      solids.push({ x, z: st.z, sx: run, sz: st.w, ry: 0, top: y, kind: 'floor' })
    }
  }
  // houses round the largo, fronts to it: sobrados of two and three storeys
  const houses = []
  const house = (x, z, w, d, ry, floors) => {
    const c = Math.cos(ry), s = Math.sin(ry)
    const ex = Math.abs(c) * w / 2 + Math.abs(s) * d / 2, ez = Math.abs(s) * w / 2 + Math.abs(c) * d / 2
    const y = lowest(x - ex, x + ex, z - ez, z + ez), top = highest(x - ex, x + ex, z - ez, z + ez)
    const h = Math.max(floors * 3.6, top - y + 3.6)
    houses.push({ x, z, y, w, d, ry, h, floors: Math.round(h / 3.6), paint: HOUSE_PAINT[Math.floor(rnd() * HOUSE_PAINT.length)], shutter: SHUTTERS[Math.floor(rnd() * SHUTTERS.length)], roof: rnd() < 0.8 })
    solids.push({ x, z, sx: w, sz: d, ry, top: y + h, kind: 'wall' })
  }
  const L = S.largo
  for (let k = 0; k < 5; k++) house(L.x - 22 + k * 9.5, L.z - 22, 9, 9, 0, 2 + (rnd() < 0.4 ? 1 : 0)) // north row, facing south (+z)
  for (let k = 0; k < 4; k++) house(L.x - 26, L.z - 12 + k * 9, 9, 9, Math.PI / 2, 2 + (rnd() < 0.4 ? 1 : 0)) // west row, facing east
  for (let k = 0; k < 3; k++) house(L.x - 16 + k * 9.5, L.z + 22, 9, 9, Math.PI, 2 + (rnd() < 0.3 ? 1 : 0)) // south row, facing north
  // the old houses up the Morro da Conceição, round its slopes facing out
  const C = DOWNTOWN_HILLS.conceicao
  for (let ring = 0; ring < 2; ring++) {
    const r = ring === 0 ? 50 : 34, n = ring === 0 ? 18 : 10
    for (let k = 0; k < n; k++) {
      const t = (k / n) * Math.PI * 2 + ring * 0.3 + rnd() * 0.12
      const x = C.x + Math.cos(t) * r, z = C.z + Math.sin(t) * r
      // not on the steps or the largo, nor over the MAR
      if (Math.abs(z - st.z) < 9 && x > st.x0 - 4 && x < st.x1 + 6) continue
      if (x > MAR.modern.x0 - 10) continue
      house(x, z, 8, 8, Math.atan2(Math.cos(t), Math.sin(t)), 2)
    }
  }
  // the samba circle: musicians round a table in the middle of the largo, the crowd standing round them
  const T = { x: L.x + 2, z: L.z }
  tables.push({ x: T.x, y: ground(T.x, T.z), z: T.z, ry: 0 })
  solids.push({ x: T.x, z: T.z, sx: 1.6, sz: 1.6, ry: 0, top: ground(T.x, T.z) + 0.8, kind: 'prop' })
  for (let k = 0; k < 8; k++) {
    const t = (k / 8) * Math.PI * 2, x = T.x + Math.cos(t) * 1.25, z = T.z + Math.sin(t) * 1.25
    const ry = Math.atan2(T.x - x, T.z - z)
    chairs.push({ x, y: ground(x, z), z, ry })
    crowd.push({ x: x - Math.sin(ry) * 0.06, y: ground(x, z), z: z - Math.cos(ry) * 0.06, ry, pose: POSE.sit, setting: 'bar', day: 0.08, night: 0.95, flags: k % 3 === 0 ? FLAG.glass : 0 })
  }
  for (let k = 0; k < 44; k++) {
    const t = rnd() * Math.PI * 2, r = 2.8 + rnd() * 6.5
    const x = T.x + Math.cos(t) * r, z = T.z + Math.sin(t) * r
    const ry = Math.atan2(T.x - x, T.z - z) + (rnd() - 0.5) * 0.9
    crowd.push({ x, y: ground(x, z), z, ry, pose: POSE.stand, setting: 'bar', day: 0.06, night: 0.85, pace: 1 + rnd() * 0.6, flags: rnd() < 0.5 ? FLAG.bottle : 0 })
  }
  lamps.push({ x: L.x - 8, y: ground(L.x - 8, L.z - 8), z: L.z - 8, ry: 0 }, { x: L.x + 10, y: ground(L.x + 10, L.z + 9), z: L.z + 9, ry: 0 })

  return { Y, solids, palms, lamps, benches, crowd, chairs, tables, pools, warehouses, steps, houses, marY, nY, statueY: Y }
}
