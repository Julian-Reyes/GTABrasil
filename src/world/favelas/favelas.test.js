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

test('a steeper, more direct street climbs from Leblon into Vidigal, along a band of houses high on the face looking at Leblon', () => {
  const ladeira = plan.roads.find((r) => r.kind === 'steep')
  assert.ok(ladeira, 'the Ladeira dos Dois Irmãos')
  const start = ladeira.pts[0], niemeyer = plan.roads.find((r) => r.kind === 'avenue')
  assert.ok(start.x > -1300 && start.y < 10, 'it starts down in Leblon')
  assert.ok(ladeira.to && plan.roads[ladeira.to.road].area === 'Vidigal' && plan.roads[ladeira.to.road].kind !== 'avenue', 'it ends on a Vidigal street')
  assert.ok(ladeira.length < niemeyer.length * 0.8, `${ladeira.length.toFixed(0)} m against Niemeyer's ${niemeyer.length.toFixed(0)}`)
  let steepest = 0
  for (let i = 1; i < ladeira.pts.length; i++) steepest = Math.max(steepest, Math.abs(ladeira.pts[i].y - ladeira.pts[i - 1].y) / (ladeira.cum[i] - ladeira.cum[i - 1]))
  assert.ok(steepest > KINDS.main.grade, 'steeper than the main roads')
  // a band, not the whole face: only high up, wrapping round to the main part
  const face = plan.areas.find((a) => a.lobe === 'leblon'), main = plan.areas.find((a) => a.name === 'Vidigal' && !a.lobe)
  const onFace = houses.solids.filter((s) => Math.hypot(s.x - face.x, s.z - face.z) < face.r && Math.hypot(s.x - main.x, s.z - main.z) >= main.r)
  assert.ok(onFace.length > 150 && onFace.length < 400, `${onFace.length} houses on the face looking at Leblon`)
  for (const s of onFace) assert.ok(ground.patchAt(s.x, s.z) >= face.hMin - 3, 'no house below the band')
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

test('every street is joined to the rest of its favela, so each is one network you can ride all of', () => {
  const parent = plan.roads.map((r) => r.id)
  const find = (i) => (parent[i] === i ? i : (parent[i] = find(parent[i])))
  for (const r of plan.roads) for (const end of [r.from, r.to]) if (end) parent[find(r.id)] = find(end.road)
  for (const area of ['Vidigal', 'Cantagalo']) {
    const roots = new Set(plan.roads.filter((r) => r.area === area).map((r) => find(r.id)))
    assert.equal(roots.size, 1, `${area} is in ${roots.size} pieces`)
  }
})

test('the band of houses facing Leblon has streets of its own, up through the houses', () => {
  const face = plan.areas.find((a) => a.lobe === 'leblon'), main = plan.areas.find((a) => a.name === 'Vidigal' && !a.lobe)
  const onFace = (p) => Math.hypot(p.x - face.x, p.z - face.z) < face.r && Math.hypot(p.x - main.x, p.z - main.z) >= main.r && p.y >= face.hMin - 3
  const metres = plan.roads.reduce((m, r) => m + 2 * r.pts.filter(onFace).length, 0)
  assert.ok(metres > 1200, `${metres} m of street in the band`)
  const levels = new Set(plan.roads.filter((r) => r.kind === 'lane' && r.pts.some(onFace)).map((r) => Math.round(r.pts[0].y / 8)))
  assert.ok(levels.size >= 3, 'terraces at several heights')
  // and nearly every house there is on or close to one
  const near = houses.solids.filter((s) => onFace({ ...s, y: ground.patchAt(s.x, s.z) }))
  assert.ok(near.filter((s) => ground.clearance(s.x, s.z) < 20).length / near.length > 0.9)
})

test('poles, cables and parked bikes line the favela streets, off the road itself', () => {
  const { life } = world
  assert.ok(life.poles.length + life.lampPoles.length > 400, 'poles down the streets')
  assert.ok(life.wires.length / 6 > 20000, 'the tangle of cables')
  assert.ok(life.motos.length > 150 && life.awnings.length > 100 && life.signs.length > 150)
  for (const p of [...life.poles, ...life.lampPoles]) {
    const c = ground.clearance(p.x, p.z)
    assert.ok(c > 0.1 && c < 0.45, `a pole ${c.toFixed(2)} m from the road edge`)
  }
  // bikes at the edge of the road, on it
  for (const m of life.motos) assert.ok(ground.clearance(m.x, m.z) < 0 && ground.clearance(m.x, m.z) > -0.8)
  for (let i = 0; i < life.wires.length; i++) assert.ok(Number.isFinite(life.wires[i]))
})
