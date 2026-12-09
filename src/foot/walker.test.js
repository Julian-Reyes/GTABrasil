import test from 'node:test'
import assert from 'node:assert/strict'
import { Walker, WALK } from './walker.js'
import { addSolid, resetSolids, terrainAt, RIDER_RADIUS } from '../world/collide.js'

// inland in Copacabana, clear of the seafront (as collide.test.js)
const X = 600, Z = -700
const dt = 1 / 60
const run = (w, seconds, input) => { for (let t = 0; t < seconds; t += dt) w.step(dt, input) }

test('walks at a walk, runs at a run, steps back slower, and stops', () => {
  resetSolids()
  const w = new Walker()
  w.place(X, Z, 0)
  run(w, 2, { forward: 1, turn: 0, run: false })
  assert.ok(Math.abs(w.speed - WALK.walk) < 1e-6)
  assert.ok(w.z - Z > 2.4 && w.z - Z < 3.1, `walked ${(w.z - Z).toFixed(2)} m south in 2 s`)
  assert.ok(Math.abs(w.x - X) < 1e-6, 'straight ahead')
  run(w, 2, { forward: 1, turn: 0, run: true })
  assert.ok(Math.abs(w.speed - WALK.run) < 1e-6)
  assert.ok(w.running > 0.95)
  run(w, 1, { forward: 0, turn: 0, run: false })
  assert.equal(w.speed, 0)
  run(w, 2, { forward: -1, turn: 0, run: true })
  assert.ok(Math.abs(w.speed + WALK.back) < 1e-6, 'running backwards is still a step back')
  assert.ok(Math.abs(w.y - terrainAt(w.x, w.z)) < 0.05, 'on the ground')
})

test('turns on the spot, right with turn > 0, and slower at a run', () => {
  resetSolids()
  const w = new Walker()
  w.place(X, Z, 0)
  run(w, 0.5, { forward: 0, turn: 1, run: false })
  assert.ok(w.heading < -1, 'turned right (heading falls, as the bike)')
  assert.ok(Math.hypot(w.x - X, w.z - Z) < 1e-6, 'without moving')
  const a = new Walker(), b = new Walker()
  a.place(X, Z, 0); b.place(X, Z, 0)
  run(a, 2, { forward: 1, turn: 0.5, run: false })
  run(b, 2, { forward: 1, turn: 0.5, run: true })
  assert.ok(Math.abs(b.heading) < Math.abs(a.heading))
})

test('walls stop the courier and let them slide along', () => {
  resetSolids()
  addSolid(X, Z + 5, 10, 2, 0, 50) // across the way south, its face at Z + 4
  const w = new Walker()
  w.place(X, Z, 0.3)
  run(w, 6, { forward: 1, turn: 0, run: true })
  assert.ok(w.z <= Z + 4 - RIDER_RADIUS + 1e-6, 'never inside the wall')
  assert.ok(w.x > X + 1, 'slid along it')
  resetSolids()
})

test('steps down a kerb, falls off a roof', () => {
  resetSolids()
  const y0 = terrainAt(X, Z)
  addSolid(X, Z + 3, 4, 4, 0, terrainAt(X, Z + 1) + 0.2) // a kerb-high step (above the ground at its edge), walked up onto and off
  const w = new Walker()
  w.place(X, Z, 0)
  let up = false
  for (let t = 0; t < 5; t += dt) {
    w.step(dt, { forward: 1, turn: 0, run: false })
    if (w.y > terrainAt(w.x, w.z) + 0.1) up = true
  }
  assert.ok(up, 'up onto the step')
  assert.ok(w.grounded && w.z > Z + 5 + RIDER_RADIUS, 'and across it')
  assert.ok(Math.abs(w.y - terrainAt(w.x, w.z)) < 0.05, 'and back down to the street')
  resetSolids()
  addSolid(X, Z, 6, 6, 0, y0 + 4) // a roof
  const f = new Walker()
  f.place(X, Z, 0) // placed on the ground under it, as the rider's teleport does
  f.y = y0 + 4 // so up on the roof by hand
  f.step(dt, { forward: 0, turn: 0, run: false })
  assert.ok(f.grounded && Math.abs(f.y - (y0 + 4)) < 0.05, 'stands on it')
  let fell = false
  for (let t = 0; t < 3; t += dt) {
    f.step(dt, { forward: 1, turn: 0, run: true })
    if (!f.grounded) fell = true
  }
  assert.ok(fell, 'off the edge')
  assert.ok(f.grounded && Math.abs(f.y - terrainAt(f.x, f.z)) < 0.05, 'and landed')
  resetSolids()
})

test('a footstep every half stride', () => {
  resetSolids()
  const w = new Walker()
  w.place(X, Z, 0)
  run(w, 4, { forward: 1, turn: 0, run: false })
  const steps = (2 * (w.z - Z)) / WALK.stride
  assert.ok(Math.abs(w.steps - steps) <= 1, `${w.steps} steps over ${(w.z - Z).toFixed(1)} m`)
})

test('render interpolates between steps', () => {
  resetSolids()
  const w = new Walker()
  w.place(X, Z, 0)
  run(w, 1, { forward: 1, turn: 0, run: false })
  const p = w.render(0.5)
  assert.ok(Math.abs(p.z - (w.prevZ + w.z) / 2) < 1e-9)
  assert.ok(p.z < w.z && p.z > w.prevZ)
})

test('steered with the mouse: turns to where they are pushed and goes that way', () => {
  resetSolids()
  const w = new Walker()
  w.place(X, Z, 0) // facing +z (south)
  // pushed east (+x), running
  for (let i = 0; i < 120; i++) w.stepFree(1 / 60, { wx: 1, wz: 0, run: true, aim: false, face: 0 })
  assert.ok(Math.abs(Math.sin(w.heading) - 1) < 0.01, 'turned to face east')
  assert.ok(Math.abs(Math.hypot(w.vx, w.vz) - WALK.run) < 0.05, 'running')
  assert.ok(w.x - X > 4)
  assert.ok(Math.abs(w.moveAngle) < 0.05, 'the feet going ahead')
  for (let i = 0; i < 90; i++) w.stepFree(1 / 60, { wx: 0, wz: 0, run: false, aim: false, face: 0 })
  assert.ok(Math.hypot(w.vx, w.vz) < 0.01, 'let go: stopped')
})

test('gun up: faces the aim and strafes, slower', () => {
  resetSolids()
  const w = new Walker()
  w.place(X, Z, 0)
  const face = Math.PI / 2 // aiming east
  // pushed north (−z): to the aim's left
  for (let i = 0; i < 90; i++) w.stepFree(1 / 60, { wx: 0, wz: -1, run: false, aim: true, face })
  assert.ok(Math.abs(Math.atan2(Math.sin(w.heading - face), Math.cos(w.heading - face))) < 0.01, 'facing the aim')
  assert.ok(Math.abs(w.vz + WALK.aimWalk) < 0.05 && Math.abs(w.vx) < 0.05, 'stepping north at the aiming walk')
  assert.ok(Math.abs(w.moveAngle - Math.PI / 2) < 0.05, 'the feet going to the left')
  const pose = w.render(1)
  assert.equal(pose.moveAngle, w.moveAngle)
  assert.ok(pose.speed > 0)
})
