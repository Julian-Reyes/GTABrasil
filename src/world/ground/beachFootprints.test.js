import assert from 'node:assert/strict'
import test from 'node:test'
import { coastAxes, coastGround, coastPoint, SEA_LEVEL, swashHighWater } from '../coast.js'
import { BeachFootprints, PRINT_LIFETIME } from './beachFootprints.js'

function walkerAt(t, n, previous = {}) {
  const p = coastPoint(t, n)
  return Object.assign(previous, { ...p, y: coastGround(p.x, p.z, {}), moving: true, look: { sx: 1 } })
}

test('sand impressions come from alternating steps, with no stamps on spawn, while still, or on paving', () => {
  const trail = new BeachFootprints()
  const walker = walkerAt(180, 30, { gait: 1.4 })
  trail.record(walker, 1)
  assert.equal(trail.cursor, 0)
  walker.gait = 1.65
  trail.record(walker, 1.2)
  assert.equal(trail.cursor, 0)

  walker.gait = 4.6
  trail.record(walker, 2)
  walkerAt(180.35, 30, walker).gait = 4.8
  trail.record(walker, 2.2)
  const left = trail.prints[0]

  walkerAt(180.7, 30, walker).gait = 7.7
  trail.record(walker, 2.8)
  walkerAt(181.05, 30, walker).gait = 8
  trail.record(walker, 3)
  const right = trail.prints[1]
  assert.equal(trail.cursor, 2)
  assert.equal(left.side, -1)
  assert.equal(right.side, 1)
  const { tx, tz } = coastAxes(180)
  const laterally = (p, t) => {
    const c = coastPoint(t, 30)
    return (p.x - c.x) * tz - (p.z - c.z) * tx
  }
  assert.ok(laterally(left, 180.2) < -0.07)
  assert.ok(laterally(right, 180.9) > 0.07)

  const paved = walkerAt(180, 68, { gait: 1.4 })
  trail.record(paved, 3)
  walkerAt(180.3, 68, paved).gait = 1.7
  trail.record(paved, 3.2)
  assert.equal(trail.cursor, 2)
})

test('prints fade in world time, stay in place when the texture moves, and expire', () => {
  const trail = new BeachFootprints()
  const walker = walkerAt(180, 30, { gait: 1.4 })
  trail.record(walker, 1)
  walkerAt(180.25, 30, walker).gait = 1.7
  trail.record(walker, 1.2)
  const intensity = () => trail.pixels.reduce((darkest, value) => Math.min(darkest, value), 128)
  trail.update(walker.x, walker.z, 2)
  const fresh = intensity()
  assert.ok(fresh < 70)
  trail.update(walker.x + 48, walker.z, 3)
  assert.equal(trail.active.value, 0)
  trail.update(walker.x, walker.z, 48)
  assert.ok(intensity() > fresh && intensity() < 128)
  trail.update(walker.x, walker.z, 1.2 + PRINT_LIFETIME)
  assert.equal(trail.active.value, 0)
  assert.equal(trail.prints[0], undefined)
})

test('a passing wash erases a damp print even between updates, while leaving a dry print', () => {
  const trail = new BeachFootprints()
  const wet = walkerAt(180, 14, { gait: 1.4 })
  const dry = walkerAt(180, 18, { gait: 1.4 })
  // Find a lull in the shared wash before both walkers take their first step.
  const start = 0
  assert.ok(swashHighWater(wet.x, wet.z, start, start) < SEA_LEVEL - 0.075)
  for (const [w, n] of [[wet, 14], [dry, 18]]) {
    trail.record(w, start)
    walkerAt(180.2, n, w).gait = 1.7
    trail.record(w, start + 0.04)
  }
  assert.equal(trail.cursor, 2)
  trail.update(wet.x, wet.z, start + 0.05)
  const dryPrint = trail.prints[1]
  assert.ok(trail.prints[0])
  trail.update(wet.x, wet.z, start + 7.43)
  assert.equal(trail.prints[0], undefined)
  assert.equal(trail.prints[1], dryPrint)
})
