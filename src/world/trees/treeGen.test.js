import test from 'node:test'
import assert from 'node:assert/strict'
import { buildTree, SPECIES } from './treeGen.js'

test('every species builds at every level of detail, the same each time, within budget', () => {
  for (const species of Object.keys(SPECIES)) {
    const budgets = [4000, 1200, 400]
    let last = Infinity
    for (let lod = 0; lod < 3; lod++) {
      const t = buildTree(species, 3, lod)
      assert.ok(t.wood, `${species} has wood`)
      assert.ok(t.triangles < budgets[lod], `${species} LOD ${lod}: ${t.triangles} triangles`)
      assert.ok(t.triangles <= last, 'each level is lighter than the last')
      last = t.triangles
    }
    const a = buildTree(species, 7, 0), b = buildTree(species, 7, 0)
    assert.deepEqual(Array.from(a.wood.attributes.position.array.slice(0, 30)), Array.from(b.wood.attributes.position.array.slice(0, 30)))
  }
})

test('broadleaf trees close up have leaf cards round their clusters, and seeds vary the tree', () => {
  for (const species of ['sibipiruna', 'flamboyant', 'ipe', 'amendoeira']) {
    const t = buildTree(species, 1, 0)
    assert.ok(t.cards && t.cards.attributes.position.count / 6 >= 12 * 12, `${species} has its leaf cards`)
    assert.notEqual(buildTree(species, 1, 0).height, buildTree(species, 2, 0).height)
  }
})
