// Coordinates along the shore: t is the x where the shoreline curve coastZ()
// is closest, n the distance from that point straight inland (perpendicular to
// the shore, so a strip of constant n is equally wide wherever the bay curves).
import { coastZ } from './terrain.js'

const H = 0.5
const slope = (t) => (coastZ(t + H) - coastZ(t - H)) / (2 * H)

/** The point n metres inland of the shoreline at t. */
export function coastPoint(t, n, out = {}) {
  const s = slope(t)
  const L = Math.hypot(1, s)
  out.x = t + (n * s) / L
  out.z = coastZ(t) - n / L
  return out
}

/** Unit vectors at t: along the shore (+x-ish) and inland (-z-ish). */
export function coastAxes(t, out = {}) {
  const s = slope(t)
  const L = Math.hypot(1, s)
  out.tx = 1 / L
  out.tz = s / L
  out.nx = s / L
  out.nz = -1 / L
  return out
}

/** Heading (as the rider uses it: 0 faces +z) that runs along the shore toward +x. */
export const headingAlong = (t) => Math.atan2(1, slope(t))

/**
 * (t, n) for a world point: Newton's method on the foot of the perpendicular.
 * Accurate to millimetres within a couple of hundred metres of the shore.
 */
export function toCoast(x, z, out = {}) {
  let t = x
  for (let i = 0; i < 4; i++) {
    const c = coastZ(t)
    const s = slope(t)
    const ds = (slope(t + H) - slope(t - H)) / (2 * H)
    const g = x - t + (z - c) * s // (P - C) · (1, s)
    const dg = -1 - s * s + (z - c) * ds
    const step = g / dg
    t -= Math.max(-50, Math.min(50, step))
    if (Math.abs(step) < 1e-4) break
  }
  const s = slope(t)
  const L = Math.hypot(1, s)
  out.t = t
  out.n = ((x - t) * s - (z - coastZ(t))) / L
  // where the shore bends hard (the Arpoador peninsula) the foot can be
  // ambiguous: only trust an answer that leads back to the point
  const bx = t + (out.n * s) / L, bz = coastZ(t) - out.n / L
  out.ok = Math.abs(bx - x) + Math.abs(bz - z) < 0.5
  return out
}
