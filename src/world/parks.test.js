import test from 'node:test'
import assert from 'node:assert/strict'
import { planCity } from './buildings.js'
import { planParks, parkPaving, parkType, PARK, PARK_TYPE } from './parks.js'
import { CITY, cityCols } from './terrain.js'

const city = planCity()
const parks = planParks(city.plazas)
const centre = (i) => [CITY.x0 + ((i % cityCols) + 0.5) * CITY.cell, CITY.z0 + (Math.floor(i / cityCols) + 0.5) * CITY.cell]
const squareOf = (x, z) => city.plazas.find((i) => {
  const [cx, cz] = centre(i)
  return Math.abs(x - cx) < CITY.cell / 2 && Math.abs(z - cz) < CITY.cell / 2
})

test('every square gets a layout, the same on every load', () => {
  assert.equal(parks.types.size, city.plazas.length)
  assert.deepEqual(planParks(city.plazas).benches, parks.benches)
  const kinds = new Set(city.plazas.map(parkType))
  assert.equal(kinds.size, 3, 'all three layouts appear')
})

test('trees stand in the lawns, benches beside the paths', () => {
  for (const t of parks.trees) {
    const i = squareOf(t.x, t.z)
    const [cx, cz] = centre(i)
    if (t.x === cx && t.z === cz) continue // the great fig in the middle of a ring
    assert.ok(parkPaving(parkType(i), t.x - cx, t.z - cz) > 2, 'a tree on a path')
    assert.ok(Math.max(Math.abs(t.x - cx), Math.abs(t.z - cz)) < PARK.half, 'a tree outside its square')
  }
  for (const b of parks.benches) {
    const i = squareOf(b.x, b.z)
    const [cx, cz] = centre(i)
    const d = parkPaving(parkType(i), b.x - cx, b.z - cz)
    assert.ok(d > 0 && d < 1.2, `a bench ${d.toFixed(2)} m from its path`)
  }
  assert.ok(parks.trees.length > city.plazas.length * 4 && parks.benches.length >= city.plazas.length * 8)
  const n = (type) => city.plazas.filter((i) => parkType(i) === type).length
  assert.equal(parks.fountains.length, n(PARK_TYPE.fountain))
  assert.equal(parks.bandstands.length, n(PARK_TYPE.bandstand))
  assert.equal(parks.playgrounds.length, n(PARK_TYPE.ring))
})
