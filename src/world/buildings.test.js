import test from 'node:test'
import assert from 'node:assert/strict'
import { planCity, planDetails, GROUND_FLOOR, UPPER_FLOOR, PARAPET, FACES, districtAt, SHOPS, SHOP_KIND, GROUND_INSET, BUILDING_NAMES, GARAGE_SLOT } from './buildings.js'
import { CITY, cityCols } from './terrain.js'
import { blockEdges } from './streetGrid.js'
import { onSeafront } from './coast.js'

const plan = planCity()
const grid = plan.buildings.filter((b) => !b.ry) // the seafront row follows the shore instead (coast.test.js)
const square = grid.filter((b) => !b.toAvenue) // and some fronts come forward to meet the avenue
const blockCentre = (i) => ({ x: CITY.x0 + ((i % cityCols) + 0.5) * CITY.cell, z: CITY.z0 + (Math.floor(i / cityCols) + 0.5) * CITY.cell })
const blockOf = (b) => {
  const c = Math.floor((b.x - CITY.x0) / CITY.cell)
  const r = Math.floor((b.z - CITY.z0) / CITY.cell)
  return r * cityCols + c
}

test('the plan is the same on every load', () => {
  const again = planCity()
  assert.equal(again.buildings.length, plan.buildings.length)
  assert.deepEqual(again.buildings[123], plan.buildings[123])
})

test('buildings stay off the street and sidewalk, and never overlap', () => {
  const byBlock = new Map()
  for (const b of square) {
    const i = blockOf(b)
    const { x, z } = blockCentre(i)
    const e = blockEdges(i % cityCols, Math.floor(i / cityCols))
    assert.ok(b.x - b.sx / 2 >= x - e.w - 1e-6 && b.x + b.sx / 2 <= x + e.e + 1e-6, 'inside the build line (x)')
    assert.ok(b.z - b.sz / 2 >= z - e.n - 1e-6 && b.z + b.sz / 2 <= z + e.s + 1e-6, 'inside the build line (z)')
    if (!byBlock.has(i)) byBlock.set(i, [])
    byBlock.get(i).push(b)
  }
  for (const list of byBlock.values()) {
    for (let a = 0; a < list.length; a++) {
      for (let c = a + 1; c < list.length; c++) {
        const p = list[a], q = list[c]
        const ox = (p.sx + q.sx) / 2 - Math.abs(p.x - q.x)
        const oz = (p.sz + q.sz) / 2 - Math.abs(p.z - q.z)
        assert.ok(ox < 1e-6 || oz < 1e-6, 'two buildings overlap')
      }
    }
  }
})

test('every block is lined wall to wall along its north and south sides', () => {
  const byBlock = new Map()
  const fringe = new Set(grid.filter((b) => b.edge === 'fringe').map((b) => `${blockOf(b)}:${b.nz}`))
  for (const b of grid) {
    if (b.nz === 0 || b.edge === 'spill') continue
    const key = `${blockOf(b)}:${b.nz}`
    if (fringe.has(key)) continue // the city's last row at a hill's foot has gaps
    byBlock.set(key, (byBlock.get(key) || 0) + b.sx)
  }
  for (const [key, length] of byBlock) {
    const i = Number(key.split(':')[0])
    const e = blockEdges(i % cityCols, Math.floor(i / cityCols))
    assert.ok(Math.abs(length - (e.w + e.e)) < 1e-6, `row ${key} is ${length} m`)
  }
})

test('every building fronts a street, and its height is whole storeys', () => {
  for (const b of plan.buildings) {
    assert.ok(b.mask & FACES.find((f) => f.nx === b.nx && f.nz === b.nz).bit, 'the main front is a street face')
    const storeys = (b.height - (b.style === 'house' ? 0 : PARAPET) - GROUND_FLOOR) / UPPER_FLOOR + 1
    assert.ok(Math.abs(storeys - b.floors) < 1e-6)
  }
})

test('the neighbourhoods build differently: Copacabana is a wall of apartments over shops', () => {
  const copa = plan.buildings.filter((b) => districtAt(b.x, b.z) === 'copacabana')
  const gavea = plan.buildings.filter((b) => districtAt(b.x, b.z) === 'gavea')
  const share = (list, ok) => list.filter(ok).length / list.length
  assert.ok(share(copa, (b) => b.style === 'apartment') > 0.75)
  assert.ok(share(copa, (b) => b.ground === 1) > 0.65, 'most of Copacabana has shops on the ground floor')
  assert.ok(share(gavea, (b) => b.style === 'house') > 0.2, 'Gávea keeps its tile-roofed houses')
})

test('balconies run up every storey of the front, above the ground floor', () => {
  const { slabs } = planDetails(plan.buildings.slice(0, 400))
  const withBalconies = plan.buildings.slice(0, 400).filter((b) => b.balcony)
  const marquises = plan.buildings.slice(0, 400).filter((b) => b.marquise)
  const canopies = plan.buildings.slice(0, 400).filter((b) => b.ground === 0) // one over every lobby door
  const expected = withBalconies.reduce((n, b) => n + b.floors - 1, 0) + marquises.length + canopies.length
  assert.equal(slabs.length, expected)
})

test('shops get a storefront in every bay, of the kind their sign says', () => {
  const sample = plan.buildings.slice(0, 600)
  const d = planDetails(sample)
  const storefronts = d.storefronts.filter((s) => s.kind < SHOP_KIND.lobby)
  const signs = d.signs
  assert.ok(storefronts.length > 100)
  for (const s of storefronts) {
    assert.equal(s.kind, SHOP_KIND[SHOPS[s.slot][1]])
    assert.ok(s.sx > 0.5 && s.depth >= 2)
  }
  for (const sign of signs) assert.ok(storefronts.some((s) => s.slot === sign.slot), 'a sign names a shop that is there')
  assert.ok(storefronts.filter((s) => s.closed).length < storefronts.length * 0.35, 'most shops are open')
})

test('shopping streets set the ground floor back under the floors above', () => {
  for (const b of grid) {
    if (!b.inset) {
      assert.deepEqual(b.groundBox, { x: b.x, z: b.z, sx: b.sx, sz: b.sz })
      continue
    }
    const streetSides = FACES.filter((f) => b.mask & f.bit)
    const xs = streetSides.filter((f) => f.nx).length, zs = streetSides.filter((f) => f.nz).length
    assert.ok(Math.abs(b.sx - b.groundBox.sx - xs * GROUND_INSET) < 1e-9)
    assert.ok(Math.abs(b.sz - b.groundBox.sz - zs * GROUND_INSET) < 1e-9)
  }
})

test('apartment lobbies get a glazed entrance with a name, and fences you cannot ride through', () => {
  const sample = plan.buildings.slice(0, 800)
  const lobbies = sample.filter((b) => b.ground === 0)
  const d = planDetails(sample)
  assert.equal(d.storefronts.filter((s) => s.kind === SHOP_KIND.lobby).length, lobbies.length)
  const names = d.names.filter((n) => n.slot !== GARAGE_SLOT)
  assert.equal(names.length, lobbies.length, 'every lobby carries its building name')
  for (const n of names) assert.ok(n.slot >= 0 && n.slot < BUILDING_NAMES.length)
  const garages = d.storefronts.filter((s) => s.kind === SHOP_KIND.garage)
  assert.equal(d.names.filter((n) => n.slot === GARAGE_SLOT).length, garages.length, 'every garage is signed')
  const fenced = lobbies.filter((b) => b.fence).length
  assert.equal(d.fences.filter((f) => f.gate).length, fenced)
  assert.ok(d.solids.length >= fenced * 3, 'each fence is solid: a front and two returns')
})

test('the blocks behind the beach are all buildings: no square next to the seafront', () => {
  const fore = new Set(plan.forecourts)
  for (const i of plan.plazas) {
    const { x, z } = blockCentre(i)
    for (let dc = -1; dc <= 1; dc++) for (let dr = -1; dr <= 1; dr++) assert.ok(!fore.has(i + dr * cityCols + dc), `square ${i} beside a forecourt`)
    for (const [dx, dz] of [[0, 1], [1, 1], [-1, 1]]) assert.ok(!onSeafront(x + dx * CITY.cell, z + dz * CITY.cell * 1.5), `square ${i} beside the avenue`)
  }
  assert.ok(plan.plazas.length > 20, 'squares still appear inland')
})
