import test from 'node:test'
import assert from 'node:assert/strict'
import { Rider } from './rider.js'
import { Crash, CRASH } from './crash.js'
import { addSolid, resetSolids, terrainAt } from '../world/collide.js'

// inland in Copacabana, clear of the seafront (as walker.test.js)
const X = 600, Z = -700
const dt = 1 / 60
const cruise = { throttle: 0, brake: 0, steer: 0 }

/** Ride at `kmh` into a long wall `ahead` metres away, turned `angle` from head on; the rider's crash, or null. */
function rideInto(kmh, angle = 0, ahead = 12) {
  resetSolids()
  addSolid(X, Z + ahead, 200, 1, 0, terrainAt(X, Z) + 4, 'wall')
  const r = new Rider({ x: X, z: Z, heading: 0 })
  r.teleport(X, Z, angle)
  r.step(dt, cruise)
  r.speed = kmh / 3.6
  for (let t = 0; t < 4 && !r.crash; t += dt) {
    if (r.hit < 0.01) r.speed = kmh / 3.6 // hold the speed until it hits
    r.step(dt, cruise)
  }
  return { r, crash: r.crash }
}

test('hitting a wall head on comes off at speed, not at a crawl', () => {
  assert.ok(rideInto(55).crash, 'thrown off at 55 km/h')
  assert.ok(rideInto(40).crash, 'and at 40')
  assert.equal(rideInto(18).crash, null, 'bumping a wall at 18 km/h stays on')
})

test('scraping along a wall at a shallow angle stays on', () => {
  assert.equal(rideInto(60, Math.PI / 2 - 0.2, 3).crash, null, 'at 11° to it')
  assert.ok(rideInto(60, Math.PI / 2 - 0.9, 3).crash, 'at 50° to it, off')
})

test('the courier tumbles to a stop and gets up; the bike slides on and lies on its side', () => {
  const { r, crash } = rideInto(60)
  const c = new Crash(r, crash.impact, crash.speed)
  let t = 0, flew = 0
  for (; t < 12 && !c.done; t += dt) {
    c.step(dt)
    flew = Math.max(flew, c.y - terrainAt(c.x, c.z))
  }
  assert.ok(c.done, `up again after ${t.toFixed(1)} s`)
  assert.ok(t > CRASH.lie + CRASH.getUp, 'lies there a moment first')
  assert.ok(flew > 1.2, `thrown up ${flew.toFixed(2)} m`)
  assert.ok(c.z < Z + 12, 'not through the wall')
  assert.ok(Math.abs(c.y - CRASH.centre - terrainAt(c.x, c.z)) < 0.1, 'standing on the ground')
  assert.ok(Math.abs(Math.abs(r.lean) - CRASH.fallen) < 0.01, 'the bike on its side')
  assert.ok(c.bikeSpeed < 0.05, 'and stopped')
  assert.ok(Math.abs(Math.cos(c.spin)) > 0.99, 'upright')
})

test('a hard landing throws the rider off; a short drop does not', () => {
  resetSolids()
  const r = new Rider({ x: X, z: Z, heading: 0 })
  r.teleport(X, Z, 0)
  r.step(dt, cruise)
  r.y += 3; r.grounded = false; r.vy = 0
  for (let t = 0; t < 2 && r.grounded === false; t += dt) r.step(dt, { throttle: 0, brake: 0, steer: 0 })
  assert.equal(r.crash, null, 'a 3 m drop is survivable')
  r.y += 14; r.grounded = false; r.vy = 0
  for (let t = 0; t < 3 && !r.crash; t += dt) r.step(dt, { throttle: 0, brake: 0, steer: 0 })
  assert.ok(r.crash && r.crash.landing, 'off a 14 m roof is not')
})
