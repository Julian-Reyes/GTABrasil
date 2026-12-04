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
  z -= (x - 1450) * 1.4 * sstep(1400, 1600, x) // Guanabara Bay entrance to the east
  return z
}

// Lagoa Rodrigo de Freitas (ellipse metric, <1 inside)
export const LAGOA = { x: -450, z: -780, a: 430, b: 300 }
export const lagoaE = (x, z) => ((x - LAGOA.x) / LAGOA.a) ** 2 + ((z - LAGOA.z) / LAGOA.b) ** 2
const LAGOA_SHELF = 1.8 // height of the flat ground around the lagoon
const LAGOA_SHORE = 1.016 // sqrt(lagoaE) at the waterline
// Approximate metres outward from the lagoon's waterline (negative = in the water).
export function lagoaShoreDist(x, z) {
  const ux = (x - LAGOA.x) / LAGOA.a, uz = (z - LAGOA.z) / LAGOA.b
  const s = Math.hypot(ux, uz)
  if (s < 1e-4) return -LAGOA.b
  return ((s - LAGOA_SHORE) * s) / Math.hypot(ux / LAGOA.a, uz / LAGOA.b)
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

export function heightAt(x, z) {
  const d = coastZ(x) - z // >0 inland
  let base
  if (d < 0) base = Math.max(-45, -1.2 + d * 0.07)
  else {
    base = Math.min(2.6, -1.2 + d * 0.06)
    base += sstep(250, 1600, d) * 30 * (0.6 + 0.4 * fbm(x * 0.001, z * 0.001))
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
  return Math.max(base, m)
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
export const CITY = { cell: 42, x0: -1750, x1: 1500, z0: -1350, z1: 60 }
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
  { name: 'Cantagalo · Pavão-Pavãozinho', x: -140, z: -430, r: 200 },
  { name: 'Arpoador', x: -130, z: -40, r: 150 },
  { name: 'Ipanema', x: -500, z: -60, r: 450 },
  { name: 'Leblon', x: -1300, z: -60, r: 330 },
  { name: 'Lagoa Rodrigo de Freitas', x: -450, z: -780, r: 450 },
  { name: 'Morro Dois Irmãos', x: -1800, z: -230, r: 230 },
  { name: 'Vidigal', x: -1960, z: 10, r: 230 },
  { name: 'Vidigal', x: -1580, z: -150, r: 140 },
  { name: 'Rocinha', x: -2260, z: -560, r: 380 },
  { name: 'Pedra da Gávea', x: -2950, z: -760, r: 450 },
  { name: 'São Conrado', x: -2750, z: -80, r: 400 },
  { name: 'Corcovado', x: 340, z: -1480, r: 380 },
  { name: 'Santa Marta', x: 230, z: -1060, r: 180 },
  { name: 'Floresta da Tijuca', x: -1000, z: -1750, r: 900 },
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
