import test from 'node:test'
import assert from 'node:assert/strict'
import { stickSteer, touchInput, resetTouchInput } from './input.js'

test('dragging right steers right and left steers left, full travel is full lock', () => {
  assert.equal(stickSteer(50, 50).steer, 1)
  assert.equal(stickSteer(-50, 50).steer, -1)
})

test('stick ignores small movements and softens steering near the centre', () => {
  assert.equal(stickSteer(0, 50).steer, 0)
  assert.equal(stickSteer(5, 50).steer, 0)
  const half = stickSteer(25, 50).steer
  assert.ok(half > 0 && half < 0.5)
  assert.ok(stickSteer(40, 50).steer > half)
})

test('dragging beyond the stick caps steering while the knob stops at the edge', () => {
  const axes = stickSteer(-300, 50)
  assert.equal(axes.steer, -1)
  assert.equal(axes.x, -50)
})

test('steering and hold buttons remain independent and reset together', () => {
  Object.assign(touchInput, { steer: 0.4, throttle: true, brake: true, lookBack: true })
  touchInput.throttle = false
  assert.equal(touchInput.steer, 0.4)
  assert.equal(touchInput.brake, true)
  resetTouchInput()
  assert.deepEqual(touchInput, { steer: 0, throttle: false, brake: false, lookBack: false })
})
