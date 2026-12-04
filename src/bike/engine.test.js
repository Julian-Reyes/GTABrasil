// Ported from delivery-game (src/sim/engine.test.ts). Run with `npm test`.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createEngine, stepEngine, wheelRpm } from './engine.js'
import { ENGINE } from './tuning.js'

const DT = 1 / 60

function run(engine, seconds, input) {
  for (let t = 0; t < seconds; t += DT) {
    const i = input(t)
    stepEngine(engine, { speed: i.speed, throttle: i.throttle, grounded: i.grounded ?? true }, DT)
  }
}

test('idles when standing still', () => {
  const engine = createEngine()
  run(engine, 2, () => ({ speed: 0, throttle: 0 }))
  assert.ok(Math.abs(engine.rpm - ENGINE.idleRpm) < 5)
  assert.equal(engine.gear, 1)
  assert.ok(engine.load < 0.01)
})

test('revs up on the clutch when you open the throttle standing still', () => {
  const engine = createEngine()
  run(engine, 1, () => ({ speed: 0, throttle: 1 }))
  assert.ok(engine.rpm > ENGINE.idleRpm + ENGINE.clutchRevs * 0.9)
  assert.ok(engine.load > 0.95)
})

test('shifts up through every gear accelerating to top speed, never past the redline', () => {
  const engine = createEngine()
  const gears = new Set()
  let maxRpm = 0
  run(engine, 12, (t) => {
    gears.add(engine.gear)
    maxRpm = Math.max(maxRpm, engine.rpm)
    return { speed: Math.min(ENGINE.topSpeed, t * 3), throttle: 1 }
  })
  assert.deepEqual([...gears].sort(), [1, 2, 3, 4, 5])
  assert.ok(maxRpm <= ENGINE.redlineRpm)
  assert.equal(engine.gear, ENGINE.gears)
})

test('does not change up when the throttle is shut', () => {
  const engine = createEngine()
  engine.gear = 2
  run(engine, 2, () => ({ speed: 15, throttle: 0 }))
  assert.equal(engine.gear, 2)
})

test('cuts the load briefly during a shift', () => {
  const engine = createEngine()
  let cut = false
  run(engine, 6, (t) => {
    if (engine.shifting > 0 && engine.load < 0.5) cut = true
    return { speed: t * 3, throttle: 1 }
  })
  assert.ok(cut)
})

test('shifts down as the bike slows, back to first at a stop', () => {
  const engine = createEngine()
  run(engine, 10, (t) => ({ speed: Math.min(25, t * 3), throttle: 1 }))
  assert.ok(engine.gear > 3)
  run(engine, 10, (t) => ({ speed: Math.max(0, 25 - t * 4), throttle: 0 }))
  assert.equal(engine.gear, 1)
})

test('ties the revs to the wheel in gear', () => {
  const engine = createEngine()
  engine.gear = 3
  run(engine, 2, () => ({ speed: 12, throttle: 0.2 }))
  assert.equal(engine.gear, 3)
  assert.ok(Math.abs(engine.rpm - wheelRpm(12, 3, ENGINE)) < 50)
})

test('free revs in the air', () => {
  const engine = createEngine()
  engine.gear = 3
  run(engine, 1, () => ({ speed: 15, throttle: 1, grounded: false }))
  assert.ok(engine.rpm > ENGINE.redlineRpm * 0.95)
})

test('just idles while the rider paddles backwards', () => {
  const engine = createEngine()
  run(engine, 2, () => ({ speed: -1, throttle: 0 }))
  assert.ok(Math.abs(engine.rpm - ENGINE.idleRpm) < 5)
})
