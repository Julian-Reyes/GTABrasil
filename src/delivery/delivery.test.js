import test from 'node:test'
import assert from 'node:assert/strict'
import { createShift, stepShift, acceptOffer, cancelOrder, dismissResult, penalizeRespawn, timeLeft } from './delivery.js'

const pickup = { id: 'p:1', name: 'PADARIA', cargo: 'fragile', stop: { x: 200, z: 0 }, street: 'R. das Acácias' }
const dropoff = { id: 'd:1', name: 'EDIFÍCIO CORAL', stop: { x: 700, z: 0 }, street: 'R. das Gaivotas' }
const world = { pickups: [pickup], dropoffs: [dropoff] }
const sample = (overrides = {}) => ({ dt: 1 / 60, speed: 0, accel: 0, lateral: 0, lean: 0, grounded: true, landing: 0, scrape: 0, ...overrides })
const step = (shift, pos, s = sample(), dt = 1 / 60) => stepShift(shift, { dt, pos, sample: s }, world)
const hold = (shift, pos) => { for (let i = 0; i < 74; i++) step(shift, pos) }
const start = () => { const shift = createShift(123); step(shift, { x: 0, z: 0 }); assert.ok(acceptOffer(shift, 0)); return shift }

test('full delivery records a landing, payment and totals', () => {
  const shift = start()
  step(shift, pickup.stop)
  assert.equal(shift.phase, 'loading')
  hold(shift, pickup.stop)
  assert.equal(shift.phase, 'toDropoff')
  step(shift, { x: 300, z: 0 }, sample({ speed: 8, landing: 4 }))
  step(shift, dropoff.stop)
  hold(shift, dropoff.stop)
  assert.equal(shift.phase, 'result')
  assert.equal(shift.result.ok, true)
  assert.equal(shift.result.events[0].what, 'Hard landing')
  assert.ok(shift.earnings > 0 && shift.deliveries === 1 && shift.starsSum > 0)
  assert.ok(dismissResult(shift))
  assert.equal(shift.phase, 'offers')
})

test('rolling out resets the pickup hold', () => {
  const shift = start()
  step(shift, pickup.stop)
  step(shift, pickup.stop)
  assert.ok(shift.hold > 0)
  step(shift, { x: 210, z: 0 })
  assert.equal(shift.phase, 'toPickup')
  assert.equal(shift.hold, 0)
})

test('ruined cargo fails, and cancel penalty cannot make earnings negative', () => {
  const shift = start()
  step(shift, pickup.stop)
  hold(shift, pickup.stop)
  step(shift, { x: 300, z: 0 }, sample({ speed: 12, landing: 20 }))
  assert.equal(shift.phase, 'result')
  assert.equal(shift.result.total, 0)
  assert.equal(shift.failed, 1)
  dismissResult(shift)
  step(shift, { x: 0, z: 0 })
  acceptOffer(shift, 0)
  assert.ok(cancelOrder(shift))
  assert.equal(shift.earnings, 0)
  assert.equal(shift.failed, 2)
})

test('offers refresh after 45 seconds; same seed and input stay identical', () => {
  const a = createShift(8), b = createShift(8)
  step(a, { x: 0, z: 0 }); step(b, { x: 0, z: 0 })
  const old = a.counter
  for (let i = 0; i < 46; i++) { step(a, { x: 0, z: 0 }, sample(), 1); step(b, { x: 0, z: 0 }, sample(), 1) }
  assert.ok(a.counter > old)
  assert.deepEqual(a, b)
})

test('respawn keeps the order and adds a time and money penalty', () => {
  const shift = start()
  assert.ok(penalizeRespawn(shift))
  assert.equal(shift.order.deductions[0].amount, 1)
  assert.equal(shift.order.timePenalty, 5)
  assert.equal(shift.phase, 'toPickup')
})

test('each result and cancellation adds to the courier rating, which prices the next offers', () => {
  const shift = start()
  assert.equal(shift.order.offer.factor, 1.1)
  step(shift, pickup.stop); hold(shift, pickup.stop)
  step(shift, dropoff.stop); hold(shift, dropoff.stop)
  assert.deepEqual(shift.ratings, [5])
  assert.equal(shift.result.ratingBefore, 5)
  assert.equal(shift.result.rating, 5)
  dismissResult(shift)
  for (let i = 0; i < 4; i++) { step(shift, { x: 0, z: 0 }); acceptOffer(shift, 0); cancelOrder(shift) }
  assert.deepEqual(shift.ratings, [5, 1, 1, 1, 1])
  step(shift, { x: 0, z: 0 })
  assert.ok(shift.offers[0].factor < 1)
})

test('a shift starts from the saved ratings', () => {
  const shift = createShift(1, [2, 2, 2, 2, 2])
  step(shift, { x: 0, z: 0 })
  assert.equal(shift.offers[0].factor, 0.75)
})

test('a rush order counts down from pickup, warns, and pays its bonus on time', () => {
  const shift = start()
  shift.order.offer = { ...shift.order.offer, rush: true }
  step(shift, pickup.stop)
  hold(shift, pickup.stop)
  assert.ok(Math.abs(timeLeft(shift) - shift.order.offer.par) < 0.1, 'the clock started at pickup')
  // ride most of the clock away, then deliver
  const par = shift.order.offer.par
  let warned = false
  for (let t = 0; t < par - 10; t += 1) { step(shift, { x: 400, z: 0 }, sample(), 1); if (shift.message.startsWith('Faltam')) warned = true }
  assert.ok(warned, 'warned near the deadline')
  step(shift, dropoff.stop)
  hold(shift, dropoff.stop)
  assert.equal(shift.phase, 'result')
  assert.ok(shift.result.bonus > 0)
  assert.equal(shift.rushes, 1)
})

test('a late rush order loses its bonus', () => {
  const shift = start()
  shift.order.offer = { ...shift.order.offer, rush: true }
  step(shift, pickup.stop)
  hold(shift, pickup.stop)
  for (let t = 0; t < shift.order.offer.par + 5; t += 1) step(shift, { x: 400, z: 0 }, sample(), 1)
  assert.ok(timeLeft(shift) < 0)
  assert.equal(shift.message, 'Bônus urgente perdido')
  step(shift, dropoff.stop)
  hold(shift, dropoff.stop)
  assert.equal(shift.result.ok, true)
  assert.equal(shift.result.bonus, 0)
})
