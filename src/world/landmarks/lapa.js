// Lapa as plain data (tested in lapa.test.js; own stream 1750, the year the aqueduct was finished): the Arcos da Lapa
// striding along the esplanade from the foot of Santa Teresa to the tram's Carioca station, two tiers of arches
// carrying the track (the bonde runs on them: bonde.js); the Catedral Metropolitana's cone on its plaza opening onto
// the esplanade, its bell tower beside it; the Circo Voador's white canopy; the Escadaria Selarón climbing the hill
// from Rua Joaquim Silva between tiled walls and painted houses; and Lapa at night, crowds under the arches and along
// Mem de Sá. lapaMeshes.js draws it; City.jsx registers its solids, lamps, trees and people. The esplanade and the
// plaza are terrain.js squares (LARGO_ARCOS, CATEDRAL_PLAZA), their cells CORE; the hill's places LAPA_HILL.
import { CORE, LARGO_ARCOS, CATEDRAL_PLAZA, squareY, mulberry32 } from '../terrain.js'
import { terrainAt } from '../terrainGrid.js'
import { POSE, FLAG } from '../../people/peoplePlan.js'
import { HOUSE_PAINT, SHUTTERS } from './build.js'

/**
 * The Arcos: along z, from the east end `x1` (into the station) west to where the deck meets the hill. Bays of `bay`
 * metres, piers `pier` thick, `W` across; the deck `deck` over the esplanade. Below the deck: the upper tier's
 * arches (`upper`: their foot and crown under the deck), a band, the lower tier's (`lower`: crown under the deck).
 */
export const ARCOS = { z: -1875, x1: 2584, W: 4.2, bay: 6, pier: 1.7, deck: 17.6, upper: { foot: 6.6, crown: 1.5 }, lower: { crown: 7.6 } }
/** The tram's Carioca station at the Arcos' east end: its platform at the deck, its hall below opening south. */
export const CARIOCA = { x0: 2584, x1: 2612, z0: -1886, z1: -1864 }
/** The Catedral: a truncated cone on the plaza, base radius `r0`, top `r1`, `H` high; the bell tower apart. */
export const CATEDRAL = { x: 2492, z: -1933, r0: 19.5, r1: 10.5, H: 46, tower: { x: 2521, z: -1962, half: 2.2, H: 30 } }
/** The Circo Voador: a ring of masts carrying a white membrane over its arena. */
export const CIRCO = { x: 2555, z: -1833, r: 15, H: 13 }
/** The Selarón steps: from the kerb of Rua Joaquim Silva (`x0`) west up the hill, `W` wide between their walls. */
export const SELARON = { x0: 2444.5, z: -1795, W: 3.6, tread: 0.42, rise: 0.21, wall: 1.3 }

const ground = (x, z) => terrainAt(x, z)

let PLAN = null
export function lapa() {
  if (!PLAN) PLAN = planLapa()
  return PLAN
}

/** The deck's height: the esplanade's level plus the deck's. */
export function deckY() {
  return squareY(LARGO_ARCOS) + ARCOS.deck
}

/** Where the deck meets the hill: the first x west of the esplanade where the ground comes up to just under it. */
export function arcosWest() {
  const top = deckY()
  for (let x = LARGO_ARCOS.x0; x > LARGO_ARCOS.x0 - 140; x -= 0.5) {
    if (Math.max(ground(x, ARCOS.z - ARCOS.W / 2), ground(x, ARCOS.z + ARCOS.W / 2)) > top - 0.9) return x
  }
  return LARGO_ARCOS.x0 - 140
}

/** The Arcos' bays from east to west: each pier's middle and the ground under the bay west of it. */
export function arcosBays() {
  const x0 = arcosWest(), piers = []
  for (let x = ARCOS.x1 - ARCOS.pier / 2; x > x0; x -= ARCOS.bay) piers.push(x)
  piers.push(x0 + ARCOS.pier / 2)
  return { x0, piers }
}

/** The Selarón's treads, bottom to top: [{ x0, x1, y }] (x0 the lower edge, east), following the hill. */
export function selaronSteps() {
  const S = SELARON, steps = []
  const hi = (x) => Math.max(ground(x, S.z - S.W / 2), ground(x, S.z), ground(x, S.z + S.W / 2))
  let x = S.x0, landing = 0
  // the bottom tread one riser over the street; then up the hill a tread at a time, a landing every 14 risers
  let y = ground(S.x0 + 2.5, S.z) + 0.18
  for (let k = 0; k < 400; k++) {
    const x1 = x - S.tread
    const want = hi(x1 - S.tread * 0.5) + 0.06
    if (want <= y + 0.02 && k > 4 && hi(x1 - 3) < y + 0.3) break // the hill has levelled off: the top
    let rise = Math.max(0, Math.min(S.rise, want - y))
    if (landing >= 14 && rise > 0) { rise = 0; landing = 0 } else if (rise > 0) landing++
    y += rise
    steps.push({ x0: x, x1, y })
    x = x1
    if (steps.length > 60 && rise === 0 && want < y - 0.2) break
  }
  // a last landing at the top, a little longer
  const last = steps.at(-1)
  steps.push({ x0: last.x1, x1: last.x1 - 2.4, y: last.y })
  return steps
}

export function planLapa() {
  const rnd = mulberry32(1750)
  const Y = squareY(LARGO_ARCOS), top = deckY(), A = ARCOS
  const solids = [], lamps = [], trees = [], benches = [], crowd = [], chairs = [], tables = [], houses = []
  const box = (x0, x1, z0, z1, t, kind = 'wall', ry = 0) => solids.push({ x: (x0 + x1) / 2, z: (z0 + z1) / 2, sx: x1 - x0, sz: z1 - z0, ry, top: t, kind })
  const stand = (x, y, z, ry, setting, day, night, flags = 0) => crowd.push({ x, y, z, ry, pose: POSE.stand, setting, day, night, pace: 0.7 + rnd() * 0.6, flags })

  // ---- the Arcos: the piers are walls up to the deck, the bays between them open under their arches ----
  const bays = arcosBays()
  const pierTop = top + 1.1 // the parapet
  for (const x of bays.piers) box(x - A.pier / 2, x + A.pier / 2, A.z - A.W / 2, A.z + A.W / 2, pierTop)
  // where the hill rises into the lower arches, the bay is walled up (lapaMeshes.js draws it so)
  const openings = []
  for (let k = 0; k < bays.piers.length - 1; k++) {
    const e = bays.piers[k] - A.pier / 2, w = bays.piers[k + 1] + A.pier / 2
    const g = Math.max(ground(e, A.z), ground(w, A.z), ground((e + w) / 2, A.z))
    const spring = top - A.lower.crown - (e - w) / 2
    const open = g < spring - 1.5
    openings.push({ e, w, open, g })
    if (!open) box(w, e, A.z - A.W / 2, A.z + A.W / 2, pierTop)
  }
  // the station at the east end
  const C = CARIOCA
  box(C.x0, C.x1, C.z0, C.z1, top + 6)
  // ---- the esplanade: lamps along both sides of the arches, a few trees at its ends, benches ----
  const L = LARGO_ARCOS
  for (let x = L.x0 + 14; x < C.x0 - 4; x += 18) for (const z of [L.z0 + 2.5, L.z1 - 2.5]) lamps.push({ x, y: Y, z, ry: 0 })
  for (const [x, z] of [[L.x0 + 6, L.z1 - 4], [L.x0 + 6, L.z0 + 4], [C.x0 - 8, L.z1 - 4]]) {
    trees.push({ x, y: Y, z, ry: rnd() * 6.28, s: 0.9 + rnd() * 0.3, species: 'amendoeira' })
    solids.push({ x, z, sx: 0.6, sz: 0.6, ry: 0, top: Y + 6, kind: 'tree' })
  }
  for (let x = L.x0 + 22; x < C.x0 - 10; x += 27) for (const z of [L.z0 + 1.2, L.z1 - 1.2]) {
    const ry = z < A.z ? 0 : Math.PI
    benches.push({ x, y: Y, z, ry })
    solids.push({ x, z, sx: 1.8, sz: 0.6, ry, top: Y + 0.8, kind: 'prop' })
  }
  // Lapa's night under the arches: knots of people talking and drinking all along, a few by day
  for (let k = 0; k < 90; k++) {
    const x = L.x0 + 8 + rnd() * (C.x0 - L.x0 - 14), side = rnd() < 0.5 ? -1 : 1
    const z = A.z + side * (A.W / 2 + 1.5 + rnd() * (L.z1 - A.z - A.W / 2 - 3.5))
    if (bays.piers.some((p) => Math.abs(p - x) < 1.4) && Math.abs(z - A.z) < A.W / 2 + 0.6) continue
    const group = 1 + Math.floor(rnd() * 3), ry0 = rnd() * 6.28
    for (let g = 0; g < group; g++) {
      const a = ry0 + (g / group) * Math.PI * 2
      const gx = x + Math.cos(a) * 0.55, gz = z + Math.sin(a) * 0.55
      stand(gx, Y, gz, Math.atan2(x - gx, z - gz), 'bar', 0.06, 0.8, rnd() < 0.55 ? FLAG.bottle : 0)
    }
  }
  // a few people under the arches by day, crossing
  for (let k = 0; k < 12; k++) stand(L.x0 + 10 + rnd() * (C.x0 - L.x0 - 20), Y, A.z + (rnd() - 0.5) * 20, rnd() * 6.28, 'park', 0.5, 0.1)

  // ---- the Catedral and its bell tower on the plaza ----
  const K = CATEDRAL, P = CATEDRAL_PLAZA
  const R = K.r0 * Math.cos(Math.PI / 8) // an octagon inside the circle, as four strips flat to flat
  for (let k = 0; k < 4; k++) solids.push({ x: K.x, z: K.z, sx: R * 2, sz: R * 2 * Math.tan(Math.PI / 8), ry: (k * Math.PI) / 4, top: Y + K.H, kind: 'wall' })
  const T = K.tower
  box(T.x - T.half, T.x + T.half, T.z - T.half, T.z + T.half, Y + T.H)
  for (let x = P.x0 + 6; x <= P.x1 - 4; x += 17) lamps.push({ x, y: Y, z: P.z0 + 3, ry: 0 })
  for (let z = P.z0 + 14; z <= P.z1 - 10; z += 16) for (const x of [P.x0 + 3, P.x1 - 3]) lamps.push({ x, y: Y, z, ry: 0 })
  for (let k = 0; k < 16; k++) {
    const a = rnd() * Math.PI * 2, r = K.r0 + 3 + rnd() * 9
    const x = K.x + Math.cos(a) * r, z = K.z + Math.sin(a) * r
    if (x < P.x0 + 1 || x > P.x1 - 1 || z < P.z0 + 1 || z > P.z1 - 1) continue
    stand(x, Y, z, Math.atan2(K.x - x, K.z - z) + (rnd() - 0.5), 'park', 0.55, 0.08)
  }

  // ---- the Circo Voador ----
  const V = CIRCO, vY = squareY(LARGO_ARCOS)
  const cv = CORE.circo
  const cvY = Math.max(ground(cv.x0 + 5, cv.z0 + 5), ground(cv.x1 - 5, cv.z1 - 5), ground(V.x, V.z)) + 0.03
  // its ring wall, open toward the esplanade; the masts round it
  const masts = []
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2 + Math.PI / 8
    masts.push({ x: V.x + Math.cos(a) * V.r, z: V.z + Math.sin(a) * V.r })
  }
  for (const m of masts) solids.push({ x: m.x, z: m.z, sx: 0.5, sz: 0.5, ry: 0, top: cvY + V.H + 2, kind: 'prop' })
  for (let k = 0; k < 16; k++) {
    const a0 = (k / 16) * Math.PI * 2, a1 = ((k + 1) / 16) * Math.PI * 2, am = (a0 + a1) / 2
    if (Math.abs(Math.atan2(Math.sin(am + Math.PI / 2), Math.cos(am + Math.PI / 2))) < 0.5) continue // the gate, facing the esplanade (-z)
    const r = V.r - 1, x = V.x + Math.cos(am) * r, z = V.z + Math.sin(am) * r
    solids.push({ x, z, sx: 0.4, sz: (2 * Math.PI * r) / 16 + 0.2, ry: -am, top: cvY + 3, kind: 'wall' })
  }
  // a crowd inside at night (a show on), a queue at its gate
  for (let k = 0; k < 40; k++) {
    const a = rnd() * Math.PI * 2, r = Math.sqrt(rnd()) * (V.r - 3)
    stand(V.x + Math.cos(a) * r, cvY, V.z + 2 + Math.sin(a) * r * 0.8, -Math.PI / 2 + Math.PI + (rnd() - 0.5), 'bar', 0, 0.9, rnd() < 0.4 ? FLAG.bottle : 0)
  }
  for (let k = 0; k < 10; k++) stand(V.x - 6 + k * 1.2, vY, cv.z0 - 1.5, Math.PI, 'bar', 0.05, 0.85)

  // ---- the Selarón steps: treads as floors, tiled walls each side, houses beside them climbing the hill ----
  const S = SELARON, steps = selaronSteps()
  for (const st of steps) solids.push({ x: (st.x0 + st.x1) / 2, z: S.z, sx: st.x0 - st.x1 + 0.02, sz: S.W, ry: 0, top: st.y, kind: 'floor' })
  // the walls, in pieces 3 m long so their tops follow the steps
  const walls = []
  for (let k = 0; k < steps.length; k += 7) {
    const run = steps.slice(k, k + 8), a = run[0].x0, b = run.at(-1).x1
    const lo = run[0].y, hi = run.at(-1).y
    for (const side of [-1, 1]) {
      const z = S.z + side * (S.W / 2 + 0.2)
      walls.push({ x0: b, x1: a, z, y0: lo, y1: hi, side })
      solids.push({ x: (a + b) / 2, z, sx: a - b, sz: 0.4, ry: 0, top: hi + S.wall, kind: 'wall' })
    }
  }
  // houses either side, stepping up the hill with the stairs, fronts on them
  const yAt = (x) => {
    for (const st of steps) if (x <= st.x0 && x >= st.x1) return st.y
    return x > steps[0].x0 ? steps[0].y : steps.at(-1).y
  }
  for (const side of [-1, 1]) {
    let x = S.x0 - 1.5
    while (x > steps.at(-1).x1 + 6) {
      const w = 5 + rnd() * 2.5, d = 7 + rnd() * 2
      const cx = x - w / 2, cz = S.z + side * (S.W / 2 + 0.45 + d / 2)
      const floor = yAt(cx)
      const floors = 2 + (rnd() < 0.4 ? 1 : 0), h = 0.4 + floors * 3.3
      houses.push({ x: cx, z: cz, y: floor, w, d, ry: side > 0 ? Math.PI : 0, h, floors, paint: HOUSE_PAINT[Math.floor(rnd() * HOUSE_PAINT.length)], shutter: SHUTTERS[Math.floor(rnd() * SHUTTERS.length)], roof: rnd() < 0.7, faces: [0, 1, 3], shop: false, balcony: rnd() < 0.5, seed: 1750 + houses.length, base: Math.min(ground(cx - w / 2, cz), ground(cx + w / 2, cz), ground(cx, cz + side * d / 2)) - 0.5 })
      solids.push({ x: cx, z: cz, sx: w, sz: d, ry: 0, top: floor + h, kind: 'wall' })
      x -= w + 0.3
    }
  }
  // tourists posing on the steps by day, a few sitting on them at night
  for (let k = 0; k < 18; k++) {
    const st = steps[Math.floor(rnd() * steps.length)]
    const x = (st.x0 + st.x1) / 2, z = S.z + (rnd() - 0.5) * (S.W - 1)
    if (rnd() < 0.7) stand(x, st.y, z, Math.PI / 2 + (rnd() - 0.5) * 1.2, 'park', 0.7, 0.15)
    else crowd.push({ x, y: st.y, z, ry: Math.PI / 2, pose: POSE.sit, setting: 'park', day: 0.2, night: 0.5, flags: rnd() < 0.5 ? FLAG.bottle : 0 })
  }
  lamps.push({ x: S.x0 - 0.6, y: steps[0].y, z: S.z - S.W / 2 - 0.1, ry: 0 })

  // ---- Lapa's night along Mem de Sá (z -1812): standing crowds on both sidewalks, bar tables out ----
  for (let k = 0; k < 70; k++) {
    const x = 2456 + rnd() * 156, side = rnd() < 0.5 ? -1 : 1
    const z = -1812 + side * (6.5 + 0.8 + rnd() * 1.6)
    stand(x, ground(x, z), z, rnd() * 6.28, 'bar', 0.04, 0.75, rnd() < 0.6 ? FLAG.bottle : 0)
  }

  return { Y, top, cvY, bays, openings, steps, walls, masts, solids, lamps, trees, benches, crowd, chairs, tables, houses }
}
