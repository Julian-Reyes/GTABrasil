import test from 'node:test'
import assert from 'node:assert/strict'
import { buildTree, SPECIES } from './treeGen.js'

test('every species builds at every level of detail, the same each time, within budget', () => {
  for (const species of Object.keys(SPECIES)) {
    const budgets = [4400, 1400, 450]
    for (const seed of [1, 2, 3]) {
      let last = Infinity
      for (let lod = 0; lod < 3; lod++) {
        const t = buildTree(species, seed, lod)
        assert.ok(t.wood, `${species} has wood`)
        assert.ok(t.cards, `${species} LOD ${lod} has cutout foliage`)
        assert.ok(t.triangles < budgets[lod], `${species} LOD ${lod}: ${t.triangles} triangles`)
        assert.ok(t.triangles <= last, 'each level is lighter than the last')
        last = t.triangles
      }
    }
    const a = buildTree(species, 7, 0), b = buildTree(species, 7, 0)
    for (const part of ['wood', 'cards']) {
      for (const name of ['position', 'normal', 'uv', 'color', 'aSway']) {
        assert.deepEqual(a[part].attributes[name].array, b[part].attributes[name].array)
      }
    }
  }
})

test('broadleaf LODs share a crown layout and use progressively fewer, larger cutout cards', () => {
  for (const species of Object.keys(SPECIES).filter((name) => name !== 'palm')) {
    const levels = [0, 1, 2].map((lod) => buildTree(species, 1, lod))
    const [near, mid, far] = levels
    const [nearCount, midCount, farCount] = levels.map((t) => t.cards.attributes.position.count / 6)
    assert.ok(nearCount >= 1000)
    assert.ok(midCount >= 200 && midCount <= 350)
    assert.ok(farCount >= 50 && farCount <= 120 && farCount < midCount)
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
    let lastSize = 0
    for (const { cards } of levels) {
      const { position, uv } = cards.attributes
      let totalWidth = 0
      for (let i = 0; i < position.count; i += 6) {
        totalWidth += Math.hypot(position.getX(i + 1) - position.getX(i), position.getY(i + 1) - position.getY(i), position.getZ(i + 1) - position.getZ(i))
        assert.ok(uv.getX(i) < uv.getX(i + 1) && uv.getY(i) < uv.getY(i + 2), `${species} card maps to an atlas tile`)
      }
      const size = totalWidth / (position.count / 6)
      assert.ok(size > lastSize, `${species} has coarser cards at each level`)
      lastSize = size
    }
  }
})
