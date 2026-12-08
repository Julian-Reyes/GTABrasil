import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cinelandia, THEATRO, BIBLIOTECA, CAMARA, FLORIANO } from './cinelandia.js'
import { CINELANDIA, THEATRO_FORECOURT, CORE, CITY, cityCols, squareY } from '../terrain.js'
import { groundAt } from '../collide.js'
import { blockSites } from '../buildings.js'
import { planStreets } from '../streets.js'
import { streetNames } from '../streetSigns.js'

test('Praça Floriano and the forecourts are level paving at one height', () => {
  const y = squareY(CINELANDIA)
  assert.equal(squareY(THEATRO_FORECOURT), y)
  for (const [x, z] of [[2670, -1888], [2730, -1862], [2690, -1875], [2720, -1897]]) assert.ok(Math.abs(groundAt(x, z) - y) < 0.05, `${x},${z}`)
})

test('the blocks are left to the square and its palaces, and Rio Branco keeps its name', () => {
  const S = blockSites()
  for (const key of ['cinelandia', 'theatro', 'camara', 'biblioteca', 'belasArtes']) {
    const r = CORE[key]
    for (let x = r.x0 + CITY.cell / 2; x < r.x1; x += CITY.cell) {
      const i = Math.floor(((r.z0 + r.z1) / 2 - CITY.z0) / CITY.cell) * cityCols + Math.floor((x - CITY.x0) / CITY.cell)
      assert.equal(S.kind[i], 0, key)
    }
  }
  const names = streetNames(planStreets(Uint8Array.from(S.kind)))
  assert.equal(names.ns[Math.round((2744 - CITY.x0) / CITY.cell)], 'Av. Rio Branco')
})

test('the steps up to the Theatro, the Biblioteca and the Câmara are walkable, each riser low', () => {
  const P = cinelandia()
  for (const of of ['theatro', 'biblioteca', 'camara']) {
    const steps = P.steps.filter((s) => s.of === of)
    assert.ok(steps.length >= 5, of)
    let prev = of === 'biblioteca' ? P.bG : P.Y
    for (const s of steps) {
      assert.ok(s.y - prev > 0 && s.y - prev <= 0.25, `${of} riser ${(s.y - prev).toFixed(2)}`)
      prev = s.y
    }
  }
  // each stair's floors join without gaps: the landing meets the top step
  const floors = P.solids.filter((s) => s.kind === 'floor')
  for (const [x, z] of [[(THEATRO.x0 + THEATRO.x1) / 2, THEATRO.z1 + 0.2], [BIBLIOTECA.x0 - 1, -1876], [(CAMARA.x0 + CAMARA.x1) / 2, CAMARA.z0 - 1]]) {
    assert.ok(floors.some((s) => Math.abs(x - s.x) <= s.sx / 2 && Math.abs(z - s.z) <= s.sz / 2), `${x},${z}`)
  }
})

test('the square is lived in: the monument in its middle, tables, benches, people by day and night', () => {
  const P = cinelandia()
  assert.ok(Math.abs(FLORIANO.x - (CINELANDIA.x0 + CINELANDIA.x1) / 2) < 3)
  assert.ok(P.tables.length >= 6 && P.chairs.length === P.tables.length * 2)
  assert.ok(P.benches.length >= 6 && P.lamps.length >= 8)
  assert.ok(P.crowd.filter((c) => c.night > 0.5).length > 20)
  assert.ok(P.crowd.filter((c) => c.day > 0.5).length > 20)
  // nobody stands inside the monument or the palaces
  for (const c of P.crowd) {
    assert.ok(Math.hypot(c.x - FLORIANO.x, c.z - FLORIANO.z) > FLORIANO.base / 2, 'in the monument')
    assert.ok(!(c.x > THEATRO.x0 && c.x < THEATRO.x1 && c.z < THEATRO.z1 - 0.5), 'in the Theatro')
  }
})
