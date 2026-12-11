import test from 'node:test'
import assert from 'node:assert/strict'
import { planCity, planDetails, districtAt, SHOP_KIND } from './buildings.js'
import { planStreetProps } from './streetProps.js'
import { planStreets, CELL, CROSSWALK } from './streets.js'
import { CITY, cityCols, cityRows } from './terrain.js'
import { SIDEWALK } from './streetGrid.js'
import { N, SPANS, deckHeight, planCoast, toCoast } from './coast.js'
import { CLUTTER_SIZE } from './streetClutter.js'
import { CLUTTER_GEOMETRIES } from './streetClutterMeshes.js'
import { clearOfSolids, planSpots } from '../delivery/spots.js'

const plan = planCity()
const details = planDetails(plan.buildings)
const built = new Float32Array(cityCols * cityRows)
for (const { i, top } of plan.blocks) built[i] = top
const cells = new Uint8Array(cityCols * cityRows)
for (const i of plan.plazas) cells[i] = CELL.square
for (const i of plan.forecourts) cells[i] = CELL.forecourt
const streets = planStreets(built, cells)
const coast = planCoast(streets)
const props = planStreetProps(plan, details, streets, null, coast)
const { clutter } = props
const legacySolids = props.solids.slice(0, -clutter.solids.length)

// the ground floor's footprint, turned with the building if it faces the sea at an angle
const insideBuilding = (x, z) => plan.buildings.some((b) => {
  const g = b.groundBox
  const c = Math.cos(b.ry || 0), s = Math.sin(b.ry || 0)
  const dx = x - g.x, dz = z - g.z
  const lx = dx * c - dz * s, lz = dx * s + dz * c
  return Math.abs(lx) < g.sx / 2 - 0.05 && Math.abs(lz) < g.sz / 2 - 0.05
})

test('the same props on every load', () => {
  const again = planStreetProps(plan, details, streets, null, coast)
  for (const k of Object.keys(props)) assert.equal(again[k].length, props[k].length, k)
  assert.deepEqual(again.tables[7], props.tables[7])
  assert.deepEqual(again.clutter, clutter)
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

function gaps(items) {
  return items.flatMap((p, i) => i > 0 && p.run === items[i - 1].run ? [p.along - items[i - 1].along] : [])
}

test('shelters follow major streets and the seafront at bus-stop intervals', () => {
  assert.ok(clutter.shelters.length > 70)
  assert.ok(clutter.stopPoles.length > 100)
  const shelterGaps = gaps(clutter.shelters)
  assert.ok(shelterGaps.length > 8)
  assert.ok(shelterGaps.every((g) => g >= 350))
  assert.ok(shelterGaps.filter((g) => g <= 450).length >= shelterGaps.length * 0.85)
  for (const [kind, major] of [['shelters', true], ['stopPoles', false]]) {
    for (const p of clutter[kind]) {
      const [axis, line, side] = p.run.split(':')
      if (axis === 'coast') { assert.ok(major); continue }
      const street = streets[axis][Number(line)]
      assert.equal(street.major, major)
      assert.notEqual(street.park, Number(side))
      const ew = axis === 'ew'
      const from = ew ? CITY.x0 : CITY.z0
      const cross = ew ? streets.ns : streets.ew
      const i = Math.floor((p.along - from) / CITY.cell)
      const u = p.along - from - CITY.cell * i
      const half = CLUTTER_SIZE[kind][0] / 2
      assert.ok(u - half > cross[i].half + CROSSWALK.stop)
      assert.ok(CITY.cell - u - half > cross[i + 1].half + CROSSWALK.stop)
    }
  }
})

test('pole bins fill gaps at roughly 70 m intervals on the seafront', () => {
  const bins = clutter.poleBins.filter((p) => p.run.startsWith('coast:'))
  const spacing = gaps(bins)
  assert.ok(spacing.length > 20)
  assert.ok(spacing.every((g) => g >= 58))
  assert.ok(spacing.filter((g) => g >= 60 && g <= 80).length >= spacing.length * 0.7)
  assert.ok(new Set(bins.map((p) => p.c)).size === 2)
})

function footprint(p, w, d) {
  const c = Math.cos(p.ry || 0), s = Math.sin(p.ry || 0)
  return [-w / 2, w / 2].flatMap((x) => [-d / 2, d / 2].map((z) => ({
    x: p.x + x * c + z * s,
    z: p.z - x * s + z * c,
  })))
}

test('the entire clutter footprint stays on its sidewalk, away from avenue mouths', () => {
  for (const [kind, [w, d]] of Object.entries(CLUTTER_SIZE)) {
    assert.ok(clutter[kind].length > 20, kind)
    for (const p of clutter[kind]) {
      const corners = footprint(p, w, d)
      const [axis, line, side] = p.run.split(':')
      if (axis === 'coast') {
        const si = Number(line)
        const { t, n } = toCoast(p.x, p.z)
        assert.ok(Math.abs(p.y - deckHeight(si, t, n, coast)) < 0.01)
        for (const point of corners) {
          const q = toCoast(point.x, point.z)
          assert.ok(q.ok && q.t > SPANS[si].t0 && q.t < SPANS[si].t1, kind)
          assert.ok(q.n > N.sidewalk && q.n < N.end, kind)
          assert.ok(coast.spans[si].openings.every((o) => Math.abs(o.t - q.t) > o.half), kind)
        }
      } else {
        const ew = axis === 'ew'
        const centre = (ew ? CITY.z0 : CITY.x0) + Number(line) * CITY.cell
        const kerb = streets[axis][Number(line)].half
        assert.ok(corners.every((q) => {
          const across = ((ew ? q.z : q.x) - centre) * Number(side)
          return across > kerb && across < kerb + SIDEWALK
        }), kind)
      }
    }
  }
})

test('clutter clears existing solids, garage aprons and neighbouring props', () => {
  // Project both footprints onto each box's axes.
  function intersects(a, b) {
    for (const ry of [a.ry || 0, b.ry || 0]) {
      for (const angle of [ry, ry + Math.PI / 2]) {
        const c = Math.cos(angle), s = Math.sin(angle)
        const pa = a.points.map((p) => p.x * c - p.z * s)
        const pb = b.points.map((p) => p.x * c - p.z * s)
        if (Math.max(...pa) <= Math.min(...pb) || Math.max(...pb) <= Math.min(...pa)) return false
      }
    }
    return true
  }
  const garages = details.storefronts.filter(({ kind }) => kind === SHOP_KIND.garage).map((g) => ({
    x: g.x + 2.3 * Math.sin(g.ry), z: g.z + 2.3 * Math.cos(g.ry),
    ry: g.ry, sx: g.sx + 0.6, sz: 5,
  }))
  const buckets = new Map()
  function visit(p, w, d, check) {
    const reach = Math.hypot(w, d) / 2
    const b = { ry: p.ry, points: footprint(p, w, d) }
    for (let x = Math.floor((p.x - reach) / 12); x <= Math.floor((p.x + reach) / 12); x++) {
      for (let z = Math.floor((p.z - reach) / 12); z <= Math.floor((p.z + reach) / 12); z++) {
        const key = `${x},${z}`
        if (!buckets.has(key)) buckets.set(key, [])
        const list = buckets.get(key)
        if (check) assert.ok(list.every((o) => !intersects(b, o)), `obstruction at ${p.x}, ${p.z}`)
        list.push(b)
      }
    }
  }

  for (const s of [...legacySolids, ...coast.solids, ...details.solids, ...garages, ...plan.buildings]) {
    visit(s, s.sx, s.sz, false)
  }
  for (const [kind, w, d] of [['tables', 0.7, 0.7], ['chairs', 0.42, 0.44], ['bins', 0.36, 0.74]]) {
    for (const p of props[kind]) visit(p, w, d, false)
  }
  for (const [kind, [w, d]] of Object.entries(CLUTTER_SIZE)) {
    for (const p of clutter[kind]) visit(p, w, d, true)
  }
})

test('clutter solids match the furniture and preserve the existing delivery stops', () => {
  assert.deepEqual(props.solids.slice(legacySolids.length), clutter.solids)
  for (const [kind, [w, d, h]] of Object.entries(CLUTTER_SIZE)) {
    for (const p of clutter[kind]) {
      const local = clutter.solids.filter((s) => {
        const dx = s.x - p.x, dz = s.z - p.z
        const c = Math.cos(p.ry), sn = Math.sin(p.ry)
        return s.ry === p.ry && Math.abs(dx * c - dz * sn) <= w / 2
          && Math.abs(dx * sn + dz * c) <= d / 2
      })
      if (kind === 'bags') assert.equal(local.length, 0)
      else if (kind === 'shelters') {
        assert.equal(local.length, 5)
        assert.ok(local.every((s) => s.top <= p.y + h && s.sx <= w && s.sz <= d))
        const opening = { x: p.x + 0.55 * Math.sin(p.ry), z: p.z + 0.55 * Math.cos(p.ry) }
        assert.ok(clearOfSolids(opening, local, 0.5), 'open entrance under the canopy')
      } else {
        assert.equal(local.length, 1)
        assert.ok(local[0].sx <= w && local[0].sz <= d && local[0].top <= p.y + h)
        assert.ok(local[0].top > p.y + 0.35)
      }
    }
  }
  const before = planSpots({ details, streets, districtAt, solids: [...legacySolids, ...coast.solids] })
  const after = planSpots({ details, streets, districtAt, solids: [...props.solids, ...coast.solids] })
  assert.deepEqual(after, before)
})

test('street clutter meshes fit their placement bounds and triangle budgets', () => {
  const limits = { shelters: 1500, poleBins: 300, bollards: 120 }
  for (const [kind, build] of Object.entries(CLUTTER_GEOMETRIES)) {
    const geo = build()
    geo.computeBoundingBox()
    const [w, d, h] = CLUTTER_SIZE[kind]
    const { min, max } = geo.boundingBox
    assert.ok(Math.max(max.x, -min.x) <= w / 2 + 0.002, kind)
    assert.ok(Math.max(max.z, -min.z) <= d / 2 + 0.002, kind)
    assert.ok(max.y <= h + 0.002, kind)
    assert.ok(geo.attributes.normal.array.every(Number.isFinite), kind)
    if (limits[kind]) assert.ok(geo.attributes.position.count / 3 < limits[kind], kind)
  }
})
