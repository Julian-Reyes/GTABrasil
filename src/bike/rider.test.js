import test from 'node:test'
import assert from 'node:assert/strict'
import { driveAccel } from './rider.js'
import { createEngine, stepEngine } from './engine.js'
import { RIDE, ENGINE } from './tuning.js'

// Full throttle from a standstill on flat ground, the way Rider.step does it.
function fullThrottle(seconds) {
  const engine = createEngine()
  const dt = 1 / 60
  let speed = 0
  const reached = {}
  const gearAt = {}
  for (let t = 0; t < seconds; t += dt) {
    speed = Math.min(RIDE.maxSpeed, speed + driveAccel(speed, 1, 0, engine) * dt)
    stepEngine(engine, { speed, throttle: 1, grounded: true }, dt)
    for (const kmh of [50, 80, 99]) {
      if (reached[kmh] === undefined && speed * 3.6 >= kmh) {
        reached[kmh] = t
        gearAt[kmh] = engine.gear
      }
    }
  }
  return { speed, gear: engine.gear, reached, gearAt }
}

test('the bike only reaches top speed in top gear, and takes a while to get there', () => {
  const run = fullThrottle(30)
  assert.equal(run.speed, RIDE.maxSpeed, 'reaches top speed')
  assert.equal(run.gearAt[99], ENGINE.gears, 'in top gear')
  assert.ok(run.reached[99] > 9 && run.reached[99] < 16, `top speed after ${run.reached[99].toFixed(1)} s`)
  assert.ok(run.reached[50] > 1.5 && run.reached[50] < 3, `50 km/h after ${run.reached[50].toFixed(1)} s`)
})

test('lower gears pull harder, and nothing pulls during a shift', () => {
  const e = createEngine()
  const pull = (gear) => driveAccel(10, 1, 0, { ...e, gear })
  for (let g = 1; g < ENGINE.gears; g++) assert.ok(pull(g) > pull(g + 1))
  assert.ok(driveAccel(10, 1, 0, { ...e, gear: 2, shifting: 0.1 }) < 0)
})

test('closing the throttle slows the bike: engine braking', () => {
  const e = createEngine()
  assert.ok(driveAccel(20, 0, 0, e) < -10)
})

test('the sport bike is faster everywhere and only reaches its top speed in sixth', async () => {
  const { BIKES } = await import('./bikes.js')
  const run = (b) => {
    const engine = createEngine(b.engine)
    let speed = 0
    let to80 = null
    for (let t = 0; t < 40; t += 1 / 60) {
      speed = Math.min(b.ride.maxSpeed, speed + driveAccel(speed, 1, 0, engine, b.ride) / 60)
      stepEngine(engine, { speed, throttle: 1, grounded: true }, 1 / 60)
      if (to80 === null && speed * 3.6 >= 80) to80 = t
    }
    return { speed, gear: engine.gear, to80 }
  }
  const cg = run(BIKES.cg), sport = run(BIKES.sport)
  assert.equal(sport.speed, BIKES.sport.ride.maxSpeed)
  assert.equal(sport.gear, 6)
  assert.ok(sport.speed * 3.6 > 135 && cg.speed * 3.6 < 105)
  assert.ok(sport.to80 < cg.to80 / 2, `0–80 in ${sport.to80.toFixed(1)} s against ${cg.to80.toFixed(1)} s`)
})
