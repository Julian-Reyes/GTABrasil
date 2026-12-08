import test from 'node:test'
import assert from 'node:assert/strict'
import { planCity, planDetails, districtAt, BUILDING_NAMES } from '../world/buildings.js'
import { planStreets, CELL } from '../world/streets.js'
import { planStreetProps } from '../world/streetProps.js'
import { planCoast } from '../world/coast.js'
import { cityCols, cityRows } from '../world/terrain.js'
import { planSpots, ALLOWED_DISTRICTS, CARGO_BY_NAME, clearOfSolids } from './spots.js'

const plan = planCity()
const details = planDetails(plan.buildings)
const built = new Float32Array(cityCols * cityRows)
const cells = new Uint8Array(cityCols * cityRows)
for (const { i, top } of plan.blocks) built[i] = top
for (const i of plan.plazas) cells[i] = CELL.square
for (const i of plan.forecourts) cells[i] = CELL.forecourt
const streets = planStreets(built, cells)
const props = planStreetProps(plan, details, streets)
const coast = planCoast(streets)
const solids = [...props.solids, ...coast.solids]
const input = { details, streets, districtAt, solids }
const spots = planSpots(input)

test('pickup and drop-off counts, kinds and districts', () => {
  assert.ok(spots.pickups.length >= 300 && spots.pickups.length <= 4500, `${spots.pickups.length} pickups`)
  assert.ok(spots.dropoffs.length >= 350 && spots.dropoffs.length <= 2000, `${spots.dropoffs.length} drop-offs`)
  for (const p of spots.pickups) {
    assert.equal(CARGO_BY_NAME[p.name], p.cargo)
    assert.ok(ALLOWED_DISTRICTS.includes(p.district))
  }
  for (const d of spots.dropoffs) {
    assert.ok(BUILDING_NAMES.includes(d.name))
    assert.ok(ALLOWED_DISTRICTS.includes(d.district))
  }
})

test('stops are clear of props and sit just beyond the kerb', () => {
  for (const spot of [...spots.pickups, ...spots.dropoffs]) {
    const s = details.storefronts[Number(spot.id.split(':')[1])]
    const nx = Math.sin(s.ry), nz = Math.cos(s.ry)
    const outward = (spot.stop.x - s.x) * nx + (spot.stop.z - s.z) * nz
    assert.ok(Math.abs(outward - (s.kerb ?? 3.4) - 1.2) < 1e-7, spot.id)
    assert.ok(clearOfSolids(spot.stop, solids, 0.9), spot.id)
  }
})

test('stable distinct ids and drop-offs at least 25 m apart', () => {
  const again = planSpots(input)
  const all = [...spots.pickups, ...spots.dropoffs]
  assert.deepEqual(again, spots)
  assert.equal(new Set(all.map((s) => s.id)).size, all.length)
  for (let i = 0; i < spots.dropoffs.length; i++) for (let j = i + 1; j < spots.dropoffs.length; j++) {
    const a = spots.dropoffs[i].stop, b = spots.dropoffs[j].stop
    assert.ok(Math.hypot(a.x - b.x, a.z - b.z) >= 25 - 1e-8)
  }
})
