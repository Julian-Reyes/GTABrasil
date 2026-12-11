import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { buildingMeshes } from './buildingMeshes.js'
import { planCity, SHOPS } from './buildings.js'
import { CITY, cityCols } from './terrain.js'

test('shop sign meshes retain their pre-fascia names, tiles and transforms', () => {
  // Copacabana blocks with wall-mounted signs, a marquise and a turned seafront building.
  const blocks = [6083, 6199, 6657]
  const buildings = planCity().buildings.filter(({ x, z }) => {
    const col = Math.floor((x - CITY.x0) / CITY.cell)
    const row = Math.floor((z - CITY.z0) / CITY.cell)
    return blocks.includes(row * cityCols + col)
  })
  const names = Array(2 * SHOPS.length).fill('')
  const document = globalThis.document
  globalThis.document = {
    createElement() {
      const canvas = {
        getContext() {
          let tx = 0, ty = 0
          return new Proxy({
            measureText: (text) => ({ width: text.length * 12 }),
            getImageData: (_, __, width, height) => ({ data: new Uint8ClampedArray(width * height * 4) }),
            translate(x, y) { tx = x; ty = y },
            restore() { tx = 0; ty = 0 },
            fillText(text, x, y) {
              if (canvas.width !== 1024 || canvas.height !== 1024) return
              const tile = Math.floor((ty + y) / 64) * 4 + Math.floor((tx + x) / 256)
              names[tile] += text
            },
          }, { get: (context, key) => context[key] ?? (() => {}) })
        },
      }
      return canvas
    },
  }
  let meshes
  try {
    meshes = buildingMeshes({ buildings }).filter((mesh) => mesh.material.customProgramCacheKey() === 'shop-sign')
  } finally {
    if (document === undefined) delete globalThis.document
    else globalThis.document = document
  }

  const expectedNames = SHOPS.map(([name]) => name)
  assert.deepEqual(names, [...expectedNames, ...expectedNames])

  const rows = []
  const lighting = new Set()
  const paintedStyles = new Set()
  const fasciaOrder = Math.max(...meshes.filter((mesh) => mesh.geometry.attributes.aSign.getX(0) === -1).map((mesh) => mesh.renderOrder))
  assert.ok(Number.isFinite(fasciaOrder))
  for (const mesh of meshes) {
    const signs = mesh.geometry.attributes.aSign
    for (let i = 0; i < mesh.count; i++) {
      const slot = signs.getX(i)
      if (slot === -1) {
        assert.equal(signs.getX(0), -1)
        continue
      }
      assert.ok(mesh.renderOrder > fasciaOrder)
      const painted = signs.getY(i)
      paintedStyles.add(painted)
      lighting.add(signs.getZ(i))
      const matrix = mesh.instanceMatrix.array.subarray(i * 16, (i + 1) * 16)
      const name = names[slot + painted * SHOPS.length]
      rows.push(JSON.stringify([slot, name, ...Array.from(matrix, (v) => Math.round(v * 1e5))]))
    }
  }
  assert.deepEqual(paintedStyles, new Set([0, 1]))
  assert.deepEqual(lighting, new Set([0, 1]))
  assert.equal(rows.length, 24)
  // Sorted slot, atlas name and rounded instance-matrix rows captured from 4f7de42.
  assert.equal(createHash('sha256').update(rows.sort().join('\n')).digest('hex'),
    'f42a2df49b92d59cdf305d1050dde13a21a60c55fbd9b20bf88b4e19634f12eb')
})
