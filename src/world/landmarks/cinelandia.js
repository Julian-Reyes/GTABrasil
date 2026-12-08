// Cinelândia as plain data (tested in cinelandia.test.js; own stream 1909, the year the Theatro opened): Praça
// Floriano in its pedra portuguesa, the Floriano Peixoto monument in its middle, trees, benches and lamps, a bar's
// yellow tables out on its west side; the Theatro Municipal facing it from the north, up its steps; the Câmara
// Municipal (Palácio Pedro Ernesto) closing it to the south; across Avenida Rio Branco the Biblioteca Nacional up its
// grand stair and the Museu Nacional de Belas Artes. cinelandiaMeshes.js draws it; City.jsx registers its solids,
// lamps, trees and people. The square and its forecourts are terrain.js squares, the blocks CORE.
import { CINELANDIA, squareY, mulberry32 } from '../terrain.js'
import { terrainAt } from '../terrainGrid.js'
import { POSE, FLAG } from '../../people/peoplePlan.js'

/** The Theatro: its body, the front pavilions and their cupolas, the dome over the auditorium, the stage house behind. */
export const THEATRO = { x0: 2710, x1: 2734.5, z0: -1928.5, z1: -1898, podium: 1.0, H: 18, pav: 5.5, pavH: 22, dome: { z: -1913, r: 7.2, drum: 3.5, h: 7.5 }, stage: { z0: -1928.5, z1: -1919, H: 25 } }
/** The Biblioteca Nacional, front on Rio Branco (west): its body, the stair and portico before it, the cupola. */
export const BIBLIOTECA = { x0: 2760, x1: 2778, z0: -1891, z1: -1862, stair: 2753.5, podium: 2.0, H: 18, portico: { z0: -1882, z1: -1871 } }
/** The Museu Nacional de Belas Artes, front on Rio Branco: corner pavilions, a loggia between, the portal's arch. */
export const BELAS_ARTES = { x0: 2754, x1: 2778, z0: -1928.5, z1: -1901, H: 17, pav: 6 }
/** The Câmara Municipal, front on the square (north): wings either side of the central block and its dome. */
export const CAMARA = { x0: 2668, x1: 2694, z0: -1852, z1: -1821.5, H: 15, dome: { r: 4.6, top: 33 } }
/** The Floriano Peixoto monument in the square's middle. */
export const FLORIANO = { x: 2701, z: -1875, base: 7, H: 15 }

const ground = (x, z) => terrainAt(x, z)
function highest(x0, x1, z0, z1) {
  let m = -Infinity
  for (let i = 0; i <= 4; i++) for (let j = 0; j <= 4; j++) m = Math.max(m, ground(x0 + ((x1 - x0) * i) / 4, z0 + ((z1 - z0) * j) / 4))
  return m
}

let PLAN = null
export function cinelandia() {
  if (!PLAN) PLAN = planCinelandia()
  return PLAN
}

export function planCinelandia() {
  const rnd = mulberry32(1909)
  const Y = squareY(CINELANDIA), S = CINELANDIA
  const solids = [], lamps = [], trees = [], benches = [], crowd = [], chairs = [], tables = [], steps = []
  const box = (x0, x1, z0, z1, top, kind = 'wall') => solids.push({ x: (x0 + x1) / 2, z: (z0 + z1) / 2, sx: x1 - x0, sz: z1 - z0, ry: 0, top, kind })
  const stand = (x, y, z, ry, setting, day, night, flags = 0) => crowd.push({ x, y, z, ry, pose: POSE.stand, setting, day, night, pace: 0.7 + rnd() * 0.6, flags })

  // ---- the Theatro, up five steps from its forecourt ----
  const T = THEATRO, tY = Y + T.podium
  box(T.x0, T.x1, T.z0, T.z1 - 2.2, Y + T.stage.H)
  for (const [u0, u1] of [[T.x0, T.x0 + T.pav], [T.x1 - T.pav, T.x1]]) box(u0, u1, T.z1 - 2.2, T.z1, tY + T.pavH)
  // the arcade's piers either side of its three arches
  {
    const u0 = T.x0 + T.pav, u1 = T.x1 - T.pav, um = (u0 + u1) / 2, sp = (u1 - u0) / 3.2
    for (const [a, b] of [[u0, um - sp - 1.4], [um - sp + 1.4, um - 1.4], [um + 1.4, um + sp - 1.4], [um + sp + 1.4, u1]]) box(a, b, T.z1 - 0.6, T.z1, tY + 7.3)
  }
  for (let k = 0; k < 5; k++) {
    const z1 = T.z1 + 3.4 - k * 0.55, z0 = z1 - 0.55, y = Y + ((k + 1) * T.podium) / 5
    steps.push({ of: 'theatro', x0: T.x0 + 2, x1: T.x1 - 2, z0, z1, y })
    solids.push({ x: (T.x0 + T.x1) / 2, z: (z0 + z1) / 2, sx: T.x1 - T.x0 - 4, sz: z1 - z0 + 0.01, ry: 0, top: y, kind: 'floor' })
  }
  solids.push({ x: (T.x0 + T.x1) / 2, z: T.z1 - 0.775, sx: T.x1 - T.x0 - 4, sz: 2.85, ry: 0, top: tY, kind: 'floor' }) // the landing, on into the arcade

  // ---- the Biblioteca, its stair up from Rio Branco's sidewalk to the portico ----
  const B = BIBLIOTECA, bG = highest(B.stair, B.x1, B.z0, B.z1) - 0.3, bY = bG + B.podium
  box(B.x0, B.x1, B.z0, B.z1, bY + B.H)
  // the podium under the portico, the stair up its front (0.2 m risers on 0.3 m treads), the landing the columns stand on
  const n = Math.round(B.podium / 0.2), run = 0.3, top = B.stair + n * run
  for (let k = 0; k < n; k++) {
    const x1 = B.stair + (k + 1) * run, x0 = x1 - run, y = bG + ((k + 1) * B.podium) / n
    steps.push({ of: 'biblioteca', x0, x1, z0: B.portico.z0 - 1, z1: B.portico.z1 + 1, y })
    solids.push({ x: (x0 + x1) / 2, z: (B.portico.z0 + B.portico.z1) / 2, sx: run + 0.01, sz: B.portico.z1 - B.portico.z0 + 2, ry: 0, top: y, kind: 'floor' })
  }
  solids.push({ x: (top + B.x0) / 2, z: (B.portico.z0 + B.portico.z1) / 2, sx: B.x0 - top + 0.01, sz: B.portico.z1 - B.portico.z0 + 2, ry: 0, top: bY, kind: 'floor' })
  // the podium's walls either side of the stair
  box(B.stair, B.x0, B.z0, B.portico.z0 - 1, bY)
  box(B.stair, B.x0, B.portico.z1 + 1, B.z1, bY)

  // ---- the Belas Artes, the Câmara ----
  const M = BELAS_ARTES, mY = highest(M.x0, M.x1, M.z0, M.z1) - 0.3
  box(M.x0, M.x1, M.z0, M.z1, mY + M.H + 3)
  const C = CAMARA, cY = Math.max(Y, highest(C.x0, C.x1, C.z0, C.z1) - 0.3)
  box(C.x0, C.x1, C.z0 + 1.5, C.z1, cY + C.H)
  // five steps up from the forecourt to the portico's landing
  for (let k = 0; k < 5; k++) {
    const z0 = C.z0 - 4 + k * 0.5, y = Y + (cY + 0.9 - Y) * ((k + 1) / 5)
    steps.push({ of: 'camara', x0: C.x0 + 7, x1: C.x1 - 7, z0, z1: z0 + 0.5, y })
    solids.push({ x: (C.x0 + C.x1) / 2, z: z0 + 0.25, sx: C.x1 - C.x0 - 14, sz: 0.51, ry: 0, top: y, kind: 'floor' })
  }
  solids.push({ x: (C.x0 + C.x1) / 2, z: C.z0, sx: C.x1 - C.x0 - 14, sz: 3.01, ry: 0, top: cY + 0.9, kind: 'floor' })

  // ---- the square: the monument, trees round its edges, benches facing in, lamps, the bar's tables ----
  const F = FLORIANO
  box(F.x - F.base / 2, F.x + F.base / 2, F.z - F.base / 2, F.z + F.base / 2, Y + 3)
  box(F.x - 1.8, F.x + 1.8, F.z - 1.8, F.z + 1.8, Y + F.H)
  for (let x = S.x0 + 5; x <= S.x1 - 4; x += 9.5) {
    for (const z of [S.z0 + 3.5, S.z1 - 3.5]) {
      if (z < F.z ? x > THEATRO.x0 - 4 : x < CAMARA.x1 + 4) continue // the Theatro's and the Câmara's fronts stay open to the square
      trees.push({ x, y: Y, z, ry: rnd() * 6.28, s: 0.95 + rnd() * 0.35, species: rnd() < 0.5 ? 'sibipiruna' : 'amendoeira' })
      solids.push({ x, z, sx: 0.6, sz: 0.6, ry: 0, top: Y + 6, kind: 'tree' })
    }
  }
  for (const [x, z] of [[S.x1 - 3, S.z0 + 10], [S.x1 - 3, S.z1 - 10], [S.x1 - 3, (S.z0 + S.z1) / 2]]) {
    trees.push({ x, y: Y, z, ry: rnd() * 6.28, s: 1.15, species: 'palm' })
    solids.push({ x, z, sx: 0.6, sz: 0.6, ry: 0, top: Y + 8, kind: 'tree' })
  }
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2 + Math.PI / 8, x = F.x + Math.cos(a) * 9, z = F.z + Math.sin(a) * 9
    const ry = Math.atan2(F.x - x, F.z - z)
    benches.push({ x, y: Y, z, ry })
    solids.push({ x, z, sx: 1.8, sz: 0.6, ry, top: Y + 0.8, kind: 'prop' })
  }
  for (let x = S.x0 + 9; x <= S.x1 - 6; x += 14) for (const z of [S.z0 + 1, S.z1 - 1]) lamps.push({ x, y: Y, z, ry: 0 })
  for (const [x, z] of [[F.x - 6, F.z - 6], [F.x + 6, F.z - 6], [F.x - 6, F.z + 6], [F.x + 6, F.z + 6]]) lamps.push({ x, y: Y, z, ry: 0 })
  // the bar on the square's west side: its tables out under the trees, full in the evening
  for (let k = 0; k < 9; k++) {
    const x = S.x0 + 2.2 + (k % 3) * 2.4, z = S.z0 + 8 + Math.floor(k / 3) * 2.6
    tables.push({ x, y: Y, z, ry: 0 })
    solids.push({ x, z, sx: 0.8, sz: 0.8, ry: 0, top: Y + 0.75, kind: 'prop' })
    for (const dx of [-0.62, 0.62]) {
      const ry = dx > 0 ? -Math.PI / 2 : Math.PI / 2
      chairs.push({ x: x + dx, y: Y, z, ry })
      crowd.push({ x: x + dx * 1.1, y: Y, z, ry, pose: POSE.sit, setting: 'bar', day: 0.45, night: 0.8, flags: rnd() < 0.7 ? FLAG.glass : 0 })
    }
  }
  // the square's people: crossing it, sitting at the monument's foot, a crowd on the Theatro's steps at night
  for (let k = 0; k < 40; k++) {
    const x = S.x0 + 10 + rnd() * (S.x1 - S.x0 - 14), z = S.z0 + 2 + rnd() * (S.z1 - S.z0 - 4)
    if (Math.hypot(x - F.x, z - F.z) < F.base) continue
    stand(x, Y, z, rnd() * 6.28, 'park', 0.65, 0.2)
  }
  for (let k = 0; k < 14; k++) {
    const st = steps[Math.floor(rnd() * 5)], x = st.x0 + 1 + rnd() * (st.x1 - st.x0 - 2)
    if (rnd() < 0.5) crowd.push({ x, y: st.y, z: (st.z0 + st.z1) / 2, ry: 0, pose: POSE.sit, setting: 'park', day: 0.3, night: 0.6, flags: rnd() < 0.4 ? FLAG.bottle : 0 })
    else stand(x, st.y, (st.z0 + st.z1) / 2, rnd() * 0.6 - 0.3, 'park', 0.4, 0.5)
  }
  // before the Biblioteca, on its stair
  for (let k = 0; k < 8; k++) stand(B.stair - 2 + rnd() * 2, ground(B.stair - 1, B.z0 + 8), B.portico.z0 + rnd() * (B.portico.z1 - B.portico.z0), -Math.PI / 2 + Math.PI, 'promenade', 0.5, 0.05)

  return { Y, tY, bG, bY, mY, cY, steps, solids, lamps, trees, benches, crowd, chairs, tables }
}
