import test from 'node:test'
import assert from 'node:assert/strict'
import { planCity, planDetails, SHOP_KIND } from './buildings.js'
import { planStreetProps } from './streetProps.js'
import { planStreets, CELL } from './streets.js'
import { cityCols, cityRows } from './terrain.js'

const plan = planCity()
const details = planDetails(plan.buildings)
const built = new Float32Array(cityCols * cityRows)
for (const { i, top } of plan.blocks) built[i] = top
const cells = new Uint8Array(cityCols * cityRows)
for (const i of plan.plazas) cells[i] = CELL.square
for (const i of plan.forecourts) cells[i] = CELL.forecourt
const props = planStreetProps(plan, details, planStreets(built, cells))

// the ground floor's footprint, turned with the building if it faces the sea at an angle
const insideBuilding = (x, z) => plan.buildings.some((b) => {
  const g = b.groundBox
  const c = Math.cos(b.ry || 0), s = Math.sin(b.ry || 0)
  const dx = x - g.x, dz = z - g.z
  const lx = dx * c - dz * s, lz = dx * s + dz * c
  return Math.abs(lx) < g.sx / 2 - 0.05 && Math.abs(lz) < g.sz / 2 - 0.05
})

test('the same props on every load', () => {
  const again = planStreetProps(plan, details, planStreets(built, cells))
  for (const k of Object.keys(props)) assert.equal(again[k].length, props[k].length, k)
  assert.deepEqual(again.tables[7], props.tables[7])
})

test('there is life on the sidewalks', () => {
  assert.ok(props.tables.length > 300, `${props.tables.length} bar tables`)
  assert.ok(props.chairs.length >= props.tables.length * 2)
  assert.ok(props.motos.length > 300, `${props.motos.length} parked bikes`)
  assert.ok(props.bins.length > 1000 && props.kiosks.length > 50)
  assert.ok(props.trees.length > 1500, `${props.trees.length} street trees`)
  assert.ok(props.cars.length > 500 && props.lights.length > 500, `${props.cars.length} parked cars, ${props.lights.length} street lights`)
  assert.ok(props.fruit.length > 100 && props.crates.length >= props.fruit.length)
})

test('nothing stands inside a building', () => {
  for (const k of ['tables', 'chairs', 'crates', 'boards', 'motos', 'bins', 'kiosks', 'cars', 'lights', 'trees']) {
    for (const it of props[k]) assert.ok(!insideBuilding(it.x, it.z), `a ${k} item is inside a building`)
  }
})

test('tables only stand outside bars and bakeries, crates outside grocers', () => {
  const near = (it, kinds) => details.storefronts.some((s) => kinds.includes(s.kind) && !s.closed && Math.hypot(s.x - it.x, s.z - it.z) < s.sx / 2 + 1.6)
  for (const t of props.tables) assert.ok(near(t, [SHOP_KIND.bar, SHOP_KIND.bakery]))
  for (const c of props.fruit) assert.ok(near(c, [SHOP_KIND.grocer]))
})

test('kiosks, parked bikes and crate rows are solid', () => {
  assert.ok(props.solids.length >= props.kiosks.length + props.motos.length, 'one solid per kiosk and bike, plus the crate rows')
})

test('parked cars: a model each, real sizes, yellow taxis, never overlapping', async () => {
  const { CAR_MODELS, MODEL } = await import('./cars/carModels.js')
  const models = new Set(props.cars.map((c) => c.model))
  assert.equal(models.size, CAR_MODELS.length, 'every model appears')
  const taxis = props.cars.filter((c) => c.model === MODEL.taxi)
  assert.ok(taxis.length > 30 && taxis.every((c) => c.c === 0xf2c418), `${taxis.length} taxis, all yellow`)
  // each car's solid is its own model's footprint
  for (const c of props.cars) {
    const m = CAR_MODELS[c.model]
    assert.ok(props.solids.some((s) => s.x === c.x && s.z === c.z && Math.abs(s.sz - m.length) < 1e-9), 'a solid the size of the car')
  }
  // no two cars' footprints overlap
  const grid = new Map()
  for (const c of props.cars) {
    const k = `${Math.floor(c.x / 10)},${Math.floor(c.z / 10)}`
    if (!grid.has(k)) grid.set(k, [])
    grid.get(k).push(c)
  }
  for (const c of props.cars) {
    const [gx, gz] = [Math.floor(c.x / 10), Math.floor(c.z / 10)]
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      for (const o of grid.get(`${gx + i},${gz + j}`) || []) {
        if (o === c) continue
        const along = Math.abs((o.x - c.x) * Math.sin(c.ry) + (o.z - c.z) * Math.cos(c.ry))
        const across = Math.abs((o.x - c.x) * Math.cos(c.ry) - (o.z - c.z) * Math.sin(c.ry))
        const reach = (CAR_MODELS[c.model].length + CAR_MODELS[o.model].length) / 2
        assert.ok(across > 1.6 || along > reach - 0.05, 'two parked cars overlap')
      }
    }
  }
})
