import test from 'node:test'
import assert from 'node:assert/strict'
import { courierRating, payFactor, addRating, cleanRatings } from './rating.js'
import { computePay } from './pay.js'

test('a new courier starts at 5.0 and early bad ratings are cushioned', () => {
  assert.equal(courierRating([]), 5)
  assert.equal(courierRating([1]), 4.2)
  assert.equal(courierRating([3, 3, 3, 3, 3]), 3)
})

test('only the last 20 ratings count', () => {
  const ratings = []
  for (let i = 0; i < 20; i++) addRating(ratings, 1)
  for (let i = 0; i < 20; i++) addRating(ratings, 5)
  assert.equal(ratings.length, 20)
  assert.equal(courierRating(ratings), 5)
})

test('rating scales pay, within limits, and never the tip', () => {
  assert.ok(Math.abs(payFactor(5) - 1.1) < 1e-9)
  assert.equal(payFactor(4.6), 1)
  assert.equal(payFactor(1), 0.75)
  const plain = computePay({ distance: 1000, approach: 500, par: 200, time: 100 })
  const top = computePay({ distance: 1000, approach: 500, par: 200, time: 100, factor: 1.1 })
  assert.ok(top.base > plain.base && top.approach > plain.approach)
  assert.equal(top.tip, plain.tip)
})

test('saved ratings are cleaned', () => {
  assert.deepEqual(cleanRatings([5, 0, 4.5, '3', 3, 6]), [5, 3])
  assert.deepEqual(cleanRatings(undefined), [])
})
