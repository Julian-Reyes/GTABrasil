// The clouds as plain data (tested in Node): fair-weather cumulus over the
// South Zone at golden hour, all with their flat bases at about the same height
// (the condensation level), heaped up into domes of round puffs, bigger and
// lower in the middle, smaller toward the top; and the wisp that hangs round
// Corcovado. Clouds.jsx draws each puff as a soft billboard and lights it
// as part of its cloud. Its own RNG stream, so nothing else moves.
import { mulberry32 } from './terrain.js'

export const CLOUDS = {
  count: 44,
  x0: -3300, x1: 3300, z0: -3300, z1: 1900,
  base: [840, 960], // the flat bases
  wind: 2.5, // m/s, drifting east
  wrap: 7000, // the field they drift round in, centred on the camera (x)
}

/**
 * → { clouds: [{ x, z, base, top, w, d }], puffs: [{ x, y, z, r, cloud, nx, ny, nz, thin }] }: each puff's
 * centre and radius, its cloud, the outward direction from the cloud's heart (lights it as part of the heap),
 * and `thin` (0 dense .. 1 a wisp).
 */
export function planClouds(seed = 1717) {
  const rnd = mulberry32(seed)
  const clouds = [], puffs = []
  const heap = (cx, cz, base, w, d, h, thin, count) => {
    const ci = clouds.length
    clouds.push({ x: cx, z: cz, base, top: base + h, w, d })
    for (let k = 0; k < count; k++) {
      // a point in the dome: anywhere across the base, less high toward the edges
      let u, v
      do { u = rnd() * 2 - 1; v = rnd() * 2 - 1 } while (u * u + v * v > 1)
      const edge = Math.sqrt(u * u + v * v)
      const q = rnd() ** 0.9 * Math.sqrt(1 - edge * edge) // height up the dome, 0..1
      const r = Math.max(22, Math.min(120, (0.13 + 0.13 * rnd()) * Math.min(w, d) * (1 - 0.45 * q) * (1 - 0.3 * edge)))
      // the lowest sit on the base: their bottoms are what the shader cuts flat
      const y = base + Math.max(r * 0.55, q * h)
      const x = cx + u * Math.max(0, w / 2 - r * 0.6), z = cz + v * Math.max(0, d / 2 - r * 0.6)
      const nx = (x - cx) / (w / 2), ny = ((y - base) / h) * 1.2 - 0.25, nz = (z - cz) / (d / 2)
      const n = Math.hypot(nx, ny, nz) || 1
      puffs.push({ x, y, z, r, cloud: ci, nx: nx / n, ny: ny / n, nz: nz / n, thin, seed: rnd() * 10 })
    }
  }
  for (let i = 0; i < CLOUDS.count; i++) {
    const cx = CLOUDS.x0 + rnd() * (CLOUDS.x1 - CLOUDS.x0)
    const cz = CLOUDS.z0 + rnd() * (CLOUDS.z1 - CLOUDS.z0)
    const base = CLOUDS.base[0] + rnd() * (CLOUDS.base[1] - CLOUDS.base[0])
    // mostly small fair-weather heaps, a few big ones towering higher
    const w = 120 + rnd() ** 1.8 * 640
    const d = w * (0.5 + rnd() * 0.4)
    const h = w * (0.3 + rnd() * 0.35) * (w > 450 ? 1.25 : 1)
    const count = Math.max(8, Math.min(110, Math.round((w * d) / 3200) + 6))
    heap(cx, cz, base, w, d, h, 0, count)
  }
  // the cloud that clings to Corcovado's summit, below the Christ's feet: thin, in a ring round the peak
  {
    const ci = clouds.length
    clouds.push({ x: 340, z: -1480, base: 545, top: 600, w: 380, d: 380 })
    for (let k = 0; k < 14; k++) {
      const a = (k / 14) * Math.PI * 1.6 + rnd() * 0.3, rr = 150 + rnd() * 50
      const x = 340 + Math.cos(a) * rr, z = -1480 + Math.sin(a) * rr
      puffs.push({ x, y: 560 + rnd() * 25, z, r: 45 + rnd() * 25, cloud: ci, nx: Math.cos(a), ny: 0.2, nz: Math.sin(a), thin: 0.6, seed: rnd() * 10 })
    }
  }
  return { clouds, puffs }
}

/** How far a cloud centred at x has drifted by `time`, wrapped to stay within half the field of `camX`. */
export function cloudShift(x, time, camX) {
  const W = CLOUDS.wrap
  const moved = x + time * CLOUDS.wind
  const rel = ((((moved - camX + W / 2) % W) + W) % W) - W / 2
  return camX + rel - x
}
