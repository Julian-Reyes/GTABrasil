// Draws the seafront planned in coast.js: the beach as a finely gridded sand
// mesh, every band of the avenue as its own mesh at its own height (calçadão,
// bike lane, both carriageways, the central promenade, the city sidewalk) with
// granite kerbs and real vertical faces between them, the road paint, and the
// kiosks, lifeguard posts, umbrellas and everything else on the sand.
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { makeInstanced } from './instancing.js'
import { SPANS, N, LEVEL, KERB, SEA_EDGE, GRASS, LANE, GUTTER, DECAL, KIOSK, KIOSK_NAMES, STAIRS, STAIRS_FOOT, BEACH_SWASH, SEA_LEVEL, SWASH_TIME, treadHeight, coastPoint, coastAxes, toCoast, roadLevel, deckHeight, beachHeight } from './coast.js'
import { HORIZON, ZENITH, NIGHT } from './env.js'
import { part, box, cyl, WHITE, GLOW, tableGeo, chairGeo, propMaterial } from './propParts.js'
import { patchGroundShader } from './ground/groundShader.js'
import { SAND_DETAIL_GLSL } from './ground/sandShader.js'
import { beachFootprints, BEACH_FOOTPRINTS_GLSL } from './ground/beachFootprints.js'
import { BEACH_SHADOW_GLSL, BEACH_SHADOW_LAYER, beachShadowTexel } from './nearShadow.js'

// surface kinds, read by the deck shader
const S = { calcadao: 0, bike: 1, road: 2, plain: 3, walk: 4, grass: 5, sidewalk: 6, kerb: 7, face: 8 }
const STEP = 2 // metres between stations along the shore

// ---- geometry building ------------------------------------------------------------

class Builder {
  constructor() {
    this.pos = []
    this.nrm = []
    this.surf = []
  }
  // a triangle, wound to face `normal`
  tri(a, b, c, normal) {
    const ux = b.x - a.x, uy = b.y - a.y, uz = b.z - a.z
    const vx = c.x - a.x, vy = c.y - a.y, vz = c.z - a.z
    const cx = uy * vz - uz * vy, cy = uz * vx - ux * vz, cz = ux * vy - uy * vx
    if (cx * normal[0] + cy * normal[1] + cz * normal[2] < 0) [b, c] = [c, b]
    for (const p of [a, b, c]) {
      this.pos.push(p.x, p.y, p.z)
      this.nrm.push(normal[0], normal[1], normal[2])
      this.surf.push(p.k, p.u, p.v)
    }
  }
  quad(a, b, c, d, normal) {
    this.tri(a, b, c, normal)
    this.tri(a, c, d, normal)
  }
  geometry() {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3))
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nrm, 3))
    g.setAttribute('aSurf', new THREE.Float32BufferAttribute(this.surf, 3))
    g.computeBoundingSphere()
    return g
  }
}

/** Stations from a to b: both ends, and every STEP metres between. */
function stations(a, b) {
  const n = Math.max(1, Math.ceil((b - a) / STEP))
  return Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n)
}

/** Arc length along each span's shoreline, so patterns keep their size round the bay. */
const arcTables = SPANS.map((span) => {
  const A = {}
  const table = [0]
  for (let t = span.t0 - 20; t < span.t1 + 20; t++) {
    coastAxes(t + 0.5, A)
    table.push(table[table.length - 1] + 1 / A.tx)
  }
  return table
})
function arc(si, t) {
  const table = arcTables[si]
  const f = t - (SPANS[si].t0 - 20)
  const i = Math.max(0, Math.min(table.length - 2, Math.floor(f)))
  return table[i] + (table[i + 1] - table[i]) * (f - i)
}

/** Present stretches of [t0, t1] around a list of holes {t, half}, and the holes themselves. */
function split(t0, t1, holes) {
  const present = [], gaps = []
  let at = t0
  for (const h of [...holes].sort((a, b) => a.t - b.t)) {
    const a = Math.max(t0, h.t - h.half), b = Math.min(t1, h.t + h.half)
    if (b <= a) continue
    if (a > at) present.push([at, a])
    gaps.push([a, b])
    at = b
  }
  if (at < t1) present.push([at, t1])
  return { present, gaps }
}

const P = {}, A = {}
function vtx(t, n, y, k, u, v) {
  coastPoint(t, n, P)
  return { x: P.x, y, z: P.z, k, u, v }
}

/** A flat-topped band from n0 to n1 over [ta, tb], its height given by h(t, n). */
function topBand(b, si, ta, tb, n0, n1, kind, h) {
  const st = stations(ta, tb)
  for (let i = 0; i < st.length - 1; i++) {
    const t = st[i], t2 = st[i + 1]
    const u = arc(si, t), u2 = arc(si, t2)
    b.quad(vtx(t, n0, h(t, n0), kind, u, n0), vtx(t2, n0, h(t2, n0), kind, u2, n0), vtx(t2, n1, h(t2, n1), kind, u2, n1), vtx(t, n1, h(t, n1), kind, u, n1), [0, 1, 0])
  }
}

/** A vertical face at constant n over [ta, tb], from bot(t) up to top(t), facing inland (+1) or seaward (-1). */
function sideFace(b, si, ta, tb, n, top, bot, facing, kind = S.kerb) {
  const st = stations(ta, tb)
  for (let i = 0; i < st.length - 1; i++) {
    const t = st[i], t2 = st[i + 1]
    const y1 = top(t), y2 = top(t2), b1 = bot(t), b2 = bot(t2)
    if (y1 - b1 < 1e-4 && y2 - b2 < 1e-4) continue
    coastAxes((t + t2) / 2, A)
    const u = arc(si, t), u2 = arc(si, t2)
    b.quad(vtx(t, n, b1, kind, u, b1), vtx(t2, n, b2, kind, u2, b2), vtx(t2, n, y2, kind, u2, y2), vtx(t, n, y1, kind, u, y1), [A.nx * facing, 0, A.nz * facing])
  }
}

/** A vertical face at constant t across [n0, n1], from bot(n) to top(n), facing +t (+1) or -t (-1). */
function capFace(b, si, t, n0, n1, top, bot, facing, kind = S.kerb) {
  coastAxes(t, A)
  const normal = [A.tx * facing, 0, A.tz * facing]
  const u = arc(si, t)
  b.quad(vtx(t, n0, bot(n0), kind, u + n0, bot(n0)), vtx(t, n1, bot(n1), kind, u + n1, bot(n1)), vtx(t, n1, top(n1), kind, u + n1, top(n1)), vtx(t, n0, top(n0), kind, u + n0, top(n0)), normal)
}

// ---- the avenue's bands ------------------------------------------------------------------

function buildDeck(plan) {
  // one builder per band, so each is its own mesh
  const B = {
    calcadao: new Builder(), bike: new Builder(), oceanRoad: new Builder(), median: new Builder(),
    cityRoad: new Builder(), sidewalk: new Builder(), kerbs: new Builder(),
  }
  SPANS.forEach((span, si) => {
    const s = plan.spans[si]
    const y0 = (t) => roadLevel(si, t)
    // a band's height above the road, as a function of t (it is flat across the shore)
    const at = (lvl) => (t) => y0(t) + lvl
    const flat = at
    const { t0, t1 } = span
    const sand = (t) => {
      coastPoint(t, N.calcadao - 0.02, P)
      return Math.min(y0(t) + LEVEL.calcadao, beachHeight(si, t, N.calcadao - 0.02, P.x, P.z, plan)) - 0.05
    }
    const deep = (t) => y0(t) - 0.6

    // calçadão: a granite band along the sea edge, the wave mosaic, a kerb down to the bike lane
    topBand(B.kerbs, si, t0, t1, N.calcadao, N.calcadao + SEA_EDGE, S.kerb, flat(LEVEL.calcadao))
    // granite steps down to the sand all along, except at the ramps and under the kiosks' decks
    const steps = split(t0, t1, s.noStairs)
    const sandAt = (n) => (t) => {
      coastPoint(t, n, P)
      return Math.min(y0(t) + LEVEL.calcadao, beachHeight(si, t, n, P.x, P.z, plan)) - 0.05
    }
    const tread = (j) => (t) => treadHeight(si, t, j, plan)
    const W = STAIRS.width / STAIRS.treads
    for (const [a, b] of steps.present) {
      for (let j = 0; j < STAIRS.treads; j++) {
        const n0 = STAIRS_FOOT + j * W, n1 = n0 + W
        topBand(B.kerbs, si, a, b, n0, n1, S.kerb, tread(j))
        sideFace(B.kerbs, si, a, b, n0, tread(j), j ? tread(j - 1) : sandAt(n0), -1)
        // the ends of the flight, where a ramp or a deck takes over, or the avenue ends
        capFace(B.kerbs, si, a, n0, n1, () => tread(j)(a), (n) => sandAt(n)(a), -1)
        capFace(B.kerbs, si, b, n0, n1, () => tread(j)(b), (n) => sandAt(n)(b), 1)
      }
      sideFace(B.kerbs, si, a, b, N.calcadao, at(LEVEL.calcadao), tread(STAIRS.treads - 1), -1)
    }
    for (const [a, b] of steps.gaps) sideFace(B.kerbs, si, a, b, N.calcadao, at(LEVEL.calcadao), sand, -1)
    topBand(B.calcadao, si, t0, t1, N.calcadao + SEA_EDGE, N.bike - KERB, S.calcadao, flat(LEVEL.calcadao))
    topBand(B.kerbs, si, t0, t1, N.bike - KERB, N.bike, S.kerb, flat(LEVEL.calcadao))
    sideFace(B.kerbs, si, t0, t1, N.bike, at(LEVEL.calcadao), at(LEVEL.bike), 1)

    // the bike lane, one kerb above the road
    topBand(B.bike, si, t0, t1, N.bike, N.oceanRoad - KERB, S.bike, flat(LEVEL.bike))
    topBand(B.kerbs, si, t0, t1, N.oceanRoad - KERB, N.oceanRoad, S.kerb, flat(LEVEL.bike))
    sideFace(B.kerbs, si, t0, t1, N.oceanRoad, at(LEVEL.bike), y0, 1)

    // the ocean-side lanes
    topBand(B.oceanRoad, si, t0, t1, N.oceanRoad, N.median, S.road, flat(0))

    // the central promenade, broken where the cross streets let you turn
    const med = split(t0, t1, s.gaps)
    for (const [a, b] of med.present) {
      topBand(B.kerbs, si, a, b, N.median, N.median + KERB, S.kerb, flat(LEVEL.median))
      sideFace(B.kerbs, si, a, b, N.median, at(LEVEL.median), y0, -1)
      topBand(B.median, si, a, b, N.median + KERB, GRASS.n0, S.walk, flat(LEVEL.median))
      topBand(B.median, si, a, b, GRASS.n0, GRASS.n1, S.grass, flat(LEVEL.median))
      topBand(B.median, si, a, b, GRASS.n1, N.cityRoad - KERB, S.walk, flat(LEVEL.median))
      topBand(B.kerbs, si, a, b, N.cityRoad - KERB, N.cityRoad, S.kerb, flat(LEVEL.median))
      sideFace(B.kerbs, si, a, b, N.cityRoad, at(LEVEL.median), y0, 1)
      if (a > t0) capFace(B.kerbs, si, a, N.median, N.cityRoad, () => y0(a) + LEVEL.median, () => y0(a), -1)
      if (b < t1) capFace(B.kerbs, si, b, N.median, N.cityRoad, () => y0(b) + LEVEL.median, () => y0(b), 1)
    }
    for (const [a, b] of med.gaps) topBand(B.oceanRoad, si, a, b, N.median, N.cityRoad, S.plain, flat(0))

    // the city-side lanes
    topBand(B.cityRoad, si, t0, t1, N.cityRoad, N.sidewalk, S.road, flat(0))

    // the city sidewalk, opening where each cross street comes down to the avenue
    const walk = split(t0, t1, s.openings)
    const ramp = (t) => (n) => deckHeight(si, t, n, plan)
    for (const [a, b] of walk.present) {
      topBand(B.kerbs, si, a, b, N.sidewalk, N.sidewalk + KERB, S.kerb, flat(LEVEL.sidewalk))
      sideFace(B.kerbs, si, a, b, N.sidewalk, at(LEVEL.sidewalk), y0, -1)
      topBand(B.sidewalk, si, a, b, N.sidewalk + KERB, N.end, S.sidewalk, flat(LEVEL.sidewalk))
      sideFace(B.kerbs, si, a, b, N.end, at(LEVEL.sidewalk), deep, 1, S.face)
      if (a > t0) capFace(B.kerbs, si, a, N.sidewalk, N.end, () => y0(a) + LEVEL.sidewalk, ramp(a + 0.01), -1)
      if (b < t1) capFace(B.kerbs, si, b, N.sidewalk, N.end, () => y0(b) + LEVEL.sidewalk, ramp(b - 0.01), 1)
    }
    for (const [a, b] of walk.gaps) {
      topBand(B.cityRoad, si, a, b, N.sidewalk, N.end, S.plain, (t, n) => deckHeight(si, t, n, plan))
      sideFace(B.kerbs, si, a, b, N.end, at(LEVEL.sidewalk), deep, 1, S.face)
    }

    // close off both ends of the avenue down into the ground
    for (const [t, facing] of [[t0, -1], [t1, 1]]) {
      const bands = [
        [N.calcadao, N.bike, LEVEL.calcadao], [N.bike, N.oceanRoad, LEVEL.bike], [N.oceanRoad, N.median, 0],
        [N.median, N.cityRoad, LEVEL.median], [N.cityRoad, N.sidewalk, 0], [N.sidewalk, N.end, LEVEL.sidewalk],
      ]
      for (const [n0, n1, lvl] of bands) capFace(B.kerbs, si, t, n0, n1, () => y0(t) + lvl, () => deep(t), facing, S.face)
    }
  })
  const mat = deckMaterial()
  return Object.values(B).map((b) => {
    const mesh = new THREE.Mesh(b.geometry(), mat)
    mesh.receiveShadow = true
    return mesh
  })
}

// ---- the deck shader -----------------------------------------------------------------------

const f = (v) => v.toFixed(2)
const DECK_FUNCS = /* glsl */ `
  attribute vec3 aSurf;
  varying vec3 vSurf;
  varying float vKerbFace;
`
const DECK_FRAG_FUNCS = /* glsl */ `
  float h12(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }
  float vn(vec2 p) {
    vec2 i = floor(p), u = fract(p);
    u = u * u * (3.0 - 2.0 * u);
    return mix(mix(h12(i), h12(i + vec2(1.0, 0.0)), u.x), mix(h12(i + vec2(0.0, 1.0)), h12(i + vec2(1.0, 1.0)), u.x), u.y);
  }
  // a painted line of width w centred on c: never thinner than a pixel, as faint
  // as the share of the pixel it covers, so it stays visible far up the road
  float line(float x, float c, float w, float px) {
    float lw = max(w, px);
    return (1.0 - smoothstep(lw * 0.5 - px * 0.5, lw * 0.5 + px * 0.5, abs(x - c))) * min(1.0, w / px);
  }
  float dashes(float along, float period, float on, float px) {
    return mix(step(1.0 - on, fract(along / period)), on, smoothstep(period * 0.2, period * 0.5, px));
  }
  // small hand-laid stones: each a little lighter or darker, dark joints between
  float stones(vec2 p, float px) {
    float grain = 1.0 - smoothstep(0.012, 0.04, px);
    if (grain <= 0.0) return 1.0;
    vec2 sp = p / 0.11;
    sp.y += h12(vec2(floor(sp.x), 3.0));
    vec2 id = floor(sp), e = fract(sp);
    float edge = min(min(e.x, 1.0 - e.x), min(e.y, 1.0 - e.y));
    return 1.0 + (0.18 * (h12(id) - 0.5) - 0.28 * (1.0 - smoothstep(0.0, 0.2, edge))) * grain;
  }
  vec3 asphalt(vec2 p, float px) {
    vec3 c = vec3(0.125, 0.123, 0.13) * (0.88 + 0.24 * vn(p * 0.15));
    return c * (1.0 + 0.22 * (h12(floor(p * 30.0)) - 0.5) * (1.0 - smoothstep(0.01, 0.04, px)));
  }
`
const DECK_MOSAIC = /* glsl */ `
  vec3 mosaic(vec3 color, vec2 p, float px, vec4 detail) {
    return color * detail.x * mix(stones(p, px), 1.0, uGroundReady_pavers);
  }
`
const DECK_FRAG = /* glsl */ `
  {
    float kind = floor(vSurf.x + 0.5);
    vec2 p = vSurf.yz; // along the shore, and in from the shoreline (metres)
    float px = max(fwidth(p.x), fwidth(p.y));
    // metres per pixel along the shore and across it: lane lines are sized by the
    // one across, dashes by the one along, so they stay sharp far up the avenue
    float pxN = length(vec2(dFdx(p.y), dFdy(p.y))), pxT = length(vec2(dFdx(p.x), dFdy(p.x)));
    float fine = 1.0 - smoothstep(4.0, 9.0, pxN); // the paint fades only far out
    float macro = groundUV.fade > 0.0 ? vn(vGroundXZ * 0.21 + 7.2) : 0.5;
    vec3 WHITE = vec3(0.62, 0.60, 0.55), BLACK = vec3(0.06, 0.06, 0.07), RUST = vec3(0.42, 0.17, 0.10);
    vec3 PAINT = vec3(0.74, 0.74, 0.70);
    vec3 c = vec3(0.5);
    if (kind < 0.5) {
      // calçadão: Copacabana's black and white waves, running along the beach
      float w = p.y - ${f(N.calcadao)} + 0.85 * sin(p.x * 6.2832 / 6.0);
      float t = abs(fract(w / 2.2) - 0.5);
      float wpx = px / 2.2;
      float ink = mix(1.0 - smoothstep(0.25 - wpx, 0.25 + wpx, t), 0.5, smoothstep(0.25, 0.5, wpx));
      groundDetail = ground_pavers(groundUV, macro);
      c = mosaic(mix(WHITE, BLACK, ink), p, px, groundDetail);
      // Windblown sand catches along the beach-facing edge of the paving.
      float dust = (1.0 - smoothstep(0.0, 0.45, p.y - ${f(N.calcadao + SEA_EDGE)})) * smoothstep(0.40, 0.73, macro);
      c = mix(c, vec3(0.58, 0.46, 0.28), dust * groundUV.fade * uGroundReady_pavers * 0.33);
    } else if (kind < 1.5) {
      // the bike lane: red, dashed down the middle, white at the edges
      c = vec3(0.40, 0.11, 0.08) * (0.9 + 0.2 * vn(p * 0.3)) * (1.0 + 0.15 * (h12(floor(p * 30.0)) - 0.5) * (1.0 - smoothstep(0.01, 0.04, px)));
      groundDetail = ground_asphalt(groundUV, macro);
      c *= mix(1.0, groundDetail.x, 0.72);
      float mid = (${f(N.bike)} + ${f(N.oceanRoad - KERB)}) * 0.5;
      float m = line(p.y, mid, 0.1, pxN) * dashes(p.x, 2.0, 0.5, pxT);
      m = max(m, line(p.y, ${f(N.bike + 0.12)}, 0.08, pxN));
      m = max(m, line(p.y, ${f(N.oceanRoad - KERB - 0.12)}, 0.08, pxN));
      c = mix(c, PAINT, m * fine);
      groundDetail.yzw *= 1.0 - 0.65 * m * fine;
    } else if (kind < 3.5) {
      c = asphalt(p, px);
      float repair = groundUV.fade > 0.0 ? smoothstep(0.60, 0.77, vn(p * vec2(0.16, 0.46))) : 0.0;
      groundDetail = groundRoad(groundUV, macro, repair);
      c *= groundDetail.x * (1.0 - 0.17 * repair * groundUV.fade * uGroundReady_asphalt_patch);
      if (kind < 2.5) {
        // two lanes: solid edge lines, a dashed line between
        float r0 = p.y < ${f((N.median + N.cityRoad) / 2)} ? ${f(N.oceanRoad)} : ${f(N.cityRoad)};
        float lv = p.y - r0;
        float worn = tyreWear(lv - ${f(GUTTER)}, ${f(LANE)}, pxN)
          * smoothstep(${f(GUTTER)}, ${f(GUTTER + 0.30)}, lv)
          * (1.0 - smoothstep(${f(GUTTER + 2 * LANE - 0.30)}, ${f(GUTTER + 2 * LANE)}, lv))
          * (0.35 + 0.65 * macro) * uGroundReady_asphalt;
        c *= 1.0 - 0.19 * worn;
        groundDetail.w -= 0.10 * worn;
        float m = max(line(lv, 0.35, 0.12, pxN), line(lv, ${f(LANE * 2 + GUTTER * 2 - 0.35)}, 0.12, pxN));
        m = max(m, line(lv, ${f(GUTTER + LANE)}, 0.12, pxN) * dashes(p.x, 8.0, 0.38, pxT));
        c = mix(c, PAINT * (0.8 + 0.2 * h12(floor(p * 4.0))), m * fine);
        groundDetail.yzw *= 1.0 - 0.72 * m * fine;
        // the gutters, in the kerbs' shadow
        c *= 1.0 - 0.4 * (1.0 - smoothstep(0.0, 0.25, min(lv, ${f(LANE * 2 + GUTTER * 2)} - lv)));
      }
    } else if (kind < 4.5) {
      // the central promenade's walkways: a Burle Marx-style mosaic of big free shapes
      float m = vn(p * 0.28 + 3.1) * 0.65 + vn(p * 0.8 + 9.7) * 0.35;
      vec3 a = m < 0.42 ? WHITE : m < 0.56 ? BLACK : m < 0.64 ? WHITE : RUST;
      // far off, the shapes blur to their average rather than shimmer
      a = mix(a, mix(WHITE, BLACK, 0.3), smoothstep(0.3, 0.9, px));
      groundDetail = ground_pavers(groundUV, macro);
      c = mosaic(a, p, px, groundDetail);
    } else if (kind < 5.5) {
      // the planting strip
      c = vec3(0.10, 0.24, 0.06) * (0.8 + 0.4 * vn(p * 0.7)) * (0.9 + 0.2 * h12(floor(p * 12.0)));
    } else if (kind < 6.5) {
      // the city sidewalk: the same black and white waves as the calçadão
      float w = p.y - ${f(N.sidewalk)} + 0.85 * sin(p.x * 6.2832 / 6.0);
      float t = abs(fract(w / 2.2) - 0.5);
      float wpx = px / 2.2;
      float ink = mix(1.0 - smoothstep(0.25 - wpx, 0.25 + wpx, t), 0.5, smoothstep(0.25, 0.5, wpx));
      groundDetail = ground_pavers(groundUV, macro);
      c = mosaic(mix(WHITE, BLACK, ink), p, px, groundDetail);
    } else if (kind < 7.5) {
      // granite kerb stones
      c = vec3(0.55, 0.54, 0.51) * (0.92 + 0.12 * h12(floor(vec2(p.x / 0.9, p.y))));
      groundDetail = ground_granite(groundUV, macro);
      float joint = line(fract(p.x / 0.9 + 0.5) * 0.9, 0.45, 0.018, pxT);
      c *= groundDetail.x * (1.0 - 0.26 * joint * groundUV.fade * uGroundReady_granite);
    } else {
      c = vec3(0.44, 0.43, 0.41) * (0.9 + 0.1 * vn(p * 2.0));
      groundDetail = ground_concrete(groundUV, macro);
      c *= groundDetail.x;
    }
    diffuseColor.rgb = c;
  }
`

function deckMaterial() {
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.92, metalness: 0 })
  mat.onBeforeCompile = (shader, renderer) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\n' + DECK_FUNCS)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSurf = aSurf;\nvKerbFace = step(abs(normal.y), 0.5);')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vSurf;\nvarying float vKerbFace;\n' + DECK_FRAG_FUNCS + DECK_MOSAIC)
      .replace('#include <color_fragment>', '#include <color_fragment>\n' + DECK_FRAG)
    patchGroundShader(shader, renderer, ['asphalt', 'asphalt_patch', 'pavers', 'granite', 'concrete'], 'mix(vGroundXZ, vSurf.yz, vKerbFace)')
  }
  mat.customProgramCacheKey = () => 'coast-deck'
  return mat
}

// ---- the beach --------------------------------------------------------------------------

const SAND_DRY = new THREE.Color('#ead7a9'), SAND_PALE = new THREE.Color('#f1e1b8'), SAND_WET = new THREE.Color('#af9470')

const SAND_FRAG = /* glsl */ `
  uniform float uSwashTime;
  uniform float uSandNight;
  uniform vec3 uSandHorizon;
  uniform vec3 uSandZenith;
  varying vec4 vSand;
  varying vec2 vSandXZ;
  ${BEACH_SWASH}

  ${BEACH_FOOTPRINTS_GLSL}
  ${SAND_DETAIL_GLSL}
`

function beachMaterial() {
  const mat = new THREE.MeshStandardMaterial({ name: 'Beach sand', vertexColors: true, roughness: 0.98, metalness: 0, side: THREE.DoubleSide })
  mat.defines.BEACH_SHADOW_RECEIVER = 1
  mat.onBeforeCompile = (shader, renderer) => {
    Object.assign(shader.uniforms, beachFootprints.uniforms, {
      uSwashTime: SWASH_TIME, uSandNight: NIGHT, uSandHorizon: { value: HORIZON }, uSandZenith: { value: ZENITH },
      uBeachShadowTexel: beachShadowTexel,
    })
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 aSand;\nvarying vec4 vSand;\nvarying vec2 vSandXZ;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSand = vec4(aSand, position.y);\nvSandXZ = position.xz;')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\n' + DECK_FRAG_FUNCS + SAND_FRAG)
      .replace('#include <shadowmap_pars_fragment>', '#include <shadowmap_pars_fragment>\n' + BEACH_SHADOW_GLSL)
      .replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
        vec2 p = vSandXZ;
        float pixel = groundFootprint;
        float heightPixel = fwidth(vSand.w);
        float macro = vn(p * 0.16);
        float scuff = vSand.z * (0.36 + 0.64 * vn(p * 0.74));
        float elevation = vSand.w - (${SEA_LEVEL});
        float highTide = 0.41 + 0.075 * sin(vSand.x * 0.064) + 0.12 * (macro - 0.5);
        float damp = 1.0 - smoothstep(highTide - 0.17, highTide + 0.17, elevation);
        vec3 swash = vec3(0.0);
        if (elevation < 0.24 && elevation > -0.16) {
          swash = beachWash(p, elevation, swashPhase(p.x, uSwashTime), pixel, heightPixel) * beachSpan(vSand.x);
        }
        groundDetail = beachGrain(groundUV, pixel, macro, damp, scuff, vSand.x);
        float printMask = beachPrint(p, pixel) * (1.0 - swash.x);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(${SAND_WET.r}, ${SAND_WET.g}, ${SAND_WET.b}), damp * 0.94);
        float tone = 0.94 + 0.12 * macro - 0.085 * scuff - 0.09 * swash.z;
        diffuseColor.rgb *= tone * groundDetail.x * (1.0 + printMask * mix(0.23, 0.30, damp));
        groundDetail.w -= 0.43 * damp + 0.13 * swash.z;
      `)
      .replace('#include <opaque_fragment>', /* glsl */ `
        if (swash.z > 0.0 || swash.y > 0.0) {
          float viewY = (cameraPosition.y - vSand.w) / max(length(vViewPosition), 0.01);
          float edgeBlend = 1.0 - smoothstep(0.035, 0.17, abs(elevation));
          float gloss = max(edgeBlend, swash.x * swash.z * 0.72) * beachSpan(vSand.x);
          vec3 wet = wetBeachColor(swash.x, viewY, uSandNight, uSandHorizon, uSandZenith);
          outgoingLight = mix(outgoingLight, wet, gloss);
          vec3 foam = vec3(1.0, 0.98, 0.94) * mix(1.0, 0.16, uSandNight);
          outgoingLight = mix(outgoingLight, foam, swash.y * 0.83);
        }
        #include <opaque_fragment>`)
    patchGroundShader(shader, renderer, ['sand'])
  }
  mat.customProgramCacheKey = () => 'coast-sand'
  return mat
}

function buildBeach(plan) {
  const pos = [], col = [], sand = [], idx = []
  const c = new THREE.Color()
  const ease = THREE.MathUtils.smoothstep
  const gatheringSpots = [...plan.props.umbrellas, ...plan.props.tents, ...plan.props.nets]
    .map(({ x, z }) => toCoast(x, z)).filter((q) => q.ok)
  SPANS.forEach((span, si) => {
    const ts = stations(span.t0, span.t1)
    const ns = []
    for (let n = N.sea; n < N.calcadao - 0.5; n += STEP) ns.push(n)
    ns.push(N.calcadao - 0.5, N.calcadao)
    const base = pos.length / 3
    for (const t of ts) {
      const clusters = gatheringSpots.filter((q) => Math.abs(q.t - t) < 7)
      const paths = plan.spans[si].ramps.filter((r) => Math.abs(r.t - t) < 16)
      for (const n of ns) {
        coastPoint(t, n, P)
        const y = beachHeight(si, t, n, P.x, P.z, plan)
        pos.push(P.x, y, P.z)
        const k = 0.5 + 0.5 * Math.sin(t * 0.098 + n * 0.14) * Math.sin(t * 0.041 - n * 0.09)
        c.copy(SAND_DRY).lerp(SAND_PALE, k * 0.7)
        col.push(c.r, c.g, c.b)
        // Existing gathering spots, beach access ramps and the strand people walk along.
        let worn = 0.40 * (1 - ease(Math.abs(n - 17 - 1.2 * Math.sin(t * 0.08)), 0.9, 4.0))
        for (const q of clusters) worn = Math.max(worn, 0.87 * (1 - ease(Math.hypot(q.t - t, q.n - n), 1.1, 6.5)))
        for (const r of paths) {
          const path = r.t + (N.calcadao - n) * 0.21 * Math.sin(r.t * 0.37) + 1.1 * Math.sin((N.calcadao - n) * 0.13)
          worn = Math.max(worn, 0.73 * (1 - ease(Math.abs(t - path), 0.65, 3.9)) * ease(n, 15, 23))
        }
        sand.push(t, n, worn)
      }
    }
    const W = ns.length
    for (let i = 0; i < ts.length - 1; i++) {
      for (let j = 0; j < W - 1; j++) {
        const a = base + i * W + j, b = a + W, d = a + 1, e = b + 1
        // wound so the faces look up (+y)
        idx.push(a, d, b, b, d, e)
      }
    }
    // short skirts at both ends, down into the ground
    for (const [ti, side] of [[0, 1], [ts.length - 1, -1]]) {
      const top = base + ti * W
      const b2 = pos.length / 3
      for (let j = 0; j < W; j++) {
        pos.push(pos[(top + j) * 3], pos[(top + j) * 3 + 1] - 1.2, pos[(top + j) * 3 + 2])
        col.push(SAND_WET.r, SAND_WET.g, SAND_WET.b)
        sand.push(ts[ti], ns[j], 0)
      }
      for (let j = 0; j < W - 1; j++) {
        if (side > 0) idx.push(top + j, b2 + j, top + j + 1, top + j + 1, b2 + j, b2 + j + 1)
        else idx.push(top + j, top + j + 1, b2 + j, top + j + 1, b2 + j + 1, b2 + j)
      }
    }
  })
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
  g.setAttribute('aSand', new THREE.Float32BufferAttribute(sand, 3))
  g.setIndex(idx)
  g.computeVertexNormals()
  const mesh = new THREE.Mesh(g, beachMaterial())
  mesh.receiveShadow = true
  mesh.onBeforeRender = (_renderer, _scene, camera) => {
    const at = camera.position
    const back = camera.matrixWorld.elements
    // A low camera sees more sand ahead of it than under its feet.
    beachFootprints.update(at.x - back[8] * 10, at.z - back[10] * 10, SWASH_TIME.value)
  }
  return mesh
}

// ---- road paint ------------------------------------------------------------------------

function buildDecals(plan) {
  const geo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2)
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 })
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aShape;\nvarying float vShape;\nvarying vec2 vDecalUv;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvShape = aShape;\nvDecalUv = uv;')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', /* glsl */ `#include <common>
        varying float vShape;
        varying vec2 vDecalUv;
        float seg(vec2 p, vec2 a, vec2 b) {
          vec2 pa = p - a, ba = b - a;
          return length(pa - ba * clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0));
        }`)
      .replace('#include <clipping_planes_fragment>', /* glsl */ `#include <clipping_planes_fragment>
        if (vShape > 1.5) {
          // a bicycle, 1.5 m by 0.9 m, riding toward +x
          vec2 q = (vDecalUv - 0.5) * vec2(1.5, 0.9);
          float d = min(abs(length(q - vec2(-0.45, -0.12)) - 0.22), abs(length(q - vec2(0.45, -0.12)) - 0.22));
          d = min(d, seg(q, vec2(-0.45, -0.12), vec2(-0.05, -0.12)));
          d = min(d, seg(q, vec2(-0.45, -0.12), vec2(-0.15, 0.2)));
          d = min(d, seg(q, vec2(-0.15, 0.2), vec2(-0.05, -0.12)));
          d = min(d, seg(q, vec2(-0.15, 0.2), vec2(0.33, 0.2)));
          d = min(d, seg(q, vec2(-0.05, -0.12), vec2(0.33, 0.2)));
          d = min(d, seg(q, vec2(0.33, 0.2), vec2(0.45, -0.12)));
          d = min(d, seg(q, vec2(0.33, 0.2), vec2(0.3, 0.34)));
          if (d > 0.035) discard;
        } else if (vShape > 0.5) {
          // an arrow, 3.4 m by 1 m, pointing toward +x
          vec2 q = (vDecalUv - 0.5) * vec2(3.4, 1.0);
          bool shaft = q.x < 0.45 && abs(q.y) < 0.1;
          bool head = q.x >= 0.4 && abs(q.y) < 0.5 * (1.7 - q.x) / 1.3;
          if (!shaft && !head) discard;
        }`)
  }
  mat.customProgramCacheKey = () => 'coast-decal'
  return makeInstanced(geo, mat, plan.decals, { cast: false, attributes: { aShape: [1, (d) => d.shape] } })
}

// ---- props ---------------------------------------------------------------------------------

/**
 * A beach kiosk after Orla Rio's, in its own frame (x along the shore, +z out
 * to sea, y up from the calçadão): a square body with steel counters all
 * round, a glazed band between stainless posts, a deep white roof with a
 * fascia in the kiosk's colour (the tinted parts) and a sign box on top; the
 * stair down to the toilets and kitchen underneath, behind a glass
 * balustrade; and a wooden deck out over the sand with a rail.
 */
function kioskGeo() {
  const K = KIOSK
  const STEEL = 0xc9ccce, PANEL = 0xf2f1ec, GLASS = 0x2f4e58, WOOD = 0x8a5f3c, WOOD_DARK = 0x6e4a2e, ROOF = 0xf6f5f0
  const half = K.body / 2
  const parts = [
    part(box(K.body + 0.5, 0.1, K.body + 0.5), 0x8d8a84, 0, { y: 0.05 }), // granite plinth
    part(box(K.body, 1.0, K.body), PANEL, 0, { y: 0.6 }), // the counters' fronts
    part(box(K.body - 0.1, 1.05, K.body - 0.1), GLASS, 0, { y: 1.62 }), // the glazed band
    part(box(K.body + 0.1, 0.12, K.body + 0.1), PANEL, 0, { y: 2.2 }), // header over the glass
    part(box(K.roof, 0.2, K.roof), ROOF, 0, { y: 2.38 }), // the roof
    part(box(K.roof + 0.04, 0.14, K.roof + 0.04), WHITE, 1, { y: 2.24 }), // its coloured fascia
    part(box(K.signW, K.signH, K.signDepth), PANEL, 0, { y: K.signY }), // the sign box (names go on its faces)
    part(box(K.signW + 0.08, 0.06, K.signDepth + 0.04), WHITE, 1, { y: K.signY - K.signH / 2 - 0.03 }),
  ]
  // counters all round, and stainless posts at the corners and between the panes
  for (const [x, z, w, d] of [[0, half + 0.15, K.body + 0.3, 0.32], [0, -half - 0.15, K.body + 0.3, 0.32], [half + 0.15, 0, 0.32, K.body], [-half - 0.15, 0, 0.32, K.body]]) {
    parts.push(part(box(w, 0.06, d), STEEL, 0, { x, y: 1.13, z }))
  }
  for (const a of [-half, -half / 3, half / 3, half]) {
    for (const [x, z] of [[a, half], [a, -half], [half, a], [-half, a]]) parts.push(part(box(0.07, 1.1, 0.07), STEEL, 0, { x, y: 1.65, z }))
  }
  // the drinks fridge glowing behind the glass, and green coconuts heaped on the front counter
  parts.push(part(box(1.2, 0.8, 0.05), 0xdfe9ec, 0, { x: -0.6, y: 1.6, z: -half + 0.12 }))
  for (let k = 0; k < 8; k++) parts.push(part(new THREE.IcosahedronGeometry(0.12, 0), 0x5a8f3a, 0, { x: 0.5 + (k % 4) * 0.22, y: 1.25 + Math.floor(k / 4) * 0.16, z: half + 0.17 }))
  // the stair down, a dark well behind a glass balustrade
  const sx = K.stairX
  parts.push(part(box(K.stairW, 0.03, K.stairL), 0x15181a, 0, { x: sx, y: 0.015 }))
  for (const [x, z, w, d] of [[sx, K.stairL / 2, K.stairW, 0.03], [sx, -K.stairL / 2, K.stairW, 0.03], [sx - K.stairW / 2, 0, 0.03, K.stairL]]) {
    parts.push(part(box(w, 0.7, d), 0x48646a, 0, { x, y: 0.5, z })) // tinted glass, reading dark like the kiosk's
    parts.push(part(box(w + 0.05, 0.05, d + 0.05), STEEL, 0, { x, y: 0.93, z })) // handrail
    parts.push(part(box(w + 0.04, 0.04, d + 0.04), STEEL, 0, { x, y: 0.12, z })) // bottom rail
  }
  for (const [x, z] of [[sx - K.stairW / 2, K.stairL / 2], [sx + K.stairW / 2, K.stairL / 2], [sx - K.stairW / 2, -K.stairL / 2], [sx + K.stairW / 2, -K.stairL / 2], [sx - K.stairW / 2, 0]]) {
    parts.push(part(box(0.05, 0.95, 0.05), STEEL, 0, { x, y: 0.47, z }))
  }
  parts.push(part(box(0.32, 0.22, 0.02), 0x1d6fb8, 0, { x: sx, y: 0.62, z: -K.stairL / 2 - 0.03 })) // the toilets' blue sign
  // the deck out over the sand, its planks, and a rail along the sea side and ends
  const z0 = K.deckZ0, len = K.deckLen, dh = K.deckHalf
  parts.push(part(box(dh * 2, 1.4, len), WOOD, 0, { y: -0.68, z: z0 + len / 2 }))
  for (let k = 1; k < 12; k++) parts.push(part(box(dh * 2, 0.012, 0.025), WOOD_DARK, 0, { y: 0.026, z: z0 + (k * len) / 12 }))
  for (const [x, z, w, d] of [[0, z0 + len - 0.05, dh * 2, 0.06], [-dh + 0.05, z0 + len / 2, 0.06, len], [dh - 0.05, z0 + len / 2, 0.06, len]]) {
    parts.push(part(box(w, 0.05, d), STEEL, 0, { x, y: 1.0, z }))
  }
  for (let k = 0; k <= 8; k++) parts.push(part(box(0.05, 1.0, 0.05), STEEL, 0, { x: -dh + 0.05 + (k * (dh * 2 - 0.1)) / 8, y: 0.5, z: z0 + len - 0.05 }))
  return mergeGeometries(parts)
}

/** A square parasol for a kiosk's deck: a pole and a shallow four-sided canopy in the kiosk's colour. */
function squareParasolGeo() {
  return mergeGeometries([
    part(cyl(0.03, 2.5, 5), 0xd8d8d8, 0, { y: 1.25 }),
    part(box(2.5, 0.05, 2.5), WHITE, 1, { y: 2.2 }),
    part(new THREE.ConeGeometry(1.77, 0.32, 4, 1).rotateY(Math.PI / 4), WHITE, 1, { y: 2.38 }),
    part(box(2.52, 0.18, 0.02), WHITE, 1, { y: 2.12, z: 1.25 }), // valance
    part(box(2.52, 0.18, 0.02), WHITE, 1, { y: 2.12, z: -1.25 }),
    part(box(0.02, 0.18, 2.52), WHITE, 1, { x: 1.25, y: 2.12 }),
    part(box(0.02, 0.18, 2.52), WHITE, 1, { x: -1.25, y: 2.12 }),
  ])
}

/** A lifeguard tower: stilts, a platform, a cabin with a red band and roof, a ladder at the back. Faces +z. */
function postoGeo() {
  const parts = []
  for (const [x, z] of [[-1.1, -1.1], [1.1, -1.1], [-1.1, 1.1], [1.1, 1.1]]) parts.push(part(box(0.14, 2.6, 0.14), 0xeeeeea, 0, { x, y: 1.3, z }))
  parts.push(
    part(box(2.7, 0.15, 2.7), 0xd8d6d0, 0, { y: 2.68 }),
    part(box(2.2, 2.0, 2.2), 0xf6f4ee, 0, { y: 3.75 }),
    part(box(2.24, 0.35, 2.24), WHITE, 1, { y: 4.45 }),
    part(box(2.24, 0.6, 0.04), 0x24323a, 0, { y: 3.45, z: 1.11 }), // the window to the sea
    part(box(2.9, 0.18, 2.9), WHITE, 1, { y: 4.85 }),
  )
  for (const x of [-0.3, 0.3]) parts.push(part(box(0.06, 2.9, 0.06), 0xb0b0aa, 0, { x, y: 1.4, z: -1.75, rx: -0.35 }))
  for (let k = 0; k < 6; k++) parts.push(part(box(0.6, 0.04, 0.05), 0xb0b0aa, 0, { y: 0.4 + k * 0.42, z: -1.6 + k * 0.15 }))
  return mergeGeometries(parts)
}

/** A beach umbrella: a pole and a canopy in eight panels, alternately coloured and white. */
function umbrellaGeo() {
  const pole = part(cyl(0.025, 2.35, 5), 0xd8d8d8, 0, { y: 1.17 })
  const pos = [], col = [], tint = []
  const R = 1.25, apex = 2.38, rim = 1.98, SEG = 8
  for (let k = 0; k < SEG; k++) {
    const a0 = (k / SEG) * Math.PI * 2, a1 = ((k + 1) / SEG) * Math.PI * 2
    const p0 = [Math.cos(a0) * R, rim, Math.sin(a0) * R], p1 = [Math.cos(a1) * R, rim, Math.sin(a1) * R]
    const tinted = k % 2 === 0 ? 1 : 0
    // top side and underside
    pos.push(0, apex, 0, ...p1, ...p0, 0, apex - 0.02, 0, ...p0, ...p1)
    for (let v = 0; v < 6; v++) {
      col.push(1, 1, 1)
      tint.push(tinted)
    }
  }
  const canopy = new THREE.BufferGeometry()
  canopy.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  canopy.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
  canopy.setAttribute('aTint', new THREE.Float32BufferAttribute(tint, 1))
  canopy.computeVertexNormals()
  pole.deleteAttribute('normal')
  canopy.deleteAttribute('normal')
  const g = mergeGeometries([pole, canopy])
  g.computeVertexNormals()
  return g
}

/** A low folding beach chair facing +z: aluminium frame, fabric seat and back in the instance colour. */
function beachChairGeo() {
  return mergeGeometries([
    part(box(0.5, 0.03, 0.42), WHITE, 1, { y: 0.24 }),
    part(box(0.5, 0.55, 0.03), WHITE, 1, { y: 0.48, z: -0.3, rx: -0.6 }),
    part(box(0.03, 0.03, 0.5), 0xb8bcc0, 0, { x: -0.25, y: 0.22 }),
    part(box(0.03, 0.03, 0.5), 0xb8bcc0, 0, { x: 0.25, y: 0.22 }),
    part(box(0.03, 0.3, 0.03), 0xb8bcc0, 0, { x: -0.25, y: 0.12, z: 0.2, rx: 0.3 }),
    part(box(0.03, 0.3, 0.03), 0xb8bcc0, 0, { x: 0.25, y: 0.12, z: 0.2, rx: 0.3 }),
    part(box(0.03, 0.3, 0.03), 0xb8bcc0, 0, { x: -0.25, y: 0.12, z: -0.2, rx: -0.3 }),
    part(box(0.03, 0.3, 0.03), 0xb8bcc0, 0, { x: 0.25, y: 0.12, z: -0.2, rx: -0.3 }),
  ])
}
const towelGeo = () => mergeGeometries([part(box(0.85, 0.015, 1.75), WHITE, 1, { y: 0.008 }), part(box(0.85, 0.017, 0.12), 0xffffff, 0, { y: 0.009, z: 0.7 })])
const coolerGeo = () => mergeGeometries([part(box(0.5, 0.34, 0.34), 0xf2f2ee, 0, { y: 0.17 }), part(box(0.52, 0.06, 0.36), WHITE, 1, { y: 0.37 })])

/** A beach vendor's tent: four legs, a pyramid roof in the instance colour, a cool box counter and a flag. */
function tentGeo() {
  const parts = []
  for (const [x, z] of [[-1.2, -1.2], [1.2, -1.2], [-1.2, 1.2], [1.2, 1.2]]) parts.push(part(box(0.06, 2.1, 0.06), 0xc8c8c8, 0, { x, y: 1.05, z }))
  parts.push(
    part(new THREE.ConeGeometry(1.85, 0.7, 4, 1).rotateY(Math.PI / 4), WHITE, 1, { y: 2.45 }),
    part(box(1.8, 0.8, 0.6), 0xf2f2ee, 0, { y: 0.4, z: 0.5 }),
    part(cyl(0.025, 1.6, 4), 0xc8c8c8, 0, { x: 1.2, y: 2.9, z: 1.2 }),
    part(box(0.02, 0.4, 0.6), WHITE, 1, { x: 1.2, y: 3.45, z: 1.5 }),
  )
  return mergeGeometries(parts)
}

/** A footvolley net strung along local z, 8 m between posts. */
function netGeo() {
  return mergeGeometries([
    part(cyl(0.05, 2.5, 6), 0xdadada, 0, { y: 1.25, z: -4 }),
    part(cyl(0.05, 2.5, 6), 0xdadada, 0, { y: 1.25, z: 4 }),
    part(box(0.02, 0.85, 8), 0x2a2a2a, 0, { y: 1.95 }),
    part(box(0.03, 0.07, 8), 0xf4f4f0, 0, { y: 2.4 }),
  ])
}

/** A floodlight mast for night games on the sand, its lamps facing +z. */
function mastGeo() {
  const parts = [part(new THREE.CylinderGeometry(0.1, 0.16, 12.5, 6), 0x9aa0a4, 0, { y: 6.25 }), part(box(2.0, 0.12, 0.12), 0x9aa0a4, 0, { y: 12.4 })]
  for (const x of [-0.8, -0.27, 0.27, 0.8]) parts.push(part(box(0.42, 0.32, 0.18), 0xe8e8e0, 0, { x, y: 12.6, z: 0.12, rx: 0.4 }), part(box(0.36, 0.26, 0.02), 0xf2f4ff, GLOW, { x, y: 12.56, z: 0.22, rx: 0.4 }))
  return mergeGeometries(parts)
}

/** A beach shower: a post with an arm and a rose over a small grate. */
function showerGeo() {
  return mergeGeometries([
    part(box(0.9, 0.04, 0.9), 0x8d8a84, 0, { y: 0.02 }),
    part(box(0.12, 2.5, 0.12), 0xc8ccd0, 0, { y: 1.25 }),
    part(box(0.06, 0.06, 0.6), 0xc8ccd0, 0, { y: 2.45, z: 0.3 }),
    part(cyl(0.12, 0.06, 8), 0xc8ccd0, 0, { y: 2.4, z: 0.58 }),
  ])
}

// ---- bike share ---------------------------------------------------------------------

const SHARE_ORANGE = 0xf26a1b, SHARE_DARK = 0x2a2c30, SHARE_STEEL = 0x9aa0a6
/** A box from a to b in the y–z plane (each [z, y]), `w` thick: a tube of a bike frame. */
function tube(a, b, w, hex, x = 0) {
  const dz = b[0] - a[0], dy = b[1] - a[1]
  return part(box(w, w, Math.hypot(dz, dy)), hex, 0, { x, y: (a[1] + b[1]) / 2, z: (a[0] + b[0]) / 2, rx: Math.atan2(-dy, dz) })
}

/** A dock post: a base plate, an orange post with its head leaning toward the bike (local −z), and the clamp. */
function bikeDockGeo() {
  return mergeGeometries([
    part(box(0.36, 0.04, 0.5), SHARE_STEEL, 0, { y: 0.02, z: -0.08 }),
    part(box(0.14, 0.82, 0.16), SHARE_ORANGE, 0, { y: 0.43 }),
    part(box(0.16, 0.2, 0.2), SHARE_ORANGE, 0, { y: 0.9, z: -0.03, rx: -0.35 }),
    part(box(0.1, 0.06, 0.02), 0x58d68d, 0, { y: 0.93, z: -0.14, rx: -0.35 }), // the dock's light
    part(box(0.12, 0.1, 0.22), SHARE_DARK, 0, { y: 0.36, z: -0.15 }), // the clamp the front wheel locks into
  ])
}

/** A rental bike, step-through, orange, its front (local +z) toward the dock. */
function rentBikeGeo() {
  const R = 0.3
  const wheel = (z) => {
    const tyre = new THREE.TorusGeometry(R, 0.028, 4, 12)
    tyre.rotateY(Math.PI / 2)
    tyre.translate(0, R, z)
    const hub = new THREE.CylinderGeometry(0.035, 0.035, 0.1, 6)
    hub.rotateZ(Math.PI / 2)
    hub.translate(0, R, z)
    return [part(tyre, 0x1d1d1f, 0), part(hub, SHARE_STEEL, 0)]
  }
  const rear = [-0.5, R], front = [0.5, R], bb = [0, 0.3], seat = [-0.13, 0.78], head = [0.36, 0.78], headLow = [0.39, 0.62]
  return mergeGeometries([
    ...wheel(rear[0]), ...wheel(front[0]),
    tube(headLow, bb, 0.06, SHARE_ORANGE), // the low step-through tube
    tube(bb, seat, 0.05, SHARE_ORANGE),
    tube(head, headLow, 0.06, SHARE_ORANGE),
    tube(headLow, front, 0.035, SHARE_ORANGE, 0.05), tube(headLow, front, 0.035, SHARE_ORANGE, -0.05), // the fork
    tube(bb, rear, 0.03, SHARE_ORANGE, 0.05), tube(bb, rear, 0.03, SHARE_ORANGE, -0.05), // chain stays
    tube([-0.11, 0.7], rear, 0.03, SHARE_ORANGE, 0.05), tube([-0.11, 0.7], rear, 0.03, SHARE_ORANGE, -0.05), // seat stays
    part(box(0.05, 0.16, 0.34), SHARE_ORANGE, 0, { x: 0.06, y: 0.33, z: -0.18 }), // chain guard
    // deep mudguards over both wheels
    part(box(0.1, 0.03, 0.42), SHARE_ORANGE, 0, { y: 2 * R + 0.05, z: rear[0] - 0.02, rx: 0.12 }),
    part(box(0.1, 0.03, 0.34), SHARE_ORANGE, 0, { y: 2 * R + 0.05, z: front[0] + 0.02, rx: -0.12 }),
    part(box(0.05, 0.22, 0.05), SHARE_STEEL, 0, { y: 0.88, z: -0.14 }), // seat post
    part(box(0.16, 0.06, 0.26), SHARE_DARK, 0, { y: 1.0, z: -0.15 }), // saddle
    part(box(0.04, 0.24, 0.04), SHARE_STEEL, 0, { y: 0.92, z: 0.35 }), // stem
    part(box(0.56, 0.03, 0.03), SHARE_DARK, 0, { y: 1.04, z: 0.3 }), // bars
    part(box(0.07, 0.035, 0.035), 0x111111, 0, { x: 0.25, y: 1.04, z: 0.28 }), part(box(0.07, 0.035, 0.035), 0x111111, 0, { x: -0.25, y: 1.04, z: 0.28 }),
    // the front carrier, an orange tray over the front wheel
    part(box(0.3, 0.025, 0.26), SHARE_ORANGE, 0, { y: 0.84, z: 0.5 }),
    part(box(0.3, 0.1, 0.02), SHARE_ORANGE, 0, { y: 0.89, z: 0.63 }),
    tube([0.5, 0.84], [0.48, R], 0.02, SHARE_STEEL, 0.12), tube([0.5, 0.84], [0.48, R], 0.02, SHARE_STEEL, -0.12),
  ])
}

/** The station's totem: a tall orange pillar with a screen and card reader facing local +z, a little solar panel on top. */
function bikeTotemGeo() {
  return mergeGeometries([
    part(box(0.7, 0.06, 0.5), SHARE_STEEL, 0, { y: 0.03 }),
    part(box(0.5, 2.0, 0.32), SHARE_ORANGE, 0, { y: 1.03 }),
    part(box(0.36, 0.42, 0.02), SHARE_DARK, 0, { y: 1.45, z: 0.17 }), // the screen
    part(box(0.34, 0.38, 0.005), 0x2f5f8a, 0, { y: 1.45, z: 0.182 }),
    part(box(0.16, 0.1, 0.05), SHARE_DARK, 0, { y: 1.12, z: 0.18 }), // card reader
    part(box(0.5, 0.22, 0.33), 0xf4f1ea, 0, { y: 1.85 }), // the white band with the map
    part(box(0.62, 0.03, 0.44), 0x1e2f4a, 0, { y: 2.12, rx: -0.25 }), // solar panel
  ])
}

/** A double-armed lamp post for the central promenade: one arm out over each carriageway (local ±z). */
function lampGeo() {
  const parts = [part(new THREE.CylinderGeometry(0.07, 0.12, 9, 6), 0x4a4f54, 0, { y: 4.5 })]
  for (const s of [-1, 1]) {
    parts.push(part(box(0.06, 0.06, 2.4), 0x4a4f54, 0, { y: 8.9, z: s * 1.15, rx: s * -0.12 }))
    parts.push(part(box(0.3, 0.12, 0.55), 0x5a6066, 0, { y: 8.72, z: s * 2.3 }))
    parts.push(part(box(0.24, 0.03, 0.45), 0xf4efd8, GLOW, { y: 8.65, z: s * 2.3 }))
  }
  return mergeGeometries(parts)
}

/**
 * A seafront street light: a slender tapering pole, its arm curving out over
 * the road (local +z) to a flat lamp head; on the calçadão (`sea`) a second,
 * smaller lamp on a bracket turned back to light the sand.
 */
function orlaLampGeo(sea) {
  const POLE = 0x7c8388, HEAD = 0x5d6368, LENS = 0xf6f1dc
  const parts = [part(new THREE.CylinderGeometry(0.055, 0.11, 8, 8), POLE, 1, { y: 4 }), part(new THREE.CylinderGeometry(0.16, 0.18, 0.5, 8), POLE, 1, { y: 0.25 })]
  // the arm: a few straight pieces bending from upright to level
  let y = 8, z = 0
  for (let k = 0; k < 5; k++) {
    const a = ((k + 0.5) / 5) * (Math.PI / 2) // its angle from vertical
    const len = 0.42
    const dy = Math.cos(a) * len, dz = Math.sin(a) * len
    parts.push(part(new THREE.CylinderGeometry(0.045, 0.05, len + 0.02, 6), POLE, 1, { y: y + dy / 2, z: z + dz / 2, rx: a }))
    y += dy
    z += dz
  }
  parts.push(part(box(0.06, 0.06, 0.5), POLE, 1, { y, z: z + 0.25 }))
  parts.push(part(box(0.32, 0.1, 0.7), HEAD, 0, { y: y - 0.02, z: z + 0.75, rx: -0.06 }))
  parts.push(part(box(0.26, 0.02, 0.58), LENS, GLOW, { y: y - 0.08, z: z + 0.76, rx: -0.06 }))
  if (sea) {
    parts.push(part(box(0.05, 0.05, 0.45), POLE, 1, { y: 6.6, z: -0.22 }))
    parts.push(part(box(0.36, 0.26, 0.14), HEAD, 0, { y: 6.55, z: -0.5, rx: -0.5 }))
    parts.push(part(box(0.3, 0.2, 0.02), LENS, GLOW, { y: 6.5, z: -0.58, rx: -0.5 }))
  }
  return mergeGeometries(parts)
}

/**
 * Signs painted onto a canvas atlas, one row per label, and a material whose
 * instances pick their row with `aSlot`.
 */
function labelMaterial(labels, paint, key) {
  const W = 256, Hh = 64, n = labels.length
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = Hh * n
  const ctx = canvas.getContext('2d')
  labels.forEach((label, k) => paint(ctx, label, 0, k * Hh, W, Hh))
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 4
  const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.7 })
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aSlot;')
      .replace('#include <uv_vertex>', `#include <uv_vertex>\nvMapUv.y = (vMapUv.y + ${n - 1}.0 - aSlot) / ${n}.0;`)
  }
  mat.customProgramCacheKey = () => key
  return mat
}

/** The posts' number boards: white on lifeguard red. */
const postoSignMaterial = () =>
  labelMaterial(Array.from({ length: 12 }, (_, k) => `POSTO ${k + 1}`), (ctx, label, x, y, W, H) => {
    ctx.fillStyle = '#d8341f'
    ctx.fillRect(x, y, W, H)
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(x + 4, y + 4, W - 8, 4)
    ctx.fillRect(x + 4, y + H - 8, W - 8, 4)
    ctx.font = 'bold 40px "Arial Black", Arial, sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(label, x + W / 2, y + H / 2 + 2)
  }, 'posto-sign')

/** The kiosks' roof signs: their names in bold dark letters on a lit white box, the self-lit glow a touch warm. */
function kioskSignMaterial() {
  const mat = labelMaterial(KIOSK_NAMES, (ctx, label, x, y, W, H) => {
    ctx.fillStyle = '#fbfaf4'
    ctx.fillRect(x, y, W, H)
    ctx.fillStyle = '#1d2b33'
    ctx.font = `bold ${label.length > 10 ? 30 : 36}px "Arial Black", Arial, sans-serif`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(label.toUpperCase(), x + W / 2, y + H / 2 + 2)
  }, 'kiosk-sign')
  mat.emissive = new THREE.Color('#fff4dc')
  mat.emissiveIntensity = 0.25
  mat.emissiveMap = mat.map
  return mat
}

// Static depth geometry in small batches lets the shadow camera cull the rest
// of the coastline while the colour meshes retain their existing streaming.
function beachPropShadows(p, umbrellas, tents) {
  const cells = new Map()
  const transform = new THREE.Object3D(), corner = new THREE.Vector3()
  for (const [geometry, items] of [
    [umbrellas, p.umbrellas], [tents, p.tents], [beachChairGeo(), p.beachChairs],
    [towelGeo(), p.towels], [coolerGeo(), p.coolers],
  ]) {
    const position = geometry.getAttribute('position'), index = geometry.index
    const count = index ? index.count : position.count
    for (const item of items) {
      const key = `${Math.floor(item.x / 32)},${Math.floor(item.z / 32)}`
      if (!cells.has(key)) cells.set(key, { positions: [], indices: [] })
      const { positions, indices } = cells.get(key)
      const offset = positions.length / 3
      transform.position.set(item.x, item.y, item.z)
      transform.rotation.set(item.rx || 0, item.ry || 0, item.rz || 0)
      transform.scale.set(item.sx, item.sy, item.sz)
      transform.updateMatrix()
      for (let i = 0; i < position.count; i++) {
        corner.fromBufferAttribute(position, i).applyMatrix4(transform.matrix)
        positions.push(corner.x, corner.y, corner.z)
      }
      for (let i = 0; i < count; i++) indices.push(offset + (index ? index.getX(i) : i))
    }
  }
  const mat = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide })
  return Array.from(cells.values(), ({ positions, indices }) => {
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
    geometry.setIndex(indices)
    const mesh = new THREE.Mesh(geometry, mat)
    mesh.name = 'Beach prop shadows'
    mesh.layers.set(BEACH_SHADOW_LAYER)
    mesh.castShadow = true
    return mesh
  })
}

function buildProps(plan) {
  const p = plan.props
  const mat = propMaterial()
  const umbrellas = umbrellaGeo(), tents = tentGeo()
  const meshes = [
    makeInstanced(kioskGeo(), mat, p.kiosks),
    makeInstanced(postoGeo(), mat, p.postos),
    makeInstanced(new THREE.PlaneGeometry(1, 1), postoSignMaterial(), p.signs, { cast: false, attributes: { aSlot: [1, (s) => s.slot] } }),
    makeInstanced(new THREE.PlaneGeometry(1, 1), kioskSignMaterial(), p.kioskSigns, { cast: false, attributes: { aSlot: [1, (s) => s.slot] } }),
    makeInstanced(umbrellas, mat, p.umbrellas, { cast: false }),
    makeInstanced(squareParasolGeo(), mat, p.parasols),
    makeInstanced(tents, mat, p.tents, { cast: false }),
    makeInstanced(netGeo(), mat, p.nets),
    makeInstanced(mastGeo(), mat, p.masts),
    makeInstanced(lampGeo(), mat, p.lamps),
    makeInstanced(orlaLampGeo(true), mat, p.seaLamps || []),
    makeInstanced(orlaLampGeo(false), mat, p.cityLamps || []),
  ]
  return [...meshes.filter((m) => m.count > 0), ...beachPropShadows(p, umbrellas, tents)]
}

/** Every static mesh of the seafront. */
export function coastMeshes(plan) {
  return [buildBeach(plan), ...buildDeck(plan), buildDecals(plan), ...buildProps(plan)]
}

/**
 * The small things on the sand, by the thousand (chairs, towels, coolers, the
 * kiosks' tables): drawn only near the rider, like the sidewalk props.
 */
export function coastStreamed(plan) {
  const p = plan.props
  const mat = propMaterial()
  return [
    [tableGeo(), mat, p.tables],
    [chairGeo(), mat, p.chairs],
    [beachChairGeo(), mat, p.beachChairs],
    [towelGeo(), mat, p.towels],
    [coolerGeo(), mat, p.coolers],
    [showerGeo(), mat, p.showers],
    [bikeDockGeo(), mat, p.bikeDocks],
    [rentBikeGeo(), mat, p.rentBikes],
    [bikeTotemGeo(), mat, p.bikeTotems],
  ]
}
