import test from 'node:test'
import assert from 'node:assert/strict'
import { addSolid, resetSolids, groundAt, rayHit, setMovers } from '../world/collide.js'
import { castShot, rayBox, rayCylinder, scatter, addTargets } from './ballistics.js'
import { mulberry32 } from '../world/terrain.js'

// somewhere dry and flat
const X = 1850, Z = -850 // flat to within 3 cm for 40 m round

test('a bullet stops at a wall, on the face it came in by', () => {
  resetSolids()
  const g = groundAt(X, Z)
  addSolid(X + 20, Z, 4, 10, 0, g + 30) // a block 20 m east, its west face at x + 18
  const out = {}
  assert.ok(rayHit(X, g + 1.5, Z, 1, 0, 0, 100, out))
  assert.ok(Math.abs(out.x - (X + 18)) < 0.05, `hit at ${out.x - X}`)
  assert.equal(out.surface, 'wall')
  assert.ok(out.nx < -0.99, 'facing west, back at the shooter')
  // turned 90°: the same box seen from its other axis
  resetSolids()
  addSolid(X, Z - 20, 4, 10, Math.PI / 2, g + 30)
  assert.ok(rayHit(X, g + 1.5, Z, 0, 0, -1, 100, out))
  assert.ok(Math.abs(out.z - (Z - 18)) < 0.05, `hit at ${out.z - Z}`)
  assert.ok(out.nz > 0.99, 'facing south, back at the shooter')
})

test('a bullet fired down hits the ground, or a roof from above', () => {
  resetSolids()
  const g = groundAt(X, Z)
  const out = {}
  assert.ok(rayHit(X, g + 1.5, Z, 0, -1, 0, 10, out))
  assert.equal(out.surface, 'ground')
  assert.ok(Math.abs(out.y - g) < 0.05)
  addSolid(X, Z, 6, 6, 0.3, g + 4)
  assert.ok(rayHit(X, g + 10, Z, 0, -1, 0, 20, out))
  assert.equal(out.surface, 'roof')
  assert.ok(Math.abs(out.y - (g + 4)) < 0.05)
  assert.ok(out.ny > 0.99)
})

test('out of range, nothing is hit', () => {
  resetSolids()
  const g = groundAt(X, Z)
  addSolid(X + 50, Z, 4, 10, 0, g + 30)
  assert.equal(rayHit(X, g + 1.5, Z, 1, 0, 0, 30, {}), false)
})

test('ray against a box and a cylinder', () => {
  const b = { x: 10, z: 0, hx: 1, hz: 2, c: 1, s: 0, y0: 0, top: 1.5 }
  assert.ok(Math.abs(rayBox(b, 0, 1, 0, 1, 0, 0, 100) - 9) < 1e-9)
  assert.equal(rayBox(b, 0, 2, 0, 1, 0, 0, 100), Infinity, 'over the roof')
  assert.equal(rayBox(b, 0, 1, 0, 1, 0, 0, 5), Infinity, 'out of range')
  assert.ok(Math.abs(rayCylinder(5, 0, 0.3, 0, 1.8, 0, 1, 0, 1, 0, 0, 100) - 4.7) < 1e-9)
  assert.equal(rayCylinder(5, 0, 0.3, 0, 1.8, 0, 2, 0, 1, 0, 0, 100), Infinity, 'over the head')
  assert.equal(rayCylinder(5, 1, 0.3, 0, 1.8, 0, 1, 0, 1, 0, 0, 100), Infinity, 'to one side')
  // coming down steeply onto the top of the head
  const t = rayCylinder(5, 0, 0.3, 0, 1.8, 5, 3, 0, 0, -1, 0, 100)
  assert.ok(Math.abs(t - 1.2) < 1e-9)
})

test('shots scatter inside their cone', () => {
  const rnd = mulberry32(5)
  const out = {}
  for (let i = 0; i < 500; i++) {
    scatter(0.6, 0, 0.8, 0.05, rnd, out)
    const angle = Math.acos(Math.min(1, out.x * 0.6 + out.z * 0.8))
    assert.ok(angle <= 0.05 + 1e-9)
    assert.ok(Math.abs(Math.hypot(out.x, out.y, out.z) - 1) < 1e-9)
  }
})

test('castShot takes the nearest of the world, the cars and the people', () => {
  resetSolids()
  const g = groundAt(X, Z)
  addSolid(X + 30, Z, 4, 10, 0, g + 30)
  const out = {}
  castShot(X, g + 1.2, Z, 1, 0, 0, 100, out)
  assert.equal(out.kind, 'world')
  setMovers([{ kind: 'car', x: X + 15, z: Z, hx: 1, hz: 2.2, c: 1, s: 0, y0: g, top: g + 1.5, ref: 'car' }])
  castShot(X, g + 1.2, Z, 1, 0, 0, 100, out)
  assert.equal(out.kind, 'car')
  assert.ok(Math.abs(out.x - (X + 14)) < 1e-6)
  const remove = addTargets({
    hit(ox, oy, oz, dx, dy, dz, max, o) {
      const t = rayCylinder(X + 8, Z, 0.3, g, g + 1.75, ox, oy, oz, dx, dy, dz, max)
      if (t === Infinity) return false
      o.t = t; o.ref = 'someone'; o.head = oy + dy * t > g + 1.5
      return true
    },
    damage() {},
  })
  castShot(X, g + 1.2, Z, 1, 0, 0, 100, out)
  assert.equal(out.kind, 'person')
  assert.equal(out.ref, 'someone')
  assert.equal(out.head, false)
  castShot(X, g + 1.6, Z, 1, 0, 0, 100, out)
  assert.equal(out.head, true)
  remove()
  setMovers([])
})
