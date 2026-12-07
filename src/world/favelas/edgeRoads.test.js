import { test } from 'node:test'
import assert from 'node:assert/strict'
import { planCity, blockSites } from '../buildings.js'
import { planStreets } from '../streets.js'
import { cityCols, cityRows } from '../terrain.js'
import { planFavelas, cityMask, KINDS } from './favelaPlan.js'
import { planEdgeRoads, edgeEntries } from './edgeRoads.js'
import { steepest, tightestRadius } from './roadDesign.js'

const plan = planCity()
const top = new Float32Array(cityCols * cityRows), cells = new Uint8Array(cityCols * cityRows)
for (const { i, top: t } of plan.blocks) top[i] = t
for (const i of plan.plazas) cells[i] = 1
for (const i of plan.forecourts) cells[i] = 2
const streets = planStreets(top, cells)
const favelas = planFavelas(top, streets)
const { why } = blockSites()
const city = cityMask(top, streets)
const edge = planEdgeRoads({ built: top, why, streets, city, buildings: plan.buildings, existing: favelas.roads })

test('the grid stops at the hills in many places, and edge roads carry on from there', () => {
  assert.ok(edgeEntries(top, why, streets).length > 60)
  assert.ok(edge.roads.length >= 8, `${edge.roads.length} edge roads`)
  assert.ok(edge.roads.some((r) => r.lookout), 'a climb to a lookout')
})

test('edge roads can be ridden: within their grade, no hairpins, ids after the favelas\' roads', () => {
  edge.roads.forEach((r, k) => {
    assert.equal(r.id, favelas.roads.length + k)
    assert.ok(steepest(r.pts, r.pts.map((p) => p.y)) <= KINDS.edge.grade * 1.1, r.name)
    assert.ok(tightestRadius(r.pts) >= 4.5, r.name)
    assert.ok(r.route || r.length > 100, r.name) // (a road to a landmark's station can be short)
  })
})

test('edge roads keep off the buildings and the city, but for where they leave and join it', () => {
  for (const r of edge.roads) {
    for (const p of r.pts) {
      for (const b of plan.buildings) {
        if (Math.abs(p.x - b.x) > 30 || Math.abs(p.z - b.z) > 30) continue
        const c = Math.cos(b.ry || 0), s = Math.sin(b.ry || 0), dx = p.x - b.x, dz = p.z - b.z
        assert.ok(!(Math.abs(dx * c - dz * s) < b.sx / 2 + 1 && Math.abs(dx * s + dz * c) < b.sz / 2 + 1), `${r.name} through a building`)
      }
    }
    const inCity = r.pts.filter((p, i) => r.cum[i] > 25 && r.length - r.cum[i] > 25 && city(p.x, p.z, 0)).length
    assert.equal(inCity, 0, `${r.name} runs through the city`)
  }
})
