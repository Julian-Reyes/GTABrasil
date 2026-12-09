import { rayHit, currentMovers } from '../world/collide.js'

// A bullet's flight, instant (hitscan): the first thing along a ray among
// the world's solids and ground (collide.js rayHit), the cars near the player
// (the traffic's mover boxes) and the people (whatever registered a target
// provider: People.jsx, for the walkers and the people sitting about).
//
// A provider is { hit(ox, oy, oz, dx, dy, dz, max, out) → boolean }, filling
// out.t (distance), out.ref (what was hit, handed back to the provider's
// damage()), out.head (a headshot), and { damage(ref, amount, info) },
// { alarm(x, z, radius, fromX, fromZ) } to scare the people within radius.

const providers = new Set()
export function addTargets(provider) {
  providers.add(provider)
  return () => providers.delete(provider)
}

/** Scare the people within `radius` of (x, z), away from (fromX, fromZ): a shot heard, a body falling. */
export function alarm(x, z, radius, fromX = x, fromZ = z) {
  for (const p of providers) p.alarm?.(x, z, radius, fromX, fromZ)
}

/** Hand a hit back to whoever owns the person. `info`: { weapon, head, dx, dz (the shot's direction) }. */
export function damage(hit, amount, info) {
  hit.provider?.damage(hit.ref, amount, info)
}

/** Ray against a car's box (turned about the vertical, from y0 to top): the distance in, or Infinity. */
export function rayBox(b, ox, oy, oz, dx, dy, dz, max) {
  // into the box's frame (as collide.js inside(): local x = dx·c − dz·s, local z = dx·s + dz·c)
  const rx = ox - b.x, rz = oz - b.z
  const lox = rx * b.c - rz * b.s, loz = rx * b.s + rz * b.c
  const ldx = dx * b.c - dz * b.s, ldz = dx * b.s + dz * b.c
  let t0 = 0, t1 = max
  const slab = (o, d, lo, hi) => {
    if (Math.abs(d) < 1e-9) return o >= lo && o <= hi
    let a = (lo - o) / d, c = (hi - o) / d
    if (a > c) { const s = a; a = c; c = s }
    if (a > t0) t0 = a
    if (c < t1) t1 = c
    return t0 <= t1
  }
  if (!slab(lox, ldx, -b.hx, b.hx)) return Infinity
  if (!slab(loz, ldz, -b.hz, b.hz)) return Infinity
  if (!slab(oy, dy, b.y0, b.top)) return Infinity
  return t0
}

/** Ray against an upright cylinder (a person): radius r about (cx, cz), from y0 to y1. The distance in, or Infinity. */
export function rayCylinder(cx, cz, r, y0, y1, ox, oy, oz, dx, dy, dz, max) {
  const fx = ox - cx, fz = oz - cz
  const a = dx * dx + dz * dz
  const b = fx * dx + fz * dz, c = fx * fx + fz * fz - r * r
  let tin, tout
  if (a < 1e-9) {
    // straight up or down: inside the circle all the way, or never
    if (c > 0) return Infinity
    tin = 0; tout = max
  } else {
    const disc = b * b - a * c
    if (disc < 0) return Infinity
    const sq = Math.sqrt(disc)
    tin = (-b - sq) / a; tout = (-b + sq) / a
  }
  if (tout < 0 || tin > max) return Infinity
  // where it is inside the circle, it has to be between the feet and the top of the head
  let lo = Math.max(0, tin), hi = Math.min(max, tout)
  if (Math.abs(dy) > 1e-9) {
    let ya = (y0 - oy) / dy, yb = (y1 - oy) / dy
    if (ya > yb) { const s = ya; ya = yb; yb = s }
    lo = Math.max(lo, ya)
    hi = Math.min(hi, yb)
  } else if (oy < y0 || oy > y1) return Infinity
  return lo <= hi ? lo : Infinity
}

const world = { t: 0, x: 0, y: 0, z: 0, nx: 0, ny: 1, nz: 0, surface: '' }
const person = { t: 0, ref: null, head: false }

/**
 * The bullet from (ox, oy, oz) along the unit (dx, dy, dz), up to `range`. Fills `out`:
 * { kind: 'none' | 'world' | 'car' | 'person', t, x, y, z, nx, ny, nz, surface, car, provider, ref, head }.
 */
export function castShot(ox, oy, oz, dx, dy, dz, range, out) {
  out.kind = 'none'
  out.t = range
  out.provider = out.ref = out.car = null
  out.head = false
  out.surface = ''
  if (rayHit(ox, oy, oz, dx, dy, dz, range, world)) {
    out.kind = 'world'
    out.t = world.t
    out.nx = world.nx; out.ny = world.ny; out.nz = world.nz
    out.surface = world.surface
  }
  for (const m of currentMovers()) {
    if (m.kind !== 'car' || m.y0 === undefined) continue
    const t = rayBox(m, ox, oy, oz, dx, dy, dz, out.t)
    if (t < out.t) {
      out.kind = 'car'
      out.t = t
      out.car = m.ref
      // the face it went in by: the box's frame again
      const hx = ox + dx * t - m.x, hy = oy + dy * t, hz = oz + dz * t - m.z
      const lx = hx * m.c - hz * m.s, lz = hx * m.s + hz * m.c
      const ex = Math.abs(lx) / m.hx, ez = Math.abs(lz) / m.hz, ey = (hy - m.y0) / (m.top - m.y0)
      if (ey > 0.97 && ey > Math.max(ex, ez)) { out.nx = 0; out.ny = 1; out.nz = 0 }
      else {
        const nlx = ex > ez ? Math.sign(lx) : 0, nlz = ex > ez ? 0 : Math.sign(lz)
        out.nx = nlx * m.c + nlz * m.s; out.ny = 0; out.nz = -nlx * m.s + nlz * m.c
      }
      out.surface = 'metal'
    }
  }
  for (const p of providers) {
    if (p.hit && p.hit(ox, oy, oz, dx, dy, dz, out.t, person) && person.t < out.t) {
      out.kind = 'person'
      out.t = person.t
      out.provider = p
      out.ref = person.ref
      out.head = person.head
      out.car = null
      out.nx = -dx; out.ny = 0; out.nz = -dz
      out.surface = 'flesh'
    }
  }
  out.x = ox + dx * out.t
  out.y = oy + dy * out.t
  out.z = oz + dz * out.t
  return out
}

/** A direction somewhere in the cone of half-angle `spread` about the unit (dx, dy, dz), into `out`. */
export function scatter(dx, dy, dz, spread, rnd, out) {
  // two axes square to the direction
  let ux = -dz, uy = 0, uz = dx
  let ul = Math.hypot(ux, uz)
  if (ul < 1e-6) { ux = 1; uz = 0; ul = 1 }
  ux /= ul; uz /= ul
  const vx = dy * uz - dz * uy, vy = dz * ux - dx * uz, vz = dx * uy - dy * ux
  // uniform over the disc, a little thicker toward the middle
  const r = spread * Math.sqrt(rnd()) * (0.6 + 0.4 * rnd()), a = rnd() * Math.PI * 2
  const ca = Math.cos(a) * r, sa = Math.sin(a) * r
  let x = dx + ux * ca + vx * sa, y = dy + uy * ca + vy * sa, z = dz + uz * ca + vz * sa
  const l = Math.hypot(x, y, z)
  out.x = x / l; out.y = y / l; out.z = z / l
  return out
}
