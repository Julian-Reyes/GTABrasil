import test from 'node:test'
import assert from 'node:assert/strict'
import { CARGO } from './tuning.js'
import { freshCargo, stepCargo } from './cargo.js'

const sample = (overrides = {}) => ({ dt: 1 / 60, speed: 8, accel: 0, lateral: 0, lean: 0.1, grounded: true, landing: 0, scrape: 0, ...overrides })
const ride = (kind, n, input = sample(), par = 120) => {
  const cargo = freshCargo()
  for (let i = 0; i < n; i++) stepCargo(cargo, input, CARGO[kind], { par })
  return cargo
}

test('smooth riding keeps ordinary cargo intact', () => {
  for (const kind of ['fragile', 'drinks', 'pizza', 'parcel', 'groceries']) assert.ok(ride(kind, 3600).condition > 0.98, kind)
})
test('landings, lean and cornering affect their cargo kinds', () => {
  const fragile = ride('fragile', 1, sample({ landing: 4 }))
  assert.ok(Math.abs(fragile.condition - 0.75) < 0.001)
  assert.equal(ride('parcel', 1, sample({ landing: 4 })).condition, 1)
  assert.ok(Math.abs(ride('pizza', 180, sample({ lean: 0.6 })).condition - 0.55) < 0.01)
  assert.ok(Math.abs(ride('drinks', 180, sample({ lateral: 6 })).condition - 0.8125) < 0.01)
  assert.equal(fragile.events[0].what, 'Hard landing')
})
test('frozen cargo melts more quickly after par; condition is clamped', () => {
  const frozen = ride('frozen', 3600, sample(), 60)
  assert.ok(frozen.condition > 0.9)
  for (let i = 0; i < 3600; i++) stepCargo(frozen, sample(), CARGO.frozen, { par: 60 })
  assert.ok(frozen.condition < 0.55)
  assert.ok(frozen.condition >= 0)
  const late = ride('frozen', 16200, sample(), 150)
  assert.equal(late.condition, 0)
})
test('same samples produce the same result', () => {
  assert.deepEqual(ride('fragile', 180, sample({ accel: -12, scrape: 0.5 })), ride('fragile', 180, sample({ accel: -12, scrape: 0.5 })))
})

test('careful frozen deliveries stay sound while repeated hard landings ruin soup', () => {
  assert.ok(ride('frozen', 9000, sample(), 150).condition >= 0.85)
  const soup = freshCargo()
  for (let i = 0; i < 3; i++) stepCargo(soup, sample({ landing: 4 }), CARGO.fragile, { par: 150 })
  assert.ok(soup.condition < 0.5)
})

test('groceries lose condition on a landing; parcels only slightly on a scrape', () => {
  const groceries = ride('groceries', 1, sample({ landing: 4 }))
  const parcel = ride('parcel', 60, sample({ scrape: 1, speed: 8 }))
  assert.ok(Math.abs(groceries.condition - 0.88) < 0.001)
  assert.ok(parcel.condition < 1 && parcel.condition > 0.9)
})

test('coming off the bike knocks the cargo hard: a pizza far worse than a parcel', () => {
  const pizza = ride('pizza', 1 / 60, sample({ crash: 1 }))
  const parcel = ride('parcel', 1 / 60, sample({ crash: 1 }))
  assert.ok(pizza.condition < 0.5, `pizza ${pizza.condition}`)
  assert.ok(parcel.condition > 0.8, `parcel ${parcel.condition}`)
  assert.equal(pizza.events[0].what, 'Crash')
})
