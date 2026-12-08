// The historic core round Praça XV as plain data (tested in historic.test.js; own stream 1808): the square on the
// water with the Paço Imperial, the Chafariz do Mestre Valentim and General Osório on his horse; the ferry station on
// the quay with a ferry at its berth; the Carmo churches across Rua Primeiro de Março; the Arco do Teles opening off
// the square into the Travessa do Comércio, its bars' tables out in the lane at night; and Candelária on its island
// at the head of Avenida Presidente Vargas. historicMeshes.js draws it; City.jsx registers its solids, lamps, palms
// and people. The blocks are terrain.js CORE; the paving PRACA_XV and CANDELARIA (level squares).
import { CORE, PRACA_XV, CANDELARIA, squareY, mulberry32 } from '../terrain.js'
import { terrainAt } from '../terrainGrid.js'
import { POSE, FLAG } from '../../people/peoplePlan.js'
import { HOUSE_PAINT, SHUTTERS } from './build.js'

export const PACO = { x0: 2919, x1: 2946, z0: -2080, z1: -2031, H: 11.5, court: 8 }
export const CHAFARIZ = { x: 2992, z: -2046, half: 3.4, H: 7.5, spire: 5 }
export const OSORIO = { x: 2972, z: -2078, plinth: 5.5 }
export const BARCAS = { x0: 3022, x1: 3046, z0: -2032, z1: -2004, H: 12 }
export const FERRY = { x: 3067, z: -2018, ry: 1.344, L: 44, W: 12 } // moored at the quay wall, along it
export const CARMO = {
  se: { x0: 2876, x1: 2904, z0: -2100, z1: -2080, H: 18, tower: { z: -2097, half: 3.4, H: 34 } },
  ordem: { x0: 2876, x1: 2904, z0: -2078, z1: -2059, H: 17, towers: [-2075.5, -2061.5], half: 2.6, tH: 27 },
}
export const TELES = { front: -2108, back: -2143, x0: 2917, x1: 2947.5, lane: [2931.5, 2936.5], arch: { h: 5.6 }, row: 12 }
export const CHURCH = { x0: 2880, x1: 2932, z: -2190, nave: 11, H: 21, transept: { x0: 2893, x1: 2907, half: 15 }, dome: { x: 2900, r: 8.5, drum: 8, top: 47 }, towers: { x: 2929, dz: 8.5, half: 3.6, H: 40 } }

const ground = (x, z) => terrainAt(x, z)
function highest(x0, x1, z0, z1) {
  let m = -Infinity
  for (let i = 0; i <= 4; i++) for (let j = 0; j <= 4; j++) m = Math.max(m, ground(x0 + ((x1 - x0) * i) / 4, z0 + ((z1 - z0) * j) / 4))
  return m
}

let PLAN = null
export function historic() {
  if (!PLAN) PLAN = planHistoric()
  return PLAN
}

export function planHistoric() {
  const rnd = mulberry32(1808)
  const Y = PRACA_XV.y, cY = squareY(CANDELARIA)
  const solids = [], palms = [], lamps = [], benches = [], crowd = [], chairs = [], tables = [], houses = []
  const box = (x0, x1, z0, z1, top, kind = 'wall') => solids.push({ x: (x0 + x1) / 2, z: (z0 + z1) / 2, sx: x1 - x0, sz: z1 - z0, ry: 0, top, kind })
  const stand = (x, y, z, ry, setting, day, night, flags = 0) => crowd.push({ x, y, z, ry, pose: POSE.stand, setting, day, night, pace: 0.7 + rnd() * 0.6, flags })

  // ---- Praça XV ----
  const P = PRACA_XV
  box(PACO.x0, PACO.x1, PACO.z0, PACO.z1, Y + PACO.H + 3)
  box(CHAFARIZ.x - CHAFARIZ.half, CHAFARIZ.x + CHAFARIZ.half, CHAFARIZ.z - CHAFARIZ.half, CHAFARIZ.z + CHAFARIZ.half, Y + CHAFARIZ.H)
  box(OSORIO.x - 2.2, OSORIO.x + 2.2, OSORIO.z - 1.4, OSORIO.z + 1.4, Y + OSORIO.plinth, 'prop')
  // imperial palms along the water's side, and a line of them in front of the Paço
  for (let z = P.z0 + 6; z <= P.z1 - 4; z += 9) palms.push({ x: P.x1 - 3, y: Y, z, ry: rnd() * 6.28, s: 1.15 + rnd() * 0.2, species: 'palm' })
  for (let z = PACO.z0 + 4; z <= PACO.z1 - 2; z += 10) palms.push({ x: PACO.x1 + 7, y: Y, z, ry: rnd() * 6.28, s: 1.2 + rnd() * 0.15, species: 'palm' })
  for (const p of palms) solids.push({ x: p.x, z: p.z, sx: 0.6, sz: 0.6, ry: 0, top: Y + 8, kind: 'tree' })
  for (let z = P.z0 + 10; z <= P.z1 - 6; z += 15) for (const x of [PACO.x1 + 3, P.x1 - 7]) lamps.push({ x, y: Y, z, ry: 0 })
  for (let x = PACO.x1 + 14; x <= P.x1 - 12; x += 13) lamps.push({ x, y: Y, z: P.z0 + 4, ry: 0 }, { x, y: Y, z: P.z1 - 3, ry: 0 })
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2, x = OSORIO.x + Math.cos(a) * 8, z = OSORIO.z + Math.sin(a) * 8
    benches.push({ x, y: Y, z, ry: Math.atan2(x - OSORIO.x, z - OSORIO.z) })
    solids.push({ x, z, sx: 1.8, sz: 0.6, ry: Math.atan2(x - OSORIO.x, z - OSORIO.z), top: Y + 0.8, kind: 'prop' })
  }
  for (let k = 0; k < 34; k++) {
    const x = PACO.x1 + 6 + rnd() * (P.x1 - PACO.x1 - 12), z = P.z0 + 6 + rnd() * (P.z1 - P.z0 - 10)
    if (Math.hypot(x - CHAFARIZ.x, z - CHAFARIZ.z) < 6 || Math.hypot(x - OSORIO.x, z - OSORIO.z) < 4) continue
    stand(x, Y, z, rnd() * 6.28, 'park', 0.6, 0.12)
  }

  // ---- the ferry station on the quay, a queue at its doors by day ----
  const bY = highest(BARCAS.x0, BARCAS.x1, BARCAS.z0, BARCAS.z1) + 0.03
  box(BARCAS.x0, BARCAS.x1, BARCAS.z0, BARCAS.z1, bY + BARCAS.H)
  for (let k = 0; k < 14; k++) stand(BARCAS.x0 + 6 + (k % 7) * 1.4 + rnd() * 0.3, Math.max(Y, bY), BARCAS.z0 - 1.5 - Math.floor(k / 7) * 1.2, Math.PI, 'promenade', 0.65, 0.3)

  // ---- the Carmo churches, fronts on Primeiro de Março ----
  const { se, ordem } = CARMO
  const sY = highest(se.x0, ordem.x1, se.z0, ordem.z1) - 0.4
  box(se.x0, se.x1, se.z0, se.z1, sY + se.H)
  box(se.x1 - 2 * se.tower.half, se.x1, se.tower.z - se.tower.half, se.tower.z + se.tower.half, sY + se.tower.H)
  box(ordem.x0, ordem.x1, ordem.z0, ordem.z1, sY + ordem.H)

  // ---- the Arco do Teles and the Travessa do Comércio ----
  const T = TELES, [l0, l1] = T.lane, tY = highest(T.x0, T.x1, T.back, T.front)
  // the row on the square: three houses and the arch's, three storeys, shops below
  const front = [[T.x0, l0 - 1.5], [l0 - 1.5, l1 + 1.5], [l1 + 1.5, T.x1]]
  front.forEach(([x0, x1], k) => {
    const arch = k === 1
    const h = { x: (x0 + x1) / 2, z: T.front - T.row / 2, y: tY, w: x1 - x0, d: T.row, ry: 0, h: arch ? 13.5 : 11.2, floors: 3, paint: arch ? '#f3eee2' : HOUSE_PAINT[Math.floor(rnd() * HOUSE_PAINT.length)], shutter: SHUTTERS[Math.floor(rnd() * SHUTTERS.length)], roof: true, faces: k === 0 ? [0, 3] : k === 2 ? [0, 1] : [0, 2], shop: !arch, balcony: true, passage: arch ? { a0: -(l1 - l0) / 2, a1: (l1 - l0) / 2, top: T.arch.h } : null }
    houses.push(h)
    if (arch) {
      // the passage under it: a solid either side, the floors above it left to the eye
      box(x0, l0, T.front - T.row, T.front, tY + h.h)
      box(l1, x1, T.front - T.row, T.front, tY + h.h)
    } else box(x0, x1, T.front - T.row, T.front, tY + h.h)
  })
  // the lane's houses, fronts on it, bars below
  const laneHouses = []
  for (const [x0, x1, ry] of [[T.x0, l0, Math.PI / 2], [l1, T.x1, -Math.PI / 2]]) {
    const n = 3, len = (T.front - T.row) - T.back
    for (let k = 0; k < n; k++) {
      const z0 = T.back + (len * k) / n, z1 = T.back + (len * (k + 1)) / n
      const outer = ry > 0 ? 1 : 3 // the northern end's side, onto Candelária's island, has windows too
      const h = { x: (x0 + x1) / 2, z: (z0 + z1) / 2, y: tY, w: z1 - z0, d: x1 - x0, ry, h: 7.6 + Math.floor(rnd() * 2) * 3.6, floors: 2, paint: HOUSE_PAINT[Math.floor(rnd() * HOUSE_PAINT.length)], shutter: SHUTTERS[Math.floor(rnd() * SHUTTERS.length)], roof: rnd() < 0.7, faces: [0, 2, ...(k === 0 ? [outer] : [])], shop: true, balcony: rnd() < 0.6 }
      h.floors = Math.round(h.h / 3.6)
      houses.push(h)
      laneHouses.push(h)
      box(x0, x1, z0, z1, tY + h.h)
    }
  }
  // the bars' tables down the lane, a few people standing at the doors; busy at night
  for (let z = T.back + 3; z < T.front - T.row - 2; z += 3.2) {
    for (const x of [l0 + 1.1, l1 - 1.1]) {
      const y = ground(x, z)
      tables.push({ x, y, z, ry: 0 })
      solids.push({ x, z, sx: 0.8, sz: 0.8, ry: 0, top: y + 0.75, kind: 'prop' })
      for (const dz of [-0.62, 0.62]) {
        const ry = dz > 0 ? Math.PI : 0
        chairs.push({ x, y, z: z + dz, ry })
        crowd.push({ x, y, z: z + dz * 1.1, ry, pose: POSE.sit, setting: 'bar', day: 0.25, night: 0.85, flags: rnd() < 0.7 ? FLAG.glass : 0 })
      }
    }
  }
  for (let k = 0; k < 16; k++) {
    const z = T.back + 2 + rnd() * (T.front - T.row - T.back - 4), x = (l0 + l1) / 2 + (rnd() - 0.5) * 1.4
    stand(x, ground(x, z), z, rnd() * 6.28, 'bar', 0.15, 0.75, rnd() < 0.6 ? FLAG.bottle : 0)
  }
  for (let z = T.back + 5; z < T.front - T.row; z += 9) lamps.push({ x: l0 + 0.3, y: ground(l0 + 0.3, z), z, ry: 0 })

  // ---- Candelária ----
  const C = CHURCH, Q = CANDELARIA
  box(C.x0, C.x1, C.z - C.nave, C.z + C.nave, cY + C.H)
  box(C.transept.x0, C.transept.x1, C.z - C.transept.half, C.z + C.transept.half, cY + C.H)
  for (const s of [-1, 1]) box(C.towers.x - C.towers.half, C.towers.x + C.towers.half, C.z + s * C.towers.dz - C.towers.half, C.z + s * C.towers.dz + C.towers.half, cY + C.towers.H)
  // palms and lamps round the island, a few people on the forecourt
  for (const [x, z] of [[Q.x0 + 3, Q.z0 + 3], [Q.x0 + 3, Q.z1 - 3], [Q.x1 - 3, Q.z0 + 3], [Q.x1 - 3, Q.z1 - 3], [Q.x1 - 3, C.z - 18], [Q.x1 - 3, C.z + 18]]) {
    palms.push({ x, y: cY, z, ry: rnd() * 6.28, s: 1.1 + rnd() * 0.2, species: 'palm' })
    solids.push({ x, z, sx: 0.6, sz: 0.6, ry: 0, top: cY + 8, kind: 'tree' })
  }
  for (let x = Q.x0 + 10; x < Q.x1 - 4; x += 14) lamps.push({ x, y: cY, z: Q.z0 + 2, ry: 0 }, { x, y: cY, z: Q.z1 - 2, ry: 0 })
  for (let k = 0; k < 10; k++) stand(C.x1 + 4 + rnd() * 9, cY, C.z + (rnd() - 0.5) * 22, Math.PI / 2 + Math.PI + (rnd() - 0.5), 'park', 0.5, 0.08)

  return { Y, cY, bY, sY, tY, solids, palms, lamps, benches, crowd, chairs, tables, houses, laneHouses }
}
