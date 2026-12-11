// The ground of the favelas with streets: the terrain mesh's ~16.7 m faces are
// far too coarse for a 3.6 m lane up a hill, so inside each favela (and along
// Avenida Niemeyer) those faces are cut out (Terrain.jsx) and replaced by a
// patch six times finer, with every road's bed carved into it as
// delivery-game's buildTerrain does: flat a little below the road across its
// width and a shoulder, then banks back to the natural ground; where two beds
// overlap the lower wins, so the ground never comes up through a road.
//
// Along its edge the patch takes the mesh's own heights, so the two meet with
// no crack. `groundAt()` is what the rider stands on here: the road surface on
// a road (each road's own profile, flat across), else the patch.
import { HALF } from '../terrain.js'
import { TERRAIN_SEG, TERRAIN_CELL, terrainAt } from '../terrainGrid.js'
import { naturalGround } from './favelaPlan.js'
import { stairSurfaces } from './favelaStairs.js'

/** Patch vertices per terrain cell, each way. */
export const SUB = 6
const FINE = TERRAIN_CELL / SUB
/** Road beds: flat this far past the road's edge, then banks this steep back to the ground. */
const SHOULDER = 1
const BANK = 1.2
const BED = 0.12 // the bed sits this far under the road surface
const BUCKET = 8

const cellOf = (x, z) => [Math.floor((x + HALF) / TERRAIN_CELL), Math.floor((z + HALF) / TERRAIN_CELL)]

/**
 * `plan` is planFavelas()'s; `blocked(x, z)` is true where the patch must not
 * go (the city's blocks and streets, the seafront), the terrain staying there.
 */
export function buildFavelaGround(plan, blocked) {
  const { roads, pads, areas } = plan
  const patches = []
  const cut = new Set() // terrain cells the patches replace: iz * TERRAIN_SEG + ix
  // one patch per favela, over all its parts (Vidigal reaches round onto the face looking at Leblon)
  const names = [...new Set(areas.map((a) => a.name))]
  for (const name of names) {
    const parts = areas.filter((a) => a.name === name)
    const area = { name }
    const mine = roads.filter((r) => r.area === name)
    // the cells: the favela and a margin round it, and a corridor along its roads
    const cells = new Set()
    const take = (ix, iz) => {
      if (ix < 0 || iz < 0 || ix >= TERRAIN_SEG || iz >= TERRAIN_SEG) return
      const key = iz * TERRAIN_SEG + ix
      if (cells.has(key) || cut.has(key)) return
      const x0 = ix * TERRAIN_CELL - HALF, z0 = iz * TERRAIN_CELL - HALF
      for (const [u, v] of [[0, 0], [1, 0], [0, 1], [1, 1], [0.5, 0.5]]) if (blocked(x0 + u * TERRAIN_CELL, z0 + v * TERRAIN_CELL)) return
      cells.add(key)
    }
    for (const part of parts) {
      if (part.edge) continue // an edge road: only the corridor along it
      const R = part.r + 75
      const [ax0, az0] = cellOf(part.x - R, part.z - R), [ax1, az1] = cellOf(part.x + R, part.z + R)
      for (let iz = az0; iz <= az1; iz++) for (let ix = ax0; ix <= ax1; ix++) {
        const cx = (ix + 0.5) * TERRAIN_CELL - HALF, cz = (iz + 0.5) * TERRAIN_CELL - HALF
        if (Math.hypot(cx - part.x, cz - part.z) < R) take(ix, iz)
      }
    }
    for (const road of mine) for (const p of road.pts) {
      const reach = road.half + 12
      const [i0, j0] = cellOf(p.x - reach, p.z - reach), [i1, j1] = cellOf(p.x + reach, p.z + reach)
      for (let iz = j0; iz <= j1; iz++) for (let ix = i0; ix <= i1; ix++) take(ix, iz)
    }
    if (!cells.size) continue
    let cx0 = Infinity, cz0 = Infinity, cx1 = -Infinity, cz1 = -Infinity
    for (const key of cells) {
      const ix = key % TERRAIN_SEG, iz = (key - ix) / TERRAIN_SEG
      cx0 = Math.min(cx0, ix); cx1 = Math.max(cx1, ix); cz0 = Math.min(cz0, iz); cz1 = Math.max(cz1, iz)
    }
    const cw = cx1 - cx0 + 1, ch = cz1 - cz0 + 1
    const mask = new Uint8Array(cw * ch)
    for (const key of cells) {
      const ix = key % TERRAIN_SEG, iz = (key - ix) / TERRAIN_SEG
      mask[(iz - cz0) * cw + (ix - cx0)] = 1
      cut.add(key)
    }
    const fw = cw * SUB + 1, fh = ch * SUB + 1
    const x0 = cx0 * TERRAIN_CELL - HALF, z0 = cz0 * TERRAIN_CELL - HALF
    const heights = new Float32Array(fw * fh).fill(NaN)
    const edge = new Uint8Array(fw * fh) // 1 on the patch's outline: those keep the mesh's heights
    const inCell = (ci, cj) => ci >= 0 && cj >= 0 && ci < cw && cj < ch && mask[cj * cw + ci] === 1
    for (let j = 0; j < fh; j++) for (let i = 0; i < fw; i++) {
      // the cells touching this vertex
      const ci = Math.floor(i / SUB), cj = Math.floor(j / SUB)
      const onX = i % SUB === 0, onZ = j % SUB === 0
      const touching = [[ci, cj]]
      if (onX) touching.push([ci - 1, cj])
      if (onZ) touching.push([ci, cj - 1])
      if (onX && onZ) touching.push([ci - 1, cj - 1])
      const n = touching.filter(([a, b]) => inCell(a, b)).length
      if (!n) continue
      const x = x0 + i * FINE, z = z0 + j * FINE
      if (n < touching.length) { edge[j * fw + i] = 1; heights[j * fw + i] = terrainAt(x, z) }
      else heights[j * fw + i] = naturalGround(x, z)
    }
    const patch = { name: area.name, cx0, cz0, cw, ch, mask, fw, fh, x0, z0, heights, edge }
    carve(patch, mine, pads)
    patches.push(patch)
  }

  // the roads, hashed by segment for groundAt()
  const buckets = new Map()
  const bkey = (i, j) => (i + 4096) * 8192 + (j + 4096)
  for (const road of roads) {
    for (let k = 0; k < road.pts.length - 1; k++) {
      const a = road.pts[k], b = road.pts[k + 1]
      const r = road.half + 0.5
      const i0 = Math.floor((Math.min(a.x, b.x) - r) / BUCKET), i1 = Math.floor((Math.max(a.x, b.x) + r) / BUCKET)
      const j0 = Math.floor((Math.min(a.z, b.z) - r) / BUCKET), j1 = Math.floor((Math.max(a.z, b.z) + r) / BUCKET)
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const key = bkey(i, j)
        if (!buckets.has(key)) buckets.set(key, [])
        buckets.get(key).push(road, k)
      }
    }
  }
  for (const p of pads) {
    const i0 = Math.floor((p.x - p.r) / BUCKET), i1 = Math.floor((p.x + p.r) / BUCKET)
    const j0 = Math.floor((p.z - p.r) / BUCKET), j1 = Math.floor((p.z + p.r) / BUCKET)
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const key = bkey(i, j)
      if (!buckets.has(key)) buckets.set(key, [])
      buckets.get(key).push(p, -1)
    }
  }
  const box = patches.reduce((b, p) => ({
    x0: Math.min(b.x0, p.x0), z0: Math.min(b.z0, p.z0),
    x1: Math.max(b.x1, p.x0 + p.cw * TERRAIN_CELL), z1: Math.max(b.z1, p.z0 + p.ch * TERRAIN_CELL),
  }), { x0: Infinity, z0: Infinity, x1: -Infinity, z1: -Infinity })

  const hit = { road: null, y: 0, along: 0, d: 0 }
  /** The road (or pad) under (x, z), into `hit`; false if none. */
  function roadAt(x, z) {
    const list = buckets.get(bkey(Math.floor(x / BUCKET), Math.floor(z / BUCKET)))
    if (!list) return false
    let best = -1, bestD = Infinity
    hit.road = null
    for (let n = 0; n < list.length; n += 2) {
      const r = list[n], k = list[n + 1]
      if (k < 0) {
        const d = Math.hypot(x - r.x, z - r.z)
        if (d <= r.r && (best < 1 || (best === 1 && d < bestD))) { best = 1; bestD = d; hit.road = r; hit.y = r.y; hit.along = 0 }
        continue
      }
      const a = r.pts[k], b = r.pts[k + 1]
      const sx = b.x - a.x, sz = b.z - a.z
      const len2 = sx * sx + sz * sz
      const t = Math.max(0, Math.min(1, ((x - a.x) * sx + (z - a.z) * sz) / len2))
      const d = Math.hypot(x - a.x - sx * t, z - a.z - sz * t)
      if (d > r.half) continue
      const rank = 2 + r.rank
      if (rank > best || (rank === best && d < bestD)) {
        best = rank; bestD = d
        hit.road = r
        hit.y = a.y + (b.y - a.y) * t
        hit.along = (b.y - a.y) / Math.sqrt(len2) // grade along it
        hit.dx = sx / Math.sqrt(len2); hit.dz = sz / Math.sqrt(len2)
      }
    }
    return hit.road !== null
  }

  /** How far (x, z) is from the edge of the nearest road or pad (negative on it), up to a bucket away. */
  function clearance(x, z) {
    let best = Infinity
    const bi = Math.floor(x / BUCKET), bj = Math.floor(z / BUCKET)
    for (let j = bj - 1; j <= bj + 1; j++) for (let i = bi - 1; i <= bi + 1; i++) {
      const list = buckets.get(bkey(i, j))
      if (!list) continue
      for (let n = 0; n < list.length; n += 2) {
        const r = list[n], k = list[n + 1]
        if (k < 0) { best = Math.min(best, Math.hypot(x - r.x, z - r.z) - r.r); continue }
        const a = r.pts[k], b = r.pts[k + 1]
        const sx = b.x - a.x, sz = b.z - a.z
        const t = Math.max(0, Math.min(1, ((x - a.x) * sx + (z - a.z) * sz) / (sx * sx + sz * sz)))
        best = Math.min(best, Math.hypot(x - a.x - sx * t, z - a.z - sz * t) - r.half)
      }
    }
    return best
  }

  function patchAt(x, z, out) {
    for (const p of patches) {
      const fx = (x - p.x0) / FINE, fz = (z - p.z0) / FINE
      if (fx < 0 || fz < 0 || fx >= p.fw - 1 || fz >= p.fh - 1) continue
      const ci = Math.floor(fx / SUB), cj = Math.floor(fz / SUB)
      if (!p.mask[cj * p.cw + ci]) continue
      const i = Math.floor(fx), j = Math.floor(fz)
      const u = fx - i, v = fz - j
      const H = p.heights, W = p.fw
      const a = H[j * W + i], d = H[j * W + i + 1], b = H[(j + 1) * W + i], c = H[(j + 1) * W + i + 1]
      let h, sx, sz
      // the same split as the terrain mesh: south-west to north-east
      if (u + v <= 1) { sx = d - a; sz = b - a; h = a + u * sx + v * sz } else { sx = c - b; sz = c - d; h = c - (1 - u) * sx - (1 - v) * sz }
      if (out) {
        const nx = -sx / FINE, nz = -sz / FINE, l = Math.hypot(nx, 1, nz)
        out.nx = nx / l; out.ny = 1 / l; out.nz = nz / l
      }
      return h
    }
    return NaN
  }

  let stairs = null
  let walking = () => false
  function setStairs(flights, onFoot = () => false) {
    stairs = stairSurfaces(flights)
    walking = onFoot
  }

  /** What the rider stands on at (x, z): a favela road, else the patch; NaN outside them. */
  function groundAt(x, z, out) {
    if (x < box.x0 - 20 || x > box.x1 + 20 || z < box.z0 - 20 || z > box.z1 + 20) return NaN
    if (roadAt(x, z)) {
      if (out) {
        // tilted along the road only: flat across it
        const g = hit.road.pts ? hit.along : 0
        const nx = -(hit.dx || 0) * g, nz = -(hit.dz || 0) * g, l = Math.hypot(nx, 1, nz)
        out.nx = nx / l; out.ny = 1 / l; out.nz = nz / l
      }
      out && (out.road = hit.road)
      return hit.y
    }
    if (out) out.road = null
    const y = patchAt(x, z, out)
    return stairs && Number.isFinite(y) ? stairs(x, z, y, walking, out) : y
  }

  return { patches, cut, groundAt, patchAt, roadAt, clearance, hit, box, setStairs }
}

/** Carve every road's bed and every pad into a patch. */
function carve(p, roads, pads) {
  const n = p.fw * p.fh
  const hi = new Float32Array(n).fill(Infinity), lo = new Float32Array(n).fill(-Infinity)
  const REACH = 16
  const visit = (x0, z0, x1, z1, fn) => {
    const i0 = Math.max(0, Math.floor((x0 - p.x0) / FINE)), i1 = Math.min(p.fw - 1, Math.ceil((x1 - p.x0) / FINE))
    const j0 = Math.max(0, Math.floor((z0 - p.z0) / FINE)), j1 = Math.min(p.fh - 1, Math.ceil((z1 - p.z0) / FINE))
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const at = j * p.fw + i
      if (p.heights[at] !== p.heights[at] || p.edge[at]) continue
      fn(at, p.x0 + i * FINE, p.z0 + j * FINE)
    }
  }
  const bound = (at, target, dd) => {
    if (dd > REACH) return
    // the bank steepens away from the road, so even on a hillside steeper than BANK it meets the
    // natural ground before REACH instead of ending in a cliff
    const rise = BANK * dd + 0.4 * Math.max(0, dd - 6) ** 2
    const up = target + rise, down = target - rise
    if (up < hi[at]) hi[at] = up
    if (down > lo[at]) lo[at] = down
  }
  for (const road of roads) {
    const w = road.half + SHOULDER
    for (let k = 0; k < road.pts.length - 1; k++) {
      const a = road.pts[k], b = road.pts[k + 1]
      const sx = b.x - a.x, sz = b.z - a.z, len2 = sx * sx + sz * sz
      const r = w + REACH
      visit(Math.min(a.x, b.x) - r, Math.min(a.z, b.z) - r, Math.max(a.x, b.x) + r, Math.max(a.z, b.z) + r, (at, x, z) => {
        const t = Math.max(0, Math.min(1, ((x - a.x) * sx + (z - a.z) * sz) / len2))
        const d = Math.hypot(x - a.x - sx * t, z - a.z - sz * t)
        bound(at, a.y + (b.y - a.y) * t - BED, Math.max(0, d - w))
      })
    }
  }
  for (const pad of pads) {
    const r = pad.r + SHOULDER + REACH
    visit(pad.x - r, pad.z - r, pad.x + r, pad.z + r, (at, x, z) => bound(at, pad.y - BED, Math.max(0, Math.hypot(x - pad.x, z - pad.z) - pad.r - SHOULDER)))
  }
  const H = p.heights
  for (let at = 0; at < n; at++) {
    if (H[at] !== H[at]) continue
    let h = H[at]
    if (h < lo[at]) h = lo[at]
    if (h > hi[at]) h = hi[at] // the lower bed wins where two disagree
    H[at] = h
  }
}
