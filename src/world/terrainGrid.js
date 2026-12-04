// The terrain mesh's heights: heightAt() sampled once at the mesh's vertices
// (a 420×420 grid of ~16.7 m flat triangles), and terrainAt(), which
// interpolates them with the mesh's own triangle split. The rider, the camera
// and Terrain.jsx all use these numbers, so the bike sits exactly on the faces
// you see. The favelas with streets cut their ground into this mesh, matching
// it along their edges.
import { heightAt, MAP_SIZE, HALF } from './terrain.js'

export const TERRAIN_SEG = 420
const W = TERRAIN_SEG + 1
export const TERRAIN_CELL = MAP_SIZE / TERRAIN_SEG
const CELL = TERRAIN_CELL

let grid = null
/** Terrain heights at the mesh vertices, row by row from the north-west corner. */
export function terrainGrid() {
  if (!grid) {
    grid = new Float32Array(W * W)
    for (let iz = 0; iz < W; iz++) {
      const z = iz * CELL - HALF
      for (let ix = 0; ix < W; ix++) grid[iz * W + ix] = heightAt(ix * CELL - HALF, z)
    }
  }
  return grid
}

/**
 * Height of the terrain mesh at (x, z). Writes the face's unit normal into
 * `out` (nx, ny, nz) when given. PlaneGeometry splits each grid cell along the
 * diagonal from its south-west to its north-east corner, so this does too.
 */
export function terrainAt(x, z, out) {
  const H = terrainGrid()
  const gx = (x + HALF) / CELL
  const gz = (z + HALF) / CELL
  const ix = Math.min(TERRAIN_SEG - 1, Math.max(0, Math.floor(gx)))
  const iz = Math.min(TERRAIN_SEG - 1, Math.max(0, Math.floor(gz)))
  const u = gx - ix
  const v = gz - iz
  const a = H[iz * W + ix] // (u, v) = (0, 0)
  const d = H[iz * W + ix + 1] // (1, 0)
  const b = H[(iz + 1) * W + ix] // (0, 1)
  const c = H[(iz + 1) * W + ix + 1] // (1, 1)
  let h, sx, sz
  if (u + v <= 1) {
    sx = d - a
    sz = b - a
    h = a + u * sx + v * sz
  } else {
    sx = c - b
    sz = c - d
    h = c - (1 - u) * sx - (1 - v) * sz
  }
  if (out) {
    const nx = -sx / CELL, nz = -sz / CELL
    const l = Math.hypot(nx, 1, nz)
    out.nx = nx / l
    out.ny = 1 / l
    out.nz = nz / l
  }
  return h
}
