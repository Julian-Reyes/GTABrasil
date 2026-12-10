import { carMove, carGroundAt, isPaved } from '../world/collide.js'
import { CAR } from './carPhysics.js'

// The cars that are yours (src/car/): the one you're driving, and the ones
// you've got out of and left. TrafficView.jsx draws them with the traffic,
// collide.js meets them as mover boxes, the traffic waits for them, bullets
// dent them (Car.shot()). At most `KEEP` stay; the oldest left is put away.

export const KEEP = 3
/** [Car], the one you're in first when you're in one. */
export const playerCars = []

/** The world as a car meets it, for Car.step(). */
export const carWorld = {
  move(car, dx, dz, out) {
    return carMove(car.x, car.y, car.z, car.heading, car.hl, car.hw, car.height, dx, dz, out)
  },
  ground(x, z, reach) {
    return carGroundAt(x, z, reach)
  },
  rough(x, z) {
    return !isPaved(x, z, false)
  },
}

/** Make `car` yours: drawn, kept (the oldest one left put away past KEEP). */
export function keepCar(car) {
  const i = playerCars.indexOf(car)
  if (i >= 0) playerCars.splice(i, 1)
  playerCars.unshift(car)
  car.r = car.hl * 0.9 // how wide a berth the traffic gives it, as one of the player's parked vehicles
  while (playerCars.length > KEEP) playerCars.pop()
}

/** The mover boxes for the cars you've left (not `driving`), for syncMovers(); reused objects. */
const boxes = []
export function parkedBoxes(driving, out) {
  let n = 0
  for (const car of playerCars) {
    if (car === driving) continue
    const b = boxes[n] || (boxes[n] = { x: 0, z: 0, hx: 0, hz: 0, c: 1, s: 0, top: 0, kind: 'car', seen: 0, y0: 0, ref: null })
    b.x = car.x; b.z = car.z; b.hx = car.hw; b.hz = car.hl
    b.c = Math.cos(car.heading); b.s = Math.sin(car.heading)
    b.top = car.y + car.height; b.y0 = car.y; b.ref = car
    out.push(b)
    n++
  }
  return out
}

/** How smoky a car is: 0 fine .. 1 dead. */
export const smokiness = (car) => Math.max(0, Math.min(1, 1 - car.health / (CAR.health * CAR.smoke)))
