// The seafront as plain data: Avenida Atlântica (Copacabana) and Vieira Souto /
// Delfim Moreira (Ipanema, Leblon), from the waterline to the first buildings.
//
// Everything is laid out in shore coordinates (coastFrame.js): t along the
// shore, n metres straight inland from the shoreline curve. Across the shore,
// in order: the beach, the black-and-white wave calçadão, a two-way bike lane,
// two lanes running east (ocean side), a raised central promenade with trees,
// lamps and mosaic walkways, two lanes running west (city side), and the city
// sidewalk in front of the buildings. Each band is its own surface at its own
// height with granite kerbs between, so the steps are real: the rider bumps up
// kerbs, and the calçadão stands above the sand behind a flight of granite
// steps all along the beach (low enough to ride up and down, bumping over each),
// broken by the sand ramps by the kiosks and lifeguard posts and the decks.
//
// Only where the coast is flat: the avenues end where the hills come down to
// the water (Arpoador, Leme, Dois Irmãos), as the real ones do.
import { heightAt, mulberry32, CITY, cityCols, cityRows } from './terrain.js'
import { coastPoint, coastAxes, toCoast } from './coastFrame.js'
import { signalPost, SIGN } from './streetSigns.js'

export { coastPoint, coastAxes, toCoast }

/** The two stretches of seafront, west to east, with their lifeguard posts' numbers. */
export const SPANS = [
  { name: 'Leblon e Ipanema', t0: -1170, t1: -262, postos: [12, 11, 10, 9, 8, 7] },
  { name: 'Copacabana', t0: 24, t1: 1034, postos: [6, 5, 4, 3, 2, 1] },
]

// The sand and ocean materials use the same clock and elevation for the wash
// on either side of the water mesh. This is independent of the beach plan.
export const SEA_LEVEL = -0.3
export const SWASH_TIME = { value: 0 }
const WASH_PERIOD = 7.4, WASH_PEAK = 0.26, WASH_LOW = -0.11

// Highest water reached since a print was made. The front is monotonic on either
// side of its peak, so even a skipped frame can't miss an entire wash.
export function swashHighWater(x, z, from, now) {
  const offset = 0.24 * Math.sin(x * 0.037) + 0.11 * Math.sin(x * 0.093)
  const start = from / WASH_PERIOD + offset
  const end = now / WASH_PERIOD + offset
  const crest = 0.13 + 0.026 * Math.sin(x * 0.21)
  const runup = (phase) => {
    const cycle = phase - Math.floor(phase)
    return smooth(0, WASH_PEAK, cycle) * (1 - smooth(WASH_PEAK, 1, cycle))
  }
  const peakPassed = Math.ceil(start - WASH_PEAK) <= Math.floor(end - WASH_PEAK)
  const k = peakPassed ? 1 : Math.max(runup(start), runup(end))
  return SEA_LEVEL + WASH_LOW + (crest - WASH_LOW) * k
    + 0.015 * Math.sin(x * 0.82 + z * 0.53) + 0.006 * Math.sin(-x * 1.7 + z * 2.2)
}

export const BEACH_SWASH = /* glsl */ `
  float beachSpan(float along) {
    return ${SPANS.map(({ t0, t1 }) => `smoothstep(${t0}.0, ${t0 + 18}.0, along) * (1.0 - smoothstep(${t1 - 18}.0, ${t1}.0, along))`).join('\n         + ')};
  }

  // Successive breakers arrive at different times along the beach.
  float swashPhase(float along, float time) {
    return time / ${WASH_PERIOD} + 0.24 * sin(along * 0.037) + 0.11 * sin(along * 0.093);
  }

  // Use the same reflected sky and sand colour where the two surfaces meet.
  vec3 wetBeachColor(float film, float viewY, float night, vec3 horizon, vec3 zenith) {
    float up = clamp(viewY, 0.0, 1.0);
    vec3 sky = mix(horizon, zenith, pow(up, 0.55));
    vec3 sand = vec3(0.24, 0.168, 0.098) * mix(1.0, 0.05, night);
    return mix(sand, sky, (0.07 + 0.20 * film) * (1.0 - up) * (1.0 - up));
  }

  // Returns the flowing film, the foam coverage, and the maximum recent reach.
  vec3 beachWash(vec2 p, float elevation, float phase, float px, float py) {
    float cycle = fract(phase);
    float runup = smoothstep(0.0, ${WASH_PEAK}, cycle) * (1.0 - smoothstep(${WASH_PEAK}, 1.0, cycle));
    float retreat = smoothstep(0.34, 0.9, cycle);
    float reach = 0.13 + 0.026 * sin(p.x * 0.21);
    float front = mix(${WASH_LOW}, reach, runup);
    front += (0.015 * sin(dot(p, vec2(0.82, 0.53))) + 0.006 * sin(dot(p, vec2(-1.7, 2.2))))
           * (1.0 - smoothstep(0.23, 0.85, px));

    float edge = front - elevation;
    float film = smoothstep(-0.008 - py, 0.018 + py, edge);
    float sheen = 1.0 - smoothstep(reach - 0.025, reach + 0.07, elevation);
    float gaps = 0.57 + 0.26 * sin(dot(p, vec2(1.4, 0.76))) * sin(p.x * 0.51 + 1.4);
    float aa = max(0.004, py * 0.65);
    float lace = (1.0 - smoothstep(aa, 0.015 + aa, abs(edge - 0.009))) * gaps;
    float threads = (1.0 - smoothstep(aa, 0.012 + aa, abs(edge - 0.046 - 0.012 * sin(p.x * 1.3)))) * (1.0 - gaps);
    float foam = (lace + threads * 0.44) * (1.0 - 0.56 * retreat) * (1.0 - smoothstep(0.02, 0.10, py));

    // The smallest bubbles disappear as soon as a pixel spans their spacing.
    float detail = 1.0 - smoothstep(0.025, 0.10, px);
    if (detail > 0.0) {
      vec2 cell = floor(p * 12.0);
      vec3 seed = fract(cell.xyx * vec3(0.1031, 0.1030, 0.0973));
      seed += dot(seed, seed.yzx + 33.33);
      vec2 jitter = fract((seed.xx + seed.yz) * seed.zy);
      float bubble = abs(length(fract(p * 12.0) - 0.28 - jitter * 0.44) - 0.16);
      foam += (1.0 - smoothstep(0.025, 0.115, bubble)) * step(0.44, jitter.x) * detail
            * smoothstep(0.013, 0.035, edge) * (1.0 - smoothstep(0.069, 0.12, edge)) * 0.21;
    }
    return vec3(film, foam, sheen * (1.0 - 0.32 * retreat));
  }
`

/** Where each band starts, in metres inland of the shoreline curve. */
export const N = {
  sea: 8, // the beach surface starts under the water
  calcadao: 62,
  bike: 70,
  oceanRoad: 72.6,
  median: 80,
  cityRoad: 89,
  sidewalk: 96.4,
  end: 101,
}
/** Heights of the bands above the road. The city sidewalk sits level with the plots behind it. */
export const LEVEL = { calcadao: 0.3, bike: 0.15, road: 0, median: 0.25, sidewalk: 0.15 }
export const KERB = 0.18 // width of a kerb stone
export const SEA_EDGE = 0.4 // the granite band along the calçadão's edge
/** Bike-share stations on the promenade: dock spacing along it, the bike's reach from its dock, room for the totem. */
export const BIKE_SHARE = { spacing: 0.85, reach: 0.82, totem: 1.4 }
/**
 * The steps down from the calçadão to the sand, seaward of its edge: `treads`
 * treads over `width` metres, every riser a share of the drop (so never more
 * than about 0.2 m, which the bike rides over; see collide.js STEP_UP).
 */
export const STAIRS = { width: 1.2, treads: 3 }
export const LANE = 3.5
export const GUTTER = 0.2
/** The planting strip down the middle of the central promenade. */
export const GRASS = { n0: 82.6, n1: 86.4 }

const smooth = (a, b, x) => {
  const k = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return k * k * (3 - 2 * k)
}

// ---- road level -----------------------------------------------------------------
// The roads sit one kerb below the ground at the avenue's inland edge, so the
// city sidewalk meets the plots behind it without a step. The terrain inside
// the avenue's footprint is hidden (Terrain.jsx), so nothing pokes through.

const LEVEL_STEP = 1
const levels = SPANS.map((span) => {
  const raw = []
  const P = {}
  for (let t = span.t0 - 20; t <= span.t1 + 20; t += LEVEL_STEP) {
    coastPoint(t, N.end, P)
    raw.push(heightAt(P.x, P.z))
  }
  // smoothed over ±12 m so the road doesn't follow every ripple of the noise
  const R = 12
  return raw.map((_, i) => {
    let s = 0, k = 0
    for (let j = Math.max(0, i - R); j <= Math.min(raw.length - 1, i + R); j++, k++) s += raw[j]
    return s / k - LEVEL.sidewalk
  })
})

export function spanAt(t) {
  for (let i = 0; i < SPANS.length; i++) if (t >= SPANS[i].t0 && t <= SPANS[i].t1) return i
  return -1
}

/** Height of the road surface at t along span `si`. */
export function roadLevel(si, t) {
  const table = levels[si]
  const f = (t - (SPANS[si].t0 - 20)) / LEVEL_STEP
  const i = Math.max(0, Math.min(table.length - 2, Math.floor(f)))
  const k = Math.min(1, Math.max(0, f - i))
  return table[i] * (1 - k) + table[i + 1] * k
}

// ---- the plan (openings in the kerbs, ramps, props) ---------------------------------

let active = null // set by planCoast(); the collision queries read it

/**
 * Plan the seafront. `streets` is planStreets()' result: every north–south
 * street that reaches the avenue opens a gap in the city sidewalk, and at the
 * main ones (and often enough to turn around) a gap in the central promenade.
 */
export function planCoast(streets) {
  const rnd = mulberry32(2024)
  const plan = { spans: SPANS.map(() => ({ openings: [], gaps: [], ramps: [], noStairs: [] })), props: emptyProps(), decals: [], solids: [] }
  // traffic lights and signs, drawn with the streets' own (streetSignMeshes.js)
  plan.signals = { lightPoles: [], arms: [], heads: [], signs: [], solids: plan.solids }
  findOpenings(plan, streets)
  for (let si = 0; si < SPANS.length; si++) planSpan(plan, si, rnd)
  active = plan
  return plan
}

/** The plan the collision queries use (the last one made). */
export const coastPlan = () => active

function findOpenings(plan, streets) {
  const q = {}
  for (let c = 0; c <= cityCols; c++) {
    const x = CITY.x0 + c * CITY.cell
    // the point on this street's centre line at the avenue's inland edge
    let z = 0
    toCoast(x, 0, q)
    coastPoint(q.t, N.end, q)
    z = q.z
    for (let i = 0; i < 6; i++) {
      toCoast(x, z, q)
      z -= (N.end - q.n) * 1.1
    }
    toCoast(x, z, q)
    const si = spanAt(q.t)
    if (!q.ok || si < 0 || q.t < SPANS[si].t0 + 12 || q.t > SPANS[si].t1 - 12 || Math.abs(q.n - N.end) > 0.05) continue
    const r = Math.floor((z - CITY.z0) / CITY.cell)
    if (r < 0 || r >= cityRows || !streets.vEdges[r * (cityCols + 1) + c]) continue
    plan.spans[si].openings.push({ t: q.t, half: streets.ns[c].half + 1, c, major: streets.ns[c].major })
  }
  // a gap in the central promenade at every main street, and no more than ~180 m apart
  for (const s of plan.spans) {
    s.openings.sort((a, b) => a.t - b.t)
    let last = -Infinity
    for (let i = 0; i < s.openings.length; i++) {
      const o = s.openings[i]
      const next = s.openings[i + 1]
      if (o.major || (next && next.t - last > 180)) {
        s.gaps.push({ t: o.t, half: o.half })
        last = o.t
      }
    }
  }
}

/** Overlapping { t, half } ranges joined into one, in order along the shore. */
function mergeRanges(list) {
  const out = []
  for (const r of [...list].sort((a, b) => a.t - b.t)) {
    const last = out.at(-1)
    if (last && r.t - r.half <= last.t + last.half) {
      const a = last.t - last.half, b = Math.max(last.t + last.half, r.t + r.half)
      last.t = (a + b) / 2
      last.half = (b - a) / 2
    } else out.push({ ...r })
  }
  return out
}

const inRange = (list, t) => {
  for (const o of list) if (Math.abs(t - o.t) <= o.half) return o
  return null
}

// ---- heights ------------------------------------------------------------------------

/** Height of the avenue's deck at (t, n), kerbs included. */
export function deckHeight(si, t, n, plan = active) {
  const y0 = roadLevel(si, t)
  if (n < N.bike) return y0 + LEVEL.calcadao
  if (n < N.oceanRoad) return y0 + LEVEL.bike
  if (n < N.median) return y0
  if (n < N.cityRoad) return plan && inRange(plan.spans[si].gaps, t) ? y0 : y0 + LEVEL.median
  if (n < N.sidewalk) return y0
  // a cross street's mouth ramps gently up to the street behind
  if (plan && inRange(plan.spans[si].openings, t)) return y0 + (LEVEL.sidewalk * (Math.min(n, N.end) - N.sidewalk)) / (N.end - N.sidewalk)
  return y0 + LEVEL.sidewalk
}

const SP = {}
/** Where the steps start, seaward of the calçadão. */
export const STAIRS_FOOT = N.calcadao - STAIRS.width
/** Whether there are steps down to the sand at t (else a ramp or a kiosk deck). */
export function hasStairs(si, t, plan = active) {
  return !!plan && !inRange(plan.spans[si].noStairs, t)
}
/** Height of tread j (0 nearest the sea) at t: the drop from the calçadão to the sand at the foot, in equal risers. */
export function treadHeight(si, t, j, plan = active) {
  const top = roadLevel(si, t) + LEVEL.calcadao
  coastPoint(t, STAIRS_FOOT, SP)
  const foot = Math.min(top - 0.2, beachHeight(si, t, STAIRS_FOOT, SP.x, SP.z, plan))
  return foot + ((top - foot) * (j + 1)) / (STAIRS.treads + 1)
}
/** The steps' surface at (t, n), n between the foot and the calçadão. */
function stairsHeight(si, t, n, plan = active) {
  const j = Math.min(STAIRS.treads - 1, Math.floor(((n - STAIRS_FOOT) / STAIRS.width) * STAIRS.treads))
  return treadHeight(si, t, j, plan)
}

// value noise for the sand, from an integer hash
function hash2(i, j) {
  let h = (Math.imul(i | 0, 374761393) + Math.imul(j | 0, 668265263)) | 0
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}
function noise2(x, y) {
  const i = Math.floor(x), j = Math.floor(y)
  const u = x - i, v = y - j
  const su = u * u * (3 - 2 * u), sv = v * v * (3 - 2 * v)
  const a = hash2(i, j), b = hash2(i + 1, j), c = hash2(i, j + 1), d = hash2(i + 1, j + 1)
  return a + (b - a) * su + (c - a) * sv + (a - b - c + d) * su * sv
}

/**
 * Height of the sand at (t, n): the natural beach slope, a shallow trough at
 * the foot of the calçadão so it stands clear above the sand, wind-blown
 * undulation over the dry sand, and ramps up to the calçadão.
 */
export function beachHeight(si, t, n, x, z, plan = active) {
  const span = SPANS[si]
  const ends = smooth(0, 10, t - span.t0) * smooth(0, 10, span.t1 - t)
  let h = heightAt(x, z)
  h -= 0.4 * smooth(N.calcadao - 7, N.calcadao - 0.5, n) * ends
  const dunes = 0.32 * smooth(24, 34, n) * (1 - smooth(53, 59, n)) * ends
  if (dunes > 0) h += dunes * ((noise2(t / 11, n / 8) * 0.65 + noise2(t / 4.3 + 17, n / 3.1) * 0.35) * 2 - 1)
  if (plan) {
    const r = inRange(plan.spans[si].ramps, t)
    if (r) {
      const w = smooth(N.calcadao - 8, N.calcadao - 0.15, n) * (1 - smooth(r.half - 1, r.half, Math.abs(t - r.t)))
      h += (roadLevel(si, t) + LEVEL.calcadao - h) * w
    }
  }
  return h
}

const Q = {}, AX = {}
const sandAt = (si, t, n) => {
  coastPoint(t, n, SP)
  return beachHeight(si, t, n, SP.x, SP.z)
}
/**
 * The seafront surface at a world point, or NaN off it. Fills `out` with the
 * surface normal and `sand` (true on the beach).
 */
export function coastGround(x, z, out) {
  if (x < -1300 || x > 1170) return NaN
  toCoast(x, z, Q)
  if (!Q.ok || Q.n < N.sea || Q.n > N.end) return NaN
  const si = spanAt(Q.t)
  if (si < 0) return NaN
  if (Q.n >= N.calcadao || (Q.n >= STAIRS_FOOT && hasStairs(si, Q.t))) {
    out.sand = false
    out.nx = 0
    out.ny = 1
    out.nz = 0
    return Q.n >= N.calcadao ? deckHeight(si, Q.t, Q.n) : stairsHeight(si, Q.t, Q.n)
  }
  out.sand = true
  const t = Q.t, n = Q.n
  const h = beachHeight(si, t, n, x, z)
  // the normal, from the slope half a metre either way along and across the shore
  const along = sandAt(si, t + 0.5, n) - sandAt(si, t - 0.5, n)
  const across = sandAt(si, t, n + 0.5) - sandAt(si, t, n - 0.5)
  coastAxes(t, AX)
  const gx = along * AX.tx + across * AX.nx, gz = along * AX.tz + across * AX.nz
  const l = Math.hypot(gx, 1, gz)
  out.nx = -gx / l
  out.ny = 1 / l
  out.nz = -gz / l
  return h
}

/** What the seafront is made of at a world point (for the minimap), or '' off it. */
export function coastKindAt(x, z) {
  if (x < -1300 || x > 1170) return ''
  toCoast(x, z, Q)
  if (!Q.ok || Q.n < N.sea || Q.n > N.end || spanAt(Q.t) < 0) return ''
  const n = Q.n
  if (n < STAIRS_FOOT || (n < N.calcadao && !hasStairs(spanAt(Q.t), Q.t))) return 'sand'
  if (n < N.bike) return 'calcadao'
  if (n < N.oceanRoad) return 'bike'
  if (n < N.median || (n >= N.cityRoad && n < N.sidewalk)) return 'road'
  if (n < N.cityRoad) return 'median'
  return 'sidewalk'
}

// ---- props ----------------------------------------------------------------------------

function emptyProps() {
  return {
    kiosks: [], kioskSigns: [], postos: [], signs: [], tables: [], chairs: [], parasols: [], umbrellas: [],
    beachChairs: [], towels: [], coolers: [], tents: [], nets: [], masts: [], showers: [],
    trees: [], lamps: [], seaLamps: [], cityLamps: [], // trees: { x, y, z, species, s, ry } for TreeField
    bikeDocks: [], rentBikes: [], bikeTotems: [],
  }
}

const UMBRELLA = [0xe84a4a, 0xf2c230, 0x2f9de0, 0xf28c28, 0x1f9d55, 0xe05aa0, 0x2d3e9e, 0x13a3a0]
const FABRIC = [0x1d6fb8, 0xf2c230, 0xe84a4a, 0x1f9d55, 0xf28c28, 0xffffff, 0x8e44ad]
const TOWEL = [0xe84a4a, 0x2f9de0, 0xf2c230, 0x1f9d55, 0xe05aa0, 0xffffff, 0xf28c28, 0x13a3a0]
const KIOSK_ACCENT = [0x1f8a4c, 0x1d6fb8, 0xd62828, 0xef7b22, 0x13a3a0, 0xf2b632]

/**
 * The beach kiosks, after Orla Rio's: a square kiosk with counters all round
 * and a glazed band under a deep white roof, a lit name sign on top, the stair
 * down to the toilets and kitchen underneath beside it, and a wooden deck out
 * over the sand with tables under square parasols. Metres, in the kiosk's own
 * frame (x along the shore, z out to sea, y up from the calçadão).
 */
export const KIOSK = {
  inset: 2.6, // centre, in from the calçadão's edge
  body: 3.4,
  roof: 4.9,
  signW: 3.2, signH: 0.6, signDepth: 0.26, signY: 2.92,
  stairX: -3.6, stairW: 1.5, stairL: 2.6,
  deckZ0: 2.6, deckLen: 4.6, deckHalf: 5.2,
}
/** Invented kiosk names, painted on the roof signs. */
export const KIOSK_NAMES = ['Maresia', 'Onda Azul', 'Coco Gelado', 'Pôr do Sol', 'Sereia', 'Brisa do Mar', 'Canto do Siri', 'Mar Aberto', 'Bossa', 'Cajueiro', 'Ponto 9', 'Água Viva']
const PLASTIC = [0xc8141c, 0xbd1219, 0xd21c22] // red bar plastic
const TREE = [0x3e7a2e, 0x4a8834, 0x35702a, 0x4a8834, 0xa8442a] // almond trees, the odd one turning red
const PALM_GREEN = [0x3f8a3a, 0x4f9a3e, 0x2f7a36]
const PALM_TRUNK = [0x8a745a, 0x7d6a52, 0x96806a]

const pick = (rnd, arr) => arr[Math.floor(rnd() * arr.length)]

/** Yaw for an object whose local +z should point along the world direction (dx, dz). */
const yawTo = (dx, dz) => Math.atan2(dx, dz)
/** Yaw for an object whose local +x should point along (dx, dz). */
const yawX = (dx, dz) => Math.atan2(-dz, dx)

/** A coarse record of what stands where on the sand, so props don't pile up. */
class Taken {
  constructor() {
    this.list = []
  }
  free(t, n, r) {
    return this.list.every((o) => Math.hypot(o.t - t, o.n - n) >= o.r + r)
  }
  add(t, n, r) {
    this.list.push({ t, n, r })
  }
}

function planSpan(plan, si, rnd) {
  const span = SPANS[si]
  const s = plan.spans[si]
  const out = plan.props
  const solids = plan.solids
  const len = span.t1 - span.t0
  const P = {}, A = {}
  const at = (t, n) => {
    coastPoint(t, n, P)
    coastAxes(t, A)
    return P
  }
  const sandY = (t, n) => {
    at(t, n)
    return beachHeight(si, t, n, P.x, P.z, plan)
  }
  const deckY = (t, n) => deckHeight(si, t, n, plan)
  const taken = new Taken()

  // lifeguard posts, evenly along the beach, and two kiosks between each pair
  const postoT = span.postos.map((_, k) => span.t0 + ((k + 0.5) * len) / span.postos.length)
  const kioskT = []
  for (let k = 0; k < postoT.length; k++) {
    const a = k === 0 ? span.t0 + 10 : postoT[k - 1], b = postoT[k]
    for (const f of k === 0 ? [0.55] : [1 / 3, 2 / 3]) kioskT.push(a + (b - a) * f)
  }
  kioskT.push(postoT[postoT.length - 1] + (span.t1 - 10 - postoT[postoT.length - 1]) * 0.45)
  // ramps down to the sand beside every kiosk and in front of every post
  for (const t of kioskT) s.ramps.push({ t: t + KIOSK.deckHalf + 3.4, half: 2.6 }) // just past the kiosk's deck
  for (const t of postoT) s.ramps.push({ t, half: 2.6 })
  s.ramps.sort((a, b) => a.t - b.t)
  // steps everywhere else along the calçadão's edge: not at the ramps, nor under the kiosks' decks
  s.noStairs = mergeRanges([...s.ramps, ...kioskT.map((t) => ({ t, half: KIOSK.deckHalf + 1 }))])

  // ---- the lifeguard towers (postos), out on the dry sand, facing the sea
  postoT.forEach((t, k) => {
    const n = 50
    at(t, n)
    const y = sandY(t, n)
    at(t, n)
    const ry = yawTo(-A.nx, -A.nz)
    out.postos.push({ x: P.x, y, z: P.z, ry, sx: 1, sy: 1, sz: 1, c: 0xd8341f })
    // the number board on both faces of the cabin
    for (const side of [1, -1]) {
      out.signs.push({ x: P.x - side * A.nx * 1.17, y: y + 4.05, z: P.z - side * A.nz * 1.17, ry: side > 0 ? ry : ry + Math.PI, sx: 1.6, sy: 0.42, sz: 1, c: 0xffffff, slot: span.postos[k] - 1 })
    }
    solids.push({ x: P.x, z: P.z, sx: 2.7, sz: 2.7, ry, top: y + 5.2 })
    taken.add(t, n, 5)
  })

  // ---- kiosks on the calçadão's seaward half, each with its deck out over the sand
  kioskT.forEach((t, k) => {
    const n = N.calcadao + KIOSK.inset
    at(t, n)
    const y = deckY(t, n)
    const ry = yawTo(-A.nx, -A.nz)
    const accent = KIOSK_ACCENT[k % KIOSK_ACCENT.length]
    const slot = k % KIOSK_NAMES.length
    // the kiosk's own frame: x along the shore, z out to sea
    const tx = A.tx, tz = A.tz, sx = -A.nx, sz = -A.nz
    const local = (lx, lz) => ({ x: P.x + lx * tx + lz * sx, z: P.z + lx * tz + lz * sz })
    out.kiosks.push({ x: P.x, y, z: P.z, ry, sx: 1, sy: 1, sz: 1, c: accent })
    // its name on the roof sign, facing the sea and the avenue
    for (const side of [1, -1]) {
      const q = local(0, side * (KIOSK.signDepth / 2 + 0.01))
      out.kioskSigns.push({ x: q.x, y: y + KIOSK.signY, z: q.z, ry: side > 0 ? ry : ry + Math.PI, sx: KIOSK.signW - 0.1, sy: KIOSK.signH - 0.08, sz: 1, c: 0xffffff, slot })
    }
    solids.push({ x: P.x, z: P.z, sx: KIOSK.body + 0.2, sz: KIOSK.body + 0.2, ry, top: y + 2.5 })
    const stair = local(KIOSK.stairX, 0)
    solids.push({ x: stair.x, z: stair.z, sx: KIOSK.stairW + 0.1, sz: KIOSK.stairL + 0.1, ry, top: y + 0.95 })
    // the deck, level with the calçadão: ride onto it, but it's a wall from the sand
    const deck = local(0, KIOSK.deckZ0 + KIOSK.deckLen / 2)
    solids.push({ x: deck.x, z: deck.z, sx: KIOSK.deckHalf * 2, sz: KIOSK.deckLen, ry, top: y + 0.02 })
    const plastic = pick(rnd, PLASTIC)
    for (const lx of [-3.3, 0, 3.3]) {
      for (const lz of [KIOSK.deckZ0 + 1.3, KIOSK.deckZ0 + 3.3]) {
        const q = local(lx + (rnd() - 0.5) * 0.3, lz + (rnd() - 0.5) * 0.2)
        const spin = ry + (rnd() - 0.5) * 0.3
        out.tables.push({ x: q.x, y: y + 0.02, z: q.z, ry: spin, sx: 1, sy: 1, sz: 1, c: plastic })
        out.parasols.push({ x: q.x, y: y + 0.02, z: q.z, ry, sx: 1, sy: 1, sz: 1, c: accent })
        for (let c = 0; c < 4; c++) {
          if (rnd() < 0.2) continue
          const a = spin + (c * Math.PI) / 2 + (rnd() - 0.5) * 0.3
          out.chairs.push({ x: q.x + Math.sin(a) * 0.62, y: y + 0.02, z: q.z + Math.cos(a) * 0.62, ry: a + Math.PI, sx: 1, sy: 1, sz: 1, c: plastic })
        }
      }
    }
    taken.add(t, N.calcadao - KIOSK.deckLen / 2, KIOSK.deckHalf + 1.5)
  })

  // ---- a shower near every post, and a floodlight mast every so often
  for (const t of postoT) {
    const tt = t + 9, nn = N.calcadao - 1.6
    at(tt, nn)
    const y = sandY(tt, nn)
    at(tt, nn)
    out.showers.push({ x: P.x, y, z: P.z, ry: yawTo(-A.nx, -A.nz), sx: 1, sy: 1, sz: 1, c: 0xd8d8d0 })
    solids.push({ x: P.x, z: P.z, sx: 0.5, sz: 0.5, ry: 0, top: y + 2.6 })
    taken.add(tt, nn, 1.2)
  }
  for (let t = span.t0 + 40; t < span.t1 - 20; t += 92) {
    const nn = N.calcadao - 4
    if (!taken.free(t, nn, 2)) continue
    at(t, nn)
    const y = sandY(t, nn)
    at(t, nn)
    out.masts.push({ x: P.x, y, z: P.z, ry: yawTo(-A.nx, -A.nz), sx: 1, sy: 1, sz: 1, c: 0x9aa0a4 })
    solids.push({ x: P.x, z: P.z, sx: 0.5, sz: 0.5, ry: 0, top: y + 13 })
    taken.add(t, nn, 1.5)
  }

  // ---- coconut palms in the sand along the foot of the calçadão
  for (let t = span.t0 + 6; t < span.t1 - 4; t += 19 + rnd() * 8) {
    const nn = N.calcadao - 1.6 - rnd() * 1.2
    if (!taken.free(t, nn, 1.6) || inRange(s.ramps, t) || inRange(s.ramps, t - 2) || inRange(s.ramps, t + 2)) continue
    at(t, nn)
    const y = sandY(t, nn)
    at(t, nn)
    const th = 8 + rnd() * 5
    // lean toward the sea, each by its own amount
    const ry = yawX(-A.nx, -A.nz) + (rnd() - 0.5) * 0.9
    const bend = th * (0.5 + rnd() * 1.1)
    const top = 0.18 * bend
    const tilt = Math.atan((2 * top) / th) * 0.8
    const size = 4.2 + rnd() * 1.6
    const trunkColor = pick(rnd, PALM_TRUNK), crownColor = pick(rnd, PALM_GREEN)
    void trunkColor, crownColor, bend, top, tilt, size // (drawn anyway, so everything planned after stays put)
    // the detailed coconut palm from trees/, drawn by TreeField
    out.trees.push({ x: P.x, y: y - 0.2, z: P.z, species: 'palm', s: th / 9.5, ry })
    solids.push({ x: P.x, z: P.z, sx: 0.7, sz: 0.7, ry: 0, top: y + th })
    taken.add(t, nn, 1.4)
  }

  // ---- footvolley nets, the net across the beach, courts along it
  for (let t = span.t0 + 70; t < span.t1 - 40; t += 105 + rnd() * 30) {
    const nn = 40 + rnd() * 4
    if (!taken.free(t, nn, 8)) continue
    at(t, nn)
    const y = sandY(t, nn)
    at(t, nn)
    out.nets.push({ x: P.x, y, z: P.z, ry: yawTo(A.nx, A.nz), sx: 1, sy: 1, sz: 1, c: 0xffffff })
    for (const side of [-1, 1]) solids.push({ x: P.x + A.nx * side * 4, z: P.z + A.nz * side * 4, sx: 0.3, sz: 0.3, ry: 0, top: y + 2.6 })
    taken.add(t, nn, 9)
  }

  // ---- beach vendors' tents (barracas), each with its regulars' umbrellas around it
  const tents = []
  for (let t = span.t0 + 25; t < span.t1 - 15; t += 48 + rnd() * 20) {
    const nn = 47 + rnd() * 4
    if (!taken.free(t, nn, 3)) continue
    at(t, nn)
    const y = sandY(t, nn)
    at(t, nn)
    out.tents.push({ x: P.x, y, z: P.z, ry: yawTo(-A.nx, -A.nz) + (rnd() - 0.5) * 0.3, sx: 1, sy: 1, sz: 1, c: pick(rnd, UMBRELLA) })
    solids.push({ x: P.x, z: P.z, sx: 2.6, sz: 2.6, ry: yawTo(-A.nx, -A.nz), top: y + 2.6 })
    taken.add(t, nn, 2.4)
    tents.push(t)
  }

  // ---- umbrellas with chairs, towels and coolers: thick around the tents, sparse elsewhere
  const tries = Math.round(len * 1.2)
  for (let i = 0; i < tries; i++) {
    let t, nn
    if (tents.length && rnd() < 0.7) {
      t = tents[Math.floor(rnd() * tents.length)] + (rnd() - 0.5) * 34
      nn = 28 + rnd() * 24
    } else {
      t = span.t0 + 8 + rnd() * (len - 16)
      nn = 26 + rnd() * 28
    }
    if (t < span.t0 + 6 || t > span.t1 - 6 || !taken.free(t, nn, 1.5)) continue
    taken.add(t, nn, 1.5)
    at(t, nn)
    const y = sandY(t, nn)
    at(t, nn)
    const sea = yawTo(-A.nx, -A.nz)
    const color = pick(rnd, UMBRELLA)
    const tiltX = (rnd() - 0.5) * 0.12, tiltZ = (rnd() - 0.5) * 0.12
    out.umbrellas.push({ x: P.x, y: y - 0.3, z: P.z, ry: rnd() * 6, rx: tiltX, rz: tiltZ, sx: 1, sy: 1, sz: 1, c: color })
    solids.push({ x: P.x, z: P.z, sx: 0.25, sz: 0.25, ry: 0, top: y + 2.3 })
    // two chairs in its shade, facing the sea; sometimes a towel and a cooler
    const fabric = pick(rnd, FABRIC)
    const chairs = rnd() < 0.8 ? 2 : rnd() < 0.5 ? 1 : 3
    for (let c = 0; c < chairs; c++) {
      const off = (c - (chairs - 1) / 2) * 0.75
      const cx = P.x + A.tx * off - A.nx * 0.4, cz = P.z + A.tz * off - A.nz * 0.4
      out.beachChairs.push({ x: cx, y, z: cz, ry: sea + (rnd() - 0.5) * 0.5, sx: 1, sy: 1, sz: 1, c: rnd() < 0.7 ? fabric : pick(rnd, FABRIC) })
    }
    if (rnd() < 0.45) {
      const off = (rnd() < 0.5 ? -1 : 1) * (1.3 + rnd() * 0.6)
      out.towels.push({ x: P.x + A.tx * off - A.nx * 1.2, y: y + 0.01, z: P.z + A.tz * off - A.nz * 1.2, ry: sea + (rnd() - 0.5) * 0.8, sx: 1, sy: 1, sz: 1, c: pick(rnd, TOWEL) })
    }
    if (rnd() < 0.3) out.coolers.push({ x: P.x + A.nx * 0.5, y, z: P.z + A.nz * 0.5, ry: rnd() * 6, sx: 1, sy: 1, sz: 1, c: rnd() < 0.6 ? 0x2f6fb0 : 0xd62828 })
  }
  // a few towels out on their own, nearer the water
  for (let i = 0; i < len / 9; i++) {
    const t = span.t0 + 8 + rnd() * (len - 16), nn = 24 + rnd() * 10
    if (!taken.free(t, nn, 1)) continue
    taken.add(t, nn, 1)
    at(t, nn)
    const y = sandY(t, nn)
    at(t, nn)
    out.towels.push({ x: P.x, y: y + 0.01, z: P.z, ry: yawTo(-A.nx, -A.nz) + (rnd() - 0.5) * 1.2, sx: 1, sy: 1, sz: 1, c: pick(rnd, TOWEL) })
  }

  // ---- the central promenade: trees down the planting strip, double lamps between them
  const midN = (GRASS.n0 + GRASS.n1) / 2
  const clearOfGaps = (t, r) => !s.gaps.some((g) => Math.abs(t - g.t) < g.half + r)
  for (let t = span.t0 + 6; t < span.t1 - 4; t += 12) {
    if (clearOfGaps(t, 2.5)) {
      at(t, midN)
      const y = deckY(t, midN)
      const h = 3.2 + rnd() * 1.6
      const sc = h / 4
      pick(rnd, TREE)
      out.trees.push({ x: P.x, y, z: P.z, ry: rnd() * 6, s: sc * 0.85, species: 'amendoeira' })
      solids.push({ x: P.x, z: P.z, sx: 0.5, sz: 0.5, ry: 0, top: y + h })
    }
    const tl = t + 6
    if (tl < span.t1 - 4 && clearOfGaps(tl, 1.5)) {
      at(tl, midN)
      const y = deckY(tl, midN)
      out.lamps.push({ x: P.x, y, z: P.z, ry: yawTo(A.nx, A.nz), sx: 1, sy: 1, sz: 1, c: 0x4a4f54 })
      solids.push({ x: P.x, z: P.z, sx: 0.35, sz: 0.35, ry: 0, top: y + 9 })
    }
  }

  // ---- bike share: a row of orange docks on the promenade's ocean-side walkway
  // just past a gap, orange bikes nosed into most of them, a payment totem at
  // the near end (after Rio's real stations, unbranded). Their own stream, so
  // nothing planned after them moves.
  const brnd = mulberry32(977 + si * 31)
  const DOCK = BIKE_SHARE
  const dockN = GRASS.n0 - 0.35 // the posts stand along the grass; the bikes reach toward the kerb
  s.gaps.forEach((g, k) => {
    if (k % 2 !== si % 2) return // every other gap
    const start = g.t + g.half + 2.2
    const count = 10 + Math.floor(brnd() * 7)
    const end = start + DOCK.totem + count * DOCK.spacing
    const next = s.gaps.find((h) => h.t > g.t)
    if (end > span.t1 - 6 || (next && end > next.t - next.half - 3)) return
    // the promenade's trees and lamps stand on the grass, so the walkway is free
    at(start + 0.4, dockN - 0.3)
    out.bikeTotems.push({ x: P.x, y: deckY(start + 0.4, dockN), z: P.z, ry: yawTo(-A.tx, -A.tz), sx: 1, sy: 1, sz: 1, c: 0xffffff })
    for (let i = 0; i < count; i++) {
      const t = start + DOCK.totem + (i + 0.5) * DOCK.spacing
      at(t, dockN)
      const y = deckY(t, dockN)
      const ry = yawTo(A.nx, A.nz)
      out.bikeDocks.push({ x: P.x, y, z: P.z, ry, sx: 1, sy: 1, sz: 1, c: 0xffffff })
      if (brnd() < 0.18) continue // an empty dock
      at(t, dockN - DOCK.reach)
      out.rentBikes.push({ x: P.x, y, z: P.z, ry: ry + (brnd() - 0.5) * 0.06, sx: 1, sy: 1, sz: 1, c: 0xffffff })
    }
    // one solid over the whole row, bikes and all
    const mid = (start + end) / 2
    at(mid, dockN - 0.8)
    solids.push({ x: P.x, z: P.z, sx: end - start, sz: 1.9, ry: yawX(A.tx, A.tz), top: deckY(mid, dockN) + 1.3 })
  })

  // ---- street lights down both sidewalks: along the calçadão's sea edge, an
  // arm over the calçadão and the bike lane and a lamp turned to the sand; at
  // the kerb of the city sidewalk, an arm over the westbound lanes. Kept off
  // the kiosks, the ramps down to the sand and the cross streets' mouths.
  const SPACING = 30
  const clearOf = (list, t, r) => !list.some((o) => Math.abs(t - o.t) < o.half + r)
  for (let t = span.t0 + 8; t < span.t1 - 6; t += SPACING) {
    const n = N.calcadao + 0.7
    if (kioskT.some((k) => Math.abs(t - k) < KIOSK.body / 2 + 2.5) || !clearOf(s.ramps, t, 1.5) || !taken.free(t, n, 1.2)) continue
    at(t, n)
    const y = deckY(t, n)
    out.seaLamps.push({ x: P.x, y, z: P.z, ry: yawTo(A.nx, A.nz), sx: 1, sy: 1, sz: 1, c: 0x7c8388 })
    solids.push({ x: P.x, z: P.z, sx: 0.3, sz: 0.3, ry: 0, top: y + 8 })
  }
  for (let t = span.t0 + 8 + SPACING / 2; t < span.t1 - 6; t += SPACING) {
    const n = N.sidewalk + 0.5
    if (!clearOf(s.openings, t, 1.5)) continue
    at(t, n)
    const y = deckY(t, n)
    out.cityLamps.push({ x: P.x, y, z: P.z, ry: yawTo(-A.nx, -A.nz), sx: 1, sy: 1, sz: 1, c: 0x7c8388 })
    solids.push({ x: P.x, z: P.z, sx: 0.3, sz: 0.3, ry: 0, top: y + 8 })
  }

  planSignals(plan, si, kioskT)
  planDecals(plan, si)
}

/**
 * Traffic lights where the cross streets meet the avenue, the avenue (group
 * 0) and the cross street (group 1) taking turns. For the westbound city
 * lanes a pole on the city sidewalk at the near corner of the street's mouth,
 * its arm over the lanes, and a second signal on the promenade's edge; for
 * the cross street coming down, a pole at its mouth with a sign of the moves
 * allowed (right only, onto the westbound lanes, or straight across too where
 * the promenade has a gap); and where it has one, for the eastbound ocean
 * lanes a pole by the bike lane before the zebra and one on the promenade.
 */
/** Where the signals at the cross street reaching the avenue at t are in their cycle (0..1); the traffic reads it too. */
export const openingOffset = (t) => Math.abs((Math.sin(t * 12.9898) * 43758.5453) % 1)

function planSignals(plan, si, kioskT) {
  const s = plan.spans[si]
  const out = plan.signals
  const P = {}, A = {}
  const place = (t, n) => {
    coastPoint(t, n, P)
    coastAxes(t, A)
    return { x: P.x, z: P.z, y: n < N.end ? deckHeight(si, t, n, plan) : heightAt(P.x, P.z) }
  }
  for (const o of s.openings) {
    const off = openingOffset(o.t)
    const gap = inRange(s.gaps, o.t)
    // westbound city lanes, coming from +t: the near (east) corner of the mouth
    let p = place(o.t + o.half + 0.6, N.sidewalk + 0.6)
    signalPost(out, p.x, p.y, p.z, yawTo(A.tx, A.tz), N.sidewalk - N.cityRoad - 1.4, -A.nx, -A.nz, 0, off)
    p = place(o.t + (gap ? gap.half : 0) + 0.9, N.cityRoad - 0.5)
    signalPost(out, p.x, p.y, p.z, yawTo(A.tx, A.tz), 0, -A.nx, -A.nz, 0, off, 3.4)
    // the cross street, coming down toward the sea: on its right (the west side)
    const road = o.half - 1
    p = place(o.t - road - 0.45, N.end + 3)
    signalPost(out, p.x, p.y, p.z, yawTo(A.nx, A.nz), road / 2 + 0.9, A.tx, A.tz, 1, off)
    out.signs.push({ x: p.x + A.nx * 0.15, y: p.y + 1.95, z: p.z + A.nz * 0.15, sx: 1, sy: 1, sz: 1, ry: yawTo(A.nx, A.nz), c: 0xffffff, aTile: gap ? SIGN.straightRight : SIGN.right })
    if (!gap) continue
    // eastbound ocean lanes, coming from -t, before the zebra across them
    const tz = o.t - o.half - 2
    if (!kioskT.some((k) => Math.abs(tz - 3.6 - k) < KIOSK.body / 2 + 1)) {
      p = place(tz - 3.6, N.bike - 0.45)
      signalPost(out, p.x, p.y, p.z, yawTo(-A.tx, -A.tz), N.oceanRoad - N.bike + 0.45 + LANE, A.nx, A.nz, 0, off)
    }
    p = place(o.t - gap.half - 0.9, N.median + 0.5)
    signalPost(out, p.x, p.y, p.z, yawTo(-A.tx, -A.tz), 0, A.nx, A.nz, 0, off, 3.4)
  }
}

// ---- road paint: zebra crossings, stop lines, arrows, bicycles -------------------------

export const DECAL = { rect: 0, arrow: 1, bike: 2 }
const WHITE_PAINT = 0xf2f2ec

function planDecals(plan, si) {
  const span = SPANS[si]
  const s = plan.spans[si]
  const P = {}, A = {}
  const put = (t, n, len, wid, shape, flip = false) => {
    coastPoint(t, n, P)
    coastAxes(t, A)
    const ry = yawX(A.tx, A.tz) + (flip ? Math.PI : 0)
    plan.decals.push({ x: P.x, y: deckHeight(si, t, n, plan) + 0.012, z: P.z, ry, sx: len, sy: 1, sz: wid, c: WHITE_PAINT, shape })
  }
  const zebra = (t, n0, n1) => {
    for (let n = n0 + 0.5; n < n1 - 0.4; n += 1.0) put(t, n + 0.25, 3, 0.5, DECAL.rect)
  }
  const oceanLanes = [N.oceanRoad + GUTTER + LANE / 2, N.oceanRoad + GUTTER + LANE * 1.5]
  const cityLanes = [N.cityRoad + GUTTER + LANE / 2, N.cityRoad + GUTTER + LANE * 1.5]

  // a zebra across the city lanes beside every cross street, with a stop line
  // for the westbound traffic coming up to it; at the gaps in the promenade it
  // carries on across the ocean lanes and the bike lane to the beach
  for (const o of s.openings) {
    const tz = o.t - o.half - 2
    if (tz < span.t0 + 6) continue
    zebra(tz, N.cityRoad, N.sidewalk)
    put(tz + 3, (N.cityRoad + N.sidewalk) / 2, 0.4, N.sidewalk - N.cityRoad - 0.5, DECAL.rect)
    if (inRange(s.gaps, o.t)) {
      zebra(tz, N.oceanRoad, N.median)
      put(tz - 3, (N.oceanRoad + N.median) / 2, 0.4, N.median - N.oceanRoad - 0.5, DECAL.rect)
      for (let n = N.bike + 0.2; n < N.oceanRoad - 0.3; n += 0.6) put(tz, n + 0.25, 3, 0.3, DECAL.rect)
    }
  }
  // arrows in every lane, eastbound on the ocean side and westbound on the city side
  for (let t = span.t0 + 30; t < span.t1 - 20; t += 55) {
    if (s.openings.some((o) => Math.abs(t - o.t) < 14)) continue
    for (const n of oceanLanes) put(t, n, 3.4, 1.0, DECAL.arrow)
    for (const n of cityLanes) put(t + 20, n, 3.4, 1.0, DECAL.arrow, true)
  }
  // bicycles painted down the bike lane, one each way
  for (let t = span.t0 + 15; t < span.t1 - 10; t += 40) {
    put(t, N.bike + 0.65, 1.5, 0.9, DECAL.bike)
    put(t + 20, N.oceanRoad - KERB - 0.6, 1.5, 0.9, DECAL.bike, true)
  }
}

// ---- footprint helpers for other planners ---------------------------------------------

/** Whether a world point lies on the seafront (beach or avenue), with `margin` metres to spare inland. */
export function onSeafront(x, z, margin = 0) {
  if (x < -1350 || x > 1200) return false
  toCoast(x, z, Q)
  if (!Q.ok || Q.n > N.end + margin || Q.n < -50) return false
  for (const s of SPANS) if (Q.t >= s.t0 - margin && Q.t <= s.t1 + margin) return true
  return false
}

/** Where the bike starts: in the ocean-side lanes of Vieira Souto in Ipanema, just short of Posto 9, riding east toward Arpoador. */
export function spawnPoint() {
  const t = -680
  const P = coastPoint(t, N.oceanRoad + GUTTER + LANE / 2)
  const A = coastAxes(t)
  return { x: P.x, z: P.z, heading: Math.atan2(A.tx, A.tz) }
}
