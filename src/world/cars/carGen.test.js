import test from 'node:test'
import assert from 'node:assert/strict'
import { buildCar, LODS } from './carGen.js'
import { CAR_MODELS, MODEL, section } from './carModels.js'

test('every model builds at every level of detail, each lighter than the last, within budget', () => {
  const budgets = [5600, 1800, 800]
  CAR_MODELS.forEach((m, i) => {
    let last = Infinity
    for (let lod = 0; lod < LODS.length; lod++) {
      const { triangles } = buildCar(i, lod)
      assert.ok(triangles < budgets[lod], `${m.name} LOD ${lod}: ${triangles} triangles`)
      assert.ok(triangles < last, `${m.name}: each level is lighter than the last`)
      last = triangles
    }
  })
})

test('a car is its real size, sits on its tyres, and maps wholly onto the atlas', () => {
  CAR_MODELS.forEach((m, i) => {
    const g = buildCar(i, 0).geometry
    g.computeBoundingBox()
    const b = g.boundingBox
    assert.ok(Math.abs(b.max.z - b.min.z - m.length) < 0.01, `${m.name} length`)
    assert.ok(Math.abs(b.min.y) < 0.005, `${m.name} stands on the road (${b.min.y})`)
    assert.ok(b.max.x - b.min.x < m.width + 0.3, `${m.name} width, mirrors included`)
    assert.ok(b.max.y < m.height + (m.taxi ? 0.2 : m.rails ? 0.06 : 0.03), `${m.name} height`)
    for (const v of g.attributes.uv.array) assert.ok(v >= 0 && v <= 1, 'uv inside the atlas')
    for (const v of g.attributes.normal.array) assert.ok(Number.isFinite(v), 'normals are numbers')
  })
})

test('the arches clear the tyres, and the body is widest just under the waist', () => {
  for (const m of CAR_MODELS) {
    for (const az of m.axles) assert.ok(section(m, az).yb > 2 * m.wheel[0] + 0.03, `${m.name}: the arch over the wheel at ${az}`)
    const s = section(m, 0)
    assert.ok(s.yb < 0.4 && s.belt > 0.9 && s.corner < s.w, `${m.name}: sill, waist and tumblehome`)
  }
  assert.ok(CAR_MODELS[MODEL.taxi].taxi && CAR_MODELS[MODEL.taxi].length === CAR_MODELS[MODEL.sedan].length)
})

test('the same geometry every time', () => {
  const a = buildCar(2, 1).geometry.attributes.position.array
  const b = buildCar(2, 1).geometry.attributes.position.array
  assert.equal(a, b, 'cached and shared')
})
