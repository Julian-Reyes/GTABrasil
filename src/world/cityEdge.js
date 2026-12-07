// Where the city ends (tested in cityEdge.test.js). The city is planned on a
// grid of 42 m blocks (buildings.js blockSites()), but its edge shouldn't
// read as one: cityReach() is how far a point is outside the built-up area,
// and cityEdge() the same wobbled by noise, so the paving gives way to verge,
// grass and scrub, and the scrub to forest, along a line that wanders across
// the grid. The ground's colours (terrainColor.js), the minimap (cityMap.js)
// and the belt of trees at the foot of the hills (City.jsx, fringeTrees())
// all follow it.
import { CITY, cityCols, cityRows, fbm, heightAt, slopeAt, favelaAt, lagoaShoreDist, jockeyE, jardimDist, coastZ, mulberry32, sstep } from './terrain.js'
import { blockSites, WHY } from './buildings.js'

/** Past this (m) a point is just far from the city. */
export const FAR = 252

/** Whether a block counts as city: built on, a square, or the seafront's buildings and forecourts. */
let urban = null
function urbanCells() {
  if (urban) return urban
  const { kind, why } = blockSites()
  urban = new Uint8Array(kind.length)
  for (let i = 0; i < kind.length; i++) urban[i] = kind[i] || why[i] === WHY.seafront ? 1 : 0
  return urban
}

// The distance field, worked out once: a 6 m raster over the city and FAR round it, the city's blocks marked, and the
// exact Euclidean distance transform of that (Felzenszwalb and Huttenlocher's, a row pass then a column pass).
const RES = 6
let field = null
function edt1d(f, n, d, v, zz) {
  let k = 0
  v[0] = 0; zz[0] = -Infinity; zz[1] = Infinity
  for (let q = 1; q < n; q++) {
    let s
    while ((s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k])) <= zz[k]) k--
    k++
    v[k] = q; zz[k] = s; zz[k + 1] = Infinity
  }
  k = 0
  for (let q = 0; q < n; q++) {
    while (zz[k + 1] < q) k++
    d[q] = (q - v[k]) * (q - v[k]) + f[v[k]]
  }
}
function distanceField() {
  if (field) return field
  const u = urbanCells()
  const x0 = CITY.x0 - FAR, z0 = CITY.z0 - FAR
  const w = Math.ceil((CITY.x0 + cityCols * CITY.cell + FAR - x0) / RES), h = Math.ceil((CITY.z0 + cityRows * CITY.cell + FAR - z0) / RES)
  const BIG = 1e12
  const g = new Float64Array(w * h)
  for (let j = 0; j < h; j++) {
    const r = Math.floor((z0 + (j + 0.5) * RES - CITY.z0) / CITY.cell)
    for (let i = 0; i < w; i++) {
      const c = Math.floor((x0 + (i + 0.5) * RES - CITY.x0) / CITY.cell)
      g[j * w + i] = c >= 0 && r >= 0 && c < cityCols && r < cityRows && u[r * cityCols + c] ? 0 : BIG
    }
  }
  const n = Math.max(w, h)
  const f = new Float64Array(n), d = new Float64Array(n), v = new Int32Array(n), zz = new Float64Array(n + 1)
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) f[i] = g[j * w + i]
    edt1d(f, w, d, v, zz)
    for (let i = 0; i < w; i++) g[j * w + i] = d[i]
  }
  const out = new Float32Array(w * h)
  for (let i = 0; i < w; i++) {
    for (let j = 0; j < h; j++) f[j] = g[j * w + i]
    edt1d(f, h, d, v, zz)
    for (let j = 0; j < h; j++) out[j * w + i] = Math.min(FAR, Math.sqrt(d[j]) * RES)
  }
  field = { x0, z0, w, h, d: out }
  return field
}

/** Metres from (x, z) to the nearest block of the city (0 on one, its streets' middles included); FAR at most. */
export function cityReach(x, z) {
  const F = distanceField()
  const gx = (x - F.x0) / RES - 0.5, gz = (z - F.z0) / RES - 0.5
  const i = Math.floor(gx), j = Math.floor(gz)
  if (i < 0 || j < 0 || i >= F.w - 1 || j >= F.h - 1) return FAR
  const fx = gx - i, fz = gz - j, o = j * F.w + i, D = F.d
  return (D[o] * (1 - fx) + D[o + 1] * fx) * (1 - fz) + (D[o + F.w] * (1 - fx) + D[o + F.w + 1] * fx) * fz
}

/** cityReach() wobbled by noise, so lines drawn by it don't follow the grid. */
export function cityEdge(x, z) {
  return cityReach(x, z) + fbm(x * 0.018 + 31.7, z * 0.018 - 12.3, 3) * 16
}

/**
 * The belt of trees at the foot of the hills round the city, as plain data: [{ x, y, z, ry, s, species }], clumped by
 * noise, thickest a little way out from the last street and thinning up the slope; never on a street (beyond the
 * street along a block's outer edge and its far sidewalk), on the favelas, the parks or the beach. `blocked(x, z)` says
 * where something already stands (the houses spilling over the last street). Its own stream (4242).
 */
export function fringeTrees(blocked = () => false) {
  const rnd = mulberry32(4242)
  const out = []
  const STEP = 10
  const SPECIES = ['sibipiruna', 'sibipiruna', 'amendoeira', 'flamboyant', 'ipe', 'sibipiruna', 'amendoeira']
  for (let z = CITY.z0 - 200; z < CITY.z1 + 40; z += STEP) {
    for (let x = CITY.x0 - 200; x < CITY.x1 + 200; x += STEP) {
      const tx = x + (rnd() - 0.5) * STEP * 0.9, tz = z + (rnd() - 0.5) * STEP * 0.9
      const keep = rnd(), sp = rnd(), turn = rnd(), size = rnd()
      const reach = cityReach(tx, tz)
      if (reach < 11 || reach >= FAR) continue
      const edge = reach + fbm(tx * 0.018 + 31.7, tz * 0.018 - 12.3, 3) * 16
      const clump = fbm(tx * 0.03 - 7.1, tz * 0.03 + 3.3, 2)
      const p = 0.85 * sstep(12, 32, edge) * (1 - sstep(110, 170, edge)) * sstep(-0.35, 0.05, clump)
      if (keep >= p) continue
      const y = heightAt(tx, tz)
      if (y < 1 || y > 90 || slopeAt(tx, tz) > 0.7) continue
      if (coastZ(tx) - tz < 90 || favelaAt(tx, tz, 12, y) || lagoaShoreDist(tx, tz) < 48 || jockeyE(tx, tz) < 1.25 || jardimDist(tx, tz) < 6) continue
      if (blocked(tx, tz)) continue
      out.push({ x: tx, y, z: tz, ry: turn * 6.28, s: 0.9 + size * 0.55, species: SPECIES[Math.floor(sp * SPECIES.length)] })
    }
  }
  return out
}
