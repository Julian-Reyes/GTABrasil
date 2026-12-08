// The Confeitaria Colombo as plain data (tested in halls.test.js; own stream 1894): the Belle Époque confeitaria on
// Rua Gonçalves Dias, open since 1894, and you can walk in. Its block (terrain.js CORE.colombo) is the Colombo with
// old houses on Ouvidor beside it. The salon runs back from the street: the marble counter and its glass cases of
// pastries and the cashier's booth by the doors, round marble tables on bentwood chairs behind, slender iron columns
// holding the gallery round a great opening in the ceiling, and over it the stained-glass skylight; along both long
// walls tall Belgian mirrors in carved jacaranda frames, facing each other so the room goes on and on (colomboMeshes
// draws a mirrored copy of the room behind each wall's glass). A hall in collide.js (addHall): its floor is the ground
// inside, its walls solids with the doors left open. colomboMeshes.js draws it, Halls.jsx its people.
import { CORE, mulberry32, CITY } from '../terrain.js'
import { terrainAt } from '../terrainGrid.js'
import { blockEdges } from '../streetGrid.js'
import { POSE, FLAG, outfit, placeRnd } from '../../people/peoplePlan.js'
import { HOUSE_PAINT, SHUTTERS } from './build.js'

const B = CORE.colombo
const c = Math.round((B.x0 - CITY.x0) / CITY.cell), r = Math.round((B.z0 - CITY.z0) / CITY.cell)
const E = blockEdges(c, r), MX = (B.x0 + B.x1) / 2, MZ = (B.z0 + B.z1) / 2
/** The block's building lines. */
export const COLOMBO_BLOCK = { x0: MX - E.w, x1: MX + E.e, z0: MZ - E.n, z1: MZ + E.s }

/**
 * The building: front (x0) on Gonçalves Dias, z0..z1 across. `wall` thick; the salon `ground` high to the gallery's
 * floor, the gallery level `upper` high to the skylight; the opening in the gallery floor `well`; the doors in the
 * front's middle, `door` wide; the mirrors down both long walls between `mirror` u0..u1 (metres in from the front).
 */
export const COLOMBO = {
  x0: COLOMBO_BLOCK.x0, x1: COLOMBO_BLOCK.x1, z0: COLOMBO_BLOCK.z1 - 18, z1: COLOMBO_BLOCK.z1,
  wall: 0.45, ground: 6.2, upper: 5.4, top: 18, door: 2.8,
  well: { u0: 6.5, u1: 20.5, v: 4.6 }, // the opening: from u0 to u1 in from the front, ±v either side of the middle
  mirror: { u0: 3.2, u1: 22.4, y0: 1.25, y1: 5.3, bay: 2.4 },
}
const C = COLOMBO
export const colomboMid = () => (C.z0 + C.z1) / 2

let PLAN = null
export function colombo() {
  if (!PLAN) PLAN = planColombo()
  return PLAN
}

function highest(x0, x1, z0, z1) {
  let m = -Infinity
  for (let i = 0; i <= 6; i++) for (let j = 0; j <= 6; j++) m = Math.max(m, terrainAt(x0 + ((x1 - x0) * i) / 6, z0 + ((z1 - z0) * j) / 6))
  return m
}

export function planColombo() {
  const rnd = mulberry32(1894)
  const floor = highest(C.x0, C.x1, C.z0, C.z1) + 0.06
  const zm = colomboMid(), w = C.wall
  const ix0 = C.x0 + w, ix1 = C.x1 - w, iz0 = C.z0 + w, iz1 = C.z1 - w // inside the walls
  const solids = [], people = [], items = { tables: [], chairs: [], counters: [], columns: [], chandeliers: [], cases: [] }
  const box = (x0, x1, z0, z1, top, kind = 'wall') => solids.push({ x: (x0 + x1) / 2, z: (z0 + z1) / 2, sx: x1 - x0, sz: z1 - z0, ry: 0, top, kind })
  const roof = floor + C.top

  // the walls: the front either side of the doors, the back, the two sides
  box(C.x0, C.x0 + w, C.z0, zm - C.door / 2, roof)
  box(C.x0, C.x0 + w, zm + C.door / 2, C.z1, roof)
  box(C.x1 - w, C.x1, C.z0, C.z1, roof)
  box(C.x0, C.x1, C.z0, C.z0 + w, roof)
  box(C.x0, C.x1, C.z1 - w, C.z1, roof)
  // steps up to the doors from the sidewalk, if the floor stands above it
  const street = terrainAt(C.x0 - 1.6, zm)
  const rise = floor - street, steps = []
  if (rise > 0.08) {
    const n = Math.ceil(rise / 0.18)
    for (let i = 0; i < n; i++) {
      const y = street + (rise * (i + 1)) / n, x = C.x0 - (n - i) * 0.34
      steps.push({ x: x + 0.17, z: zm, w: C.door + 1.2, run: 0.34, y })
      solids.push({ x: x + 0.17, z: zm, sx: 0.34, sz: C.door + 1.2, ry: 0, top: y, kind: 'floor' })
    }
  }

  // ---- the salon ----
  const U = (u) => C.x0 + u // metres in from the front
  // the counter: marble on carved wood, glass cases of pastries on it, down the north side by the doors; staff behind
  const counter = { x0: U(2.2), x1: U(11.5), z0: iz0 + 1.25, z1: iz0 + 2.05, h: 1.0 }
  items.counters.push(counter)
  box(counter.x0, counter.x1, counter.z0, counter.z1, floor + 1.4, 'prop')
  for (let x = counter.x0 + 1.2; x < counter.x1; x += 2.3) {
    const p = { x, y: floor, z: iz0 + 0.6, ry: 0, pose: [POSE.stand, rnd() * 100, 0.9, 0], staff: true }
    people.push(p)
  }
  // the cashier's booth, carved wood and glass, on the south side by the doors
  const booth = { x0: U(2.4), x1: U(5.2), z0: iz1 - 2.3, z1: iz1 - 0.3 }
  items.booth = booth
  box(booth.x0, booth.x1, booth.z0, booth.z1, floor + 2.6, 'prop')
  people.push({ x: (booth.x0 + booth.x1) / 2, y: floor, z: (booth.z0 + booth.z1) / 2 + 0.3, ry: Math.PI, pose: [POSE.stand, 3, 0.6, 0], staff: true })
  // a second case of sweets along the south side past the booth, a long display cabinet across the back wall
  items.cases.push({ x0: U(6.2), x1: U(11.5), z0: iz1 - 1.9, z1: iz1 - 1.1, h: 1.0 })
  box(U(6.2), U(11.5), iz1 - 1.9, iz1 - 1.1, floor + 1.4, 'prop')
  people.push({ x: U(8.8), y: floor, z: iz1 - 0.5, ry: Math.PI, pose: [POSE.stand, 7, 0.8, 0], staff: true })
  items.cabinet = { x0: ix1 - 0.9, x1: ix1, z0: zm - 6, z1: zm + 6, h: 4.2 }
  box(ix1 - 0.9, ix1, zm - 6, zm + 6, floor + 4.2, 'prop')
  // customers at the counter
  for (let x = counter.x0 + 0.8; x < counter.x1 - 0.5; x += 1.6 + rnd()) {
    if (rnd() < 0.4) continue
    people.push({ x, y: floor, z: counter.z1 + 0.55, ry: Math.PI, pose: [POSE.stand, rnd() * 100, 0.6 + rnd() * 0.4, 0], day: rnd() < 0.85, night: rnd() < 0.45 })
  }
  // the columns at the opening's corners and halfway along it
  for (const u of [C.well.u0, (C.well.u0 + C.well.u1) / 2, C.well.u1]) for (const s of [-1, 1]) {
    items.columns.push({ x: U(u), z: zm + s * C.well.v })
    solids.push({ x: U(u), z: zm + s * C.well.v, sx: 0.5, sz: 0.5, ry: 0, top: floor + C.ground, kind: 'prop' })
  }
  // the tables: round marble on iron, two bentwood chairs each, filling the back of the salon and the gallery
  const table = (x, z, y, level) => {
    items.tables.push({ x, z, y })
    solids.push({ x, z, sx: 0.7, sz: 0.7, ry: 0, top: y + 0.76, kind: level ? 'none' : 'prop' })
    const n = rnd() < 0.4 ? 3 : 2
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2 + rnd() * 0.6, cx = x + Math.cos(a) * 0.72, cz = z + Math.sin(a) * 0.72
      const ry = Math.atan2(x - cx, z - cz)
      items.chairs.push({ x: cx, z: cz, y, ry })
      const day = rnd() < (level ? 0.6 : 0.8), night = rnd() < (level ? 0.25 : 0.5)
      people.push({ x: cx - Math.sin(ry) * 0.06, y, z: cz - Math.cos(ry) * 0.06, ry, pose: [POSE.sit, rnd() * 100, 1, rnd() < 0.5 ? FLAG.glass : 0], day, night })
    }
  }
  for (let u = 13.2; u <= 21.8; u += 2.9) for (const v of [-6.2, -3.0, 0, 3.0, 6.2]) {
    if (Math.abs(v) < 4.4 && u > C.well.u0 && u < C.well.u1) {
      if (Math.abs(v) < 0.1) table(U(u), zm, floor, false) // the middle row, under the opening
      continue
    }
    table(U(u), zm + v, floor, false)
  }
  for (const u of [8.4, 11.2]) table(U(u), zm, floor, false)
  // up on the gallery, round the opening
  const gy = floor + C.ground
  for (let u = 7.5; u <= 20; u += 3.1) for (const s of [-1, 1]) table(U(u), zm + s * (C.well.v + 2.1), gy, true)
  // chandeliers: one under the gallery at each corner of the salon, the great one hanging in the opening
  for (const u of [3.5, 23]) for (const s of [-1, 1]) items.chandeliers.push({ x: U(u - 0.3), z: zm + s * 5.5, y: floor + C.ground - 0.4, size: 0.8 })
  items.chandeliers.push({ x: U((C.well.u0 + C.well.u1) / 2), z: zm, y: gy + C.upper - 1.6, size: 1.6 })

  // looks: the staff in white, the customers dressed for town
  for (const p of people) {
    const rnd2 = placeRnd(p.x, p.z, 21)
    p.look = outfit(rnd2, 'park')
    if (p.staff) {
      p.look.shirt = 0xf3f1ec
      p.look.pants = 0x1d1d1f
      p.day = p.night = true
    }
  }

  // ---- the rest of the block: old houses on Ouvidor (north), their fronts to it ----
  const houses = [], K = COLOMBO_BLOCK
  const n = 3, len = K.x1 - K.x0, depth = C.z0 - K.z0
  for (let k = 0; k < n; k++) {
    const x0 = K.x0 + (len * k) / n, x1 = K.x0 + (len * (k + 1)) / n
    const y = highest(x0, x1, K.z0, C.z0)
    const h = { x: (x0 + x1) / 2, z: (K.z0 + C.z0) / 2, y: y - 0.3, w: x1 - x0, d: depth, ry: Math.PI, h: 7.4 + Math.floor(rnd() * 3) * 3.6, paint: HOUSE_PAINT[Math.floor(rnd() * HOUSE_PAINT.length)], shutter: SHUTTERS[Math.floor(rnd() * SHUTTERS.length)], roof: rnd() < 0.5, shop: true, balcony: rnd() < 0.7, faces: [0, ...(k === 0 ? [1] : k === n - 1 ? [3] : [])] }
    h.floors = Math.round(h.h / 3.6)
    houses.push(h)
    box(x0, x1, K.z0, C.z0, y + h.h)
  }

  const hall = { x: (ix0 + ix1) / 2, z: (iz0 + iz1) / 2, hx: (ix1 - ix0) / 2, hz: (iz1 - iz0) / 2, c: 1, s: 0, floor, ceiling: floor + C.ground + C.upper - 0.2, roof }
  return { floor, roof, hall, solids: solids.filter((s) => s.kind !== 'none'), people, items, steps, houses, inner: { ix0, ix1, iz0, iz1 } }
}
