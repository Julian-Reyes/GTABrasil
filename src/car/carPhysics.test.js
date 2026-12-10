import test from 'node:test'
import assert from 'node:assert/strict'
import { Car, CAR } from './carPhysics.js'

// an open flat world, optionally with a wall across +z at `wallZ`
const world = (wallZ = Infinity) => ({
  move(car, dx, dz, out) {
    out.x = dx
    out.z = dz
    if (car.z + dz + car.hl > wallZ) {
      out.z = Math.max(0, wallZ - car.hl - car.z)
      return { hit: true, nx: 0, nz: -1 }
    }
    return { hit: false, nx: 0, nz: 0 }
  },
  ground: () => 0,
})
const drive = (car, w, seconds, input) => { for (let t = 0; t < seconds; t += 1 / 60) car.step(1 / 60, input, w) }

test('flat out it gets going quickly and keeps pulling toward its top speed', () => {
  const car = new Car(0)
  drive(car, world(), 6, { throttle: 1, brake: 0, steer: 0 })
  assert.ok(car.speed > 20, `6 s: ${car.speed.toFixed(1)} m/s`)
  drive(car, world(), 20, { throttle: 1, brake: 0, steer: 0 })
  assert.ok(car.speed > 30 && car.speed <= CAR.top, `top ${car.speed.toFixed(1)}`)
  assert.ok(car.z > 400, 'heading 0 drives toward +z')
  assert.ok(car.engine.gear >= 4)
})

test('the brakes stop it, and held at a stop it backs up', () => {
  const car = new Car(0)
  car.speed = 25
  drive(car, world(), 4, { throttle: 0, brake: 1, steer: 0 })
  assert.ok(car.speed < 0, `backing up: ${car.speed.toFixed(1)}`)
  assert.ok(car.speed >= -CAR.reverseTop)
})

test('steering right turns it right (the heading falls, toward -x)', () => {
  const car = new Car(0)
  car.speed = 12
  drive(car, world(), 1.5, { throttle: 0.4, brake: 0, steer: 1 })
  assert.ok(car.heading < -0.3, `heading ${car.heading.toFixed(2)}`)
  assert.ok(car.x < -1, 'moved off to the right')
})

test('the handbrake at speed swings the tail out into a slide', () => {
  const car = new Car(0)
  car.speed = 22
  let slip = 0
  for (let t = 0; t < 1.2; t += 1 / 60) { car.step(1 / 60, { throttle: 0, brake: 0, steer: 1, handbrake: true }, world()); slip = Math.max(slip, car.slip) }
  assert.ok(slip > 2, `slip ${slip.toFixed(1)} m/s`)
  const calm = new Car(0)
  calm.speed = 22
  let s2 = 0
  for (let t = 0; t < 1.2; t += 1 / 60) { calm.step(1 / 60, { throttle: 0, brake: 0, steer: 0.2 }, world()); s2 = Math.max(s2, calm.slip) }
  assert.ok(s2 < slip / 2, 'a gentle bend without it barely slides')
})

test('a wall stops it and dents it; enough of them and the engine dies', () => {
  const car = new Car(0)
  car.z = 0
  car.speed = 25
  drive(car, world(20), 2, { throttle: 0, brake: 0, steer: 0 })
  assert.ok(Math.abs(car.speed) < 3, `speed after: ${car.speed.toFixed(1)}`)
  assert.ok(car.health < CAR.health, 'dented')
  for (let i = 0; i < 10 && car.alive; i++) { car.z = 0; car.speed = 30; drive(car, world(20), 1, { throttle: 0, brake: 0, steer: 0 }) }
  assert.equal(car.alive, false)
  car.speed = 0
  drive(car, world(), 3, { throttle: 1, brake: 0, steer: 0 })
  assert.ok(car.speed < 0.5, 'a dead engine pulls nothing')
})
