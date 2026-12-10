import test from 'node:test'
import assert from 'node:assert/strict'
import { buildTree, SPECIES } from './treeGen.js'

test('every species builds at every level of detail, the same each time, within budget', () => {
  for (const species of Object.keys(SPECIES)) {
    const budgets = [4400, 1200, 400]
    let last = Infinity
    for (let lod = 0; lod < 3; lod++) {
      const t = buildTree(species, 3, lod)
      assert.ok(t.wood, `${species} has wood`)
      assert.ok(t.cards, `${species} LOD ${lod} has cutout foliage`)
      assert.ok(t.triangles < budgets[lod], `${species} LOD ${lod}: ${t.triangles} triangles`)
      assert.ok(t.triangles <= last, 'each level is lighter than the last')
      last = t.triangles
    }
    const a = buildTree(species, 7, 0), b = buildTree(species, 7, 0)
    for (const part of ['wood', 'cards']) {
      for (const name of ['position', 'normal', 'uv', 'color', 'aSway']) {
        assert.deepEqual(a[part].attributes[name].array, b[part].attributes[name].array)
      }
    }
  }
})

test('broadleaf LODs share a crown layout and only the close LOD uses fine leaf sprays', () => {
  for (const species of Object.keys(SPECIES).filter((name) => name !== 'palm')) {
    const levels = [0, 1, 2].map((lod) => buildTree(species, 1, lod))
    const [near, mid, far] = levels
    assert.ok(near.cards.attributes.position.count / 6 >= 1000)
    assert.notEqual(near.height, buildTree(species, 2, 0).height)
    assert.equal(mid.height, near.height)
    assert.equal(far.height, near.height)
    for (const level of levels) level.cards.computeBoundingBox()
    const nearBounds = near.cards.boundingBox
    for (const level of [mid, far]) {
      const bounds = level.cards.boundingBox
      for (const axis of ['x', 'y', 'z']) {
        assert.ok(Math.abs(bounds.min[axis] - nearBounds.min[axis]) < 1, `${species} keeps its lower ${axis} extent`)
        assert.ok(Math.abs(bounds.max[axis] - nearBounds.max[axis]) < 1, `${species} keeps its upper ${axis} extent`)
      }
    }
    assert.notEqual(mid.cards.attributes.uv.getX(0), near.cards.attributes.uv.getX(0))
  }
})
