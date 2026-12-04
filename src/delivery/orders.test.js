import test from 'node:test'
import assert from 'node:assert/strict'
import { mulberry32 } from '../world/terrain.js'
import { makeOffers } from './orders.js'
import { routeDistance, guideBearing } from './route.js'

const spot = (id, x, z, cargo = 'fragile') => ({ id, name: id, stop: { x, z }, door: { x, z }, cargo, street: 'R. das Acácias' })
const world = {
  pickups: [spot('p:1', 200, 0), spot('p:2', 300, 100, 'pizza'), spot('p:3', -400, 0, 'drinks'), spot('p:4', 950, 0)],
  dropoffs: [spot('d:1', 700, 0), spot('d:2', -800, 100), spot('d:3', 1300, 200)],
}

test('offers are seeded, distinct and within range', () => {
  const a = makeOffers(world, { x: 0, z: 0 }, mulberry32(42))
  const b = makeOffers(world, { x: 0, z: 0 }, mulberry32(42))
  assert.deepEqual(a, b)
  assert.equal(a.length, 3)
  assert.equal(new Set(a.map((o) => o.pickup.id)).size, 3)
  for (const o of a) {
    const d0 = Math.hypot(o.pickup.stop.x, o.pickup.stop.z)
    const d = Math.hypot(o.pickup.stop.x - o.dropoff.stop.x, o.pickup.stop.z - o.dropoff.stop.z)
    assert.ok(d0 >= 120 && d0 <= 700)
    assert.ok(d >= 300 && d <= 1600)
    assert.ok(o.par > 0 && o.estPay > 0)
  }
  const excluded = makeOffers(world, { x: 0, z: 0 }, mulberry32(42), 3, a.map((o) => o.id))
  assert.ok(excluded.every((o) => !a.some((old) => old.id === o.id)))
})

test('pickup search widens to 1200 m if needed', () => {
  const offers = makeOffers(world, { x: 0, z: 0 }, mulberry32(1), 4)
  assert.equal(offers.length, 4)
})

test('route estimate follows grid, except seafront pairs', () => {
  assert.equal(routeDistance({ x: 0, z: 0 }, { x: 100, z: 100 }), 216)
  const a = { ...spot('a', 0, 0), street: 'Av. Atlântica' }
  const b = { ...spot('b', 100, 100), street: 'Av. Atlântica' }
  assert.ok(Math.abs(routeDistance(a, b) - Math.hypot(100, 100) * 1.15) < 1e-9)
})

test('guide points to the rider’s left and right at cardinal headings', () => {
  const pos = { x: 0, z: 0 }
  assert.ok(Math.abs(guideBearing(pos, { x: 0, z: 100 }, 0)) < 1e-9, 'southbound, target ahead')
  assert.ok(Math.abs(guideBearing(pos, { x: 100, z: 0 }, 0) + Math.PI / 2) < 1e-9, 'southbound, east is left')
  assert.ok(Math.abs(guideBearing(pos, { x: -100, z: 0 }, 0) - Math.PI / 2) < 1e-9, 'southbound, west is right')
  assert.ok(Math.abs(guideBearing(pos, { x: 0, z: -100 }, Math.PI / 2) + Math.PI / 2) < 1e-9, 'eastbound, north is left')
  assert.ok(Math.abs(guideBearing(pos, { x: 0, z: 100 }, Math.PI / 2) - Math.PI / 2) < 1e-9, 'eastbound, south is right')
})

test('now and then one offer is a rush, never a parcel or a long ride', async () => {
  const { RUSH } = await import('./tuning.js')
  let boards = 0, rushed = 0
  for (let seed = 1; seed <= 200; seed++) {
    const offers = makeOffers(world, { x: 0, z: 0 }, mulberry32(seed))
    boards++
    const rush = offers.filter((o) => o.rush)
    assert.ok(rush.length <= 1)
    if (!rush.length) continue
    rushed++
    const o = rush[0]
    assert.notEqual(o.cargo, 'parcel')
    assert.ok(o.route <= RUSH.maxRoute)
  }
  assert.ok(rushed > boards * 0.25 && rushed < boards * 0.65, `${rushed} of ${boards} boards had a rush`)
})
