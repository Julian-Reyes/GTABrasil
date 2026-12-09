import test from 'node:test'
import assert from 'node:assert/strict'
import { freeDrive, RoadMask, rejoin, PURSUIT } from './pursuit.js'

// a crossroads: a north–south road and an east–west one, 10 m wide
const cross = (x, z) => Math.abs(x) < 5 || Math.abs(z) < 5
const env = (drivable, walls = []) => ({
  drivable,
  solidTop: (x, z) => (walls.some((w) => x > w[0] && x < w[1] && z > w[2] && z < w[3]) ? 5 : 0),
  ground: () => 0,
  others: () => [],
})
const car = (x, z, heading, speed = 0) => ({ x, y: 0, z, heading, speed, hl: 2.2, hw: 0.87, chase: { aim: { x: 0, z: 0 }, lookT: 0, want: heading, clear: 0, ahead: 0, stuck: 0, reverseT: 0, wreck: 0 } })

test('a pursuing car turns at the crossroads to get to the player, staying on the road', () => {
  const v = car(0, -70, 0, 10)
  v.chase.aim = { x: 60, z: 0 }
  const e = env(cross)
  let best = Infinity
  for (let i = 0; i < 60 * 25; i++) {
    freeDrive(v, 1 / 60, e)
    assert.ok(cross(v.x, v.z), `off the road at ${v.x.toFixed(1)}, ${v.z.toFixed(1)}`)
    best = Math.min(best, Math.hypot(v.x - 60, v.z))
  }
  assert.ok(best < 10, `got within ${best.toFixed(1)} m`)
})

test('it brakes for a wall across the road instead of wrecking on it', () => {
  const v = car(0, -60, 0, PURSUIT.top)
  v.chase.aim = { x: 0, z: 60 }
  const e = env((x) => Math.abs(x) < 5, [[-6, 6, 10, 12]])
  let wrecked = false
  for (let i = 0; i < 60 * 8; i++) if (freeDrive(v, 1 / 60, e) === 'wreck') wrecked = true
  assert.equal(wrecked, false)
  assert.ok(v.z < 10, 'it stopped short of the wall')
})

test('the road mask is the lanes widened to their road, and a lost car finds its lane again', () => {
  const L = 100
  const lane = { pts: Float64Array.from([0, 0, 0, L]), cum: [0, L], length: L, laneW: 3.2, kind: 'street' }
  const net = { lanesNear: () => [lane] }
  const mask = new RoadMask(net)
  assert.ok(mask.drivable(0.5, 50))
  assert.ok(mask.drivable(1.8, 30))
  assert.ok(!mask.drivable(8, 50), 'the sidewalk is not road')
  assert.ok(mask.drivable(0, L + 6), 'on into the junction past the stop line')
  const v = car(2, 40, 0)
  assert.ok(rejoin(v, net))
  assert.equal(v.route[0], lane)
  assert.ok(Math.abs(v.s - 40) <= 2)
})

test('facing the wrong way it turns round in the street and comes back', () => {
  const v = car(0, 0, 0, 0) // facing +z down a north–south street
  v.chase.aim = { x: 0, z: -80 }
  const e = env((x) => Math.abs(x) < 5)
  for (let i = 0; i < 60 * 15; i++) {
    freeDrive(v, 1 / 60, e)
    assert.ok(Math.abs(v.x) < 5, 'stays on the road')
  }
  assert.ok(v.z < -60, `came back up the street: z ${v.z.toFixed(0)}`)
})

test('flat out down a long straight it gets near its top speed', () => {
  const v = car(0, -400, 0, 10)
  v.chase.aim = { x: 0, z: 400 }
  v.chase.ram = true
  const e = env((x) => Math.abs(x) < 6)
  let top = 0
  for (let i = 0; i < 60 * 12; i++) { freeDrive(v, 1 / 60, e); top = Math.max(top, v.speed) }
  assert.ok(top > PURSUIT.top * 0.9, `top ${top.toFixed(1)} m/s`)
})
