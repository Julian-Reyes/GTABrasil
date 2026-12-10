// Rendering attributes on the collision grid. The finer favela patches use
// the same interpolated attributes around their boundaries.
import { Color } from 'three'
import { HALF } from '../terrain.js'
import { TERRAIN_CELL as CELL, TERRAIN_SEG as SEG, terrainGrid } from '../terrainGrid.js'
import { terrainColor } from '../terrainColor.js'

const WIDTH = SEG + 1
let appearance

export function terrainAppearance() {
  if (appearance) return appearance
  const heights = terrainGrid()
  const normals = new Float32Array(heights.length * 3)
  const colors = new Float32Array(heights.length * 3)
  const hills = new Float32Array(heights.length * 3)
  const ground = new Float32Array(heights.length * 2)
  const add = (i, nx, ny, nz) => {
    normals[i * 3] += nx
    normals[i * 3 + 1] += ny
    normals[i * 3 + 2] += nz
  }
  for (let row = 0; row < SEG; row++) for (let col = 0; col < SEG; col++) {
    const a = row * WIDTH + col, b = a + WIDTH, d = a + 1, c = b + 1
    // Sum area-weighted face normals for A-B-D and B-C-D. All of their
    // projected areas are equal, so the y component of each is 1.
    const ax = (heights[a] - heights[d]) / CELL, az = (heights[a] - heights[b]) / CELL
    const cx = (heights[b] - heights[c]) / CELL, cz = (heights[d] - heights[c]) / CELL
    add(a, ax, 1, az)
    add(b, ax + cx, 2, az + cz)
    add(d, ax + cx, 2, az + cz)
    add(c, cx, 1, cz)
  }

  const color = new Color(), surface = {}
  for (let row = 0; row < WIDTH; row++) for (let col = 0; col < WIDTH; col++) {
    const i = row * WIDTH + col, j = i * 3
    const x = col * CELL - HALF, z = row * CELL - HALF
    const dx = heights[row * WIDTH + Math.min(SEG, col + 1)] - heights[row * WIDTH + Math.max(0, col - 1)]
    const dz = heights[Math.min(SEG, row + 1) * WIDTH + col] - heights[Math.max(0, row - 1) * WIDTH + col]
    const length = Math.hypot(normals[j], normals[j + 1], normals[j + 2])
    normals[j] /= length
    normals[j + 1] /= length
    normals[j + 2] /= length

    ground[i * 2] = terrainColor(x, z, heights[i], Math.hypot(dx, dz) / (2 * CELL), color, surface) ? 1 : 0
    ground[i * 2 + 1] = surface.beach
    color.toArray(colors, j)
    hills[j] = surface.hill
    hills[j + 1] = surface.canopy
    hills[j + 2] = surface.summit
  }
  appearance = { normals, colors, hills, ground }
  return appearance
}

/** Copy the coarse mesh's interpolated colour, hill masks and normal at a favela edge vertex. */
export function matchTerrainEdge(x, z, colors, hills, normals, out) {
  const gx = (x + HALF) / CELL, gz = (z + HALF) / CELL
  const ix = Math.min(SEG - 1, Math.floor(gx)), iz = Math.min(SEG - 1, Math.floor(gz))
  const u = gx - ix, v = gz - iz
  const a = iz * WIDTH + ix, b = a + WIDTH, d = a + 1, c = b + 1
  const { colors: gridColors, hills: gridHills, normals: gridNormals } = terrainAppearance()
  const corner = u + v <= 1 ? a : c
  const cornerWeight = Math.abs(1 - u - v)
  const bWeight = corner === a ? v : 1 - u
  const dWeight = corner === a ? u : 1 - v
  for (let j = 0; j < 3; j++) {
    colors[out + j] = gridColors[corner * 3 + j] * cornerWeight + gridColors[b * 3 + j] * bWeight + gridColors[d * 3 + j] * dWeight
    hills[out + j] = gridHills[corner * 3 + j] * cornerWeight + gridHills[b * 3 + j] * bWeight + gridHills[d * 3 + j] * dWeight
    normals[out + j] = gridNormals[corner * 3 + j] * cornerWeight + gridNormals[b * 3 + j] * bWeight + gridNormals[d * 3 + j] * dWeight
  }
}
