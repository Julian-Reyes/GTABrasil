import test from 'node:test'
import assert from 'node:assert/strict'
import { findPath } from './navigate.js'

test('a way round a wall', () => {
  // a wall along x = 0 from z = -20 to z = 20, the way round at either end
  const walkable = (x, z) => !(Math.abs(x) < 1.5 && Math.abs(z) < 20)
  const path = findPath(-10, 0, 10, 0, walkable)
  assert.ok(path && path.length >= 2)
  const end = path[path.length - 1]
  assert.deepEqual([end.x, end.z], [10, 0])
  // every leg stays clear of the wall
  let px = -10, pz = 0
  for (const p of path) {
    for (let t = 0; t <= 1; t += 0.05) assert.ok(walkable(px + (p.x - px) * t, pz + (p.z - pz) * t), `through the wall at ${p.x}, ${p.z}`)
    px = p.x; pz = p.z
  }
})

test('boxed in: as near as it can get', () => {
  const walkable = (x, z) => Math.hypot(x, z) < 8 // a little island
  const path = findPath(0, 0, 40, 0, walkable)
  const end = path[path.length - 1]
  assert.ok(end.x > 4 && end.x < 9)
})
