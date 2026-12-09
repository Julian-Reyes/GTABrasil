import test from 'node:test'
import assert from 'node:assert/strict'
import { PlayerHealth, HEALTH } from './health.js'

test('hits come off, it comes back after a while unhurt, and nothing is the end', () => {
  const h = new PlayerHealth()
  assert.equal(h.hurt(30), false)
  assert.equal(h.value, 70)
  for (let t = 0; t < HEALTH.wait - 1; t += 0.1) h.update(0.1)
  assert.equal(Math.round(h.value), 70, 'not yet')
  for (let t = 0; t < 10; t += 0.1) h.update(0.1)
  assert.equal(h.value, HEALTH.max)
  assert.equal(h.hurt(150), true)
  assert.equal(h.alive, false)
  h.update(30)
  assert.equal(h.value, 0, 'no coming back from that')
})
