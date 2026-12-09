// Procedural, stylized height field of Rio de Janeiro's South Zone.
// Axes: +x = east, -z = north (inland / mountains), +z = south (Atlantic).
// 1 unit ≈ 1 metre (horizontal distances compressed ~2x vs. reality).
import { createNoise2D } from 'simplex-noise'

export const MAP_SIZE = 7000
export const HALF = MAP_SIZE / 2

export function mulberry32(a) {
  return function () {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const n2 = createNoise2D(mulberry32(1337))
export const fbm = (x, z, oct = 4) => {
  let a = 1, f = 1, s = 0, t = 0
  for (let i = 0; i < oct; i++) {
    s += a * n2(x * f, z * f)
    t += a
    a *= 0.5
    f *= 2.03
  }
  return s / t
}

const bump = (u) => (Math.abs(u) < 1 ? 0.5 * (1 + Math.cos(Math.PI * u)) : 0)
export const sstep = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

// Shoreline: z of the waterline for a given x
export function coastZ(x) {
  let z = 0
  z -= 90 * bump((x + 950) / 850) // Ipanema–Leblon arc
  z -= 260 * bump((x - 650) / 820) // Copacabana bay
  z += 150 * Math.exp(-(((x + 120) / 90) ** 2)) // Arpoador point
  z += 60 * sstep(-1700, -1850, x) // Vidigal cliffs
  z -= 190 * bump((x + 2750) / 480) // São Conrado beach
  return z // (the bay to the east is BAY's: its shore isn't a function of x)
}

// ---- Guanabara Bay -------------------------------------------------------------------------------
// Real places downtown, put on the map by one similarity: real north points to the map's north-east (the map is
// turned so Copacabana's beach runs east–west), RIO.scale metres per real kilometre (a little less squeezed than
// the South Zone, so the old centre's streets stay streets), anchored so Morro da Urca lands on its hill.
export const RIO = { lat: -22.9105, lon: -43.176, scale: 420, n: [0.665, -0.747], e: [0.747, 0.665], x: 2668, z: -1861 }
/** A real place (degrees) on the map, by RIO's transform: { x, z }. */
export function rioAt(lat, lon) {
  const N = (lat - RIO.lat) * 110.57, E = (lon - RIO.lon) * 102.54
  return { x: RIO.x + RIO.scale * (E * RIO.e[0] + N * RIO.n[0]), z: RIO.z + RIO.scale * (E * RIO.e[1] + N * RIO.n[1]) }
}

/**
 * The bay's shore, from the Atlantic by Babilônia round Urca, into Botafogo's cove and out by Morro da Viúva, up
 * Flamengo's beach to the Glória marina, round Santos Dumont's landfill, past Praça XV to Praça Mauá, round its pier
 * and away north-west along the port (Saúde, Gamboa) off the map. Land on the left going along it. Each point starts
 * a stretch of its kind: `rock` and `beach` slope into the water as the Atlantic shore does, a `quay` stands 2.4 m
 * over deep water (quays.js draws its wall and deck).
 */
export const SHORE = { rock: 0, beach: 1, quay: 2 }
export const BAY_SHORE = [
  [1440, 60, 'rock'], [1593, -200, 'rock'], [1736, -400, 'rock'], [1830, -560, 'rock'],
  // Botafogo's cove: along Urca's side (Av. Pasteur), the beach round its west, out by Morro da Viúva
  [1760, -592, 'rock'], [1640, -606, 'rock'], [1520, -628, 'beach'], [1452, -668, 'beach'], [1438, -728, 'beach'],
  [1490, -786, 'beach'], [1580, -822, 'quay'],
  // the Aterro's seawall round the foot of Morro da Viúva (Av. Rui Barbosa's), filled out into the cove's mouth
  [1640, -800, 'quay'], [1720, -780, 'quay'], [1800, -782, 'quay'], [1862, -812, 'quay'],
  // Flamengo's beach, along the Aterro
  [1898, -864, 'beach'], [1950, -946, 'beach'], [2090, -1058, 'beach'], [2230, -1160, 'beach'], [2366, -1248, 'beach'],
  // the Glória marina, the Aterro's quay round to the airport
  [2440, -1296, 'quay'], [2520, -1352, 'quay'], [2600, -1420, 'quay'], [2700, -1440, 'quay'],
  // Santos Dumont, on its landfill out into the bay
  [2810, -1330, 'quay'], [3360, -1588, 'quay'], [3384, -1650, 'quay'], [3300, -1716, 'quay'],
  // Praça XV and the quay north to Praça Mauá
  [3110, -1860, 'quay'], [3040, -1990, 'quay'], [3070, -2120, 'quay'], [3086, -2300, 'quay'], [3060, -2440, 'quay'],
  // Píer Mauá, out east
  [3010, -2480, 'quay'], [3236, -2494, 'quay'], [3240, -2560, 'quay'], [3010, -2556, 'quay'],
  // the port, away north-west
  [2930, -2620, 'quay'], [2700, -2800, 'quay'], [2460, -2990, 'quay'], [2240, -3190, 'quay'], [2020, -3400, 'quay'], [1880, -3700, 'quay'],
]
// the rest of the water: off the map's north and east edges, round to the Atlantic
const BAY_CLOSE = [[3900, -3900], [3900, 700], [1440, 700]]
const BAY_RASTER = { x0: 760, z0: -3700, x1: 3700, z1: 760, step: 8 }
let bayGrid = null
function buildBay() {
  const pts = [...BAY_SHORE.map(([x, z]) => [x, z]), ...BAY_CLOSE], kinds = BAY_SHORE.map((p) => SHORE[p[2]])
  const n = pts.length, shoreEdges = BAY_SHORE.length - 1
  // exact signed distance and nearest shore kind at a point
  const exact = (x, z, out) => {
    let best = Infinity, bk = 0, inside = false
    for (let a = n - 1, b = 0; b < n; a = b++) {
      const [ax, az] = pts[a], [bx, bz] = pts[b]
      if ((az > z) !== (bz > z) && x < ((bx - ax) * (z - az)) / (bz - az) + ax) inside = !inside
      if (a >= shoreEdges) continue // the closing edges far off the map are no shore
      const ex = bx - ax, ez = bz - az
      const t = Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez)))
      const d = (x - ax - ex * t) ** 2 + (z - az - ez * t) ** 2
      if (d < best) { best = d; bk = kinds[a] }
    }
    out.k = bk
    return inside ? -Math.sqrt(best) : Math.sqrt(best)
  }
  const R = BAY_RASTER, W = Math.round((R.x1 - R.x0) / R.step) + 1, H = Math.round((R.z1 - R.z0) / R.step) + 1
  const dist = new Float32Array(W * H), kind = new Uint8Array(W * H), o = { k: 0 }
  // exactly on a coarse lattice (every 4th point), then exactly again only near the shore, filled in between elsewhere
  const C = 4, CW = Math.ceil((W - 1) / C) + 1, CH = Math.ceil((H - 1) / C) + 1
  const cd = new Float32Array(CW * CH), ck = new Uint8Array(CW * CH)
  for (let j = 0; j < CH; j++) for (let i = 0; i < CW; i++) { cd[j * CW + i] = exact(R.x0 + i * C * R.step, R.z0 + j * C * R.step, o); ck[j * CW + i] = o.k }
  const near = C * R.step * 1.5
  for (let j = 0; j < H; j++) {
    const cj = Math.min(CH - 2, Math.floor(j / C)), v = j / C - cj
    for (let i = 0; i < W; i++) {
      const ci = Math.min(CW - 2, Math.floor(i / C)), u = i / C - ci, q = cj * CW + ci
      const a = cd[q], b = cd[q + 1], c = cd[q + CW], d = cd[q + CW + 1]
      if (Math.min(Math.abs(a), Math.abs(b), Math.abs(c), Math.abs(d)) < near) {
        dist[j * W + i] = exact(R.x0 + i * R.step, R.z0 + j * R.step, o)
        kind[j * W + i] = o.k
      } else {
        dist[j * W + i] = (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v
        kind[j * W + i] = ck[(cj + (v > 0.5 ? 1 : 0)) * CW + ci + (u > 0.5 ? 1 : 0)]
      }
    }
  }
  bayGrid = { dist, kind, W, H }
}
/** Metres inland from the bay's shore (negative: in the bay); far from it, a large number. */
export function bayDist(x, z) {
  const R = BAY_RASTER
  if (x <= R.x0 || z <= R.z0 || x >= R.x1 || z >= R.z1) return x < R.x0 ? 1000 + (R.x0 - x) : x >= R.x1 ? -1000 : z >= R.z1 ? 1000 : -1000
  if (!bayGrid) buildBay()
  const fx = (x - R.x0) / R.step, fz = (z - R.z0) / R.step
  const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, W = bayGrid.W, d = bayGrid.dist, k = j * W + i
  return (d[k] * (1 - u) + d[k + 1] * u) * (1 - v) + (d[k + W] * (1 - u) + d[k + W + 1] * u) * v
}
/** The kind of the bay's shore nearest (x, z) (SHORE). */
export function bayShore(x, z) {
  const R = BAY_RASTER
  if (x <= R.x0 || z <= R.z0 || x >= R.x1 || z >= R.z1) return SHORE.rock
  if (!bayGrid) buildBay()
  const i = Math.round((x - R.x0) / R.step), j = Math.round((z - R.z0) / R.step)
  return bayGrid.kind[j * bayGrid.W + i]
}
/** Metres inland from the nearest shore, the Atlantic's or the bay's (negative: in the sea). */
export function inland(x, z) {
  return Math.min(coastZ(x) - z, bayDist(x, z))
}
/** Santos Dumont's runway, along its landfill (a → b), and how far round it the airport's ground reaches. */
export const SANTOS_DUMONT = { ax: 2825, az: -1392, bx: 3303, bz: -1616, half: 22, reach: 175 }
/** Metres from the runway's centre line. */
export function runwayDist(x, z) {
  const A = SANTOS_DUMONT, ex = A.bx - A.ax, ez = A.bz - A.az
  const t = Math.max(0, Math.min(1, ((x - A.ax) * ex + (z - A.az) * ez) / (ex * ex + ez * ez)))
  return Math.hypot(x - A.ax - ex * t, z - A.az - ez * t)
}

// ---- the Aterro do Flamengo -------------------------------------------------------------------------
/**
 * The landfill park along the bay from Botafogo's beach round the seawall at the foot of Morro da Viúva, up Flamengo
 * to the Glória marina, past the Monumento aos Pracinhas and the MAM, and on as the airport's road past Santos
 * Dumont's terminal, turning in at its end to meet the street there (row 20's east end). `pts` is the centre line of its road (Av. Infante Dom Henrique; Catmull-Rom through them), `half`
 * its asphalt's half width at full size (two carriageways of three lanes either side of a narrow median), narrowing to
 * a street's at the ends; `park` how far either side of the line the park reaches, so the blocks give way to it.
 */
export const ATERRO = {
  pts: [[1450, -556], [1418, -596], [1386, -640], [1360, -700], [1366, -760], [1400, -826], [1500, -884], [1640, -848], [1720, -820],
    [1800, -822], [1850, -866], [1856, -960], [1928, -1059], [2058, -1164], [2198, -1267], [2338, -1361], [2450, -1412], [2560, -1478],
    [2660, -1516], [2750, -1505], [2930, -1589], [3110, -1673], [3180, -1716], [3174, -1752], [3152, -1769], [3127, -1770]],
  half: 12.5, endHalf: 6.5, park: 73, endPark: 20, step: 2,
}
let aterroCache = null
/** The line resampled every ATERRO.step metres: { pts: [{ x, z, tx, tz, t }], length }, and a 20 m hash of its points. */
export function aterroLine() {
  if (aterroCache) return aterroCache
  const C = ATERRO.pts, raw = []
  for (let i = 0; i < C.length - 1; i++) {
    const p0 = C[Math.max(0, i - 1)], p1 = C[i], p2 = C[i + 1], p3 = C[Math.min(C.length - 1, i + 2)]
    for (let k = 0; k < 40; k++) {
      const t = k / 40, t2 = t * t, t3 = t2 * t
      const f = (a, b, c, d) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3)
      raw.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])])
    }
  }
  raw.push(C.at(-1))
  const cum = [0]
  for (let i = 1; i < raw.length; i++) cum.push(cum[i - 1] + Math.hypot(raw[i][0] - raw[i - 1][0], raw[i][1] - raw[i - 1][1]))
  const length = cum.at(-1), pts = []
  for (let t = 0, j = 0; t <= length + 1e-6; t += ATERRO.step) {
    while (j < raw.length - 2 && cum[j + 1] < t) j++
    const u = (t - cum[j]) / (cum[j + 1] - cum[j] || 1)
    const x = raw[j][0] + (raw[j + 1][0] - raw[j][0]) * u, z = raw[j][1] + (raw[j + 1][1] - raw[j][1]) * u
    const ex = raw[j + 1][0] - raw[j][0], ez = raw[j + 1][1] - raw[j][1], el = Math.hypot(ex, ez) || 1
    pts.push({ x, z, tx: ex / el, tz: ez / el, t })
  }
  // a 20 m grid of the points in each cell (start / end offsets into one index array), 300 m round the line
  let gx0 = Infinity, gz0 = Infinity, gx1 = -Infinity, gz1 = -Infinity
  for (const p of pts) { gx0 = Math.min(gx0, p.x); gz0 = Math.min(gz0, p.z); gx1 = Math.max(gx1, p.x); gz1 = Math.max(gz1, p.z) }
  const G = { x0: Math.floor(gx0 / 20) - 15, z0: Math.floor(gz0 / 20) - 15 }
  G.w = Math.floor(gx1 / 20) + 16 - G.x0; G.h = Math.floor(gz1 / 20) + 16 - G.z0
  const count = new Int32Array(G.w * G.h + 1), cell = pts.map((p) => (Math.floor(p.z / 20) - G.z0) * G.w + Math.floor(p.x / 20) - G.x0)
  for (const c of cell) count[c + 1]++
  for (let i = 1; i < count.length; i++) count[i] += count[i - 1]
  const fill = count.slice(), index = new Int32Array(pts.length)
  cell.forEach((c, i) => (index[fill[c]++] = i))
  G.start = count; G.index = index
  aterroCache = { pts, length, grid: G }
  return aterroCache
}
/**
 * Where (x, z) is in the Aterro's frame, if within `reach` of its line: { t along it, s across (positive on the bay's
 * side: to the right going from Botafogo), i the nearest point }, else null.
 */
export function aterroAt(x, z, reach = 140, out = {}) {
  const A = aterroLine(), G = A.grid, R = Math.ceil(reach / 20)
  const cx = Math.floor(x / 20) - G.x0, cz = Math.floor(z / 20) - G.z0
  if (cx < -R || cz < -R || cx >= G.w + R || cz >= G.h + R) return null
  let best = reach * reach, bi = -1
  // ring by ring outward from the cell, until no nearer point can be left
  for (let r = 0; r <= R; r++) {
    if (r > 1 && best < ((r - 1) * 20) ** 2) break
    for (let dz = -r; dz <= r; dz++) {
      const zz = cz + dz
      if (zz < 0 || zz >= G.h) continue
      const step = Math.abs(dz) === r ? 1 : 2 * r
      for (let dx = -r; dx <= r; dx += step || 1) {
        const xx = cx + dx
        if (xx < 0 || xx >= G.w) continue
        const c = zz * G.w + xx
        for (let k = G.start[c]; k < G.start[c + 1]; k++) {
          const i = G.index[k], p = A.pts[i], d = (p.x - x) ** 2 + (p.z - z) ** 2
          if (d < best) { best = d; bi = i }
        }
      }
    }
  }
  if (bi < 0) return null
  const p = A.pts[bi]
  out.i = bi
  out.t = p.t + (x - p.x) * p.tx + (z - p.z) * p.tz
  // right of the direction of travel (x east, z south): (-tz, tx)
  out.s = (x - p.x) * -p.tz + (z - p.z) * p.tx
  return out
}
/** How far the Aterro reaches from its line at t (narrow at the ends, where it meets the streets), and its road's half width. */
export function aterroReach(t) {
  const L = aterroLine().length, e = Math.min(t, L - t)
  return { park: ATERRO.endPark + (ATERRO.park - ATERRO.endPark) * sstep(30, 110, e), half: ATERRO.endHalf + (ATERRO.half - ATERRO.endHalf) * sstep(25, 70, e) }
}
const aterroTmp = {}
/** Within the Aterro's grounds (its road and park, on land), `pad` metres more. */
export function aterroSite(x, z, pad = 0) {
  if (x < 1250 || x > 3400 || z > -480 || z < -1850) return false
  const f = aterroAt(x, z, ATERRO.park + pad + 4, aterroTmp)
  if (!f) return false
  const L = aterroLine().length
  if (f.t < -pad || f.t > L + pad) return false
  return Math.abs(f.s) < aterroReach(Math.max(0, Math.min(L, f.t))).park + pad
}

/** Height of a quay's top, over the water. */
export const QUAY_Y = 2.4
/**
 * A quay's deck reaches from its wall, QUAY.wall metres out over the water from the shore line, to QUAY.back metres
 * inland: the terrain mesh's ~17 m faces can't make a wall, so its slope from the land down into the water is hidden
 * under the deck (quays.js), whatever the faces do (a face straddling the line can't reach above the water further
 * out than ~11.5 m, nor dip under the deck's level further in than ~24).
 */
export const QUAY = { wall: -13, back: 24 }
/** On a stretch of the bay's shore built as a quay (within 80 m of it, by the bay's side of the city). */
export function onQuayShore(x, z) {
  const dB = bayDist(x, z)
  return dB < 80 && dB > -60 && dB < coastZ(x) - z && bayShore(x, z) === SHORE.quay
}
/** On a quay's deck (between its wall and its back): the ground there is the deck's. */
export function onQuayDeck(x, z) {
  if ((x < 1850 || z > -1250) && !(x > 1590 && x < 1910 && z > -880 && z < -730)) return false // (no quay south or west of these but Viúva's)
  const dB = bayDist(x, z)
  return dB > QUAY.wall && dB < QUAY.back && bayShore(x, z) === SHORE.quay
}

// Lagoa Rodrigo de Freitas, traced from the real lagoon and squeezed like the
// rest: the long straight western shore of the rowing course (Av. Borges de
// Medeiros, the Jockey Club behind it), the south-west corner where the Jardim
// de Alah canal leaves for the sea between Ipanema and Leblon, the south shore
// behind Ipanema, the east shore bulging round under Cantagalo (Av. Epitácio
// Pessoa), and the rounded top toward Humaitá in the north-east. Its radius
// about a centre at every angle is a short Fourier series fitted to that
// outline, so the shoreline is smooth and the shaders (LAGOA_GLSL) draw the
// very same shape as JS. lagoaE() is 1 on the outline and grows as
// (distance / radius)², as the ellipse metric it replaced did.
const LAGOA_OUTLINE = [
  [-865, -545], [-770, -488], [-600, -470], [-440, -466], [-300, -498], [-185, -575], [-95, -680], [-62, -800],
  [-82, -925], [-150, -1040], [-255, -1128], [-380, -1150], [-500, -1102], [-640, -1032], [-760, -945], [-822, -820], [-850, -680],
]
const LAGOA_HARMONICS = 8
export const LAGOA = (() => {
  const cx = -460, cz = -810, N = 720
  // the outline's radius along each ray from the centre (it is star-shaped about it)
  const r = new Float64Array(N)
  for (let i = 0; i < N; i++) {
    const t = (i / N) * Math.PI * 2, dx = Math.cos(t), dz = Math.sin(t)
    for (let k = 0; k < LAGOA_OUTLINE.length; k++) {
      const [ax, az] = LAGOA_OUTLINE[k], [bx, bz] = LAGOA_OUTLINE[(k + 1) % LAGOA_OUTLINE.length]
      const ex = bx - ax, ez = bz - az, ox = ax - cx, oz = az - cz
      const den = dx * ez - dz * ex
      if (Math.abs(den) < 1e-9) continue
      const along = (ox * ez - oz * ex) / den, s = (ox * dz - oz * dx) / den
      if (along > 0 && s >= 0 && s <= 1) { r[i] = along; break }
    }
  }
  const a = [0], b = [0]
  for (let i = 0; i < N; i++) a[0] += r[i] / N
  for (let k = 1; k <= LAGOA_HARMONICS; k++) {
    let sa = 0, sb = 0
    for (let i = 0; i < N; i++) { const t = (i / N) * Math.PI * 2; sa += r[i] * Math.cos(k * t); sb += r[i] * Math.sin(k * t) }
    a.push((2 * sa) / N); b.push((2 * sb) / N)
  }
  let rMax = 0
  for (let i = 0; i < N; i++) rMax = Math.max(rMax, r[i])
  return { x: cx, z: cz, a, b, rMean: a[0], rMax }
})()
/** The lagoon's radius (to where lagoaE is 1) at angle t = atan2(z - LAGOA.z, x - LAGOA.x). */
export function lagoaR(t) {
  let r = LAGOA.a[0]
  for (let k = 1; k <= LAGOA_HARMONICS; k++) r += LAGOA.a[k] * Math.cos(k * t) + LAGOA.b[k] * Math.sin(k * t)
  return r
}
function lagoaDR(t) {
  let dr = 0
  for (let k = 1; k <= LAGOA_HARMONICS; k++) dr += k * (LAGOA.b[k] * Math.cos(k * t) - LAGOA.a[k] * Math.sin(k * t))
  return dr
}
export const lagoaE = (x, z) => {
  const dx = x - LAGOA.x, dz = z - LAGOA.z
  const r = lagoaR(Math.atan2(dz, dx))
  return (dx * dx + dz * dz) / (r * r)
}
const LAGOA_SHELF = 1.8 // height of the flat ground around the lagoon
const LAGOA_SHORE = 1.016 // sqrt(lagoaE) at the waterline
/** A point `out` metres beyond the waterline (negative: in the water) straight out from the centre at angle t. */
export function lagoaEdge(t, out = 0) {
  const r = lagoaR(t) * LAGOA_SHORE + out
  return { x: LAGOA.x + Math.cos(t) * r, z: LAGOA.z + Math.sin(t) * r }
}
// Approximate metres outward from the lagoon's waterline (negative = in the water): the radial distance, turned
// to the shore's normal by its slope against the ray.
export function lagoaShoreDist(x, z) {
  const dx = x - LAGOA.x, dz = z - LAGOA.z
  const d = Math.hypot(dx, dz)
  if (d < 1e-3) return -LAGOA.rMean
  const t = Math.atan2(dz, dx), r = lagoaR(t), dr = lagoaDR(t)
  return (d - r * LAGOA_SHORE) / Math.sqrt(1 + (dr / r) ** 2)
}
/** The same shape for the shaders: lagoaE(vec2 xz), and lagoaR(float angle). */
export const LAGOA_GLSL = /* glsl */ `
  float lagoaR(float t) {
    return ${LAGOA.a[0].toFixed(3)}${LAGOA.a.slice(1).map((v, i) => ` + ${v.toFixed(3)} * cos(${i + 1}.0 * t) + ${LAGOA.b[i + 1].toFixed(3)} * sin(${i + 1}.0 * t)`).join('')};
  }
  float lagoaE(vec2 p) {
    vec2 q = p - vec2(${LAGOA.x.toFixed(1)}, ${LAGOA.z.toFixed(1)});
    float r = lagoaR(atan(q.y, q.x));
    return dot(q, q) / (r * r);
  }
`.replace(/\+ -/g, '- ')

// Jardim Botânico: the botanical garden at the foot of the hills north-west of
// the lagoon, behind the Jockey Club, its gate on Rua Jardim Botânico facing the
// lagoon. A rounded rectangle in its own frame: u along the avenue of imperial
// palms from the gate (u = -hu) back toward the hills, v across it (+ north).
// Its ground is levelled into a gentle rise toward the hills (heightAt), the
// city keeps out of it (buildings.js), and jardim.js plans what is in it.
const JARDIM_TURN = Math.atan2(-0.287, -0.958) // the palm avenue's direction, from the gate inland (west-north-west)
export const JARDIM = { x: -1100, z: -1110, hu: 230, hv: 130, corner: 30, low: 12.5, rise: 1.2,
  du: [Math.cos(JARDIM_TURN), Math.sin(JARDIM_TURN)], dv: [-Math.sin(JARDIM_TURN), Math.cos(JARDIM_TURN)] }
export function jardimLocal(x, z) {
  const dx = x - JARDIM.x, dz = z - JARDIM.z
  return { u: dx * JARDIM.du[0] + dz * JARDIM.du[1], v: dx * JARDIM.dv[0] + dz * JARDIM.dv[1] }
}
export function jardimToWorld(u, v) {
  return { x: JARDIM.x + u * JARDIM.du[0] + v * JARDIM.dv[0], z: JARDIM.z + u * JARDIM.du[1] + v * JARDIM.dv[1] }
}
/** Metres outside the garden's wall (negative inside). */
export function jardimDist(x, z) {
  const { u, v } = jardimLocal(x, z)
  const c = JARDIM.corner
  const qx = Math.abs(u) - (JARDIM.hu - c), qz = Math.abs(v) - (JARDIM.hv - c)
  return Math.hypot(Math.max(qx, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qz), 0) - c
}
/** The garden's levelled ground: rising gently from the gate side and the south toward the hills. */
export function jardimFloor(x, z) {
  const { u, v } = jardimLocal(x, z)
  const k = Math.max(0, Math.min(1, 0.5 + 0.25 * (u / JARDIM.hu) + 0.25 * (v / JARDIM.hv)))
  return JARDIM.low + JARDIM.rise * k
}

// Jockey Club racetrack, on the flat ground west of the lagoon (ellipse, <1 inside)
export const JOCKEY = { x: -1150, z: -800, a: 185, b: 115 }
export const jockeyE = (x, z) => ((x - JOCKEY.x) / JOCKEY.a) ** 2 + ((z - JOCKEY.z) / JOCKEY.b) ** 2

function peak(x, z, cx, cz, h, r, p = 2, sx = 1, sz = 1) {
  const dx = (x - cx) / sx, dz = (z - cz) / sz
  const d = Math.sqrt(dx * dx + dz * dz) / r
  return h * Math.exp(-Math.pow(d, p))
}

function sugarloaf(x, z) {
  // bullet-shaped granite dome with near-vertical flanks
  const dx = (x - 2060) / 1.25, dz = (z + 70) / 0.85
  const d = Math.sqrt(dx * dx + dz * dz) / 150
  if (d >= 1) return 0
  return 395 * Math.pow(1 - d * d, 0.42)
}

function tijucaRidge(x, z) {
  const cz = -1750 + 180 * Math.sin(x / 650)
  const w = 380
  const along = sstep(-3300, -2500, x) * (1 - sstep(900, 1500, x))
  return (430 + 170 * fbm(x * 0.0008, 3.1)) * Math.exp(-(((z - cz) / w) ** 2)) * along
}

// The hills downtown, where they really are (RIO's transform)
export const DOWNTOWN_HILLS = {
  gloria: rioAt(-22.9217, -43.1757),
  conceicao: { x: 2805, z: -2548 }, // (behind Praça Mauá and the MAR, Pedra do Sal at its north-west foot)
  saoBento: { x: 2960, z: -2400 }, // (a little back from where it is, off the quay)
}
/** The Outeiro da Glória's top, levelled for its church and terrace (landmarks/flamengo.js). */
export const GLORIA_TOP = { x: DOWNTOWN_HILLS.gloria.x, z: DOWNTOWN_HILLS.gloria.z, r: 13, bank: 9 }
let gloriaTopY = null
export function gloriaY() {
  if (gloriaTopY === null) gloriaTopY = heightAt(GLORIA_TOP.x, GLORIA_TOP.z, true) - 0.6
  return gloriaTopY
}
// Santa Teresa: the ridge running from Corcovado's shoulder north-east down to Lapa, its old streets along the top
// and the Selarón steps and the arches at its foot
export const SANTA_TERESA = [[1060, -1560, 330], [1500, -1740, 190], [1900, -1830, 120], [2200, -1840, 72], [2390, -1830, 34]]
function santaTeresa(x, z) {
  if (x < 900 || x > 2600 || z < -2150 || z > -1350) return 0
  let best = 0
  for (let k = 0; k < SANTA_TERESA.length - 1; k++) {
    const [ax, az, ah] = SANTA_TERESA[k], [bx, bz, bh] = SANTA_TERESA[k + 1]
    const ex = bx - ax, ez = bz - az
    const t = Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez)))
    const d = Math.hypot(x - ax - ex * t, z - az - ez * t), h = ah + (bh - ah) * t
    best = Math.max(best, h * Math.exp(-((d / (90 + h * 0.6)) ** 2)) * (t === 1 && k === SANTA_TERESA.length - 2 ? Math.exp(-((Math.hypot(x - bx, z - bz) / 90) ** 2)) : 1))
  }
  return best
}

function mountains(x, z) {
  let m = 0
  m = Math.max(m, sugarloaf(x, z))
  m = Math.max(m, peak(x, z, 1780, -150, 220, 170, 2.2)) // Morro da Urca
  m = Math.max(m, peak(x, z, 1620, -240, 14, 260, 2)) // Urca neck
  m = Math.max(m, peak(x, z, 1440, -170, 190, 190, 2)) // Leme / Babilônia
  // Cantagalo / Pavão-Pavãozinho: a steep hill inland, just south-east of the
  // Lagoa, leaving the Arpoador peninsula below it flat (Ipanema and
  // Copacabana meet there, along Rua Francisco Otaviano)
  // (lower than the real hill, whose slope the 2x squeeze would double: its
  // favela has streets, which need a hillside they can climb)
  m = Math.max(m, soften(peak(x, z, -140, -430, 175, 175, 2.2), CANTAGALO.from, CANTAGALO.k))
  m = Math.max(m, peak(x, z, -150, 115, 30, 42, 2)) // Pedra do Arpoador, on the peninsula's south-western point
  m = Math.max(m, peak(x, z, 340, -1480, 710, 330, 1.35)) // Corcovado (needle)
  m = Math.max(m, peak(x, z, 250, -1080, 150, 330, 2)) // Santa Marta slopes
  m = Math.max(m, tijucaRidge(x, z))
  m = Math.max(m, santaTeresa(x, z))
  m = Math.max(m, peak(x, z, 1705, -908, 50, 50, 2.6)) // Morro da Viúva, the headland closing Botafogo's cove (steep, the Aterro's road round its foot)
  m = Math.max(m, peak(x, z, DOWNTOWN_HILLS.gloria.x, DOWNTOWN_HILLS.gloria.z, 26, 55, 2.4)) // Outeiro da Glória, its church on top
  m = Math.max(m, peak(x, z, DOWNTOWN_HILLS.conceicao.x, DOWNTOWN_HILLS.conceicao.z, 30, 62, 2.4)) // Morro da Conceição, over Praça Mauá
  m = Math.max(m, peak(x, z, DOWNTOWN_HILLS.saoBento.x, DOWNTOWN_HILLS.saoBento.z, 24, 40, 2.4)) // Morro de São Bento, its monastery
  // Dois Irmãos (two brothers) + base
  m = Math.max(m, peak(x, z, -1890, -170, 530, 150, 2.1))
  m = Math.max(m, peak(x, z, -1690, -230, 440, 125, 2.1))
  m = Math.max(m, peak(x, z, -1820, -330, 270, 330, 2))
  // Rocinha hillside
  m = Math.max(m, peak(x, z, -2330, -700, 380, 430, 2))
  // Pedra da Gávea – flat-topped monolith
  m = Math.max(m, Math.min(840, 1.25 * peak(x, z, -2950, -760, 840, 360, 3)))
  // Ilhas Cagarras
  m = Math.max(m, peak(x, z, -900, 1300, 75, 95, 2.5))
  m = Math.max(m, peak(x, z, -700, 1420, 42, 60, 2.5))
  m = Math.max(m, peak(x, z, -1080, 1400, 30, 50, 2.5))
  if (m > 1) {
    // the fine crags are smoothed out where a favela's streets climb
    const crag = 1 - 0.85 * favelaCalm(x, z)
    m += fbm(x * 0.004, z * 0.004) * m * 0.1 + fbm(x * 0.02, z * 0.02) * Math.min(m, 60) * 0.15 * crag
  }
  return m
}

export function heightAt(x, z, raw = false) {
  const dA = coastZ(x) - z, dB = bayDist(x, z) // >0 inland, from the Atlantic and from the bay
  const d = Math.min(dA, dB)
  const quay = dB < dA && dB < 80 && bayShore(x, z) === SHORE.quay
  let base
  if (d < 0) base = quay ? Math.max(-45, -3 + d * 0.07) : Math.max(-45, -1.2 + d * 0.07)
  else {
    base = Math.min(2.6, -1.2 + d * 0.06)
    if (quay) base = Math.max(QUAY_Y, base) // level to the quay's edge
    // the land rises inland from the Atlantic, but stays low and flat along the bay (Botafogo, Flamengo, the centre)
    base += sstep(250, 1600, dA) * sstep(200, 1100, dB) * 30 * (0.6 + 0.4 * fbm(x * 0.001, z * 0.001))
    base += fbm(x * 0.01, z * 0.01, 2) * 0.6 * sstep(80, 200, d)
  }
  const e = lagoaE(x, z)
  let lagoaMask = 1
  if (e < 2.0) {
    // level shelf around the lagoon (its park, cycle path and ring avenue sit
    // here), easing back up to the natural ground further out
    const shelf = 1 - sstep(1.35, 2.0, e)
    base = base * (1 - shelf) + LAGOA_SHELF * shelf
    const k = 1 - sstep(0.8, 1.15, e)
    base = base * (1 - k) + -6 * k
    lagoaMask = sstep(1.4, 1.9, e)
  }
  // offset so gaussian tails fall below sea level and never flatten the ocean
  const m = mountains(x, z) * lagoaMask - 3
  const h = Math.max(base, m)
  if (raw) return h
  // the landmarks' grounds
  const lh = landmarkHeight(x, z, h)
  if (lh !== h) return lh
  // the botanical garden, levelled, easing back into the hills round it
  const jd = jardimDist(x, z)
  if (jd < 70) {
    const k = 1 - sstep(0, 70, jd)
    return h * (1 - k) + jardimFloor(x, z) * k
  }
  return h
}

// ---- the landmarks' ground (landmarks/landmarks.js builds on it) ------------------------------
/**
 * Praia Vermelha: the low neck between Babilônia and Morro da Urca, carved down to a level plaza from the Botafogo
 * side (a, by the city) to the little beach facing the sea (b), where the cable car to Pão de Açúcar leaves. Capsule
 * a→b of radius r, level at y (ya at a, yb at b), banks of `bank` metres back up to the hills.
 */
export const PRAIA_VERMELHA = { ax: 1560, az: -505, bx: 1632, bz: 150, r: 36, bank: 46, ya: 4.6, yb: 3.0 }
/** The foot station of the Corcovado rack railway (Cosme Velho), on a level forecourt off the city's edge. */
export const COSME_VELHO = { x: 856, z: -868, r: 30, bank: 30 }
/** Corcovado's needle, levelled at the top into the terrace the Christ stands on. */
export const CORCOVADO = { x: 340, z: -1480, top: 712, r: 34 }

/**
 * Forte de Copacabana: a rocky point jutting south-east into the sea from the Arpoador peninsula's east side, where
 * Copacabana beach begins (Posto 6). Its grounds are level (`y`), walled round, entered by the gate at the end of the
 * street that comes down past the last block (x −28), off a small levelled square (`plaza`); the old fortress stands
 * at the tip. `outline` is the point's edge (world x, z), the top of its sea walls; landmarks/fort.js plans the rest.
 */
export const FORT = {
  gate: { x: -28, z: -4 }, tip: { x: 28, z: 90 }, y: 2.2,
  plaza: { x: -24, z: -13, r: 13, bank: 16 },
  outline: [[-46, -2], [-6, -6], [2, 6], [12, 24], [24, 42], [36, 58], [44, 74], [40, 88], [26, 96], [12, 92], [-2, 80], [-16, 64], [-30, 48], [-42, 32], [-50, 14]],
}
const FORT_BOX = { x0: -50, x1: 44, z0: -6, z1: 96 }
/** Signed distance (metres) to the fort's outline: negative inside the point. */
export function fortDist(x, z) {
  if (x < FORT_BOX.x0 - 60 || x > FORT_BOX.x1 + 60 || z < FORT_BOX.z0 - 60 || z > FORT_BOX.z1 + 60) return 60
  const o = FORT.outline
  let best = Infinity, inside = false
  for (let i = 0, j = o.length - 1; i < o.length; j = i++) {
    const [ax, az] = o[j], [bx, bz] = o[i]
    if ((az > z) !== (bz > z) && x < ((bx - ax) * (z - az)) / (bz - az) + ax) inside = !inside
    const ex = bx - ax, ez = bz - az
    const t = Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez)))
    best = Math.min(best, Math.hypot(x - ax - ex * t, z - az - ez * t))
  }
  return inside ? -best : best
}

/**
 * Praça Mauá: the great granite square at the head of the pier, level with the quays (`y`, the deck's height), the
 * MAR on its west side, the A Noite tower at its south corner, the pier with the Museu do Amanhã running out east
 * from it. `x0..x1, z0..z1` is the paved square (axis-aligned, like the grid), `bank` metres round it the ground
 * eases back. `sites` are the rectangles kept clear of city blocks for the port's landmarks (landmarks/port.js):
 * the square, the MAR and A Noite, and the Largo João da Baiana under Pedra do Sal.
 */
export const MAUA = {
  x0: 2928, x1: 2992, z0: -2558, z1: -2468, y: QUAY_Y + 0.03, bank: 14,
  sites: [[2878, 2996, -2562, -2452], [2696, 2772, -2590, -2528]],
}
/**
 * The historic core round Praça XV (landmarks/historic.js, colombo.js, gabinete.js). Its blocks are grid cells
 * (x0..x1, z0..z1 on the grid lines), so the streets along them run on where a built block faces them and stop
 * where two landmarks face each other: Praça XV and the Arco do Teles' block meet with no street between, and
 * Rua Primeiro de Março (the grid line at x 2912) breaks round Candelária's island.
 */
export const CORE = {
  praca: { x0: 2912, x1: 3040, z0: -2106, z1: -2010 }, // Praça XV: the Paço, the fountain, the ferry station on the quay
  teles: { x0: 2912, x1: 2954, z0: -2148, z1: -2106 }, // the Arco do Teles and the Travessa do Comércio behind it
  carmo: { x0: 2870, x1: 2912, z0: -2106, z1: -2064 }, // the Carmo churches across Primeiro de Março from the Paço
  candelaria: { x0: 2870, x1: 2954, z0: -2232, z1: -2148 }, // Candelária on its island, closing Presidente Vargas (z -2190)
  colombo: { x0: 2702, x1: 2744, z0: -2148, z1: -2106 }, // the Confeitaria Colombo's block, its front on Gonçalves Dias (x 2702)
  gabinete: { x0: 2618, x1: 2660, z0: -2232, z1: -2190 }, // the Real Gabinete's block, its front on Luís de Camões (z -2232)
  // Cinelândia (landmarks/cinelandia.js): Praça Floriano west of Av. Rio Branco (x 2744), the Theatro Municipal
  // facing it from the north, the Câmara from the south, the Biblioteca Nacional and Belas Artes across the avenue
  cinelandia: { x0: 2660, x1: 2744, z0: -1896, z1: -1854 },
  theatro: { x0: 2702, x1: 2744, z0: -1938, z1: -1896 },
  camara: { x0: 2660, x1: 2702, z0: -1854, z1: -1812 },
  biblioteca: { x0: 2744, x1: 2786, z0: -1896, z1: -1854 },
  belasArtes: { x0: 2744, x1: 2786, z0: -1938, z1: -1896 },
  // Lapa (landmarks/lapa.js): the esplanade under the Arcos from the foot of Santa Teresa to the tram's Carioca
  // station, the Catedral's plaza opening onto it from the north
  arcos: { x0: 2450, x1: 2618, z0: -1896, z1: -1854 },
  catedral: { x0: 2450, x1: 2534, z0: -1980, z1: -1896 },
  circo: { x0: 2534, x1: 2576, z0: -1854, z1: -1812 }, // the Circo Voador's canopy, on the esplanade's south side
}
/** Grid lines that run on between two kept cells all the same: Avenida Rio Branco past Cinelândia, its palaces either side. */
export const CORE_THROUGH = [{ x: 2744, z0: -1938, z1: -1854 }]
/**
 * Lapa's places on the hill, off the grid: the Selarón steps up from Rua Joaquim Silva, where the Arcos meet the
 * slope, and the Largo do Curvelo up in Santa Teresa where the tram stops (level, `r` round its middle).
 */
export const LARGO_CURVELO = { x: 2300, z: -1822, r: 15, bank: 14 }
export const LAPA_SITES = [[2350, 2452, -1810, -1780], [2378, 2452, -1886, -1864], [LARGO_CURVELO.x - 16, LARGO_CURVELO.x + 16, LARGO_CURVELO.z - 16, LARGO_CURVELO.z + 16]]
/** Praça XV's paving, from Primeiro de Março's kerb to the quay's deck, at the deck's height. */
export const PRACA_XV = { x0: 2917, x1: 3032, z0: -2104, z1: -2028, y: QUAY_Y + 0.03, bank: 10 }
/** Candelária's island, kerb to kerb, level at the ground's height in its middle. */
export const CANDELARIA = { x0: 2875, x1: 2947.5, z0: -2227, z1: -2143, y: null, bank: 8 }
/** The level paved squares: the terrain is kept just under each and eases back to the ground round it. */
/**
 * Praça Floriano, Cinelândia: from the kerb of the street west of it to Rio Branco's, between the stubs of the streets
 * that run along its corners; and on its level, the Theatro's forecourt before its steps and the Câmara's before its.
 */
export const CINELANDIA = { x0: 2665, x1: 2737.5, z0: -1891, z1: -1859, y: null, bank: 8 }
export const THEATRO_FORECOURT = { x0: 2707, x1: 2737.5, z0: -1898, z1: -1891, y: null, of: CINELANDIA, bank: 4 }
export const CAMARA_FORECOURT = { x0: 2665, x1: 2697, z0: -1859, z1: -1852, y: null, of: CINELANDIA, bank: 4 }
/** Lapa's esplanade under the Arcos, the hill's foot to the Carioca station, and the Catedral's plaza on its level. */
export const LARGO_ARCOS = { x0: 2450, x1: 2618, z0: -1891, z1: -1859, y: null, bank: 8 }
export const CATEDRAL_PLAZA = { x0: 2455, x1: 2529, z0: -1975, z1: -1891, y: null, of: LARGO_ARCOS, bank: 8 }
export const SQUARES = [MAUA, PRACA_XV, CANDELARIA, CINELANDIA, THEATRO_FORECOURT, CAMARA_FORECOURT, LARGO_ARCOS, CATEDRAL_PLAZA]
/** A square's level (from the natural ground in its middle, worked out once; or another square's, `of`). */
export function squareY(sq) {
  if (sq.of) return squareY(sq.of)
  if (sq.y === null) sq.y = heightAt((sq.x0 + sq.x1) / 2, (sq.z0 + sq.z1) / 2, true)
  return sq.y
}
/** The square whose paving (x, z) is on, or null. */
export function squareAt(x, z) {
  if (x < 2440) return null
  for (const s of SQUARES) if (x > s.x0 && x < s.x1 && z > s.z0 && z < s.z1) return s
  return null
}
const CORE_SITES = Object.values(CORE).map((r) => [r.x0, r.x1, r.z0, r.z1])
const within = (list, x, z, pad) => list.some(([x0, x1, z0, z1]) => x > x0 - pad && x < x1 + pad && z > z0 - pad && z < z1 + pad)
/** Within `pad` metres of a landmark's site downtown: the port's, the historic core's. */
export function landmarkSite(x, z, pad = 0) {
  if (aterroSite(x, z, pad) || runwayDist(x, z) < SANTOS_DUMONT.reach - 20 + pad) return true
  return x > 2270 && (within(LAPA_SITES, x, z, pad) || within(MAUA.sites, x, z, pad) || within(CORE_SITES, x, z, pad))
}
/** Whether the block centred at (x, z) is left to a landmark: any touching a port site, the core's own cells. */
export function landmarkBlock(x, z) {
  if (aterroSite(x, z, 21)) return true // the Aterro's park, its road and the street round it
  return x > 2400 && (within(MAUA.sites, x, z, 21) || within(CORE_SITES, x, z, 0))
}

/** Distance from the Praia Vermelha capsule's axis, and how far along it (0 at a, 1 at b). */
export function praiaVermelha(x, z) {
  const p = PRAIA_VERMELHA, sx = p.bx - p.ax, sz = p.bz - p.az
  const t = Math.max(0, Math.min(1, ((x - p.ax) * sx + (z - p.az) * sz) / (sx * sx + sz * sz)))
  return { d: Math.hypot(x - p.ax - sx * t, z - p.az - sz * t), t, y: p.ya + (p.yb - p.ya) * t }
}

/** True in a landmark's grounds, where the favelas' houses don't go. */
export function landmarkGround(x, z) {
  if (fortDist(x, z) < 30) return true
  const pv = praiaVermelha(x, z)
  if (pv.d < PRAIA_VERMELHA.r + PRAIA_VERMELHA.bank + 10) return true
  if (Math.hypot(x - COSME_VELHO.x, z - COSME_VELHO.z) < COSME_VELHO.r + COSME_VELHO.bank) return true
  return Math.hypot(x - CORCOVADO.x, z - CORCOVADO.z) < CORCOVADO.r + 60
}

function landmarkHeight(x, z, h) {
  // the downtown squares (Praça Mauá, Praça XV, Candelária's island, Cinelândia, Lapa's), level (the terrain just
  // under their paving), easing back into the ground round them
  if (x > 2430) {
    for (const S of SQUARES) {
      if (x > S.x0 - S.bank && x < S.x1 + S.bank && z > S.z0 - S.bank && z < S.z1 + S.bank) {
        const out = Math.hypot(Math.max(S.x0 - x, 0, x - S.x1), Math.max(S.z0 - z, 0, z - S.z1))
        const k = sstep(0, S.bank, out)
        if (h > 0) h = (squareY(S) - 0.25) * (1 - k) + h * k
      }
    }
  }
  // the fort's square, level with its grounds; under the grounds (drawn by fortMeshes.js) the terrain kept just below
  const fp = FORT.plaza, pd = Math.hypot(x - fp.x, z - fp.z)
  if (pd < fp.r + fp.bank) {
    const k = sstep(fp.r, fp.r + fp.bank, pd)
    h = FORT.y * (1 - k) + h * k
  }
  if (x > FORT_BOX.x0 - 2 && x < FORT_BOX.x1 + 2 && z > FORT_BOX.z0 - 2 && z < FORT_BOX.z1 + 2 && fortDist(x, z) < 0) h = Math.min(h, FORT.y - 0.3)
  // the plaza and its beach: level (filling the sea too, at the beach end), easing back to the hills
  const pv = praiaVermelha(x, z), P = PRAIA_VERMELHA
  if (pv.d < P.r + P.bank) {
    const k = sstep(P.r, P.r + P.bank, pv.d)
    // past the beach end the sand runs on down into the sea
    const beyond = Math.max(0, (x - P.bx) * (P.bx - P.ax) + (z - P.bz) * (P.bz - P.az)) / Math.hypot(P.bx - P.ax, P.bz - P.az)
    h = (pv.y - beyond * 0.14) * (1 - k) + h * k
  }
  // Santos Dumont's landfill, level with its quays
  if (h > 1.5 && x > 2600 && x < 3500 && z > -1950 && z < -1200) {
    const rd = runwayDist(x, z)
    if (rd < 165) h = QUAY_Y + (h - QUAY_Y) * sstep(140, 165, rd)
  }
  const gt = Math.hypot(x - GLORIA_TOP.x, z - GLORIA_TOP.z)
  if (gt < GLORIA_TOP.r + GLORIA_TOP.bank) {
    const k = sstep(GLORIA_TOP.r, GLORIA_TOP.r + GLORIA_TOP.bank, gt)
    h = gloriaY() * (1 - k) + Math.min(h, gloriaY()) * k
  }
  const lc = Math.hypot(x - LARGO_CURVELO.x, z - LARGO_CURVELO.z)
  if (lc < LARGO_CURVELO.r + LARGO_CURVELO.bank) {
    const k = sstep(LARGO_CURVELO.r, LARGO_CURVELO.r + LARGO_CURVELO.bank, lc)
    h = curveloY() * (1 - k) + h * k
  }
  const cd = Math.hypot(x - COSME_VELHO.x, z - COSME_VELHO.z)
  if (cd < COSME_VELHO.r + COSME_VELHO.bank) {
    const k = sstep(COSME_VELHO.r, COSME_VELHO.r + COSME_VELHO.bank, cd)
    if (cosmeVelhoY === null) cosmeVelhoY = heightAt(COSME_VELHO.x, COSME_VELHO.z, true)
    h = cosmeVelhoY * (1 - k) + h * k
  }
  // the summit: never above the terrace, rounded off into it
  const sd = Math.hypot(x - CORCOVADO.x, z - CORCOVADO.z)
  if (sd < CORCOVADO.r + 80 && h > CORCOVADO.top - 6) {
    const u = h - (CORCOVADO.top - 6)
    h = CORCOVADO.top - 6 + 6 * (1 - Math.exp(-u / 6))
  }
  return h
}
let cosmeVelhoY = null
let curveloLevel = null
/** The Largo do Curvelo's level: the natural ground in its middle. */
export function curveloY() {
  if (curveloLevel === null) curveloLevel = heightAt(LARGO_CURVELO.x, LARGO_CURVELO.z, true)
  return curveloLevel
}

export function slopeAt(x, z) {
  const e = 4
  const gx = (heightAt(x + e, z) - heightAt(x - e, z)) / (2 * e)
  const gz = (heightAt(x, z + e) - heightAt(x, z - e)) / (2 * e)
  return Math.sqrt(gx * gx + gz * gz)
}

// The hill keeps its foot (and the Arpoador seafront below it) but above
// `from` metres rises at only `k` of its slope.
const CANTAGALO = { from: 35, k: 0.5 }
/** Heights above `from` squeezed to `k` of their rise, eased in over 20 m. */
function soften(h, from, k) {
  if (h <= from) return h
  const u = h - from
  return u < 20 ? from + u - (1 - k) * u * u / 40 : from + 20 - (1 - k) * 10 + (u - 20) * k
}

/** 1 inside a favela that has streets (FAVELAS[].streets), easing to 0 within 120 m outside it. */
export function favelaCalm(x, z) {
  let k = 0
  for (const f of FAVELAS) {
    if (!f.streets) continue
    k = Math.max(k, 1 - sstep(f.r, f.r + 120, Math.hypot(x - f.x, z - f.z)))
  }
  return k
}

// Hillside communities. hMin/hMax: elevation band houses cling to. Houses fill
// the whole zone (see buildFavelas in City.jsx), so r sets how many there are.
export const FAVELAS = [
  { name: 'Vidigal', x: -1960, z: 10, r: 260, hMin: 6, hMax: 210, streets: true },
  // and round the hill's shoulder by the sea onto its east face, a band high up looking at Leblon
  // (houses only between hMin and hMax: the slope below stays green down to the city)
  { name: 'Vidigal', lobe: 'leblon', x: -1565, z: -125, r: 180, hMin: 85, hMax: 140, streets: true },
  { name: 'Rocinha', x: -2260, z: -560, r: 400, hMin: 25, hMax: 330 },
  { name: 'Cantagalo', x: -140, z: -430, r: 230, hMin: 7, hMax: 160, streets: true },
  { name: 'Babilônia', x: 1420, z: -190, r: 220, hMin: 12, hMax: 160 },
  { name: 'Santa Marta', x: 230, z: -1060, r: 200, hMin: 15, hMax: 150 },
]

export function favelaAt(x, z, pad = 0, y = null) {
  for (const f of FAVELAS) {
    const d = Math.hypot(x - f.x, z - f.z)
    // a band on a hillside (Vidigal's side facing Leblon) only between its heights, when the height is given
    if (d < f.r + pad && !(f.lobe && y !== null && (y < f.hMin || y > f.hMax))) return f
  }
  return null
}

// City blocks grid (shared with collision)
// It reaches north-east over Botafogo, Flamengo and the centre. It grew north by ROW_SHIFT rows (a multiple of 6, so
// the avenues every third row and the one-way pairs keep their lines) and east by columns (x0 is where it was):
// what is keyed by a block's row uses rowKey(r), its row in the old grid, and by its index legacyIndex(i), so the
// blocks that were there keep their buildings, squares and street names.
export const ROW_SHIFT = 30
const LEGACY_COLS = 78
export const CITY = { cell: 42, x0: -1750, x1: 3110, z0: -1350 - ROW_SHIFT * 42, z1: 60 }
export const rowKey = (r) => r - ROW_SHIFT
export const legacyIndex = (i) => rowKey(Math.floor(i / cityCols)) * LEGACY_COLS + (i % cityCols)
/** Where the city may grow north of where it stopped (z −1350): east of the Tijuca ridge, the bay's side. */
export const cityAllowed = (x, z) => z > -1350 || x > 1250
export const cityCols = Math.ceil((CITY.x1 - CITY.x0) / CITY.cell)
export const cityRows = Math.ceil((CITY.z1 - CITY.z0) / CITY.cell)
export const cityTop = new Float32Array(cityCols * cityRows) // tallest roof in the block (0 = no buildings)
export const cityFoot = new Float32Array(cityCols * cityRows) // width of the built-up square
export const cityPlaza = new Uint8Array(cityCols * cityRows) // 1 = block left as a leafy square

export const LANDMARKS = [
  { name: 'Pão de Açúcar', x: 2060, z: -70, r: 330 },
  { name: 'Morro da Urca', x: 1780, z: -150, r: 200 },
  { name: 'Babilônia · Leme', x: 1420, z: -190, r: 200 },
  { name: 'Copacabana', x: 650, z: -150, r: 700 },
  { name: 'Pedra do Arpoador', x: -150, z: 115, r: 90 },
  { name: 'Forte de Copacabana', x: 10, z: 60, r: 70 },
  { name: 'Cantagalo · Pavão-Pavãozinho', x: -140, z: -430, r: 200 },
  { name: 'Arpoador', x: -130, z: -40, r: 150 },
  { name: 'Ipanema', x: -500, z: -60, r: 450 },
  { name: 'Leblon', x: -1300, z: -60, r: 330 },
  { name: 'Lagoa Rodrigo de Freitas', x: -460, z: -810, r: 450 },
  { name: 'Jardim Botânico', x: -1100, z: -1110, r: 240 },
  { name: 'Jockey Club', x: -1150, z: -800, r: 190 },
  { name: 'Morro Dois Irmãos', x: -1800, z: -230, r: 230 },
  { name: 'Vidigal', x: -1960, z: 10, r: 230 },
  { name: 'Vidigal', x: -1580, z: -150, r: 140 },
  { name: 'Rocinha', x: -2260, z: -560, r: 380 },
  { name: 'Pedra da Gávea', x: -2950, z: -760, r: 450 },
  { name: 'São Conrado', x: -2750, z: -80, r: 400 },
  { name: 'Corcovado', x: 340, z: -1480, r: 380 },
  { name: 'Santa Marta', x: 230, z: -1060, r: 180 },
  { name: 'Floresta da Tijuca', x: -1000, z: -1750, r: 900 },
  { name: 'Botafogo', x: 1480, z: -900, r: 300 },
  { name: 'Morro da Viúva', x: 1705, z: -908, r: 60 },
  { name: 'Flamengo', x: 2060, z: -1180, r: 320 },
  { name: 'Glória', x: DOWNTOWN_HILLS.gloria.x, z: DOWNTOWN_HILLS.gloria.z, r: 160 },
  { name: 'Santa Teresa', x: 1800, z: -1800, r: 380 },
  { name: 'Lapa', x: 2470, z: -1840, r: 150 },
  { name: 'Aeroporto Santos Dumont', x: 3090, z: -1520, r: 260 },
  { name: 'Aterro do Flamengo', x: 2026, z: -1139, r: 150 },
  { name: 'Praia do Flamengo', x: 2080, z: -1080, r: 90 },
  { name: 'Praia de Botafogo', x: 1400, z: -720, r: 90 },
  { name: 'Marina da Glória', x: 2520, z: -1380, r: 90 },
  { name: 'Monumento aos Pracinhas', x: 2565, z: -1443, r: 34 },
  { name: 'Museu de Arte Moderna', x: 2690, z: -1478, r: 50 },
  { name: 'Igreja da Glória', x: DOWNTOWN_HILLS.gloria.x, z: DOWNTOWN_HILLS.gloria.z, r: 30 },
  { name: 'Centro', x: 2800, z: -2120, r: 340 },
  { name: 'Praça XV', x: 2970, z: -2050, r: 90 },
  { name: 'Praça Mauá', x: 2960, z: -2500, r: 90 },
  { name: 'Museu do Amanhã', x: 3110, z: -2525, r: 85 },
  { name: 'Paço Imperial', x: 2932, z: -2064, r: 32 },
  { name: 'Arco do Teles', x: 2934, z: -2126, r: 24 },
  { name: 'Estação das Barcas', x: 3036, z: -2018, r: 24 },
  { name: 'Igreja da Candelária', x: 2908, z: -2190, r: 48 },
  { name: 'Confeitaria Colombo', x: 2722, z: -2123, r: 22 },
  { name: 'Real Gabinete Português de Leitura', x: 2639, z: -2212, r: 22 },
  { name: 'Cinelândia', x: 2702, z: -1875, r: 40 },
  { name: 'Theatro Municipal', x: 2723, z: -1917, r: 24 },
  { name: 'Biblioteca Nacional', x: 2765, z: -1875, r: 24 },
  { name: 'Museu Nacional de Belas Artes', x: 2765, z: -1917, r: 22 },
  { name: 'Arcos da Lapa', x: 2490, z: -1875, r: 70 },
  { name: 'Catedral Metropolitana', x: 2492, z: -1935, r: 40 },
  { name: 'Escadaria Selarón', x: 2415, z: -1795, r: 30 },
  { name: 'Museu de Arte do Rio', x: 2896, z: -2510, r: 34 },
  { name: 'Pedra do Sal', x: 2738, z: -2553, r: 42 },
  { name: 'Boulevard Olímpico', x: 2810, z: -2660, r: 75 },
  { name: 'Morro da Conceição', x: DOWNTOWN_HILLS.conceicao.x, z: DOWNTOWN_HILLS.conceicao.z, r: 80 },
  { name: 'Saúde · Gamboa', x: 2600, z: -2700, r: 260 },
  { name: 'Cidade Nova', x: 1950, z: -2300, r: 400 },
  { name: 'Baía de Guanabara', x: 3300, z: -2500, r: 700 },
  { name: 'Ilhas Cagarras', x: -880, z: 1360, r: 350 },
  { name: 'Oceano Atlântico', x: 0, z: 1600, r: 1600 },
]

export function landmarkAt(x, z) {
  let best = null, bd = Infinity
  for (const l of LANDMARKS) {
    const d = Math.hypot(x - l.x, z - l.z)
    if (d < l.r && d / l.r < bd) {
      bd = d / l.r
      best = l
    }
  }
  return best ? best.name : ''
}
