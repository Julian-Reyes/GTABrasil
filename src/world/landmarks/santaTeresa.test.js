import { test } from 'node:test'
import assert from 'node:assert/strict'
import { planCity, blockSites } from '../buildings.js'
import { planStreets } from '../streets.js'
import { cityCols, cityRows, SANTA_TERESA } from '../terrain.js'
import { KINDS, cityMask } from '../favelas/favelaPlan.js'
import { steepest, tightestRadius } from '../favelas/roadDesign.js'
import { buildFavelaWorld } from '../favelas/favelaWorld.js'
import { santaTeresa, stArea, ST_AREA } from './santaTeresa.js'

const plan = planCity()
const top = new Float32Array(cityCols * cityRows), cells = new Uint8Array(cityCols * cityRows)
for (const { i, top: t } of plan.blocks) top[i] = t
for (const i of plan.plazas) cells[i] = 1
for (const i of plan.forecourts) cells[i] = 2
const streets = planStreets(top, cells)
const world = buildFavelaWorld(top, streets, { why: blockSites().why, buildings: plan.buildings })
const st = santaTeresa()
const city = cityMask(top, streets)

test('Santa Teresa has its main street, its largos, streets up from the city and lanes', () => {
  const names = st.roads.map((r) => r.name)
  assert.ok(names.filter((n) => n === 'Rua Almirante Alexandrino').length >= 1)
  for (const largo of ['Largo do Curvelo', 'Largo dos Guimarães']) assert.ok(st.pads.some((p) => p.largo === largo), largo)
  // up from the city on both sides of the hill
  const climbs = st.roads.filter((r) => r.kind === 'bairro' && !r.from)
  assert.ok(climbs.length >= 2, `${climbs.length} streets up from the city`)
  assert.ok(climbs.some((r) => r.pts[0].z < SANTA_TERESA[3][1]) && climbs.some((r) => r.pts[0].z > SANTA_TERESA[3][1]), 'from the north and the south')
  assert.ok(st.roads.filter((r) => r.kind === 'ladeira').length >= 4, 'lanes off them')
  assert.ok(st.roads.every((r) => r.area === ST_AREA))
})

test('its streets can be ridden, are one network, and the edge roads keep off the hill', () => {
  const ids = new Set(st.roads.map((r) => r.id))
  for (const r of st.roads) {
    assert.ok(steepest(r.pts, r.pts.map((p) => p.y)) <= KINDS[r.kind].grade * 1.1, `${r.name} too steep`)
    assert.ok(tightestRadius(r.pts) >= 4.5, `${r.name} bends too tightly`)
    // each joins another of its streets, or the city
    if (r.from) assert.ok(ids.has(r.from.road), `${r.name} leaves one of Santa Teresa's streets`)
    else assert.ok([[0, 0], [3, 0], [-3, 0], [0, 3], [0, -3]].some(([dx, dz]) => city(r.pts[0].x + dx, r.pts[0].z + dz, 1)) || st.pads.some((p) => p.largo === 'Largo do Curvelo' && Math.hypot(r.pts[0].x - p.x, r.pts[0].z - p.z) < p.r + 2), `${r.name} starts at a kerb or the Curvelo`)
  }
  // ids straight after the favelas', and the edge roads after them, none climbing Santa Teresa's hill
  assert.equal(Math.min(...ids), world.plan.roads.findIndex((r) => r.area === ST_AREA))
  for (const r of world.edgeRoads) assert.ok(r.pts.filter((p) => stArea(p.x, p.z)).length < 10, `${r.name} climbs Santa Teresa`)
})

test('its houses stand off the streets and each other, on the hill, each turned to its street', () => {
  assert.ok(st.houses.length >= 150, `${st.houses.length} houses`)
  const kinds = new Set(st.houses.map((h) => h.kind))
  for (const k of ['sobrado', 'casarao', 'casa']) assert.ok(kinds.has(k), k)
  const corners = (h) => {
    const c = Math.cos(h.ry), s = Math.sin(h.ry), out = []
    for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1], [0, 0]]) out.push([h.x + c * u * h.w / 2 + s * v * h.d / 2, h.z - s * u * h.w / 2 + c * v * h.d / 2])
    return out
  }
  for (const h of st.houses) {
    for (const [x, z] of corners(h)) {
      assert.ok(world.ground.clearance(x, z) > 0.3, 'a house on a street')
      assert.ok(!city(x, z, 1), 'a house in the city')
    }
    // the front (local +z) faces its street, at most a garden away
    const fx = h.x + Math.sin(h.ry) * (h.d / 2 + 1.5), fz = h.z + Math.cos(h.ry) * (h.d / 2 + 1.5)
    assert.ok(world.ground.clearance(fx, fz) < 9, 'a house turned away from its street')
  }
  // and nearly always nearer the street than its back is (a few stand between two streets, a hairpin behind them)
  const away = st.houses.filter((h) => {
    const f = world.ground.clearance(h.x + Math.sin(h.ry) * (h.d / 2 + 1.5), h.z + Math.cos(h.ry) * (h.d / 2 + 1.5))
    return !(f < world.ground.clearance(h.x - Math.sin(h.ry) * (h.d / 2 + 1.5), h.z - Math.cos(h.ry) * (h.d / 2 + 1.5)))
  })
  assert.ok(away.length <= st.houses.length * 0.03, `${away.length} houses with their backs to a street`)
  // no two overlap (their middles at least half a house apart)
  for (let i = 0; i < st.houses.length; i++) for (let j = i + 1; j < st.houses.length; j++) {
    const a = st.houses[i], b = st.houses[j]
    assert.ok(Math.hypot(a.x - b.x, a.z - b.z) > Math.min(a.w, a.d, b.w, b.d) / 2, 'two houses on top of each other')
  }
  assert.ok(st.trees.length > 50 && st.lamps.length > 20 && st.tables.length > 0)
  for (const s of st.solids) assert.ok(Number.isFinite(s.top) && s.sx > 0 && s.sz > 0)
})
