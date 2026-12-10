// The roads the traffic drives, as plain data: one edge per lane of every
// stretch of street, from one junction's stop line to the next, and the turns
// through the junctions joining them; plus the seafront avenue's lanes, joined
// to the cross streets where they come down to it. Built from the street plan
// (streets.js) and the seafront plan (coast.js), so the lanes are exactly the
// ones the ground shader paints; and the Aterro do Flamengo's road (terrain.js
// ATERRO, painted by flamengoMeshes.js), three lanes each way between narrow
// ends that join the grid's junctions, stopping at its signalled crossings.
// Tested in Node.
//
// An edge is a polyline the vehicle's centre follows: { key, pts (x, z
// pairs), cum (distance at each point), length, limit (m/s), stop (the signal
// at its end: { group, offset }, or null), lane, lanes, laneW, kind }. Its
// successors (net.next(edge)) are the turns open from that lane: right turns
// from the right-hand lane, left turns from the left-hand one, straight on
// from any; each turn is an edge too, built the first time it is asked for.
//
// Lanes are numbered from the right-hand kerb: lane 0 is the rightmost. Facing
// +z the right is -x (heading 0 faces +z; forward is (sin h, cos h), right is
// (-cos h, sin h)). Brazil drives on the right.
import { CITY, cityCols, cityRows, aterroLine, aterroReach } from '../world/terrain.js'
import { CROSSINGS, CROSSING, crossingOffset } from '../world/landmarks/flamengo.js'
import { PARKING } from '../world/streetGrid.js'
import { CROSSWALK } from '../world/streets.js'
import { junctionOffset } from '../world/streetSigns.js'
import { N, LANE, GUTTER, SPANS, coastPoint, coastAxes, openingOffset } from '../world/coast.js'
import { toCoast } from '../world/coastFrame.js'

/** Speed limits, m/s: side streets, main streets and avenues, the seafront avenue. */
export const SPEED = { street: 8.5, main: 12, seafront: 14, aterro: 16 }
/** Most sideways acceleration a vehicle takes in a turn, m/s², which sets its speed through the junction. */
const LATERAL = 3.2
/** Through a junction with no lights everyone goes carefully. */
const UNSIGNALLED = 6

// arm k of a junction: N, E, S, W; its direction out of the junction
export const ARM = [[0, -1], [1, 0], [0, 1], [-1, 0]]

// ---- polylines ------------------------------------------------------------------------

function makeEdge(key, pts, props) {
  const n = pts.length / 2
  const cum = new Float64Array(n)
  for (let i = 1; i < n; i++) cum[i] = cum[i - 1] + Math.hypot(pts[i * 2] - pts[i * 2 - 2], pts[i * 2 + 1] - pts[i * 2 - 1])
  return { key, pts: Float64Array.from(pts), cum, length: cum[n - 1], stop: null, lane: 0, lanes: 1, laneW: 3, limit: SPEED.street, kind: 'street', ...props }
}

/** The point s metres along an edge into `out`: x, z and the unit tangent (hx, hz). */
export function pointAt(edge, s, out) {
  const { pts, cum } = edge
  const n = cum.length
  if (s <= 0) s = 0
  if (s >= edge.length) s = edge.length
  let lo = 0, hi = n - 1
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1
    if (cum[mid] <= s) lo = mid
    else hi = mid
  }
  const seg = cum[hi] - cum[lo] || 1
  const f = (s - cum[lo]) / seg
  const ax = pts[lo * 2], az = pts[lo * 2 + 1], bx = pts[hi * 2], bz = pts[hi * 2 + 1]
  out.x = ax + (bx - ax) * f
  out.z = az + (bz - az) * f
  const len = Math.hypot(bx - ax, bz - az) || 1
  out.hx = (bx - ax) / len
  out.hz = (bz - az) / len
  return out
}

const tmpA = {}, tmpB = {}
const endOf = (edge) => {
  pointAt(edge, edge.length, tmpA)
  return { x: tmpA.x, z: tmpA.z, hx: tmpA.hx, hz: tmpA.hz }
}
const startOf = (edge) => {
  pointAt(edge, 0, tmpB)
  return { x: tmpB.x, z: tmpB.z, hx: tmpB.hx, hz: tmpB.hz }
}

/** A turn from the end of `from` to the start of `to`: a line if it runs straight on, else a cubic curve. */
function connector(from, to, signalled) {
  const a = endOf(from), b = startOf(to)
  const dot = a.hx * b.hx + a.hz * b.hz
  const pts = []
  let weight = 1
  if (dot > 0.97) {
    pts.push(a.x, a.z, b.x, b.z)
    weight = 1.6
  } else {
    let h0, h1
    if (dot < -0.8) {
      h0 = h1 = 7 // turning round
      weight = 0.15
    } else {
      // handles a little over half the way to where the two lanes would meet: near enough a quarter circle
      const dx = b.x - a.x, dz = b.z - a.z
      h0 = 0.552 * Math.abs(dx * a.hx + dz * a.hz)
      h1 = 0.552 * Math.abs(dx * b.hx + dz * b.hz)
    }
    const c0x = a.x + a.hx * h0, c0z = a.z + a.hz * h0
    const c1x = b.x - b.hx * h1, c1z = b.z - b.hz * h1
    const S = 14
    for (let i = 0; i <= S; i++) {
      const t = i / S, u = 1 - t
      const w0 = u * u * u, w1 = 3 * u * u * t, w2 = 3 * u * t * t, w3 = t * t * t
      pts.push(w0 * a.x + w1 * c0x + w2 * c1x + w3 * b.x, w0 * a.z + w1 * c0z + w2 * c1z + w3 * b.z)
    }
  }
  const edge = makeEdge(`${from.key}>${to.key}`, pts, { kind: 'turn', lane: to.lane, lanes: to.lanes, laneW: to.laneW, weight })
  // the tightest bend sets the speed through it
  let kappa = 0
  for (let i = 1; i < pts.length / 2 - 1; i++) {
    const h1 = Math.atan2(pts[i * 2] - pts[i * 2 - 2], pts[i * 2 + 1] - pts[i * 2 - 1])
    const h2 = Math.atan2(pts[i * 2 + 2] - pts[i * 2], pts[i * 2 + 3] - pts[i * 2 + 1])
    const turn = Math.abs(Math.atan2(Math.sin(h2 - h1), Math.cos(h2 - h1)))
    const len = edge.cum[i + 1] - edge.cum[i - 1]
    if (len > 1e-6) kappa = Math.max(kappa, (2 * turn) / len)
  }
  let limit = Math.min(from.limit, to.limit)
  if (kappa > 1e-4) limit = Math.min(limit, Math.sqrt(LATERAL / kappa))
  if (!signalled) limit = Math.min(limit, UNSIGNALLED)
  edge.limit = Math.max(2.5, limit)
  edge.next = [to]
  return edge
}

// ---- the network ------------------------------------------------------------------------

/**
 * Build the network from planStreets()'s output and, if given, planCoast()'s
 * (the seafront avenue and where the cross streets meet it).
 */
export function buildTrafficNet(streets, coast = null) {
  const { ns, ew, vEdges, hEdges, width: W, height: H } = streets
  const cell = CITY.cell
  const STOP = CROSSWALK.stop
  const v = (c, r) => c >= 0 && c < W && r >= 0 && r < cityRows && vEdges[r * W + c] === 1
  const h = (c, r) => c >= 0 && c < cityCols && r >= 0 && r < H && hEdges[r * cityCols + c] === 1
  const hasArm = (c, r, k) => (k === 0 ? v(c, r - 1) : k === 1 ? h(c, r) : k === 2 ? v(c, r) : h(c - 1, r))
  const streetOf = (c, r, k) => (k % 2 === 0 ? ns[c] : ew[r])
  // one-way streets only run one way
  const allowed = (c, r, k) => k % 2 === 0 || ew[r].dir === ARM[k][0]
  const armCount = (c, r) => (hasArm(c, r, 0) ? 1 : 0) + (hasArm(c, r, 1) ? 1 : 0) + (hasArm(c, r, 2) ? 1 : 0) + (hasArm(c, r, 3) ? 1 : 0)
  const signalled = (c, r) => armCount(c, r) >= 3 && (ns[c].major || ew[r].major)
  const jx = (c) => CITY.x0 + c * cell
  const jz = (r) => CITY.z0 + r * cell
  // how far the box of junction (c, r) reaches along a street running along arm k: the cross street's half width
  const perp = (c, r, k) => (k % 2 === 0 ? ew[r].half : ns[c].half)

  /** A lane's offset from the street's line (x for north–south streets, z for east–west), as the ground shader lays them out. */
  function laneLat(c, r, k, i) {
    const s = streetOf(c, r, k)
    const lo = -s.half + (s.park < 0 ? PARKING : 0)
    const hi = s.half - (s.park > 0 ? PARKING : 0)
    const n = s.lanes
    if (k % 2 === 0) {
      const mid = (lo + hi) / 2
      // heading +z the right is -x: the lanes below the centre line
      return ARM[k][1] > 0 ? lo + ((i + 0.5) * (mid - lo)) / n : hi - ((i + 0.5) * (hi - mid)) / n
    }
    const lw = (hi - lo) / n
    // heading +x the right is +z
    return ARM[k][0] > 0 ? hi - (i + 0.5) * lw : lo + (i + 0.5) * lw
  }
  function laneWidth(c, r, k) {
    const s = streetOf(c, r, k)
    const w = 2 * s.half - (s.park ? PARKING : 0)
    return k % 2 === 0 ? w / 2 / s.lanes : w / s.lanes
  }
  // a point d metres from junction (c, r) along arm k, in lane offset lat
  function gridPoint(c, r, k, d, lat) {
    return k % 2 === 0 ? [jx(c) + lat, jz(r) + ARM[k][1] * d] : [jx(c) + ARM[k][0] * d, jz(r) + lat]
  }
  const limitOf = (s) => (s.major ? SPEED.main : SPEED.street)
  // the junction below where a cross street meets the avenue lies out on the avenue itself: no streets run from it
  const drowned = (c, r) => mouths.get(c)?.r === r - 1
  // the grid square to the axes leaves bits of street on the beach where the shore curves (the junctions planned
  // there are under the seafront, which draws no street): no lane may run seaward of the avenue's city sidewalk
  const SEA_Q = {}
  const onSeafront = (x, z) => {
    if (!coast || x < -1300 || x > 1170) return false
    toCoast(x, z, SEA_Q)
    return SEA_Q.ok && SEA_Q.n > N.sea - 30 && SEA_Q.n < N.sidewalk && SPANS.some((sp) => SEA_Q.t > sp.t0 - 10 && SEA_Q.t < sp.t1 + 10)
  }

  const edges = new Map()
  const mouths = new Map() // north–south line c → where it comes down to the avenue
  const spans = [] // per seafront stretch: its openings and gaps, sorted along the shore

  // ---- the seafront avenue's layout --------------------------------------------------
  const westLanes = [N.sidewalk - GUTTER - LANE / 2, N.sidewalk - GUTTER - 1.5 * LANE] // city side; lane 0 by the kerb
  const eastLanes = [N.oceanRoad + GUTTER + LANE / 2, N.oceanRoad + GUTTER + 1.5 * LANE] // sea side
  if (coast) {
    for (let si = 0; si < SPANS.length; si++) {
      const plan = coast.spans[si]
      const openings = [...plan.openings].sort((a, b) => a.t - b.t)
      const gaps = [...plan.gaps].sort((a, b) => a.t - b.t)
      spans.push({ si, t0: SPANS[si].t0, t1: SPANS[si].t1, openings, gaps })
      openings.forEach((o, j) => {
        const m = coastPoint(o.t, N.end)
        const r = Math.floor((m.z - CITY.z0) / cell)
        if (!v(o.c, r)) return
        mouths.set(o.c, { si, j, r, z: m.z, off: openingOffset(o.t) })
      })
    }
  }
  // ---- the Aterro's road: t along its line from Botafogo, s across (positive on the bay's side, the right going +t) --
  // Two carriageways of three lanes either side of the median where the road is wide (the shader's switch at a half
  // width of 9 m), one lane each way at its narrow ends, each end joining a grid junction as an extra arm.
  const AT = aterroLine(), ATL = AT.length
  const hwAt = (t) => aterroReach(Math.max(0, Math.min(ATL, t))).half
  let tw0 = 0, tw1 = ATL
  while (hwAt(tw0) < 9.4) tw0 += 1
  while (hwAt(tw1) < 9.4) tw1 -= 1
  const NARROW = 14 // metres the narrow lane stops short of the wide ones, to change across
  /** The lane's offset across the road at t: lane 0 by the outer kerb. */
  const aterroLat = (t, d, i, wide) => {
    const hw = hwAt(t)
    if (!wide) return d * hw * 0.5
    return d * (2.4 + (2.5 - i) * ((hw - 2.8) / 3))
  }
  function aterroEdge(key, d, i, wide, t0, t1, props) {
    const pts = [], steps = Math.max(1, Math.ceil(Math.abs(t1 - t0) / 4))
    for (let k = 0; k <= steps; k++) {
      const t = t0 + ((t1 - t0) * k) / steps, p = AT.pts[Math.max(0, Math.min(AT.pts.length - 1, Math.round(t / 2)))]
      const dt = t - p.t, s = aterroLat(t, d, i, wide)
      pts.push(p.x + p.tx * dt - p.tz * s, p.z + p.tz * dt + p.tx * s)
    }
    const hw = hwAt((t0 + t1) / 2)
    return makeEdge(key, pts, { kind: 'aterro', limit: SPEED.aterro, lane: i, lanes: wide ? 3 : 1, laneW: wide ? (hw - 2.8) / 3 : hw, ...props })
  }
  // the stop lines, in each direction's order: before each crossing as it is met
  const crossings = [...CROSSINGS].filter((c) => c > tw0 + 20 && c < tw1 - 20).sort((a, b) => a - b)
  // in pieces of about 100 m (the traffic starts on lanes whose middle is a few hundred metres off), the last before
  // each crossing stopping at it
  const stretches = { 1: [], [-1]: [] }
  const piece = (list, t0, t1, stop) => {
    const n = Math.max(1, Math.round(Math.abs(t1 - t0) / 100))
    for (let k = 0; k < n; k++) list.push({ t0: t0 + ((t1 - t0) * k) / n, t1: t0 + ((t1 - t0) * (k + 1)) / n, stop: k === n - 1 ? stop : null })
  }
  {
    const up = [tw0, ...crossings.map((c) => c - CROSSING.stop), tw1]
    for (let k = 0; k + 1 < up.length; k++) piece(stretches[1], up[k], up[k + 1], k + 1 < up.length - 1 ? crossings[k] : null)
    const down = [tw1, ...crossings.slice().reverse().map((c) => c + CROSSING.stop), tw0]
    for (let k = 0; k + 1 < down.length; k++) piece(stretches[-1], down[k], down[k + 1], k + 1 < down.length - 1 ? crossings[crossings.length - 1 - k] : null)
  }
  // the junction each end meets: the nearest one with streets, within a few metres of the end of the line
  const aterroEnds = [0, ATL].map((t, end) => {
    const p = AT.pts[end ? AT.pts.length - 1 : 0]
    const c = Math.round((p.x - CITY.x0) / cell), r = Math.round((p.z - CITY.z0) / cell)
    if (Math.hypot(jx(c) - p.x, jz(r) - p.z) > 18 || armCount(c, r) === 0) return null
    return { end, c, r }
  })
  const joins = new Map() // junction "c,r" → the Aterro's end there
  for (const e of aterroEnds) if (e) joins.set(`${e.c},${e.r}`, e)

  // westbound: before each cross street (where a right turn leaves), then the stop line past it
  const T = (sp, j) => sp.openings[j].t + sp.openings[j].half + 1
  const S = (sp, j) => sp.openings[j].t - sp.openings[j].half + 1.2
  // eastbound: the stop lines before the zebras at the gaps in the promenade
  const G = (sp, j) => sp.gaps[j].t - sp.gaps[j].half - 5.2

  /** Where eastbound traffic turns left off the avenue, up the easternmost cross street that has a lane up from it. */
  function eastExit(sp, t0) {
    for (let j = sp.openings.length - 1; j >= 0; j--) {
      const o = sp.openings[j]
      const t = o.t - o.half - 1
      if (t < t0 + 3) return null
      const m = mouths.get(o.c)
      if (m && m.si === sp.si && m.j === j && edge(`gm:${o.c}:0`)) return { t, c: o.c }
    }
    return null
  }

  function avenueEdge(key, si, n, t0, t1, props) {
    const pts = []
    const steps = Math.max(1, Math.ceil(Math.abs(t1 - t0) / 4))
    const P = {}
    for (let i = 0; i <= steps; i++) {
      coastPoint(t0 + ((t1 - t0) * i) / steps, n, P)
      pts.push(P.x, P.z)
    }
    return makeEdge(key, pts, { kind: 'avenue', limit: SPEED.seafront, lanes: 2, laneW: LANE, ...props })
  }

  // ---- edges by key ------------------------------------------------------------------
  /** The edge with this key, built and cached on first use; null where there is no such lane. */
  function edge(key) {
    if (edges.has(key)) return edges.get(key)
    const e = buildEdge(key)
    edges.set(key, e)
    return e
  }

  function buildEdge(key) {
    const p = key.split(':')
    const kind = p[0]
    if (kind === 'g') {
      // from junction (c, r) along arm k, lane i, to the next junction's stop line (or the avenue)
      const c = +p[1], r = +p[2], k = +p[3], i = +p[4]
      if (!hasArm(c, r, k) || !allowed(c, r, k) || drowned(c, r)) return null
      const s = streetOf(c, r, k)
      if (i >= s.lanes) return null
      const lat = laneLat(c, r, k, i)
      const d0 = perp(c, r, k) + STOP
      const mouth = k === 2 ? mouths.get(c) : null
      const atMouth = mouth && mouth.r === r
      const c2 = c + ARM[k][0], r2 = r + ARM[k][1]
      if (!atMouth && drowned(c2, r2)) return null
      const d1 = atMouth ? mouth.z - 3.5 - jz(r) : cell - perp(c2, r2, k) - STOP
      if (d1 - d0 < 4) return null
      const a = gridPoint(c, r, k, d0, lat), b = gridPoint(c, r, k, d1, lat)
      if (onSeafront(a[0], a[1]) || onSeafront((a[0] + b[0]) / 2, (a[1] + b[1]) / 2) || (!atMouth && onSeafront(b[0], b[1]))) return null
      const e = makeEdge(key, [...a, ...b], {
        lane: i, lanes: s.lanes, laneW: laneWidth(c, r, k), limit: limitOf(s),
      })
      if (atMouth) {
        e.mouth = c
        e.stop = { group: 1, offset: mouth.off }
      } else {
        e.end = { c: c2, r: r2, from: (k + 2) % 4 }
        if (signalled(c2, r2)) e.stop = { group: k % 2 === 0 ? 0 : 1, offset: junctionOffset(c2, r2) }
      }
      return e
    }
    if (kind === 'gm') {
      // up from the avenue, northbound along line c, to the first junction's stop line
      const c = +p[1], i = +p[2]
      const mouth = mouths.get(c)
      if (!mouth) return null
      const s = ns[c]
      if (i >= s.lanes) return null
      const r = mouth.r
      const lat = laneLat(c, r + 1, 0, i)
      const z0 = mouth.z - 2, z1 = jz(r) + ew[r].half + STOP
      if (z0 - z1 < 4) return null
      const e = makeEdge(key, [jx(c) + lat, z0, jx(c) + lat, z1], { lane: i, lanes: s.lanes, laneW: laneWidth(c, r + 1, 0), limit: limitOf(s) })
      e.end = { c, r, from: 2 }
      if (signalled(c, r)) e.stop = { group: 0, offset: junctionOffset(c, r) }
      return e
    }
    if (kind === 'aw') {
      // westbound along the avenue, arriving at cross street j (or the far end when j < 0); from 'S' its
      // last stop line, or 'M' just past it, where traffic from the cross street merges in
      const si = +p[1], j = +p[2], i = +p[3], from = p[4]
      const sp = spans[si]
      if (!sp || i > 1) return null
      const m = sp.openings.length
      let t0 = j + 1 >= m ? sp.t1 : S(sp, j + 1)
      if (from === 'M') t0 -= 3
      const t1 = j < 0 ? sp.t0 : T(sp, j)
      if (t0 - t1 < 2) return null
      const e = avenueEdge(key, si, westLanes[i], t0, t1, { lane: i })
      e.avenue = { si, j, dir: -1 }
      return e
    }
    if (kind === 'awt') {
      // westbound across the mouth of cross street j to the stop line beyond it
      const si = +p[1], j = +p[2], i = +p[3]
      const sp = spans[si]
      if (!sp || i > 1 || j >= sp.openings.length) return null
      const e = avenueEdge(key, si, westLanes[i], T(sp, j), S(sp, j), { lane: i, weight: 3 })
      e.stop = { group: 0, offset: openingOffset(sp.openings[j].t) }
      e.avenue = { si, j, dir: -1, across: true }
      return e
    }
    if (kind === 'ae') {
      // eastbound, from one gap's stop line to the next (or from / to the ends)
      const si = +p[1], j = +p[2], i = +p[3]
      const sp = spans[si]
      if (!sp || i > 1) return null
      const g = sp.gaps.length
      if (j > g) return null
      const t0 = j === 0 ? sp.t0 : G(sp, j - 1)
      let t1 = j === g ? sp.t1 : G(sp, j)
      // the last stretch leaves the avenue up the last cross street rather than running off its end
      const exit = j === g ? eastExit(sp, t0) : null
      if (exit) t1 = exit.t
      if (t1 - t0 < 2) return null
      const e = avenueEdge(key, si, eastLanes[i], t0, t1, { lane: i })
      if (exit) e.exitC = exit.c
      if (j < g) e.stop = { group: 0, offset: openingOffset(sp.gaps[j].t) }
      e.avenue = { si, j, dir: 1 }
      return e
    }
    if (kind === 'xn') {
      // the Aterro's narrow ends, one lane each way: end 0 at Botafogo, 1 by the airport; in (onto the Aterro) or out
      const d = +p[1], end = +p[2]
      if (!aterroEnds[end]) return null
      const into = (end === 0) === (d > 0)
      const tEnd = end === 0 ? 0 : ATL, tWide = end === 0 ? tw0 - NARROW : tw1 + NARROW
      const e = into ? aterroEdge(key, d, 0, false, tEnd, tWide) : aterroEdge(key, d, 0, false, tWide, tEnd)
      e.aterro = { d, end, into }
      return e
    }
    if (kind === 'xw') {
      // a stretch of the wide road, direction d, lane i: from the last crossing (or the narrow end) to the next stop line
      const d = +p[1], k = +p[2], i = +p[3]
      const st = stretches[d]?.[k]
      if (!st || i > 2) return null
      const e = aterroEdge(key, d, i, true, st.t0, st.t1)
      if (st.stop != null) e.stop = { group: 0, offset: crossingOffset(st.stop) }
      e.aterro = { d, k }
      return e
    }
    return null
  }

  // ---- what comes after an edge --------------------------------------------------------
  const conns = new Map()
  function turn(from, to, signalledHere) {
    const key = `${from.key}>${to.key}`
    if (!conns.has(key)) conns.set(key, connector(from, to, signalledHere))
    return conns.get(key)
  }

  /** The edges a vehicle at the end of `e` can go on to. */
  function next(e) {
    if (e.next) return e.next
    e.next = computeNext(e)
    return e.next
  }

  function junctionExits(e, c, r, a) {
    const fx = ARM[(a + 2) % 4][0], fz = ARM[(a + 2) % 4][1] // heading into the junction
    const i = e.lane, nIn = e.lanes
    const sig = signalled(c, r)
    const options = (strict) => {
      const out = []
      for (let k = 0; k < 4; k++) {
        if (k === a || !hasArm(c, r, k) || !allowed(c, r, k)) continue
        const nOut = streetOf(c, r, k).lanes
        const [ox, oz] = ARM[k]
        const kind = ox === fx && oz === fz ? 'straight' : ox === -fz && oz === fx ? 'right' : 'left'
        let lanes
        if (kind === 'right') lanes = !strict || i === 0 ? [0] : []
        else if (kind === 'left') lanes = !strict || i === nIn - 1 ? [nOut - 1] : []
        else {
          const m = Math.min(i, nOut - 1)
          lanes = strict ? [m - 1, m, m + 1].filter((j) => j >= 0 && j < nOut) : [m]
        }
        for (const j of lanes) {
          const to = edge(`g:${c}:${r}:${k}:${j}`)
          if (to) out.push(turn(e, to, sig))
        }
      }
      return out
    }
    let out = options(true)
    if (!out.length) out = options(false)
    // where the Aterro ends here: onto it, from the lane its side of the road (straight on from any)
    const join = joins.get(`${c},${r}`)
    if (join) {
      const to = edge(`xn:${join.end === 0 ? 1 : -1}:${join.end}`)
      if (to) {
        const kind = turnKind(fx, fz, to.pts[2] - to.pts[0], to.pts[3] - to.pts[1])
        if (!out.length || kind === 'straight' || (kind === 'right' ? i === 0 : i === nIn - 1)) out.push(turn(e, to, sig))
      }
    }
    if (!out.length && hasArm(c, r, a) && allowed(c, r, a)) {
      // a dead end: turn round
      const nOut = streetOf(c, r, a).lanes
      const to = edge(`g:${c}:${r}:${a}:${nOut - 1}`)
      if (to) out.push(turn(e, to, sig))
    }
    return out
  }

  /** Whether heading (dx, dz) from heading (fx, fz) is straight on, a right turn or a left one (right of (fx, fz) is (-fz, fx)). */
  function turnKind(fx, fz, dx, dz) {
    const l = Math.hypot(dx, dz) || 1, f = (dx * fx + dz * fz) / l, rt = (dx * -fz + dz * fx) / l
    return f > 0.7 ? 'straight' : rt > 0 ? 'right' : 'left'
  }
  /** Off the Aterro's end into the junction it meets: every street out of it the traffic may take. */
  function aterroExits(e) {
    const { c, r } = aterroEnds[e.aterro.end]
    const n = e.pts.length
    const fx = e.pts[n - 2] - e.pts[n - 4], fz = e.pts[n - 1] - e.pts[n - 3], fl = Math.hypot(fx, fz) || 1
    const out = []
    for (let k = 0; k < 4; k++) {
      if (!hasArm(c, r, k) || !allowed(c, r, k)) continue
      const nOut = streetOf(c, r, k).lanes, kind = turnKind(fx / fl, fz / fl, ARM[k][0], ARM[k][1])
      const lanes = kind === 'right' ? [0] : kind === 'left' ? [nOut - 1] : [...Array(nOut).keys()]
      for (const j of lanes) {
        const to = edge(`g:${c}:${r}:${k}:${j}`)
        if (to) out.push(turn(e, to, signalled(c, r)))
      }
    }
    return out
  }

  /** The cross street up from the westbound lanes at opening j of span si, if there is one there. */
  function mouthUp(si, j, lane) {
    if (j < 0) return null
    const c = spans[si].openings[j].c
    const mouth = mouths.get(c)
    if (!mouth || mouth.si !== si || mouth.j !== j) return null
    return edge(`gm:${c}:${Math.min(lane, ns[c].lanes - 1)}`)
  }
  /** At the end of the westbound lanes, a U-turn into the eastbound stretch that starts nearest. */
  function uTurn(e) {
    const { si } = e.avenue
    const ex = e.pts[e.pts.length - 2], ez = e.pts[e.pts.length - 1]
    let best = null, bd = 60
    for (let j = 0; ; j++) {
      const to = edge(`ae:${si}:${j}:${e.lane}`)
      if (!to) break
      const d = Math.hypot(to.pts[0] - ex, to.pts[1] - ez)
      if (d < bd) { bd = d; best = to }
    }
    return best ? [turn(e, best, false)] : []
  }
  /** The westernmost opening of a span with a way off the avenue: the westbound lanes end there. */
  const lastExits = new Map()
  function lastExit(si) {
    if (!lastExits.has(si)) {
      let j = 0
      while (j < spans[si].openings.length && !mouthUp(si, j, 0)) j++
      lastExits.set(si, j)
    }
    return lastExits.get(si)
  }

  function computeNext(e) {
    const p = e.key.split(':')
    const kind = p[0]
    if (kind === 'g' || kind === 'gm') {
      if (e.mouth != null) {
        // down at the avenue: turn right, into the westbound lanes, just past their stop line
        const mouth = mouths.get(e.mouth)
        const to = edge(`aw:${mouth.si}:${mouth.j - 1}:${Math.min(e.lane, 1)}:M`)
        return to ? [turn(e, to, true)] : []
      }
      return e.end ? junctionExits(e, e.end.c, e.end.r, e.end.from) : []
    }
    if (kind === 'aw') {
      const { si, j } = e.avenue
      if (j < lastExit(si)) return uTurn(e) // the very end: round into the eastbound lanes
      const out = []
      // from the kerb lane, a right turn up the cross street; at the last one, from both lanes, and nothing goes on
      const last = j === lastExit(si)
      const up = (e.lane === 0 || last) && mouthUp(si, j, e.lane)
      if (up) out.push(turn(e, up, true))
      if (!(last && out.length)) {
        const across = edge(`awt:${si}:${j}:${e.lane}`)
        if (across) out.push(across)
      }
      return out
    }
    if (kind === 'awt') {
      const { si, j } = e.avenue
      const to = edge(`aw:${si}:${j - 1}:${e.lane}:S`)
      return to ? [to] : []
    }
    if (kind === 'xn') {
      if (!e.aterro.into) return aterroExits(e)
      // onto the wide road: into any of its three lanes
      const out = []
      for (let i = 0; i < 3; i++) { const to = edge(`xw:${e.aterro.d}:0:${i}`); if (to) out.push(turn(e, to, true)) }
      return out
    }
    if (kind === 'xw') {
      const { d, k } = e.aterro
      const on = edge(`xw:${d}:${k + 1}:${e.lane}`)
      if (on) return [on]
      // the end of the wide road: the three lanes into the one
      const end = d > 0 ? 1 : 0, to = edge(`xn:${d}:${end}`)
      return to ? [turn(e, to, true)] : []
    }
    if (kind === 'ae') {
      const { si, j } = e.avenue
      if (e.exitC != null) {
        // left, across the westbound lanes, up the cross street
        const up = edge(`gm:${e.exitC}:${ns[e.exitC].lanes - 1}`)
        return up ? [turn(e, up, true)] : []
      }
      const to = edge(`ae:${si}:${j + 1}:${e.lane}`)
      return to ? [to] : []
    }
    return []
  }

  // ---- every lane to start a vehicle on, indexed by where it is ----------------------------
  const lanes = []
  for (let r = 0; r < H; r++) {
    for (let c = 0; c < W; c++) {
      for (let k = 0; k < 4; k++) {
        if (!hasArm(c, r, k) || !allowed(c, r, k)) continue
        for (let i = 0; i < streetOf(c, r, k).lanes; i++) {
          const e = edge(`g:${c}:${r}:${k}:${i}`)
          if (e) lanes.push(e)
        }
      }
    }
  }
  for (const [c] of mouths) for (let i = 0; i < 2; i++) { const e = edge(`gm:${c}:${i}`); if (e) lanes.push(e) }
  for (const sp of spans) {
    for (let i = 0; i < 2; i++) {
      for (let j = -1; j < sp.openings.length; j++) {
        const a = j >= 0 && edge(`aw:${sp.si}:${j}:${i}:S`)
        if (a) lanes.push(a)
        const b = j >= 0 && edge(`awt:${sp.si}:${j}:${i}`)
        if (b) lanes.push(b)
      }
      for (let j = 0; j <= sp.gaps.length; j++) {
        const a = edge(`ae:${sp.si}:${j}:${i}`)
        if (a) lanes.push(a)
      }
    }
  }
  for (const d of [1, -1]) {
    for (let end = 0; end < 2; end++) { const e = edge(`xn:${d}:${end}`); if (e) lanes.push(e) }
    for (let k = 0; k < stretches[d].length; k++) for (let i = 0; i < 3; i++) { const e = edge(`xw:${d}:${k}:${i}`); if (e) lanes.push(e) }
  }
  const BUCKET = 100
  const buckets = new Map()
  for (const e of lanes) {
    const m = pointAt(e, e.length / 2, {})
    e.mid = { x: m.x, z: m.z }
    // busier roads get more of the traffic
    e.share = e.length * (e.kind === 'avenue' || e.kind === 'aterro' ? 4 : e.limit > SPEED.street ? 2 : 1)
    const k = `${Math.floor(m.x / BUCKET)},${Math.floor(m.z / BUCKET)}`
    if (!buckets.has(k)) buckets.set(k, [])
    buckets.get(k).push(e)
  }

  /** Lanes whose middle lies between rMin and rMax metres from (x, z). */
  function lanesNear(x, z, rMin, rMax) {
    const out = []
    const i0 = Math.floor((x - rMax) / BUCKET), i1 = Math.floor((x + rMax) / BUCKET)
    const j0 = Math.floor((z - rMax) / BUCKET), j1 = Math.floor((z + rMax) / BUCKET)
    for (let i = i0; i <= i1; i++) {
      for (let j = j0; j <= j1; j++) {
        const list = buckets.get(`${i},${j}`)
        if (!list) continue
        for (const e of list) {
          const d2 = (e.mid.x - x) ** 2 + (e.mid.z - z) ** 2
          if (d2 >= rMin * rMin && d2 <= rMax * rMax) out.push(e)
        }
      }
    }
    return out
  }

  return { edge, next, lanes, lanesNear, mouths, spans, signalled }
}
