// A way on foot round the buildings (the police running to the player): an
// A* search over a 2 m grid, looked at lazily (a cell is walkable unless a
// solid stands more than a step over the ground there, or it's the sea),
// eight ways with no corner cutting, inside a box round both ends, then
// thinned to the turns. `walkable(x, z)` comes from collide.js in the game.

export const NAV = { cell: 2, margin: 30, budget: 4000 }

const DIRS = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.414], [1, -1, 1.414], [-1, 1, 1.414], [-1, -1, 1.414]]

/**
 * From (x0, z0) toward (x1, z1): [{ x, z }, …] waypoints ending at (or as near as it could get to) the goal, or
 * null if there's no way within the box. `walkable(x, z)` → bool.
 */
export function findPath(x0, z0, x1, z1, walkable, { cell = NAV.cell, margin = NAV.margin, budget = NAV.budget } = {}) {
  const minX = Math.min(x0, x1) - margin, minZ = Math.min(z0, z1) - margin
  const w = Math.ceil((Math.abs(x1 - x0) + margin * 2) / cell) + 1
  const h = Math.ceil((Math.abs(z1 - z0) + margin * 2) / cell) + 1
  const ci = (x) => Math.max(0, Math.min(w - 1, Math.round((x - minX) / cell)))
  const cj = (z) => Math.max(0, Math.min(h - 1, Math.round((z - minZ) / cell)))
  const wx = (i) => minX + i * cell, wz = (j) => minZ + j * cell
  const known = new Int8Array(w * h) // 0 unknown, 1 walkable, 2 blocked
  const ok = (i, j) => {
    if (i < 0 || j < 0 || i >= w || j >= h) return false
    const k = j * w + i
    if (!known[k]) known[k] = walkable(wx(i), wz(j)) ? 1 : 2
    return known[k] === 1
  }
  const si = ci(x0), sj = cj(z0), gi = ci(x1), gj = cj(z1)
  const g = new Float32Array(w * h).fill(Infinity)
  const from = new Int32Array(w * h).fill(-1)
  const closed = new Uint8Array(w * h)
  const heap = [] // [f, k]
  const push = (f, k) => {
    heap.push([f, k])
    let i = heap.length - 1
    while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p }
  }
  const pop = () => {
    const top = heap[0], last = heap.pop()
    if (heap.length) {
      heap[0] = last
      let i = 0
      for (;;) {
        const l = 2 * i + 1, r = l + 1
        let m = i
        if (l < heap.length && heap[l][0] < heap[m][0]) m = l
        if (r < heap.length && heap[r][0] < heap[m][0]) m = r
        if (m === i) break
        ;[heap[m], heap[i]] = [heap[i], heap[m]]
        i = m
      }
    }
    return top
  }
  const est = (i, j) => Math.hypot(i - gi, j - gj)
  const start = sj * w + si, goal = gj * w + gi
  g[start] = 0
  push(est(si, sj), start)
  let best = start, bestE = est(si, sj)
  for (let n = 0; n < budget && heap.length; n++) {
    const [, k] = pop()
    if (closed[k]) continue
    closed[k] = 1
    const i = k % w, j = (k - i) / w
    const e = est(i, j)
    if (e < bestE) { bestE = e; best = k }
    if (k === goal) break
    for (const [di, dj, c] of DIRS) {
      const ni = i + di, nj = j + dj
      if (!ok(ni, nj)) continue
      if (di && dj && (!ok(i + di, j) || !ok(i, j + dj))) continue // no squeezing past a corner
      const nk = nj * w + ni
      const ng = g[k] + c
      if (ng < g[nk]) { g[nk] = ng; from[nk] = k; push(ng + est(ni, nj), nk) }
    }
  }
  if (best === start) return null
  const cells = []
  for (let k = best; k !== -1; k = from[k]) cells.push(k)
  cells.reverse()
  // keep only where it turns
  const out = []
  for (let n = 1; n < cells.length; n++) {
    const k = cells[n], i = k % w, j = (k - i) / w
    const last = n === cells.length - 1
    if (!last) {
      const a = cells[n - 1], b = cells[n + 1]
      const ai = a % w, aj = (a - ai) / w, bi = b % w, bj = (b - bi) / w
      if (i - ai === bi - i && j - aj === bj - j) continue
    }
    out.push({ x: wx(i), z: wz(j) })
  }
  if (best === goal) out[out.length - 1] = { x: x1, z: z1 }
  return out
}
