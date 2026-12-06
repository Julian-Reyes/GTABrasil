// Where the world's sounds come from, as plain data (tested in Node): how far
// any point is from the open sea and which way it lies (the surf), how green a
// place is (the birds by day, the crickets at night), and the arithmetic of
// the traffic's pass-bys (loudness with distance, the Doppler shift, which
// vehicles get one of the few voices). ambience.js plays it.
import { heightAt, lagoaE } from '../world/terrain.js'

/** The grid: 25 m cells over everywhere the courier can get to. */
export const SOUND_GRID = { x0: -3500, x1: 2700, z0: -2500, z1: 1400, cell: 25 }
/** Open sea under this height (the lagoon, calm, doesn't count). */
const SEA = -0.3
/** Hills above this are forest (birds, insects), where no trees are planted. */
const FOREST = 28

/**
 * Plan the grid from the trees ([{ x, z }]): `sea` (metres to the nearest open water, per cell), `seaX` / `seaZ`
 * (that water's cell centre), `green` (0..1).
 */
export function planSoundscape({ trees = [] } = {}) {
  const { x0, x1, z0, z1, cell } = SOUND_GRID
  const nx = Math.ceil((x1 - x0) / cell), nz = Math.ceil((z1 - z0) / cell)
  const n = nx * nz
  const seaX = new Float32Array(n).fill(NaN), seaZ = new Float32Array(n).fill(NaN), sea = new Float32Array(n).fill(Infinity)
  const height = new Float32Array(n)
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      const k = j * nx + i, x = x0 + (i + 0.5) * cell, z = z0 + (j + 0.5) * cell
      const h = (height[k] = heightAt(x, z))
      if (h < SEA && lagoaE(x, z) > 1.1) { seaX[k] = x; seaZ[k] = z; sea[k] = 0 }
    }
  }
  // nearest open water, by passing each cell's nearest seed on to its neighbours, forward then back
  const pass = (k, i, j, di, dj) => {
    const a = i + di, b = j + dj
    if (a < 0 || b < 0 || a >= nx || b >= nz) return
    const m = b * nx + a
    if (Number.isNaN(seaX[m])) return
    const x = x0 + (i + 0.5) * cell, z = z0 + (j + 0.5) * cell
    const d = Math.hypot(seaX[m] - x, seaZ[m] - z)
    if (d < sea[k]) { sea[k] = d; seaX[k] = seaX[m]; seaZ[k] = seaZ[m] }
  }
  for (let round = 0; round < 2; round++) {
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const k = j * nx + i
      pass(k, i, j, -1, -1); pass(k, i, j, 0, -1); pass(k, i, j, 1, -1); pass(k, i, j, -1, 0)
    }
    for (let j = nz - 1; j >= 0; j--) for (let i = nx - 1; i >= 0; i--) {
      const k = j * nx + i
      pass(k, i, j, 1, 1); pass(k, i, j, 0, 1); pass(k, i, j, -1, 1); pass(k, i, j, 1, 0)
    }
  }
  // green: trees per cell (a dozen is a leafy street), forest on the hills, softened over the neighbours
  const raw = new Float32Array(n)
  for (const t of trees) {
    const i = Math.floor((t.x - x0) / cell), j = Math.floor((t.z - z0) / cell)
    if (i >= 0 && j >= 0 && i < nx && j < nz) raw[j * nx + i] += 1 / 6
  }
  for (let k = 0; k < n; k++) if (height[k] > FOREST) raw[k] = Math.max(raw[k], Math.min(1, (height[k] - FOREST) / 40) * 1.2)
  const green = new Float32Array(n)
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    let sum = 0, w = 0
    for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
      const ii = i + a, jj = j + b
      if (ii < 0 || jj < 0 || ii >= nx || jj >= nz) continue
      const wt = a === 0 && b === 0 ? 2 : 1
      sum += raw[jj * nx + ii] * wt
      w += wt
    }
    green[j * nx + i] = Math.min(1, sum / w)
  }
  return { nx, nz, sea, seaX, seaZ, green }
}

const cellOf = (map, x, z) => {
  const { x0, z0, cell } = SOUND_GRID
  const i = Math.min(map.nx - 1, Math.max(0, Math.floor((x - x0) / cell)))
  const j = Math.min(map.nz - 1, Math.max(0, Math.floor((z - z0) / cell)))
  return j * map.nx + i
}

/** Metres to the open sea from (x, z), and the unit direction toward it, into `out` ({ d, dx, dz }). */
export function seaAt(map, x, z, out = {}) {
  const k = cellOf(map, x, z)
  if (!Number.isFinite(map.sea[k])) { out.d = Infinity; out.dx = 0; out.dz = 1; return out }
  const dx = map.seaX[k] - x, dz = map.seaZ[k] - z
  const d = Math.hypot(dx, dz)
  out.d = Math.max(0, d - SOUND_GRID.cell / 2)
  out.dx = d > 1e-3 ? dx / d : 0
  out.dz = d > 1e-3 ? dz / d : 1
  return out
}

/** How green (0..1) it is round (x, z), smoothly between cells. */
export function greenAt(map, x, z) {
  const { x0, z0, cell } = SOUND_GRID
  const fx = (x - x0) / cell - 0.5, fz = (z - z0) / cell - 0.5
  const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j
  const g = (a, b) => map.green[Math.min(map.nz - 1, Math.max(0, b)) * map.nx + Math.min(map.nx - 1, Math.max(0, a))]
  return (g(i, j) * (1 - u) + g(i + 1, j) * u) * (1 - v) + (g(i, j + 1) * (1 - u) + g(i + 1, j + 1) * u) * v
}

/** How loud the surf is d metres from the water: full on the sand, about half across the avenue, gone inland. */
export function surfLevel(d) {
  if (!Number.isFinite(d) || d > 900) return 0
  return 1 / (1 + (Math.max(0, d - 15) / 70) ** 1.6)
}

/** Sound slowed or hurried by a source coming at the listener at `approach` m/s (exaggerated a little, for games). */
export const SOUND_SPEED = 343
export function doppler(approach) {
  const v = Math.max(-80, Math.min(80, approach * 1.6))
  return SOUND_SPEED / (SOUND_SPEED - v)
}

/** A passing vehicle's loudness: louder going faster, falling away with distance. */
export function passLevel(distance, speed) {
  return (0.35 + 0.65 * Math.min(1, Math.abs(speed) / 12)) / (1 + (distance / 7) ** 2)
}

/**
 * Which vehicles get the `slots` voices: the loudest audible ones, but a vehicle that has a voice keeps it while
 * it's still among the loudest (no swapping mid pass-by). `heard`: [{ id, level }], `held`: ids voiced now.
 * Returns the ids to voice.
 */
export function pickVoices(heard, held, slots, floor = 0.004) {
  const audible = heard.filter((h) => h.level > floor).sort((a, b) => b.level - a.level)
  const top = audible.slice(0, slots)
  const keep = new Set(top.map((h) => h.id))
  // one just outside the top that already has a voice holds it against a newcomer barely louder
  for (const h of audible.slice(slots, slots + 2)) {
    if (!held.has(h.id)) continue
    const weakest = top.filter((t) => !held.has(t.id)).at(-1)
    if (weakest && weakest.level < h.level * 1.5) { keep.delete(weakest.id); keep.add(h.id) }
  }
  return keep
}
