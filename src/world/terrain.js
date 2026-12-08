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

export function heightAt(x, z, raw = false) {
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
