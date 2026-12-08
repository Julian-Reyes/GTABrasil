import { test } from 'node:test'
import assert from 'node:assert/strict'
import { historic, PACO, TELES, CHURCH, BARCAS, FERRY } from './historic.js'
import { PRACA_XV, CANDELARIA, CORE, CITY, cityCols, squareY, onQuayDeck, bayDist, QUAY } from '../terrain.js'
import { groundAt } from '../collide.js'
import { blockSites } from '../buildings.js'
import { planStreets } from '../streets.js'
import { streetNames } from '../streetSigns.js'

test('Praça XV and Candelária\'s island are level paving', () => {
  for (const [x, z] of [[2960, -2090], [2990, -2040], [3025, -2060]]) assert.ok(Math.abs(groundAt(x, z) - PRACA_XV.y) < 0.05, `${x},${z}`)
  const y = squareY(CANDELARIA)
  for (const [x, z] of [[2878, -2150], [2940, -2220]]) assert.ok(Math.abs(groundAt(x, z) - y) < 0.05, `${x},${z}`)
})

test('the core\'s blocks are left to it, and Primeiro de Março breaks round Candelária', () => {
  const S = blockSites()
  for (const r of Object.values(CORE)) {
    const i = Math.floor(((r.z0 + r.z1) / 2 - CITY.z0) / CITY.cell) * cityCols + Math.floor(((r.x0 + r.x1) / 2 - CITY.x0) / CITY.cell)
    assert.equal(S.kind[i], 0)
  }
  const built = Uint8Array.from(S.kind)
  const streets = planStreets(built)
  const c = Math.round((2912 - CITY.x0) / CITY.cell), r = Math.round((CHURCH.z - CITY.z0) / CITY.cell)
  const names = streetNames(streets)
  assert.equal(names.ns[c], 'R. Primeiro de Março')
  assert.equal(names.ew[r], 'Av. Presidente Vargas')
  // no street along x 2912 through the island's two rows; it runs on south of them (by the Paço)
  const W = cityCols + 1
  assert.equal(streets.vEdges[(r - 1) * W + c], 0)
  assert.equal(streets.vEdges[r * W + c], 0)
  assert.equal(streets.vEdges[(r + 3) * W + c], 1)
})

test('the Arco do Teles opens a way from the square into the lane: no solid under the arch', () => {
  const { solids } = historic()
  const [l0, l1] = TELES.lane, x = (l0 + l1) / 2
  for (let z = TELES.back + 1; z < TELES.front + 2; z += 0.5) {
    for (const s of solids.filter((s) => s.kind === 'wall')) {
      const inside = Math.abs(x - s.x) < s.sx / 2 && Math.abs(z - s.z) < s.sz / 2
      assert.ok(!inside, `blocked at z ${z}`)
    }
  }
})

test('the ferry station stands on the quay and the ferry lies off its wall', () => {
  assert.ok(onQuayDeck((BARCAS.x0 + BARCAS.x1) / 2 + 6, BARCAS.z1 - 4))
  const d = bayDist(FERRY.x, FERRY.z)
  assert.ok(d < QUAY.wall - 2 && d > QUAY.wall - 12, `${d}`)
  assert.ok(PACO.x1 < PRACA_XV.x1)
})

test('bars in the Travessa do Comércio full at night', () => {
  const { crowd } = historic()
  const lane = crowd.filter((c) => c.x > TELES.lane[0] - 1 && c.x < TELES.lane[1] + 1 && c.z < TELES.front - TELES.row && c.night > 0.5)
  assert.ok(lane.length > 20)
})
