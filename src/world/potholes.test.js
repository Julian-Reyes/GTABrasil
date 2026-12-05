import test from 'node:test'
import assert from 'node:assert/strict'
import { planCity } from './buildings.js'
import { planStreets, CELL, CROSSWALK, PARKING } from './streets.js'
import { CITY, cityCols, cityRows } from './terrain.js'
import { planPotholes } from './potholes.js'
import { setPotholes, potholeAt } from './potholeWorld.js'
import { Rider } from '../bike/rider.js'
import { groundAt } from './collide.js'
import { stepCargo, freshCargo } from '../delivery/cargo.js'

const plan = planCity()
const built = new Float32Array(cityCols * cityRows)
for (const { i, top } of plan.blocks) built[i] = top
const cells = new Uint8Array(cityCols * cityRows)
for (const i of plan.forecourts) cells[i] = CELL.forecourt
const streets = planStreets(built, cells)
const roads = [{ kind: 'lane', half: 1.8, pts: Array.from({ length: 101 }, (_, i) => ({ x: 5000 + i * 2, y: 40, z: 5000 })), cum: Array.from({ length: 101 }, (_, i) => i * 2) }]
const holes = planPotholes(streets, roads)

test('potholes lie in the traffic lanes, clear of the parking strip and the junctions', () => {
  const city = holes.filter((p) => p.road === 'street')
  assert.ok(city.length > 300, `${city.length} in the city`)
  const W = cityCols + 1
  for (const p of city) {
    const ns = p.ry === 0
    const c = Math.round((p.x - CITY.x0) / CITY.cell), r = Math.round((p.z - CITY.z0) / CITY.cell)
    const st = ns ? streets.ns[c] : streets.ew[r]
    const lat = ns ? p.x - (CITY.x0 + c * CITY.cell) : p.z - (CITY.z0 + r * CITY.cell)
    assert.ok(lat > -st.half + (st.park < 0 ? PARKING : 0) && lat < st.half - (st.park > 0 ? PARKING : 0), 'in the lanes')
    const along = ns ? p.z - CITY.z0 : p.x - CITY.x0
    const toJunction = Math.min(along % CITY.cell, CITY.cell - (along % CITY.cell))
    assert.ok(toJunction > 5 + CROSSWALK.to, 'clear of the junction and its zebra')
    const row = Math.floor((p.z - CITY.z0) / CITY.cell), col = Math.floor((p.x - CITY.x0) / CITY.cell)
    assert.ok(ns ? streets.vEdges[row * W + c] : streets.hEdges[r * cityCols + col], 'on a street that exists')
  }
  // and more often up the favelas' lanes than down the city's side streets
  const lane = holes.filter((p) => p.road === 'lane')
  assert.ok(lane.length >= 3 && lane.length <= 10, `${lane.length} along 200 m of lane`)
  for (const p of lane) assert.ok(Math.abs(p.z - 5000) < 1.8 && p.x > 5000 && p.x < 5200)
  assert.deepEqual(planPotholes(streets, roads), holes, 'the same every time')
})

test('a wheel in a pothole jolts the bike once a wheel, harder the faster it goes, and knocks the cargo', () => {
  const ride = (speed) => {
    const rider = new Rider({ x: 350, z: -440, heading: Math.PI })
    rider.teleport(350, -440, Math.PI) // up a Copacabana side street, northwards
    setPotholes([{ x: 350, y: groundAt(350, -446), z: -446, r: 0.5 }])
    const cargo = freshCargo()
    let jolts = 0, worst = 0
    rider.speed = speed
    for (let i = 0; i < 90; i++) {
      rider.step(1 / 60, { throttle: 0.3, brake: 0, steer: 0 })
      if (rider.sample.pothole > 0) { jolts++; worst = Math.max(worst, rider.sample.pothole) }
      stepCargo(cargo, rider.sample, 'drinks')
    }
    setPotholes([])
    return { jolts, worst, cargo, bounced: rider.bumpY !== 0 }
  }
  assert.equal(potholeAt(350, -446, 0), -1, 'none until they are set')
  const crawl = ride(2), slow = ride(6), fast = ride(14)
  assert.equal(crawl.jolts, 0, 'rolled through at walking pace')
  assert.equal(fast.jolts, 2, 'front wheel, then rear')
  assert.ok(fast.worst > slow.worst && slow.worst > 0)
  assert.ok(fast.bounced)
  const knock = fast.cargo.events.filter((e) => e.what === 'Pothole')
  assert.equal(knock.length, 1, 'both wheels count as one knock')
  assert.ok(fast.cargo.condition < 0.95 && fast.cargo.condition > 0.8, `drinks at ${fast.cargo.condition.toFixed(2)}`)
})
