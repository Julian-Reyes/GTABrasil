import test from 'node:test'
import assert from 'node:assert/strict'
import { addSolid, resetSolids, carMove, surfaceAt, allSolids, removeSolid, setMovers } from '../world/collide.js'
import { boxGap, nearestCar } from './carWorld.js'
import { Car } from './carPhysics.js'
import { carWorld } from './playerCar.js'

test('boxGap is how far a point is outside a turned box', () => {
  assert.equal(boxGap(0, 0, 0, 0, 0, 1, 2), 0)
  assert.ok(Math.abs(boxGap(2, 0, 0, 0, 0, 1, 2) - 1) < 1e-9)
  // turned a quarter: the long side lies along x
  assert.ok(Math.abs(boxGap(3, 0, 0, 0, Math.PI / 2, 1, 2) - 1) < 1e-9)
})

test('a stopped traffic car beside the courier can be taken; a moving one, or one far off, cannot', () => {
  const v = { kind: 'car', model: 0, paint: 0xffffff, x: 10, y: 0, z: 0, heading: 0, speed: 0, gone: false }
  const traffic = { vehicles: [v] }
  assert.equal(nearestCar(11.9, 0, traffic)?.ref, v)
  v.speed = 8
  assert.equal(nearestCar(11.9, 0, traffic), null)
  v.speed = 0
  assert.equal(nearestCar(20, 0, traffic), null)
  // a police car only with its crew out of it
  v.police = { crew: 2, parked: true }
  assert.equal(nearestCar(11.9, 0, traffic), null)
  v.police.crew = 0
  assert.equal(nearestCar(11.9, 0, traffic)?.ref, v)
})

test('a car is stopped by a wall across its way and slides along one at a slant', () => {
  resetSolids()
  setMovers([])
  const X = 600, Z = -700
  addSolid(X, Z + 15, 30, 4, 0, 50) // faces at z = Z + 13
  const g = {}
  const y = surfaceAt(X, Z, 100, g)
  const out = { x: 0, z: 0 }
  let z = Z
  for (let i = 0; i < 60; i++) { carMove(X, y, z, 0, 2.1, 0.85, 1.5, 0, 0.5, out); z += out.z }
  assert.ok(z + 2.1 <= Z + 13 + 0.05, `nose at ${(z + 2.1 - Z).toFixed(2)}`)
  assert.ok(z + 2.1 > Z + 12, 'got up to it')
  // heading straight at it but pushed diagonally: it keeps the sideways part
  const hit = carMove(X, y, z, 0, 2.1, 0.85, 1.5, 0.3, 0.3, out)
  assert.ok(hit.hit && out.x > 0.25 && Math.abs(out.z) < 0.05)
})

test('driving a Car through the real world: it pulls away and a solid stops it', () => {
  resetSolids()
  setMovers([])
  const X = 600, Z = -700
  addSolid(X, Z + 60, 30, 4, 0, 50)
  const car = new Car(0)
  const g = {}
  car.place(X, surfaceAt(X, Z, 100, g), Z, 0)
  for (let i = 0; i < 60 * 8; i++) car.step(1 / 60, { throttle: 1, brake: 0, steer: 0 }, carWorld)
  assert.ok(car.z > Z + 40 && car.z + car.hl < Z + 58.1, `stopped at ${(car.z - Z).toFixed(1)}`)
  assert.ok(car.health < 1000, 'and dented')
})

test('removeSolid takes a parked car out of the world', () => {
  resetSolids()
  addSolid(0, 0, 2, 4, 0, 1.5)
  const b = allSolids()[0]
  removeSolid(b)
  assert.equal(allSolids().length, 0)
})
