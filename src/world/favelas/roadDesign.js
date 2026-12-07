// Tools for laying roads on a hillside, as plain data (from delivery-game's
// roads/design.ts and roads/terraces.ts, simplified): a grade-limited path
// search over the ground, smoothing, height profiles that hug the hill without
// breaking a grade limit, and contour lines.

/** Centreline points come out about this far apart. */
export const SPACING = 2

/** Cumulative distance along a polyline. */
export function lengths(pts) {
  const cum = [0]
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z))
  return cum
}

/** Evenly spaced points along a polyline, the ends kept. */
export function resample(pts, spacing = SPACING) {
  const cum = lengths(pts)
  const total = cum[cum.length - 1]
  const n = Math.max(1, Math.round(total / spacing))
  const out = []
  let j = 0
  for (let k = 0; k <= n; k++) {
    const s = (total * k) / n
    while (j < pts.length - 2 && cum[j + 1] < s) j++
    const span = cum[j + 1] - cum[j] || 1
    const t = Math.min(1, Math.max(0, (s - cum[j]) / span))
    out.push({ x: pts[j].x + (pts[j + 1].x - pts[j].x) * t, z: pts[j].z + (pts[j + 1].z - pts[j].z) * t })
  }
  return out
}

/** A path relaxed into long curves: resampled every 4 m and averaged with its neighbours, its first `hold` metres (and last `end`) kept. */
export function relax(path, end, hold, passes = 40) {
  const p = resample(path, 4)
  const cum = lengths(p), L = cum.at(-1)
  for (let k = 0; k < passes; k++) {
    for (let i = 1; i < p.length - 1; i++) {
      if (cum[i] <= hold || L - cum[i] <= end) continue
      p[i] = { x: (p[i - 1].x + p[i].x + p[i + 1].x) / 3, z: (p[i - 1].z + p[i].z + p[i + 1].z) / 3 }
    }
  }
  return p
}

/** Chaikin corner cutting, ends held: rounds a lattice path into curves. */
export function smoothPath(pts, passes = 3) {
  let p = pts
  for (let k = 0; k < passes; k++) {
    if (p.length < 3) return p
    const out = [p[0]]
    for (let i = 0; i < p.length - 1; i++) {
      const a = p[i], b = p[i + 1]
      out.push({ x: a.x * 0.75 + b.x * 0.25, z: a.z * 0.75 + b.z * 0.25 }, { x: a.x * 0.25 + b.x * 0.75, z: a.z * 0.25 + b.z * 0.75 })
    }
    out.push(p[p.length - 1])
    p = out
  }
  return p
}

/** The tightest radius along a path (metres), measured over `span` metres either side. */
export function tightestRadius(pts, span = 4) {
  const cum = lengths(pts)
  let min = Infinity
  let a = 0, b = 0
  for (let i = 0; i < pts.length; i++) {
    while (cum[i] - cum[a] > span) a++
    while (b < pts.length - 1 && cum[b] - cum[i] < span) b++
    if (a === i || b === i) continue
    const ux = pts[i].x - pts[a].x, uz = pts[i].z - pts[a].z
    const vx = pts[b].x - pts[i].x, vz = pts[b].z - pts[i].z
    const turn = Math.abs(Math.atan2(ux * vz - uz * vx, ux * vx + uz * vz))
    if (turn > 1e-3) min = Math.min(min, (cum[b] - cum[a]) / turn)
  }
  return min
}

/** Metres over which a fitted profile eases from level up to its full grade. */
const EASE = 6
const EASE_FLOOR = 0.25

/**
 * Heights along a path that follow the ground but never climb or drop faster
 * than `maxGrade`. The ground is averaged first so the road rides over bumps,
 * and the knees are rounded so crests don't throw the bike. Pinned ends are
 * held exactly, level for `level.start` / `level.end` metres (a road joining
 * another runs flat across it before it climbs).
 */
export function fitProfile(pts, ground, maxGrade, startY, endY, level = {}, window = 12) {
  const n = pts.length
  const d = lengths(pts)
  const g = pts.map((p) => ground(p.x, p.z))
  let y = g.map((_, i) => {
    let sum = 0, w = 0
    for (let j = i; j >= 0 && d[i] - d[j] <= window; j--) { sum += g[j]; w++ }
    for (let j = i + 1; j < n && d[j] - d[i] <= window; j++) { sum += g[j]; w++ }
    return sum / w
  })
  const total = d[n - 1]
  const pin = (v) => {
    for (let i = 0; i < n; i++) {
      if (startY !== undefined && d[i] <= (level.start ?? 0)) v[i] = startY
      if (endY !== undefined && total - d[i] <= (level.end ?? 0)) v[i] = endY
    }
  }
  const easeAt = (s) => {
    let e = 1
    if (startY !== undefined) e = Math.min(e, (s - (level.start ?? 0)) / EASE)
    if (endY !== undefined) e = Math.min(e, (total - s - (level.end ?? 0)) / EASE)
    return maxGrade * Math.min(1, Math.max(EASE_FLOOR, e))
  }
  const allowed = d.map((s, i) => (i === 0 ? 0 : easeAt((s + d[i - 1]) / 2)))
  const limit = (values) => {
    const v = values.slice()
    pin(v)
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 1; i < n; i++) {
        const step = (d[i] - d[i - 1]) * allowed[i]
        v[i] = Math.min(v[i - 1] + step, Math.max(v[i - 1] - step, v[i]))
      }
      pin(v)
      for (let i = n - 2; i >= 0; i--) {
        const step = (d[i + 1] - d[i]) * allowed[i + 1]
        v[i] = Math.min(v[i + 1] + step, Math.max(v[i + 1] - step, v[i]))
      }
      pin(v)
    }
    return v
  }
  y = limit(y)
  for (let pass = 0; pass < 6; pass++) {
    y = limit(y.map((v, i) => (i === 0 || i === n - 1 ? v : (y[i - 1] + v * 2 + y[i + 1]) / 4)))
  }
  return y
}

/** The steepest step of a profile. */
export function steepest(pts, ys) {
  let max = 0
  for (let i = 1; i < pts.length; i++) {
    const run = Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z)
    if (run > 1e-6) max = Math.max(max, Math.abs(ys[i] - ys[i - 1]) / run)
  }
  return max
}

// ---- the path search ----------------------------------------------------------

// Sixteen lattice directions (the eight neighbours plus the knight's moves), in order round the compass.
const DIRS = [[1, 0], [2, 1], [1, 1], [1, 2], [0, 1], [-1, 2], [-1, 1], [-2, 1], [-1, 0], [-2, -1], [-1, -1], [-1, -2], [0, -1], [1, -2], [1, -1], [2, -1]]

/** A binary heap of [cost, state]. */
class Heap {
  constructor() { this.k = []; this.v = [] }
  get size() { return this.k.length }
  push(key, val) {
    const k = this.k, v = this.v
    let i = k.length
    k.push(key); v.push(val)
    while (i > 0) {
      const p = (i - 1) >> 1
      if (k[p] <= key) break
      k[i] = k[p]; v[i] = v[p]; i = p
    }
    k[i] = key; v[i] = val
  }
  pop() {
    const k = this.k, v = this.v
    const top = v[0]
    const lk = k.pop(), lv = v.pop()
    if (k.length) {
      let i = 0
      const n = k.length
      for (;;) {
        let c = 2 * i + 1
        if (c >= n) break
        if (c + 1 < n && k[c + 1] < k[c]) c++
        if (k[c] >= lk) break
        k[i] = k[c]; v[i] = v[c]; i = c
      }
      k[i] = lk; v[i] = lv
    }
    return top
  }
}

/**
 * A field over a box at `cell` metres: the ground's height, and how far each
 * point is from the roads laid so far (updated with `mark`).
 */
export class Field {
  constructor(box, cell, ground) {
    this.box = box
    this.cell = cell
    this.cols = Math.ceil((box.x1 - box.x0) / cell) + 1
    this.rows = Math.ceil((box.z1 - box.z0) / cell) + 1
    this.h = new Float32Array(this.cols * this.rows)
    this.near = new Float32Array(this.cols * this.rows).fill(1e9)
    this.id = new Int32Array(this.cols * this.rows).fill(-1) // the nearest road
    for (let j = 0; j < this.rows; j++) for (let i = 0; i < this.cols; i++) this.h[j * this.cols + i] = ground(box.x0 + i * cell, box.z0 + j * cell)
  }
  x(i) { return this.box.x0 + i * this.cell }
  z(j) { return this.box.z0 + j * this.cell }
  /** Record a road: every cell's distance to it, to its edge (minus `half`). */
  mark(pts, half, id = -1, reach = 40) {
    const c = this.cell
    for (let k = 0; k < pts.length; k++) {
      const p = pts[k]
      const i0 = Math.max(0, Math.floor((p.x - reach - this.box.x0) / c)), i1 = Math.min(this.cols - 1, Math.ceil((p.x + reach - this.box.x0) / c))
      const j0 = Math.max(0, Math.floor((p.z - reach - this.box.z0) / c)), j1 = Math.min(this.rows - 1, Math.ceil((p.z + reach - this.box.z0) / c))
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const d = Math.hypot(this.x(i) - p.x, this.z(j) - p.z) - half
        const at = j * this.cols + i
        if (d < this.near[at]) { this.near[at] = d; this.id[at] = id }
      }
    }
  }
  at(x, z) {
    const i = Math.round((x - this.box.x0) / this.cell), j = Math.round((z - this.box.z0) / this.cell)
    return i < 0 || j < 0 || i >= this.cols || j >= this.rows ? -1 : j * this.cols + i
  }
  nearAt(x, z) {
    const a = this.at(x, z)
    return a < 0 ? 1e9 : this.near[a]
  }
  idAt(x, z) {
    const a = this.at(x, z)
    return a < 0 ? -1 : this.id[a]
  }
  heightAt(x, z) {
    const a = this.at(x, z)
    return a < 0 ? NaN : this.h[a]
  }
  /** The ground between the samples, bilinear. */
  sample(x, z) {
    const fx = Math.min(this.cols - 1.001, Math.max(0, (x - this.box.x0) / this.cell))
    const fz = Math.min(this.rows - 1.001, Math.max(0, (z - this.box.z0) / this.cell))
    const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j
    const h = this.h, c = this.cols, a = j * c + i
    return (h[a] * (1 - u) + h[a + 1] * u) * (1 - v) + (h[a + c] * (1 - u) + h[a + c + 1] * u) * v
  }
}

/**
 * The cheapest path over the field from `from` to `to` (or to any cell where
 * `goal(x, z)` is true) whose every step stays within `maxGrade` of the ground,
 * turning at most 45° a step so it can be rounded into curves a bike can ride.
 * Steps nearer than `clear` metres to an existing road cost dearly (a road
 * needs a row of houses either side), except within `free` metres of either
 * end. `mask` (makeMask) keeps it inside the area, `near` ({ x, z, r }) within
 * r metres of a point; `goal(cell)` ends it at the first cell it accepts
 * instead of at `to`. Returns lattice points, or null.
 */
export function searchPath(field, from, to, opt) {
  const { maxGrade, clear = 0, free = 10, mask = null, near: limit = null, goal = null, maxNodes = 200000, turnCost = 0.6, startDir = null, endDir = null, dirSlack = 0.5, greed = 1.15, maxTurn = 2, turnGrade = 3 } = opt
  const { cols, rows, cell, h } = field
  const N = cols * rows
  const idx = (x, z) => [Math.round((x - field.box.x0) / cell), Math.round((z - field.box.z0) / cell)]
  const [si, sj] = idx(from.x, from.z)
  const [ti, tj] = idx(to.x, to.z)
  if (si < 0 || sj < 0 || si >= cols || sj >= rows) return null
  if (!field.best) {
    field.best = new Float32Array(N * 16).fill(Infinity)
    field.prev = new Int32Array(N * 16).fill(-1)
  }
  const best = field.best, prev = field.prev
  const touched = []
  const heap = new Heap()
  const hx = (i, j) => Math.hypot(i - ti, j - tj) * cell
  // a local search stays within `limit.r` cells of `limit` (a point)
  const li = limit ? (limit.x - field.box.x0) / cell : 0, lj = limit ? (limit.z - field.box.z0) / cell : 0
  const lr2 = limit ? (limit.r / cell) ** 2 : 0
  // arriving heading within `dirSlack` of endDir, if given (and leaving within it of startDir)
  const arrive = new Uint8Array(16).fill(1)
  if (endDir) for (let k = 0; k < 16; k++) {
    const a = Math.atan2(DIRS[k][1], DIRS[k][0]), b = Math.atan2(endDir.z, endDir.x)
    arrive[k] = Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b))) < dirSlack ? 1 : 0
  }
  for (let k = 0; k < 16; k++) {
    if (startDir) {
      const a = Math.atan2(DIRS[k][1], DIRS[k][0]), b = Math.atan2(startDir.z, startDir.x)
      if (Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b))) > dirSlack) continue
    }
    const s = (sj * cols + si) * 16 + k
    best[s] = 0
    touched.push(s)
    heap.push(goal ? 0 : hx(si, sj) * greed, s)
  }
  let found = -1, popped = 0
  while (heap.size && popped++ < maxNodes) {
    const s = heap.pop()
    const k = s % 16, c = (s - k) / 16
    const i = c % cols, j = (c - i) / cols
    const g = best[s]
    if (i !== si || j !== sj) {
      if (goal ? goal(c) : arrive[k] && Math.abs(i - ti) <= 1 && Math.abs(j - tj) <= 1) { found = s; break }
    }
    const fromStart = Math.hypot(i - si, j - sj) * cell
    for (let dk = -maxTurn; dk <= maxTurn; dk++) {
      const k2 = (k + dk + 16) % 16
      const di = DIRS[k2][0], dj = DIRS[k2][1]
      const i2 = i + di, j2 = j + dj
      if (i2 < 0 || j2 < 0 || i2 >= cols || j2 >= rows) continue
      const c2 = j2 * cols + i2
      if (mask && !mask[c2]) continue
      if (limit && (i2 - li) ** 2 + (j2 - lj) ** 2 > lr2) continue
      const len = Math.hypot(di, dj) * cell
      const grade = Math.abs(h[c2] - h[c]) / len
      // a turn may cross the slope steeper than the grade (a hairpin swings
      // through the fall line); the profile evens it out with a little cut and fill
      if (grade > maxGrade * (dk === 0 ? 1 : turnGrade)) continue
      // the knight's moves pass between cells: check the ground under their middle too
      if (Math.abs(di) + Math.abs(dj) === 3) {
        const mi = i + Math.sign(di) * (Math.abs(di) > 1 ? 1 : 0), mj = j + Math.sign(dj) * (Math.abs(dj) > 1 ? 1 : 0)
        const hm = h[mj * cols + mi]
        if (Math.abs(hm - (h[c] + h[c2]) / 2) / (len / 2) > maxGrade * turnGrade) continue
      }
      let cost = len * (1 + 0.6 * Math.min(1, grade / maxGrade) ** 2) + Math.abs(dk) * turnCost * cell
      if (grade > maxGrade) cost += len * 25 * (grade / maxGrade - 1)
      if (clear > 0) {
        const near = field.near[c2]
        const toEnd = Math.min(fromStart + len, goal ? Infinity : hx(i2, j2))
        if (near < clear && toEnd > free) cost += len * 6 * (1 - Math.max(0, near) / clear) + (near < 0 ? len * 30 : 0)
      }
      const s2 = c2 * 16 + k2
      const g2 = g + cost
      if (g2 < best[s2]) {
        if (best[s2] === Infinity) touched.push(s2)
        best[s2] = g2
        prev[s2] = s
        heap.push(g2 + (goal ? 0 : hx(i2, j2) * greed), s2)
      }
    }
  }
  let out = null
  if (found >= 0) {
    out = []
    for (let s = found; s >= 0; s = prev[s]) {
      const c = (s - (s % 16)) / 16
      const i = c % cols, j = (c - i) / cols
      out.push({ x: field.x(i), z: field.z(j) })
    }
    out.reverse()
    out[0] = { x: from.x, z: from.z }
    if (!goal) out[out.length - 1] = { x: to.x, z: to.z }
  }
  for (const t of touched) { best[t] = Infinity; prev[t] = -1 }
  return out
}

/** A mask over the field: 1 where `allowed(x, z)`. */
export function makeMask(field, allowed) {
  const m = new Uint8Array(field.cols * field.rows)
  for (let j = 0; j < field.rows; j++) for (let i = 0; i < field.cols; i++) m[j * field.cols + i] = allowed(field.x(i), field.z(j)) ? 1 : 0
  return m
}

/**
 * Every cell reachable from `from` without a step steeper than `maxGrade`
 * (ignoring how tightly it turns): 1 for reachable cells.
 */
export function reachable(field, from, maxGrade, mask = null) {
  const { cols, rows, cell, h } = field
  const out = new Uint8Array(cols * rows)
  const i0 = Math.round((from.x - field.box.x0) / cell), j0 = Math.round((from.z - field.box.z0) / cell)
  if (i0 < 0 || j0 < 0 || i0 >= cols || j0 >= rows) return out
  const queue = [j0 * cols + i0]
  out[queue[0]] = 1
  while (queue.length) {
    const c = queue.pop()
    const i = c % cols, j = (c - i) / cols
    for (let k = 0; k < 16; k += 1) {
      const [di, dj] = DIRS[k]
      const i2 = i + di, j2 = j + dj
      if (i2 < 0 || j2 < 0 || i2 >= cols || j2 >= rows) continue
      const c2 = j2 * cols + i2
      if (out[c2] || (mask && !mask[c2])) continue
      if (Math.abs(h[c2] - h[c]) / (Math.hypot(di, dj) * cell) > maxGrade) continue
      out[c2] = 1
      queue.push(c2)
    }
  }
  return out
}

// ---- contours -------------------------------------------------------------------

/** Contour lines of a field at `level`, as polylines (marching squares). */
export function traceContours(field, level) {
  const { cols, rows, h } = field
  const v = (i, j) => h[j * cols + i]
  const links = new Map()
  const pos = new Map()
  const crossing = (ai, aj, bi, bj) => {
    const va = v(ai, aj), vb = v(bi, bj)
    const t = (level - va) / (vb - va)
    const key = ai === bi ? (Math.min(aj, bj) * cols + ai) * 2 : (aj * cols + Math.min(ai, bi)) * 2 + 1
    pos.set(key, { x: field.x(ai + (bi - ai) * t), z: field.z(aj + (bj - aj) * t) })
    return key
  }
  const link = (a, b) => {
    if (!links.has(a)) links.set(a, [])
    if (!links.has(b)) links.set(b, [])
    links.get(a).push(b)
    links.get(b).push(a)
  }
  for (let j = 0; j < rows - 1; j++) {
    for (let i = 0; i < cols - 1; i++) {
      const corners = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]]
      const edges = []
      for (let k = 0; k < 4; k++) {
        const [ai, aj] = corners[k], [bi, bj] = corners[(k + 1) % 4]
        if ((v(ai, aj) >= level) !== (v(bi, bj) >= level)) edges.push(crossing(ai, aj, bi, bj))
      }
      for (let k = 0; k + 1 < edges.length; k += 2) link(edges[k], edges[k + 1])
    }
  }
  const seen = new Set()
  const lines = []
  const walk = (start) => {
    const line = []
    let cur = start, before = null
    while (cur && !seen.has(cur)) {
      seen.add(cur)
      line.push(pos.get(cur))
      const next = links.get(cur).find((k) => k !== before && !seen.has(k))
      before = cur
      cur = next
    }
    if (line.length > 1) lines.push(line)
  }
  for (const [key, n] of links) if (n.length === 1 && !seen.has(key)) walk(key)
  for (const key of links.keys()) if (!seen.has(key)) walk(key)
  return lines
}
