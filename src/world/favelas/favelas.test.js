import test from 'node:test'
import assert from 'node:assert/strict'
import { cityCols, cityRows } from '../terrain.js'
import { planCity } from '../buildings.js'
import { planStreets, CELL } from '../streets.js'
import { terrainAt, TERRAIN_CELL } from '../terrainGrid.js'
import { buildFavelaWorld } from './favelaWorld.js'
import { KINDS } from './favelaPlan.js'
import { SUB } from './favelaGround.js'
import { routeDistance } from '../../delivery/route.js'

const city = planCity()
const built = new Float32Array(cityCols * cityRows)
for (const { i, top } of city.blocks) built[i] = top
const cells = new Uint8Array(cityCols * cityRows)
for (const i of city.plazas) cells[i] = CELL.square
for (const i of city.forecourts) cells[i] = CELL.forecourt
const world = buildFavelaWorld(built, planStreets(built, cells))
const { plan, ground, houses, spots } = world

test('Vidigal and Cantagalo get a network of every kind of street, and Vidigal Avenida Niemeyer', () => {
  for (const area of ['Vidigal', 'Cantagalo']) {
    const kinds = new Set(plan.roads.filter((r) => r.area === area).map((r) => r.kind))
    for (const k of ['main', 'lane', 'ladeira']) assert.ok(kinds.has(k), `${area} has a ${k}`)
  }
  assert.equal(plan.roads.filter((r) => r.kind === 'avenue').length, 1)
})

test('no street is steeper than its kind allows', () => {
  for (const r of plan.roads) {
    const limit = KINDS[r.kind].grade * 1.1 + 0.01
    for (let i = 1; i < r.pts.length; i++) {
      const g = Math.abs(r.pts[i].y - r.pts[i - 1].y) / (r.cum[i] - r.cum[i - 1])
      assert.ok(g <= limit, `${r.name} ${g.toFixed(3)} > ${limit.toFixed(3)} at ${i}`)
    }
  }
})

test('the rider stands on every street at its own height, junctions included', () => {
  let off = 0, n = 0
  for (const r of plan.roads) for (const p of r.pts) {
    n++
    if (Math.abs(ground.groundAt(p.x, p.z) - p.y) > 0.4) off++
  }
  assert.ok(off / n < 0.005, `${off} of ${n} road points off`)
})

test('the ground never comes up through a street, and meets the terrain mesh with no crack', () => {
  for (const r of plan.roads) for (let i = 0; i < r.pts.length; i += 2) {
    const p = r.pts[i], h = ground.patchAt(p.x, p.z)
    if (h === h) assert.ok(h < p.y, `${r.name} buried at ${i}`)
  }
  const fine = TERRAIN_CELL / SUB
  for (const p of ground.patches) for (let j = 0; j < p.fh; j++) for (let i = 0; i < p.fw; i++) {
    if (!p.edge[j * p.fw + i]) continue
    assert.ok(Math.abs(p.heights[j * p.fw + i] - terrainAt(p.x0 + i * fine, p.z0 + j * fine)) < 0.01)
  }
})

test('houses line the streets, never on one', () => {
  assert.ok(houses.doors.length > 500, `${houses.doors.length} street-front houses`)
  for (const s of houses.solids) assert.ok(ground.clearance(s.x, s.z) > 0, 'a house stands on a street')
})

test('favela addresses are reached up the streets from the city, and paid for the climb', () => {
  assert.ok(spots.length > 40)
  for (const s of spots) {
    assert.ok(Number.isFinite(s.climb) && s.climb > 0)
    assert.ok(Math.hypot(s.stop.x - s.via.x, s.stop.z - s.via.z) <= s.climb + 1, 'the climb is at least the straight line')
  }
  const up = spots.find((s) => s.favela === 'Cantagalo')
  const below = { stop: { x: up.via.x, z: up.via.z + 40 } }
  assert.ok(routeDistance(below, up) >= up.climb)
})
