import test from 'node:test'
import assert from 'node:assert/strict'
import { parTime, computePay, formatMoney } from './pay.js'

test('par and pay grow with distance', () => {
  assert.ok(parTime(1000, 'parcel') < parTime(1000, 'groceries'))
  assert.ok(computePay({ distance: 1500, par: 200 }).total > computePay({ distance: 300, par: 200 }).total)
})
test('late or damaged cargo loses tips and stars', () => {
  const perfect = computePay({ distance: 800, condition: 1, time: 40, par: 120 })
  assert.equal(perfect.stars, 5)
  assert.ok(perfect.tip > computePay({ distance: 800, condition: 0.5, time: 40, par: 120 }).tip)
  assert.ok(perfect.tip > computePay({ distance: 800, condition: 1, time: 180, par: 120 }).tip)
  const ruined = computePay({ distance: 800, condition: 0, time: 40, par: 120 })
  assert.equal(ruined.total, 0)
  assert.equal(ruined.stars, 1)
})
test('BRL formatting preserves cents', () => {
  assert.equal(formatMoney(12.4).replace(/\u00a0/g, ' '), 'R$ 12,40')
})
test('a rush order pays its bonus only on time', () => {
  const onTime = computePay({ distance: 1000, par: 100, time: 90, rush: true })
  const late = computePay({ distance: 1000, par: 100, time: 110, rush: true })
  const plain = computePay({ distance: 1000, par: 100, time: 90 })
  assert.ok(onTime.bonus > 0 && onTime.total > plain.total)
  assert.equal(late.bonus, 0)
  assert.equal(plain.bonus, 0)
  assert.equal(computePay({ distance: 1000, par: 100, time: 90, rush: true, condition: 0 }).total, 0)
  assert.ok(computePay({ distance: 1000, par: 100, time: 90, rush: true, factor: 1.1 }).bonus > onTime.bonus)
})

test('a night shift multiplies the tip and nothing else', () => {
  const day = computePay({ distance: 1500, approach: 400, condition: 0.9, time: 100, par: 200 })
  const night = computePay({ distance: 1500, approach: 400, condition: 0.9, time: 100, par: 200, tips: 1.5 })
  assert.equal(night.tip, Math.round(day.tip * 1.5 * 100) / 100)
  assert.equal(night.base, day.base)
  assert.equal(night.approach, day.approach)
  assert.equal(night.stars, day.stars)
})
