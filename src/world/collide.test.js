import test from 'node:test'
import assert from 'node:assert/strict'
import { terrainAt, slideRider, surfaceAt, addSolid, resetSolids, rayDistance, TERRAIN_SEG, RIDER_RADIUS } from './collide.js'
import { heightAt, coastZ, MAP_SIZE, HALF } from './terrain.js'

const CELL = MAP_SIZE / TERRAIN_SEG

test('the collision ground matches heightAt at mesh vertices and is planar between them', () => {
  for (const [ix, iz] of [[200, 200], [230, 190], [100, 250]]) {
    const x = ix * CELL - HALF, z = iz * CELL - HALF
    assert.ok(Math.abs(terrainAt(x, z) - heightAt(x, z)) < 1e-3)
  }
  // midpoint of a cell edge is the mean of its two vertices
  const x0 = 210 * CELL - HALF, z0 = 205 * CELL - HALF
  const mid = terrainAt(x0 + CELL / 2, z0)
  assert.ok(Math.abs(mid - (heightAt(x0, z0) + heightAt(x0 + CELL, z0)) / 2) < 1e-3)
})

test('the sea is a wall: riding south off the beach stops at the water', () => {
  resetSolids()
  const x = 300
  let z = coastZ(x) - 30 // on the sand
  const out = { x: 0, z: 0 }
  const ground = {}
  for (let i = 0; i < 400; i++) {
    const y = surfaceAt(x, z, 100, ground)
    slideRider(x, y, z, 0, 0.4, out)
    z += out.z
  }
  assert.ok(terrainAt(x, z) > 0.5, 'stayed on dry land')
  assert.ok(z > coastZ(x) - 30, 'got down the beach')
})

test('walls push the rider out and let it slide along them', () => {
  resetSolids()
  // inland in Copacabana, clear of the seafront's kerbs
  const X = 600, Z = -700
  addSolid(X, Z + 10, 10, 4, 0, 50) // a wall across the path, faces at z = Z + 8 and Z + 12
  const out = { x: 0, z: 0 }
  let x = X, z = Z + 5
  for (let i = 0; i < 30; i++) {
    slideRider(x, terrainAt(x, z), z, 0.1, 0.3, out)
    x += out.x
    z += out.z
  }
  assert.ok(z <= Z + 8 - RIDER_RADIUS + 1e-6, 'never entered the wall')
  assert.ok(x > X + 1, 'slid sideways along it')
  resetSolids()
})

test('roofs can be stood on, and walls block camera rays', () => {
  resetSolids()
  const t = terrainAt(40, 40)
  addSolid(40, 40, 6, 6, 0.4, t + 5)
  const g = {}
  assert.equal(surfaceAt(40, 40, t + 6, g), t + 5)
  assert.equal(g.roof, true)
  assert.ok(surfaceAt(40, 40, t + 1, g) < t + 1, 'a roof above reach is not ground')
  const d = rayDistance(30, t + 2, 40, 1, 0, 0, 20)
  assert.ok(d > 5 && d < 8)
  resetSolids()
})

test('a fast rider cannot skip through a thin pole', () => {
  resetSolids()
  addSolid(0, 10, 0.25, 0.25, 0, 50) // an umbrella pole
  const out = { x: 0, z: 0 }
  for (let start = 8; start < 8.5; start += 0.02) {
    let z = start
    for (let i = 0; i < 20; i++) {
      slideRider(0, terrainAt(0, z), z, 0, 28 / 60, out) // top speed, head on
      z += out.z
    }
    assert.ok(z < 10, `stopped in front of the pole (starting at ${start.toFixed(2)})`)
  }
  resetSolids()
})

test('a ramp can be ridden up from its foot and is a wall from its sides; a slab can be passed under', () => {
  resetSolids()
  const X = 600, Z = -700, t = terrainAt(X, Z)
  // a ramp 30 m long along x, rising 5 m to its east end, and a slab 5.5 m up across the way north of it
  addSolid(X, Z, 30, 3, 0, t + 5, 'bridge', { rise: 5 })
  addSolid(X - 30, Z, 3, 12, 0, t + 6, 'bridge', { bottom: t + 5.4 })
  const out = { x: 0, z: 0 }, g = {}
  // up it from the west end
  let x = X - 15.5, z = Z
  for (let i = 0; i < 230; i++) {
    const y = surfaceAt(x, z, surfaceAt(x, z, 100, g) + 0.5, g)
    slideRider(x, y, z, 0.12, 0, out)
    x += out.x
    z += out.z
  }
  const y = surfaceAt(x, z, t + 5.5, g)
  assert.ok(x > X + 10, `rode up it (${(x - X).toFixed(1)})`)
  assert.ok(Math.abs(y - (t + 5 * ((x - X + 15) / 30))) < 0.3, 'standing on its slope')
  assert.ok(g.nx < -0.1 && g.ny > 0.9, 'its normal leans back down the slope')
  // its side, from the ground beside its high end, is a wall
  x = X + 10; z = Z - 4
  for (let i = 0; i < 30; i++) { slideRider(x, terrainAt(x, z), z, 0, 0.12, out); x += out.x; z += out.z }
  assert.ok(z < Z - 1.5, 'stopped by its side')
  // under the slab, along the ground
  x = X - 30; z = Z - 8
  for (let i = 0; i < 100; i++) { slideRider(x, terrainAt(x, z), z, 0, 0.16, out); x += out.x; z += out.z }
  assert.ok(z > Z + 6, 'rode under the slab')
  assert.ok(surfaceAt(X - 30, Z, t + 7, g) > t + 5.9, 'and it can be stood on from above')
  resetSolids()
})
