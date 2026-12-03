import test from 'node:test'
import assert from 'node:assert/strict'
import { planCity } from './buildings.js'
import { planStreets, ROAD_HALF, PARKING, pavingAt, PAVING, CELL } from './streets.js'
import { SIDEWALK, blockEdges } from './streetGrid.js'
import { CITY, cityCols, cityRows } from './terrain.js'

const plan = planCity()
const built = new Float32Array(cityCols * cityRows)
for (const { i, top } of plan.blocks) built[i] = top
const cells = new Uint8Array(cityCols * cityRows)
for (const i of plan.plazas) cells[i] = CELL.square
for (const i of plan.forecourts) cells[i] = CELL.forecourt
const streets = planStreets(built, cells)
const isBuilt = (c, r) => c >= 0 && r >= 0 && c < cityCols && r < cityRows && built[r * cityCols + c] > 0

test('streets are real widths: side streets 10 m, main streets and avenues 13 m, 3 m sidewalks', () => {
  assert.equal(ROAD_HALF, 5)
  assert.equal(SIDEWALK, 3)
  for (const [c, s] of streets.ns.entries()) assert.equal(s.half, s.major ? 6.5 : 5, `street ${c}`)
  for (const [r, s] of streets.ew.entries()) assert.equal(s.half, s.major ? 6.5 : 5, `street ${r}`)
  // the road and both sidewalks fill exactly the gap between two blocks' building lines
  for (let c = 1; c < cityCols; c++) {
    const gap = CITY.cell - blockEdges(c - 1, 5).e - blockEdges(c, 5).w
    assert.ok(Math.abs(gap - 2 * (streets.ns[c].half + SIDEWALK)) < 1e-9)
  }
})

test('every lane is a real lane width once the parked cars have their strip', () => {
  for (const s of [...streets.ns, ...streets.ew]) {
    const travel = 2 * s.half - (s.park ? PARKING : 0)
    const lane = travel / (s.oneWay ? s.lanes : 2 * s.lanes)
    assert.ok(lane >= 3.2 && lane <= 3.9, `a ${lane.toFixed(2)} m lane`)
  }
})

test('the streets are the same on every load', () => {
  const again = planStreets(built, cells)
  assert.deepEqual(again.arms, streets.arms)
  assert.deepEqual(again.ew, streets.ew)
})

test('streets along the coast are one-way, in alternating directions', () => {
  for (let r = 0; r < streets.ew.length; r++) {
    assert.ok(streets.ew[r].oneWay)
    if (r > 0) assert.equal(streets.ew[r].dir, -streets.ew[r - 1].dir)
  }
  assert.ok(streets.ns.every((s) => !s.oneWay), 'streets down to the beach run both ways')
  assert.ok(streets.ns.some((s) => s.major) && streets.ew.some((s) => s.major))
})

test('zebra crossings only on streets that exist, at real junctions, and at every main one', () => {
  const W = streets.width
  let count = 0
  for (let r = 0; r <= cityRows; r++) {
    for (let c = 0; c <= cityCols; c++) {
      const arms = [0, 1, 2, 3].map((k) => streets.arms[(r * W + c) * 4 + k] > 0)
      const n = arms.filter(Boolean).length
      const major = streets.ns[c].major || streets.ew[r].major
      for (let k = 0; k < 4; k++) {
        const zebra = streets.arms[(r * W + c) * 4 + k] === 2 ? 1 : 0
        if (zebra) {
          count++
          assert.ok(arms[k], 'a zebra on a street that is not there')
          assert.ok(n >= 3, 'a zebra away from a junction')
        }
        if (major && arms[k] && n >= 3) assert.equal(zebra, 1, 'main junctions are fully marked')
      }
    }
  }
  assert.ok(count > 500, `only ${count} crossings`)
})

test('a street along every side of every block, except toward the seafront forecourt', () => {
  const fore = (c, r) => c >= 0 && r >= 0 && c < cityCols && r < cityRows && cells[r * cityCols + c] === CELL.forecourt
  for (const { i } of plan.blocks) {
    const c = i % cityCols, r = Math.floor(i / cityCols)
    assert.ok(streets.vEdges[r * (cityCols + 1) + c] && streets.vEdges[r * (cityCols + 1) + c + 1], 'east and west sides')
    assert.equal(streets.hEdges[r * cityCols + c], fore(c, r - 1) ? 0 : 1, 'north side')
    assert.equal(streets.hEdges[(r + 1) * cityCols + c], fore(c, r + 1) ? 0 : 1, 'south side')
  }
  // the north–south streets carry on across the forecourts toward the beach
  let through = 0
  for (const i of plan.forecourts) {
    const c = i % cityCols, r = Math.floor(i / cityCols)
    if (streets.vEdges[r * (cityCols + 1) + c] || streets.vEdges[r * (cityCols + 1) + c + 1]) through++
  }
  assert.ok(through > 20, `only ${through} forecourts have a street through them`)
})

test('each neighbourhood paves its sidewalks its own way', () => {
  const copa = plan.buildings.find((b) => b.x > 600 && b.x < 900 && b.z > -450)
  assert.ok(copa)
  assert.equal(pavingAt(copa.x, copa.z), PAVING.copacabana)
  assert.ok(Object.values(PAVING).includes(pavingAt(CITY.x0 + 10, CITY.z0 + 10)))
})
