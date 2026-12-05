import { test } from 'node:test'
import assert from 'node:assert/strict'
import { PARKED_KINDS, PARKED_LODS, parkedBikeGeometry } from './parkedBikes.js'

const triangles = (groups) => Object.values(groups).reduce((n, g) => n + (g.index ? g.index.count : g.getAttribute('position').count) / 3, 0)

test('each parked bike gets lighter level by level, the farthest a small fraction of the nearest', () => {
  for (const kind of PARKED_KINDS) {
    const tris = PARKED_LODS.map((_, lod) => triangles(parkedBikeGeometry(kind, lod)))
    for (let i = 1; i < tris.length; i++) assert.ok(tris[i] < tris[i - 1], `${kind}: ${tris.join(' > ')}`)
    assert.ok(tris.at(-1) < tris[0] / 10, `${kind}: ${tris.join(' > ')}`)
  }
})

test('the paint and the trim colour are marked for repainting at every level', () => {
  for (const kind of PARKED_KINDS) {
    for (let lod = 0; lod < PARKED_LODS.length; lod++) {
      const marks = new Set(parkedBikeGeometry(kind, lod).paint.getAttribute('aRepaint').array)
      assert.ok(marks.has(1) && marks.has(2), `${kind} level ${lod}: ${[...marks]}`)
    }
  }
})
