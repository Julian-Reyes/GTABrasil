import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cityReach, cityEdge, fringeTrees, FAR } from './cityEdge.js'
import { blockSites, planCity, WHY } from './buildings.js'
import { CITY, cityCols, cityRows, favelaAt } from './terrain.js'

const centre = (i) => ({ x: CITY.x0 + ((i % cityCols) + 0.5) * CITY.cell, z: CITY.z0 + (Math.floor(i / cityCols) + 0.5) * CITY.cell })

test('the city is one place: no lone blocks out on the hillside', () => {
  const { kind, why } = blockSites()
  const at = (c, r) => c >= 0 && r >= 0 && c < cityCols && r < cityRows && kind[r * cityCols + c]
  let lone = 0
  for (let r = 0; r < cityRows; r++) {
    for (let c = 0; c < cityCols; c++) {
      if (!kind[r * cityCols + c]) continue
      const neighbours = at(c - 1, r) + at(c + 1, r) + at(c, r - 1) + at(c, r + 1)
      let bySea = false
      for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
        const w = why[(r + dr) * cityCols + c + dc]
        if (w === WHY.sea || w === WHY.seafront) bySea = true
      }
      if (neighbours === 0 && !bySea) lone++
    }
  }
  assert.equal(lone, 0)
})

test('reach is zero on the city, grows away from it, and the edge wanders', () => {
  const { kind } = blockSites()
  const built = [...kind.keys()].filter((i) => kind[i])
  for (const i of built.slice(0, 50)) {
    const { x, z } = centre(i)
    assert.ok(cityReach(x, z) < 1)
  }
  assert.equal(cityReach(-3300, -2200), FAR, 'far out in the forest')
  // along a straight line past the edge, the wobbled edge doesn't stay a fixed distance from the grid
  const diffs = []
  for (let x = -1500; x < -900; x += 20) diffs.push(cityEdge(x, -1330) - cityReach(x, -1330))
  assert.ok(Math.max(...diffs) - Math.min(...diffs) > 8)
})

test('houses spill over the last street onto the hillside, and the last row there is lower', () => {
  const plan = planCity()
  const { why } = blockSites()
  const spill = plan.buildings.filter((b) => b.edge === 'spill')
  const fringe = plan.buildings.filter((b) => b.edge === 'fringe')
  assert.ok(spill.length > 40, `${spill.length} houses over the last street`)
  assert.ok(fringe.length > 40)
  for (const b of spill) {
    const c = Math.floor((b.x - CITY.x0) / CITY.cell), r = Math.floor((b.z - CITY.z0) / CITY.cell)
    assert.equal(why[r * cityCols + c], WHY.hill, 'on a hillside block')
    assert.ok(b.floors <= 4)
  }
  const mean = (l) => l.reduce((a, b) => a + b.floors, 0) / l.length
  const inner = plan.buildings.filter((b) => !b.edge && !b.ry)
  assert.ok(mean(fringe) < mean(inner) * 0.75, `fringe ${mean(fringe).toFixed(1)} vs ${mean(inner).toFixed(1)} storeys`)
})

test('a belt of trees at the foot of the hills, off the streets and the favelas', () => {
  const trees = fringeTrees()
  assert.ok(trees.length > 1500, `${trees.length} trees`)
  for (const t of trees) {
    assert.ok(cityReach(t.x, t.z) >= 11, 'past the last street and its far sidewalk')
    assert.ok(!favelaAt(t.x, t.z, 0, t.y))
  }
})
