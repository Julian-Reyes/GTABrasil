import { test } from 'node:test'
import assert from 'node:assert/strict'
import { lapa, selaronSteps, ARCOS, SELARON } from './lapa.js'
import { TRAM } from './bonde.js'
import { landmarks, trackAt } from './landmarks.js'
import { LARGO_ARCOS, CATEDRAL_PLAZA, LARGO_CURVELO, CORE, CITY, cityCols, squareY } from '../terrain.js'
import { groundAt } from '../collide.js'
import { blockSites } from '../buildings.js'
import { terrainAt } from '../terrainGrid.js'

test('the esplanade under the Arcos and the Catedral\'s plaza are level paving at one height', () => {
  const y = squareY(LARGO_ARCOS)
  assert.equal(squareY(CATEDRAL_PLAZA), y)
  for (const [x, z] of [[2470, -1880], [2560, -1862], [2600, -1888], [2492, -1905], [2470, -1960]]) assert.ok(Math.abs(groundAt(x, z) - y) < 0.05, `${x},${z}`)
})

test('Lapa\'s blocks are left to it', () => {
  const S = blockSites()
  for (const key of ['arcos', 'catedral', 'circo']) {
    const r = CORE[key]
    for (let x = r.x0 + CITY.cell / 2; x < r.x1; x += CITY.cell) for (let z = r.z0 + CITY.cell / 2; z < r.z1; z += CITY.cell) {
      const i = Math.floor((z - CITY.z0) / CITY.cell) * cityCols + Math.floor((x - CITY.x0) / CITY.cell)
      assert.equal(S.kind[i], 0, `${key} ${x},${z}`)
    }
  }
})

test('the Arcos\' open bays can be walked through: no solid between their piers', () => {
  const P = lapa()
  const open = P.openings.filter((o) => o.open)
  assert.ok(open.length > 15, `${open.length} open bays`)
  const walls = P.solids.filter((s) => s.kind === 'wall')
  for (const o of open) {
    const x = (o.e + o.w) / 2
    for (let z = ARCOS.z - ARCOS.W; z <= ARCOS.z + ARCOS.W; z += 0.5) {
      const hit = walls.some((s) => Math.abs(x - s.x) < s.sx / 2 && Math.abs(z - s.z) < s.sz / 2 && s.top > o.g + 2)
      assert.ok(!hit, `bay at ${x.toFixed(0)} blocked at z ${z}`)
    }
  }
})

test('the Selarón climbs in steps a courier can walk, from the street to the top', () => {
  const steps = selaronSteps()
  assert.ok(steps.length > 100)
  const first = steps[0]
  assert.ok(first.y - terrainAt(SELARON.x0 + 2, SELARON.z) < 0.45, `first step ${(first.y - terrainAt(SELARON.x0 + 2, SELARON.z)).toFixed(2)} m up`)
  for (let k = 1; k < steps.length; k++) {
    assert.ok(steps[k].y - steps[k - 1].y <= SELARON.rise + 0.01, `riser ${k}`)
    assert.ok(steps[k].y >= steps[k - 1].y)
  }
  assert.ok(steps.at(-1).y - first.y > 20, 'it climbs the hill')
})

test('the tram runs level along the Arcos, then climbs within its grade to the Largo do Curvelo', () => {
  const b = landmarks().bonde
  const p = {}
  for (let s = 0; s < b.length; s += 2) {
    trackAt(b, s, p)
    assert.ok(Math.abs(p.grade) <= TRAM.grade + 0.02, `grade ${p.grade.toFixed(3)} at ${s}`)
  }
  trackAt(b, 1, p)
  assert.ok(Math.abs(p.z - ARCOS.z) < 1 && Math.abs(p.y - lapa().top) < 0.5, 'starts on the deck')
  const end = b.track.at(-1)
  assert.ok(Math.hypot(end.x - LARGO_CURVELO.x, end.z - LARGO_CURVELO.z) < LARGO_CURVELO.r, 'ends on the largo')
})
