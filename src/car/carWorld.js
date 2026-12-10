import { CAR_MODELS } from '../world/cars/carModels.js'
import { findSolid, removeSolid } from '../world/collide.js'
import { outfit } from '../people/peoplePlan.js'
import { mulberry32 } from '../world/terrain.js'

// The cars you can take (src/car/): the parked ones down the kerbs (CarField
// hands over its field: `setParkedField()`) and the traffic's (traffic.js).
// `nearestCar()` finds the one beside the courier; `takeParked()` lifts a
// parked car out of the street (no longer drawn, no longer a solid) to become
// yours; `carjack()` stops a traffic car and pulls its driver out to run off.

export const TAKE = {
  reach: 1.8, // from the car's side, metres
  breakIn: 1.6, // seconds to get into a parked car (the window, the wires)
  jack: 1.1, // seconds pulling a driver out
  slowEnough: 3, // a traffic car going faster than this can't be got into
}

let field = null
export const setParkedField = (f) => { field = f }

const rnd = mulberry32(4711)

/** How far (x, z) is outside a car's box (centre cx, cz, turned ry, half sizes hw × hl); 0 inside. */
export function boxGap(x, z, cx, cz, ry, hw, hl) {
  const dx = x - cx, dz = z - cz
  const c = Math.cos(ry), s = Math.sin(ry)
  const lx = dx * c - dz * s, lz = dx * s + dz * c
  const ex = Math.max(0, Math.abs(lx) - hw), ez = Math.max(0, Math.abs(lz) - hl)
  return Math.hypot(ex, ez)
}

/**
 * The car nearest the courier at (x, z) within reach of its side: { kind: 'parked' | 'traffic', ref, x, y, z,
 * heading, model, paint, gap } or null. The traffic's cars only while they're all but stopped; a police car only
 * with its crew out.
 */
export function nearestCar(x, z, traffic, reach = TAKE.reach) {
  let best = null
  const consider = (kind, ref, cx, cy, cz, heading, model, paint) => {
    const m = CAR_MODELS[model]
    const gap = boxGap(x, z, cx, cz, heading, m.width / 2, m.length / 2)
    if (gap <= reach && (!best || gap < best.gap)) best = { kind, ref, x: cx, y: cy, z: cz, heading, model, paint, gap }
  }
  if (field) {
    const cell = 50
    const ci = Math.floor(x / cell), cj = Math.floor(z / cell)
    for (let i = ci - 1; i <= ci + 1; i++) {
      for (let j = cj - 1; j <= cj + 1; j++) {
        for (const k of field.cells.get(`${i},${j}`) || []) {
          const c = field.cars[k]
          if (!c.taken) consider('parked', c, c.x, c.y, c.z, c.ry, c.model, c.c)
        }
      }
    }
  }
  for (const v of traffic ? traffic.vehicles : []) {
    if (v.kind !== 'car' || v.gone || Math.abs(v.speed) > TAKE.slowEnough) continue
    if (v.police && (v.police.crew > 0 || !v.police.parked)) continue
    consider('traffic', v, v.x, v.y, v.z, v.heading, v.model, v.paint)
  }
  return best
}

/** A parked car off the street: not drawn, not a solid any more. */
export function takeParked(c) {
  c.taken = true
  const m = CAR_MODELS[c.model]
  removeSolid(findSolid(c.x, c.z, c.y + m.height))
  if (field) field.last.x = Infinity // drawn again without it
}

/**
 * A traffic car taken: out of the traffic, its driver (none in an empty police car) pulled out on the kerb side to
 * run off in the crowd. Returns the driver walker, or null.
 */
export function carjack(v, crowd, fromX, fromZ) {
  v.gone = true
  if (v.police || !crowd) return null
  // out of the driver's door (the left, in Brazil), stumbling away
  const lx = Math.cos(v.heading), lz = -Math.sin(v.heading)
  const x = v.x + lx * (v.hw + 0.6), z = v.z + lz * (v.hw + 0.6)
  const w = crowd.addFree(outfit(rnd, 'street'), x, v.y, z, v.heading + Math.PI / 2)
  crowd.flee(w, fromX, fromZ)
  return w
}
