// The planned potholes (potholes.js), shared with the rider's fixed step: a
// spatial hash and the one query it needs, which pothole a wheel is in.
// No imports, so the rider (and its tests) can use it without the city.

const CELL = 8
let cells = new Map()
let list = []
const key = (i, j) => (i + 4096) * 8192 + (j + 4096)

/** [{ x, y, z, r, ... }]: index them for potholeAt(). */
export function setPotholes(potholes) {
  list = potholes
  cells = new Map()
  potholes.forEach((p, n) => {
    const i0 = Math.floor((p.x - p.r) / CELL), i1 = Math.floor((p.x + p.r) / CELL)
    const j0 = Math.floor((p.z - p.r) / CELL), j1 = Math.floor((p.z + p.r) / CELL)
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      const k = key(i, j)
      if (!cells.has(k)) cells.set(k, [])
      cells.get(k).push(n)
    }
  })
}

export const potholes = () => list

/** The index of the pothole a wheel at (x, z) at height y drops into, or -1 (its rim is a little inside its paint). */
export function potholeAt(x, z, y) {
  const near = cells.get(key(Math.floor(x / CELL), Math.floor(z / CELL)))
  if (!near) return -1
  for (const n of near) {
    const p = list[n]
    if ((x - p.x) ** 2 + (z - p.z) ** 2 < (p.r * 0.85) ** 2 && Math.abs(y - p.y) < 0.6) return n
  }
  return -1
}
