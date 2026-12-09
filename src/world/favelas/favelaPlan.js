// The streets of the favelas that have them (FAVELAS[].streets in terrain.js:
// Vidigal and Cantagalo), as plain data. The rest stay solid blocks of houses.
//
// Like delivery-game's hillside (roads/hillside.ts, spines.ts, terraces.ts), in
// passes, each road kept only if a bike can ride it:
// - Avenida Niemeyer (Vidigal only): from the end of Leblon's seafront avenue
//   round the foot of Dois Irmãos, climbing gently along the hill above the
//   sea, to the square at the bottom of Vidigal.
// - Main roads: from the city (Cantagalo: off the streets round the hill's foot;
//   Vidigal: off Niemeyer) up to the top of the favela in switchbacks, the
//   others joining the first.
// - Terrace lanes: traced along the contours every few metres of height, the
//   shelves the houses are built on, joined at each end to the nearest road by
//   a short climb.
// - Ladeiras: steep climbing streets from one terrace up to the next.
// Each is found by a grade-limited path search over the ground (roadDesign.js),
// rounded into curves, and given heights that hug the hill within its grade.
import { heightAt, sstep, mulberry32, lagoaE, FAVELAS, CITY, cityCols, cityRows } from '../terrain.js'
import { terrainAt } from '../terrainGrid.js'
import { coastGround, coastPoint } from '../coast.js'
import { Field, makeMask, reachable, searchPath, smoothPath, resample, fitProfile, steepest, lengths, traceContours, tightestRadius } from './roadDesign.js'

/** Road kinds: half width (m), steepest grade, paving (0 asphalt, 1 poured concrete, 2 cobbles). */
export const KINDS = {
  avenue: { half: 4.4, grade: 0.075, surface: 0, rank: 3 }, // Avenida Niemeyer
  main: { half: 3.2, grade: 0.14, surface: 0, rank: 2 }, // the favela's main road
  steep: { half: 3, grade: 0.24, surface: 0, rank: 2 }, // a steeper, more direct way up from the city
  ladeira: { half: 2.2, grade: 0.22, surface: 2, rank: 1 }, // climbing streets
  lane: { half: 1.8, grade: 0.2, surface: 1, rank: 0 }, // terrace lanes along the contours
  edge: { half: 3.6, grade: 0.13, surface: 0, rank: 2 }, // the roads round the city's edge (edgeRoads.js)
  bairro: { half: 3, grade: 0.13, surface: 2, rank: 2 }, // Santa Teresa's cobbled streets (landmarks/santaTeresa.js)
}
/** Turning pads at dead ends, and the squares at the top of each main road. */
export const PAD = 5
const CELL = 5 // metres per cell of the path search
// The main roads' search keeps a little under the road's grade, so the
// profile can follow the ground without cutting into it.
const MAIN_SEARCH = 0.13
const cg = {}
export const onCoast = (x, z) => coastGround(x, z, cg) === coastGround(x, z, cg)

export const streetFavelas = () => FAVELAS.filter((f) => f.streets)

/**
 * The ground the roads are laid on: inside a favela with streets, heightAt();
 * outside, the terrain mesh as it is drawn (terrainAt), blended between over the
 * 40 m past the favela's edge, so the favela's own finer ground (favelaGround.js)
 * meets the mesh exactly where it stops.
 */
export function naturalGround(x, z) {
  let w = 0
  for (const f of FAVELAS) {
    if (!f.streets) continue
    w = Math.max(w, 1 - sstep(f.r + 20, f.r + 60, Math.hypot(x - f.x, z - f.z)))
  }
  if (w <= 0) return terrainAt(x, z)
  if (w >= 1) return heightAt(x, z)
  return terrainAt(x, z) * (1 - w) + heightAt(x, z) * w
}

/** Where the city is: built blocks and the streets round them, which favela roads stay off. */
export function cityMask(built, streets) {
  const W = cityCols + 1
  return (x, z, margin = 2) => {
    const fc = (x - CITY.x0) / CITY.cell, fr = (z - CITY.z0) / CITY.cell
    const c = Math.floor(fc), r = Math.floor(fr)
    if (c < -1 || r < -1 || c > cityCols || r > cityRows) return false
    if (c >= 0 && r >= 0 && c < cityCols && r < cityRows && built[r * cityCols + c] > 0) return true
    // a street along one of this cell's edges
    for (const [cc, rr] of [[c, r], [c + 1, r]]) {
      if (rr >= 0 && rr < cityRows && cc >= 0 && cc <= cityCols && streets.vEdges[rr * W + cc]) {
        if (Math.abs(x - (CITY.x0 + cc * CITY.cell)) < streets.ns[cc].half + margin) return true
      }
    }
    for (const [cc, rr] of [[c, r], [c, r + 1]]) {
      if (cc >= 0 && cc < cityCols && rr >= 0 && rr <= cityRows && streets.hEdges[rr * cityCols + cc]) {
        if (Math.abs(z - (CITY.z0 + rr * CITY.cell)) < streets.ew[rr].half + margin) return true
      }
    }
    return false
  }
}

/**
 * Where a favela road can leave a city street: the middle of a stretch of
 * street with no buildings on the favela's side, facing the favela. The road
 * starts at the kerb, heading straight away from the street.
 */
function streetEntries(f, built, streets) {
  const out = []
  const W = cityCols + 1
  const isBuilt = (c, r) => c >= 0 && r >= 0 && c < cityCols && r < cityRows && built[r * cityCols + c] > 0
  const consider = (x, z, nx, nz, half) => {
    const d = Math.hypot(f.x - x, f.z - z)
    if (d > f.r + 160 || d < f.r * 0.6) return
    if ((nx * (f.x - x) + nz * (f.z - z)) / d < 0.6) return
    out.push({ x: x + nx * (half + 0.3), z: z + nz * (half + 0.3), dir: { x: nx, z: nz }, street: { x, z } })
  }
  for (let r = 0; r < cityRows; r++) for (let c = 0; c <= cityCols; c++) {
    if (!streets.vEdges[r * W + c]) continue
    const x = CITY.x0 + c * CITY.cell, z = CITY.z0 + (r + 0.5) * CITY.cell
    if (!isBuilt(c - 1, r)) consider(x, z, -1, 0, streets.ns[c].half)
    if (!isBuilt(c, r)) consider(x, z, 1, 0, streets.ns[c].half)
  }
  for (let r = 0; r <= cityRows; r++) for (let c = 0; c < cityCols; c++) {
    if (!streets.hEdges[r * cityCols + c]) continue
    const x = CITY.x0 + (c + 0.5) * CITY.cell, z = CITY.z0 + r * CITY.cell
    if (!isBuilt(c, r - 1)) consider(x, z, 0, -1, streets.ew[r].half)
    if (!isBuilt(c, r)) consider(x, z, 0, 1, streets.ew[r].half)
  }
  return out
}

// ---- roads -------------------------------------------------------------------------

/** The nearest point of a road's centreline to (x, z): distance and height there. */
export function project(road, x, z) {
  let best = Infinity, y = road.pts[0].y
  for (let k = 0; k < road.pts.length - 1; k++) {
    const a = road.pts[k], b = road.pts[k + 1]
    const sx = b.x - a.x, sz = b.z - a.z
    const t = Math.max(0, Math.min(1, ((x - a.x) * sx + (z - a.z) * sz) / (sx * sx + sz * sz || 1)))
    const d = Math.hypot(x - a.x - sx * t, z - a.z - sz * t)
    if (d < best) { best = d; y = a.y + (b.y - a.y) * t }
  }
  return { d: best, y }
}

export class Network {
  constructor(field) {
    this.field = field
    this.roads = []
    this.pads = []
  }

  /** The point of a road nearest (x, z): index, point and its height. */
  nearest(road, x, z) {
    let best = 0, bd = Infinity
    road.pts.forEach((p, i) => {
      const d = (p.x - x) ** 2 + (p.z - z) ** 2
      if (d < bd) { bd = d; best = i }
    })
    return { road, i: best, p: road.pts[best], d: Math.sqrt(bd) }
  }

  /**
   * Add a road along `path` (lattice or rough points), joined at its start
   * and/or end to the roads given (`from` / `to`: { road, i } or a fixed
   * { y } height). Returns the road, or null if it can't be ridden.
   */
  add(kind, name, path, { from = null, to = null, area, check = true, maxCut = 7, pinEnds = false }) {
    this.failed = null
    const spec = KINDS[kind]
    const field = this.field
    const ground = (x, z) => field.sample(x, z)
    let pts = resample(smoothPath(path, 3), 2)
    if (pts.length < 3) { this.failed = 'short'; return null }
    // a road ends exactly on the road it joins
    if (to?.p) pts[pts.length - 1] = { x: to.p.x, z: to.p.z }
    if (from?.p) pts[0] = { x: from.p.x, z: from.p.z }
    pts = resample(pts, 2)
    // Where it lies on the road it joins it takes that road's surface; its own
    // profile starts at that road's edge, level for a few metres, then climbs.
    const ys = new Array(pts.length)
    let a = 0, b = pts.length - 1
    if (from?.road) while (a < b && project(from.road, pts[a].x, pts[a].z).d < from.road.half + 0.5) { ys[a] = project(from.road, pts[a].x, pts[a].z).y; a++ }
    if (to?.road) while (b > a && project(to.road, pts[b].x, pts[b].z).d < to.road.half + 0.5) { ys[b] = project(to.road, pts[b].x, pts[b].z).y; b-- }
    if (b - a < 3) { this.failed = 'short'; return null }
    const inner = pts.slice(a, b + 1)
    const startY = from?.road ? project(from.road, inner[0].x, inner[0].z).y : from ? from.p?.y ?? from.y : undefined
    const endY = to?.road ? project(to.road, inner.at(-1).x, inner.at(-1).z).y : to ? to.p?.y ?? to.y : undefined
    const level = { start: from?.road ? 2 : from?.level ?? 0, end: to?.road ? 2 : to?.level ?? 0 }
    fitProfile(inner, ground, spec.grade * 0.97, startY, endY, level).forEach((y, k) => { ys[a + k] = y })
    // up from a city kerb the first metres lie on the terrain mesh, not the favela's own ground: never under it
    // (and likewise down to one at the far end)
    if ((from?.p && !from.road) || (to?.p && !to.road)) {
      const cum = lengths(pts), L = cum.at(-1)
      for (let i = 0; i < pts.length; i++) {
        if ((from?.p && !from.road && cum[i] < 30) || (to?.p && !to.road && L - cum[i] < 30)) ys[i] = Math.max(ys[i], ground(pts[i].x, pts[i].z) + 0.03)
      }
      // only ever raised, both ways, so it keeps to its grade
      const g = spec.grade * 0.97
      for (let i = 1; i < pts.length; i++) ys[i] = Math.max(ys[i], ys[i - 1] - g * (cum[i] - cum[i - 1]))
      for (let i = pts.length - 2; i >= 0; i--) ys[i] = Math.max(ys[i], ys[i + 1] - g * (cum[i + 1] - cum[i]))
    }
    // a road that must meet the city's streets at their own height
    if (pinEnds && ((from?.p && !from.road && Math.abs(ys[0] - from.p.y) > 0.25) || (to?.p && !to.road && Math.abs(ys.at(-1) - to.p.y) > 0.25))) { this.failed = 'pin'; return null }
    // wherever its edge lies over the road it leaves or joins, it lies at that road's height (else one shows
    // through the other), and eases back to its own grade either side
    const hosts = [from?.road, to?.road].filter(Boolean)
    if (hosts.length) {
      const fixed = new Uint8Array(pts.length)
      for (let i = 0; i < pts.length; i++) for (const host of hosts) {
        const on = project(host, pts[i].x, pts[i].z)
        if (on.d < spec.half + host.half - 0.1) { ys[i] = on.y; fixed[i] = 1; break }
      }
      const cum = lengths(pts), g = spec.grade * 0.97
      for (let pass = 0; pass < 2; pass++) {
        for (let i = 1; i < pts.length; i++) if (!fixed[i]) ys[i] = Math.min(ys[i - 1] + g * (cum[i] - cum[i - 1]), Math.max(ys[i - 1] - g * (cum[i] - cum[i - 1]), ys[i]))
        for (let i = pts.length - 2; i >= 0; i--) if (!fixed[i]) ys[i] = Math.min(ys[i + 1] + g * (cum[i + 1] - cum[i]), Math.max(ys[i + 1] - g * (cum[i + 1] - cum[i]), ys[i]))
      }
    }
    if (check) {
      if (steepest(pts, ys) > spec.grade * 1.1) { this.failed = 'grade'; return null }
      if (tightestRadius(pts) < 4.5) { this.failed = 'bend'; return null }
      for (let i = a; i <= b; i++) if (Math.abs(ys[i] - ground(pts[i].x, pts[i].z)) > maxCut) { this.failed = 'cut'; return null }
      // and nowhere else over another road (a bridge, or a road through a wall)
      const cum = lengths(pts)
      for (let i = a; i <= b; i++) {
        const at = field.at(pts[i].x, pts[i].z)
        // its edge over another road's: only where it joins that road, at that road's height (else one shows through the other)
        if (at >= 0 && field.near[at] < spec.half - 0.5 && field.id[at] >= 0) {
          const other = this.roads[field.id[at]]
          if (other !== from?.road && other !== to?.road) return null
          if (Math.abs(project(other, pts[i].x, pts[i].z).y - ys[i]) > 0.5) return null
        }
      }
    }
    const road = {
      id: this.roads.length, name, kind, area, half: spec.half, surface: spec.surface, rank: spec.rank,
      pts: pts.map((p, i) => ({ x: p.x, y: ys[i], z: p.z })),
      from: from?.road ? { road: from.road.id, i: from.i } : null,
      to: to?.road ? { road: to.road.id, i: to.i } : null,
    }
    road.cum = lengths(road.pts)
    road.length = road.cum[road.cum.length - 1]
    this.roads.push(road)
    this.field.mark(road.pts, road.half, road.id)
    return road
  }

  /** Where a search that ended near a road meets it. */
  meet(path) {
    const end = path[path.length - 1]
    const id = this.field.idAt(end.x, end.z)
    if (id < 0) return null
    return this.nearest(this.roads[id], end.x, end.z)
  }

  pad(x, y, z, r = PAD) { this.pads.push({ x, y, z, r }) }
}

/** Reach the network from a point: a short climb to the nearest other road. */
function reach(net, field, p, maxGrade, radius, mask) {
  const path = searchPath(field, p, p, {
    maxGrade, maxNodes: 20000, mask, near: { x: p.x, z: p.z, r: radius },
    goal: (c) => field.near[c] < 0.5 && field.id[c] >= 0,
  })
  return path && path.length > 1 ? path : null
}

/**
 * A terrace lane along a contour, joined to the network wherever along it a
 * short climb (a ladeira) reaches another road: one every 110 m or so, not
 * only at its ends, so long terraces round a hillside are reached. Where it
 * can't be ridden it is broken into the pieces that can; a piece that can't be
 * joined at all is taken away again.
 */
function terraceJoined(net, f, field, mask, terrace, name, reachR) {
  const cum = lengths(terrace)
  const saved = { near: field.near.slice(), id: field.id.slice() }
  const road = net.add('lane', name, terrace, { area: f.name })
  if (!road) {
    // halves that can be ridden, if it is long enough to split
    if (cum.at(-1) < 120) return false
    const mid = cum.findIndex((c) => c >= cum.at(-1) / 2)
    const a = terraceJoined(net, f, field, mask, terrace.slice(0, mid - 3), name, reachR)
    const b = terraceJoined(net, f, field, mask, terrace.slice(mid + 3), a ? name + "'" : name, reachR)
    return a || b
  }
  const before = net.roads.length - 1, pads = net.pads.length
  let joins = 0, last = -Infinity
  for (let s = 6; s < road.length - 4; s += 12) {
    if (s - last < 110) continue
    const i = road.cum.findIndex((c) => c >= s)
    const p = road.pts[i]
    const path = searchPath(field, p, p, {
      maxGrade: 0.2, mask, near: { x: p.x, z: p.z, r: reachR }, maxNodes: 60000,
      goal: (c) => field.near[c] < 0.5 && field.id[c] >= 0 && field.id[c] !== road.id && field.id[c] < before + 1,
    })
    if (!path || path.length < 3 || lengths(path).at(-1) > reachR * 1.6) continue
    const to = net.meet(path)
    if (!to || to.road === road) continue
    if (net.add('ladeira', `Subida ${net.roads.length}`, path, { from: { road, i, p }, to, area: f.name })) { joins++; last = s }
  }
  if (!joins) {
    // an island: take it away again
    net.roads.length = before
    net.pads.length = pads
    field.near.set(saved.near)
    field.id.set(saved.id)
    return false
  }
  for (const k of [0, road.pts.length - 1]) {
    const e = road.pts[k]
    if (field.idAt(e.x, e.z) === road.id) net.pad(e.x, e.y, e.z)
  }
  return true
}

/**
 * Becos into whatever is still far from a street: from the buildable point
 * farthest from every road, a lane out to the nearest one and, if it can, on
 * the other way to a second, so it runs through; else a dead end with a
 * turning pad. Again and again until nowhere buildable is more than `gap`
 * metres from a street.
 */
function fillGaps(net, f, field, mask, inside, { gap = 22, max = 80, maxSlope = 0.95 } = {}) {
  const { cols, rows, cell, h } = field
  const ok = new Uint8Array(cols * rows)
  for (let j = 1; j < rows - 1; j++) for (let i = 1; i < cols - 1; i++) {
    const c = j * cols + i
    if (!mask[c] || !inside(field.x(i), field.z(j))) continue
    const slope = Math.hypot(h[c + 1] - h[c - 1], h[c + cols] - h[c - cols]) / (2 * cell)
    if (slope <= maxSlope) ok[c] = 1
  }
  let n = net.roads.filter((r) => r.area === f.name && r.kind === 'lane').length
  const goalOf = (not) => (c) => field.near[c] < 0.5 && field.id[c] >= 0 && field.id[c] !== not
  for (let tries = 0; tries < max; tries++) {
    let best = -1, bd = gap
    for (let c = 0; c < ok.length; c++) if (ok[c] && field.near[c] > bd) { bd = field.near[c]; best = c }
    if (best < 0) break
    const p = { x: field.x(best % cols), z: field.z(Math.floor(best / cols)) }
    // whatever happens, don't start here again
    for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) ok[best + j * cols + i] = 0
    const opt = { maxGrade: 0.19, mask, near: { x: p.x, z: p.z, r: 110 }, maxNodes: 40000, clear: 9, free: 6 }
    const a = searchPath(field, p, p, { ...opt, goal: goalOf(-1) })
    if (!a || a.length < 3) continue
    const ma = net.meet(a)
    if (!ma) continue
    // on the other way, setting off away from the first
    const d0 = { x: p.x - a[Math.min(2, a.length - 1)].x, z: p.z - a[Math.min(2, a.length - 1)].z }
    const dl = Math.hypot(d0.x, d0.z) || 1
    const b = searchPath(field, p, p, { ...opt, startDir: { x: d0.x / dl, z: d0.z / dl }, goal: goalOf(ma.road.id) })
    const mb = b && b.length > 2 ? net.meet(b) : null
    let road = null
    if (mb && mb.road !== ma.road) road = net.add('lane', `Beco ${n + 1}`, [...[...b].reverse(), ...a.slice(1)], { from: mb, to: ma, area: f.name })
    if (!road && lengths(a).at(-1) > 14) {
      road = net.add('lane', `Beco ${n + 1}`, a, { to: ma, area: f.name })
      if (road) net.pad(road.pts[0].x, road.pts[0].y, road.pts[0].z)
    }
    if (road) n++
  }
}

/** Terrace lanes along the contours, then ladeiras up between them. */
function growStreets(net, f, field, mask, { from, to, step, rnd, within = null, reachR = 45, ladeiraEvery = 40, anywhere = false, fillMask = mask }) {
  const inside = (x, z) => {
    const a = field.at(x, z)
    return a >= 0 && mask[a] && (within ? within(x, z) : Math.hypot(x - f.x, z - f.z) < f.r * 0.97)
  }
  const insideMask = makeMask(field, inside)
  let n = net.roads.filter((r) => r.area === f.name && r.kind === 'lane').length // carry on the numbering
  for (let level = from; level <= to; level += step) {
    for (const line of traceContours(field, level)) {
      const pts = resample(line, 3)
      // keep the runs inside the favela and clear of the roads already laid
      let run = []
      const runs = []
      for (const p of pts) {
        if (inside(p.x, p.z) && field.nearAt(p.x, p.z) > 9) run.push(p)
        else { if (run.length) runs.push(run); run = [] }
      }
      if (run.length) runs.push(run)
      for (const r of runs) {
        if (lengths(r).at(-1) < 45) continue
        const terrace = r.filter((_, i) => i % 2 === 0 || i === r.length - 1)
        if (anywhere) { terraceJoined(net, f, field, mask, terrace, `Beco ${n + 1}`, reachR) && n++; continue }
        // join each end to the network by a short climb, if it can
        const a = reach(net, field, terrace[0], 0.18, reachR, mask)
        const b = reach(net, field, terrace[terrace.length - 1], 0.18, reachR, mask)
        if (!a && !b) continue
        if (!(a && b) && lengths(terrace).at(-1) < 90) continue // a short stub only adds a dead end
        const path = [...(a ? [...a].reverse() : []), ...terrace, ...(b || [])]
        const ma = a ? net.meet(a) : null
        const mb = b ? net.meet(b) : null
        if ((a && !ma) || (b && !mb)) continue
        const road = net.add('lane', `Beco ${++n}`, path, { from: ma, to: mb, area: f.name })
        if (!road) continue
        const end = (k) => road.pts[k]
        if (!ma) net.pad(end(0).x, end(0).y, end(0).z)
        if (!mb) net.pad(end(road.pts.length - 1).x, end(road.pts.length - 1).y, end(road.pts.length - 1).z)
      }
    }
  }
  // ladeiras: from points along each road, a steep street up to a higher one
  const starts = []
  let k = net.roads.filter((r) => r.area === f.name && r.kind === 'ladeira').length
  for (const road of [...net.roads]) {
    if (road.area !== f.name || road.kind === 'avenue') continue
    for (let s = 20 + rnd() * 20; s < road.length - 15; s += ladeiraEvery) {
      const i = road.cum.findIndex((c) => c >= s)
      const p = road.pts[i]
      if (!inside(p.x, p.z) || starts.some((q) => Math.hypot(q.x - p.x, q.z - p.z) < ladeiraEvery + 5)) continue
      const path = searchPath(field, p, p, {
        maxGrade: 0.2, clear: 9, free: 8, maxNodes: 25000, mask: insideMask, near: { x: p.x, z: p.z, r: 90 },
        goal: (c) => field.near[c] < 0.5 && field.id[c] >= 0 && field.id[c] !== road.id && field.h[c] > p.y + 7,
      })
      if (!path || lengths(path).at(-1) > 120 || lengths(path).at(-1) < 20) continue
      const to = net.meet(path)
      if (!to) continue
      const lad = net.add('ladeira', `Ladeira ${++k}`, path, { from: { road, i, p }, to, area: f.name })
      if (lad) starts.push(p)
    }
  }
  fillGaps(net, f, field, fillMask, (x, z) => fillMask[field.at(x, z)] && (within ? within(x, z) : Math.hypot(x - f.x, z - f.z) < f.r * 0.97))
}

/** The highest buildable point of a favela, for the square at the top of its main road. */
function summit(f, field, mask, from, maxGrade) {
  const ok = reachable(field, from, maxGrade, mask)
  let best = null
  for (let j = 0; j < field.rows; j++) for (let i = 0; i < field.cols; i++) {
    const x = field.x(i), z = field.z(j), h = field.h[j * field.cols + i]
    if (!ok[j * field.cols + i] || Math.hypot(x - f.x, z - f.z) > f.r * 0.85 || h > f.top) continue
    if (!best || h > best.h) best = { x, z, h }
  }
  return best
}

function planCantagalo(net, f, field, city, entries, rnd) {
  // up from the city (not from the lagoon: the hill drops sheer to it), the first to the top, the rest to the first
  const chosen = pickEntries(entries.filter((e) => lagoaE(e.x, e.z) > 2.2), f, 3)
  const mask = makeMask(field, (x, z) => {
    if (city(x, z)) return false
    const d = Math.hypot(x - f.x, z - f.z)
    if (d < f.r + 10) return field.heightAt(x, z) > 12 || d > f.r - 30
    // out to the streets round the hill's foot, in a strip from each entry toward the favela
    return chosen.some((e) => {
      const along = (x - e.x) * e.dir.x + (z - e.z) * e.dir.z
      const reachIn = Math.hypot(e.x - f.x, e.z - f.z) - f.r + 30
      return along > -3 && along < reachIn && Math.abs((x - e.x) * e.dir.z - (z - e.z) * e.dir.x) < 22
    })
  })
  const top = summit(f, field, mask, chosen[0], 0.12)
  let main = null
  chosen.forEach((e, k) => {
    const opt = { maxGrade: MAIN_SEARCH, startDir: e.dir, mask, clear: main ? 16 : 0, free: 14 }
    const y0 = terrainAt(e.x, e.z)
    // join the first only where it runs at the hill's own height, so the climb the search found can be built
    const level = new Map()
    const atGrade = (c) => {
      if (!level.has(c)) {
        const i = c % field.cols, j = (c - i) / field.cols
        const x = field.x(i), z = field.z(j), y = project(net.roads[field.id[c]], x, z).y
        // and low enough to reach even by the straight line from the entry
        level.set(c, Math.abs(y - field.h[c]) < 1.5 && Math.abs(y - y0) < KINDS.main.grade * 0.8 * Math.hypot(x - e.x, z - e.z))
      }
      return level.get(c)
    }
    const path = main ? searchPath(field, e, e, { ...opt, goal: (c) => field.near[c] < 0.5 && field.id[c] >= 0 && atGrade(c) }) : top && searchPath(field, e, top, opt)
    if (!path) return
    const road = net.add('main', MAIN_NAMES.Cantagalo[k], path, { from: { p: { ...e, y: y0 }, level: 3 }, to: main ? net.meet(path) : null, area: f.name, check: false })
    if (!road) return
    if (!main) {
      main = road
      const last = road.pts.at(-1)
      net.pad(last.x, last.y, last.z, 9) // the square at the top
    }
  })
  growStreets(net, f, field, mask, { from: 24, to: f.top - 6, step: 8, rnd, reachR: 90, ladeiraEvery: 32, anywhere: true })
}

function planVidigal(net, f, field, city, rnd) {
  const land = (x, z) => !city(x, z) && !onCoast(x, z) && naturalGround(x, z) > 2.2
  // Avenida Niemeyer, from the end of the seafront avenue
  const s0 = coastPoint(-1171, 86), s1 = coastPoint(-1160, 86)
  const dir = { x: s0.x - s1.x, z: s0.z - s1.z }
  const dl = Math.hypot(dir.x, dir.z)
  dir.x /= dl; dir.z /= dl
  const start = { x: s0.x + dir.x * 4, z: s0.z + dir.z * 4 }
  const startY = coastGround(s1.x, s1.z, cg) // the avenue's own road level
  const square = { x: -2075, z: 125 }
  const landMask = makeMask(field, land)
  const nPath = searchPath(field, start, square, { maxGrade: 0.065, startDir: dir, mask: landMask, turnCost: 1.2, greed: 1.5 })
  const niemeyer = nPath && net.add('avenue', 'Av. Niemeyer', [{ x: s0.x, z: s0.z }, ...nPath], { from: { p: { x: s0.x, z: s0.z, y: startY === startY ? startY : terrainAt(s0.x, s0.z) }, level: 6 }, area: f.name, check: false })
  if (!niemeyer) return
  const end = niemeyer.pts.at(-1)
  net.pad(end.x, end.y, end.z, 9) // Praça do Vidigal
  const mask = makeMask(field, (x, z) => {
    const a = field.at(x, z)
    return landMask[a] && ((Math.hypot(x - f.x, z - f.z) < f.r + 10 && field.h[a] > 16) || Math.hypot(x - end.x, z - end.z) < 20)
  })
  const top = summit(f, field, mask, end, 0.12)
  // the main road up from the square, and a second from further along Niemeyer joining it
  const upFrom = net.nearest(niemeyer, end.x, end.z)
  const path = searchPath(field, end, top, { maxGrade: MAIN_SEARCH, mask, clear: 0, maxNodes: 800000 })
  const main = path && net.add('main', MAIN_NAMES.Vidigal[0], path, { from: upFrom, area: f.name, check: false })
  if (!main) return
  const last = main.pts.at(-1)
  net.pad(last.x, last.y, last.z, 9)
  const along = niemeyer.cum.findIndex((c) => c > niemeyer.length - 230)
  const p2 = niemeyer.pts[along]
  const mask2 = makeMask(field, (x, z) => mask[field.at(x, z)] || (landMask[field.at(x, z)] && Math.hypot(x - p2.x, z - p2.z) < 25))
  const path2 = searchPath(field, p2, p2, { maxGrade: MAIN_SEARCH, mask: mask2, clear: 16, free: 14, goal: (c) => field.near[c] < 0.5 && field.id[c] === main.id })
  if (path2) net.add('main', MAIN_NAMES.Vidigal[1], path2, { from: { road: niemeyer, i: along, p: p2 }, to: net.meet(path2), area: f.name, check: false })
  // down by Niemeyer too, where the main roads keep off
  const fillMask = makeMask(field, (x, z) => landMask[field.at(x, z)] && Math.hypot(x - f.x, z - f.z) < f.r && naturalGround(x, z) > 5)
  growStreets(net, f, field, mask, { from: 30, to: f.top - 6, step: 8, rnd, reachR: 90, ladeiraEvery: 32, anywhere: true, fillMask })
}

/**
 * Vidigal's side facing Leblon: the Ladeira dos Dois Irmãos, steeper and
 * straighter than Niemeyer, up from Leblon's westernmost street across the
 * hill's east face and over its shoulder by the sea into Vidigal's lanes; then
 * the face's own lanes and ladeiras off it.
 */
function planVidigalLeblon(net, f, vidigal, field, city, entries, rnd) {
  const landMask = makeMask(field, (x, z) => !city(x, z) && !onCoast(x, z) && naturalGround(x, z) > 2.2)
  const land = (x, z) => landMask[field.at(x, z)] === 1
  const near = (x, z, a, pad) => Math.hypot(x - a.x, z - a.z) < a.r + pad
  // the face (its green lower slope too, which the ladeira climbs), the band round the shoulder, Vidigal's own hillside
  const band = (x, z) => near(x, z, f, 10) && field.heightAt(x, z) > f.hMin - 14
  const mask = makeMask(field, (x, z) => land(x, z) && (near(x, z, f, 10) || near(x, z, vidigal, 10) || (x > -1640 && x < -1200 && z > -330 && z < 60)))
  const entry = entries.filter((e) => e.dir.x < -0.5).sort((a, b) => Math.hypot(a.x + 1250, a.z + 190) - Math.hypot(b.x + 1250, b.z + 190))[0]
  if (!entry) return
  const strip = makeMask(field, (x, z) => mask[field.at(x, z)] || (land(x, z) && Math.hypot(x - entry.x, z - entry.z) < 70))
  const y0 = terrainAt(entry.x, entry.z)
  const grade = KINDS.steep.grade
  // it joins a Vidigal street (not Niemeyer) where that runs at the hill's height, high enough to be worth the climb
  const ok = new Map()
  const goal = (c) => {
    if (!(field.near[c] < 0.5 && field.id[c] >= 0)) return false
    if (!ok.has(c)) {
      const road = net.roads[field.id[c]]
      const i = c % field.cols, j = (c - i) / field.cols
      const x = field.x(i), z = field.z(j), y = project(road, x, z).y
      ok.set(c, road.kind !== 'avenue' && road.area === vidigal.name && y > 50 &&
        Math.abs(y - field.h[c]) < 1.5 && Math.abs(y - y0) < grade * 0.8 * Math.hypot(x - entry.x, z - entry.z))
    }
    return ok.get(c)
  }
  // two legs: up the green lower slope to the band, then along the band round the shoulder into Vidigal
  const bandMask = makeMask(field, (x, z) => mask[field.at(x, z)] && (band(x, z) || near(x, z, vidigal, 10)))
  let via = null
  for (let j = 0; j < field.rows; j++) for (let i = 0; i < field.cols; i++) {
    const c = j * field.cols + i, x = field.x(i), z = field.z(j)
    if (!bandMask[c] || !near(x, z, f, -20) || field.h[c] < f.hMin - 6 || field.h[c] > f.hMin + 6) continue
    const d = Math.hypot(x - BAND_ENTRY.x, z - BAND_ENTRY.z)
    if (!via || d < via.d) via = { x, z, d }
  }
  if (!via) return
  const up = searchPath(field, entry, via, { maxGrade: grade * 0.93, startDir: entry.dir, mask: strip, clear: 14, free: 14, maxNodes: 600000, greed: 1.3 })
  if (!up) return
  const last = up.at(-1), prevPt = up.at(-3) || up[0]
  const dl = Math.hypot(last.x - prevPt.x, last.z - prevPt.z) || 1
  const along = searchPath(field, last, last, { maxGrade: grade * 0.93, startDir: { x: (last.x - prevPt.x) / dl, z: (last.z - prevPt.z) / dl }, mask: bandMask, clear: 14, free: 6, goal, maxNodes: 600000, greed: 1.3 })
  if (!along) return
  const path = [...up, ...along.slice(1)]
  const road = net.add('steep', 'Ladeira dos Dois Irmãos', path, { from: { p: { ...entry, y: y0 }, level: 3 }, to: net.meet(path), area: f.name, check: false })
  if (!road) return
  // the band's own terraces, round the shoulder and on into Vidigal's upper streets, so the two are one favela
  const upper = (x, z) => (near(x, z, f, 10) && band(x, z)) || (near(x, z, vidigal, -10) && field.heightAt(x, z) > f.hMin - 14)
  growStreets(net, f, field, makeMask(field, (x, z) => mask[field.at(x, z)] && upper(x, z)), { from: f.hMin + 3, to: f.top, step: 8, rnd, within: upper, reachR: 90, ladeiraEvery: 32, anywhere: true })
}

/** Where the Ladeira dos Dois Irmãos reaches the band of houses on the face, before turning along it. */
const BAND_ENTRY = { x: -1525, z: -115 }

/** How high the streets climb (the rest of the hill is too steep, or bare rock). */
const TOPS = { Vidigal: 125, Cantagalo: 104 }

const MAIN_NAMES = {
  Cantagalo: ['Rua do Mirante', 'Estrada da Pedreira', 'Rua das Pipas'],
  Vidigal: ['Av. do Vidigal', 'Rua da Laje'],
}

/** Up to `n` entries spread round the favela, the lowest in each direction. */
function pickEntries(entries, f, n) {
  const angle = (e) => Math.atan2(e.z - f.z, e.x - f.x)
  const sorted = [...entries].sort((a, b) => terrainAt(a.x, a.z) - terrainAt(b.x, b.z))
  const out = []
  for (const e of sorted) {
    if (out.some((o) => Math.abs(Math.atan2(Math.sin(angle(o) - angle(e)), Math.cos(angle(o) - angle(e)))) < 0.9)) continue
    out.push(e)
    if (out.length === n) break
  }
  // the one facing the east (Copacabana) first: it carries the main road
  return out.sort((a, b) => b.x - a.x)
}

/**
 * The favelas' streets. `built` has one entry per city block (non-zero where
 * buildings stand), `streets` is planStreets()'s plan.
 * Returns { roads, pads, areas }: each road its centreline with heights (`pts`,
 * 2 m apart), cumulative length (`cum`), half width, kind and paving, and the
 * roads its ends join (`from` / `to`: { road, i }).
 */
export function planFavelas(built, streets) {
  const city = cityMask(built, streets)
  const areas = []
  const fields = new Map()
  let net = null
  for (const f of streetFavelas()) {
    const box = f.name === 'Vidigal'
      ? { x0: -2300, x1: -1130, z0: -400, z1: 330 } // both its sides, and Niemeyer
      : { x0: f.x - f.r - 170, x1: f.x + f.r + 170, z0: f.z - f.r - 170, z1: f.z + f.r + 170 }
    // Vidigal's two sides share one field (and its roads)
    const field = fields.get(JSON.stringify(box)) ?? new Field(box, CELL, naturalGround)
    fields.set(JSON.stringify(box), field)
    if (!net) net = new Network(field)
    net.field = field
    for (const road of net.roads) field.mark(road.pts, road.half, road.id)
    const rnd = mulberry32(f.name.length * 7919)
    const area = { ...f, top: f.lobe ? f.hMax - 6 : TOPS[f.name] ?? f.hMax - 20 }
    if (f.lobe === 'leblon') planVidigalLeblon(net, area, areas.find((a) => a.name === f.name), field, city, streetEntries(f, built, streets), rnd)
    else if (f.name === 'Vidigal') planVidigal(net, area, field, city, rnd)
    else planCantagalo(net, area, field, city, streetEntries(f, built, streets), rnd)
    areas.push({ name: f.name, lobe: f.lobe, x: f.x, z: f.z, r: f.r, hMin: f.hMin, hMax: f.hMax, box })
  }
  return { roads: net ? net.roads : [], pads: net ? net.pads : [], areas }
}
