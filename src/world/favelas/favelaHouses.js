// The houses of the favelas with streets, as plain data (after delivery-game's
// houses.ts): a front row along both sides of every street, facing it, its
// floor at the street with the odd gap for a footpath; one or two rows behind,
// reached by the gaps; then infill over the rest of the favela, facing downhill.
// Each house is a box turned about the vertical, never over a road or another
// house (walls may touch). Its floor is at its door; on a slope the hill
// either rises behind it, and it gains storeys until its roof clears it, or
// falls away, and a bare foundation goes down to the lowest ground under it.
import { mulberry32 } from '../terrain.js'

export const COLORS = ['#b5532d', '#c9713f', '#d9894f', '#a8462a', '#e3a0a4', '#e8c547', '#3fa7a0', '#4a78c2', '#ece3d3', '#7fb069', '#d65f5f', '#c2b280']
/** Houses are sunk this far into the ground (the facade shader paints it as foundation). */
export const SINK = 4
const APRON = 0.7 // pavement between a street's edge and the house fronts
const BUCKET = 12
const MAX_SLOPE = 1.05

/**
 * `plan` from planFavelas(), `ground` from buildFavelaGround(). Returns
 * { houses, solids, tanks, foundations, doors }: houses and tanks in
 * makeInstanced()'s format (houses sunk by SINK), solids for addSolid(),
 * foundations as boxes, and doors (the front of each street-facing house:
 * where it is, which road, its floor) for deliveries.
 */
export function planFavelaHouses(plan, ground) {
  const rnd = mulberry32(5150)
  const out = { houses: [], solids: [], tanks: [], foundations: [], doors: [], homes: [] }
  const placed = []
  const buckets = new Map()
  const key = (i, j) => i * 100003 + j

  const corners = (h, grow = 0) => {
    const c = Math.cos(h.ry), s = Math.sin(h.ry)
    const hw = h.w / 2 + grow, hd = h.d / 2 + grow
    // local +x is (cos ry, -sin ry), local +z (sin ry, cos ry)
    return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => ({ x: h.x + c * hw * u + s * hd * v, z: h.z - s * hw * u + c * hd * v }))
  }
  // separating axes: two turned boxes overlap unless some edge direction separates them
  const overlap = (a, b) => {
    const pa = corners(a, -0.08), pb = corners(b, -0.08)
    for (const h of [a, b]) {
      for (const [ax, az] of [[Math.cos(h.ry), -Math.sin(h.ry)], [Math.sin(h.ry), Math.cos(h.ry)]]) {
        let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity
        for (const p of pa) { const d = p.x * ax + p.z * az; a0 = Math.min(a0, d); a1 = Math.max(a1, d) }
        for (const p of pb) { const d = p.x * ax + p.z * az; b0 = Math.min(b0, d); b1 = Math.max(b1, d) }
        if (a1 <= b0 || b1 <= a0) return false
      }
    }
    return true
  }
  const near = (h) => {
    const r = Math.max(h.w, h.d)
    const list = []
    for (let j = Math.floor((h.z - r) / BUCKET); j <= Math.floor((h.z + r) / BUCKET); j++)
      for (let i = Math.floor((h.x - r) / BUCKET); i <= Math.floor((h.x + r) / BUCKET); i++) list.push(...(buckets.get(key(i, j)) || []))
    return list
  }
  // a band on a hillside (Vidigal's side facing Leblon) counts only between its heights
  const areaOf = (x, z) => plan.areas.find((a) => Math.hypot(x - a.x, z - a.z) < a.r &&
    !(a.lobe && !(ground.patchAt(x, z) >= a.hMin && ground.patchAt(x, z) <= a.hMax)))
  /** Whether a house fits: in its favela, on the patch, off every road, clear of every house. */
  const fits = (h, roadMargin = 0.4) => {
    const pts = [...corners(h), { x: h.x, z: h.z }, ...corners(h).map((p, k, a) => ({ x: (p.x + a[(k + 1) % 4].x) / 2, z: (p.z + a[(k + 1) % 4].z) / 2 }))]
    // far enough from every road at its middle, its corners are too
    const mid = ground.clearance(h.x, h.z)
    if (mid < roadMargin) return false
    const clear = mid > Math.hypot(h.w, h.d) / 2 + roadMargin
    for (const p of pts) {
      if (!areaOf(p.x, p.z)) return false
      if (ground.patchAt(p.x, p.z) !== ground.patchAt(p.x, p.z)) return false
      if (!clear && ground.clearance(p.x, p.z) < roadMargin) return false
    }
    for (const o of near(h)) if (overlap(h, o)) return false
    return true
  }
  const add = (h) => {
    placed.push(h)
    const r = Math.max(h.w, h.d) / 2
    for (let j = Math.floor((h.z - r) / BUCKET); j <= Math.floor((h.z + r) / BUCKET); j++)
      for (let i = Math.floor((h.x - r) / BUCKET); i <= Math.floor((h.x + r) / BUCKET); i++) {
        const k = key(i, j)
        if (!buckets.has(k)) buckets.set(k, [])
        buckets.get(k).push(h)
      }
  }
  const color = () => COLORS[Math.floor(rnd() * COLORS.length)]
  const storeys = () => Math.min(4, 1 + Math.floor(rnd() * rnd() * 4.5))

  /** Finish a house: storeys to clear the hill behind it, its foundation, roof extras, its solid. */
  const build = (h) => {
    const cs = corners(h)
    let lowest = Infinity, highest = -Infinity
    for (const p of [...cs, { x: h.x, z: h.z }]) {
      const g = ground.patchAt(p.x, p.z)
      lowest = Math.min(lowest, g)
      highest = Math.max(highest, g)
    }
    let floors = h.floors
    while (floors < 5 && h.floor + floors * 3 + 0.6 < highest + 1.2) floors++
    const height = floors * 3 + 0.6
    const top = h.floor + height
    const box = { x: h.x, y: h.floor - SINK, z: h.z, ry: h.ry, sx: h.w, sy: height + SINK, sz: h.d, c: h.c }
    out.houses.push(box)
    out.solids.push({ x: h.x, z: h.z, sx: h.w, sz: h.d, ry: h.ry, top })
    if (lowest < h.floor - SINK) out.foundations.push({ x: h.x, y: lowest - 0.5, z: h.z, ry: h.ry, sx: h.w - 0.1, sy: h.floor - SINK - lowest + 0.6, sz: h.d - 0.1, c: '#6b5c52' })
    // "puxadinho": a smaller room built on the roof later, in its own colour
    let tx = h.x, tz = h.z, ty = top
    if (rnd() < 0.4) {
      const aw = h.w * (0.5 + rnd() * 0.3), ad = h.d * (0.5 + rnd() * 0.3)
      const ox = (rnd() - 0.5) * (h.w - aw), oz = (rnd() - 0.5) * (h.d - ad)
      tx = h.x + Math.cos(h.ry) * ox + Math.sin(h.ry) * oz
      tz = h.z - Math.sin(h.ry) * ox + Math.cos(h.ry) * oz
      out.houses.push({ x: tx, y: ty - SINK, z: tz, ry: h.ry, sx: aw, sy: 3.6 + SINK, sz: ad, c: color() })
      out.solids.push({ x: tx, z: tz, sx: aw, sz: ad, ry: h.ry, top: ty + 3.6 })
      ty += 3.6
    }
    const tank = rnd() < 0.35
    if (tank) out.tanks.push({ x: tx + (rnd() - 0.5), y: ty, z: tz + (rnd() - 0.5), sx: 1.1, sy: 1.3, sz: 1.1, c: '#2f6fd0' })
    // for the street life (favelaLife.js): the house's front faces local +z (the street, or downhill)
    out.homes.push({ x: h.x, z: h.z, w: h.w, d: h.d, ry: h.ry, floor: h.floor, top, roof: ty, floors, road: h.road ?? null, c: h.c, tank, extra: ty > top, box })
  }

  // front rows: every street's, both sides, before any back row
  const fronts = []
  for (const road of plan.roads) {
    if (road.kind === 'avenue' && !areaOf(road.pts.at(-1).x, road.pts.at(-1).z)) continue
    for (const side of [-1, 1]) {
      let s = 2 + rnd() * 2
      while (s < road.length - 2) {
        const w = 4.5 + rnd() * 4.5, d = 5 + rnd() * 4
        const mid = s + w / 2
        let i = road.cum.findIndex((c) => c >= mid)
        if (i < 0 || i > road.pts.length - 2) i = road.pts.length - 2
        const a = road.pts[Math.max(0, i - 1)], b = road.pts[i + 1]
        const tx = b.x - a.x, tz = b.z - a.z, tl = Math.hypot(tx, tz) || 1
        // right of the road's heading is (-tz, tx)
        const nx = (-tz / tl) * side, nz = (tx / tl) * side
        const p = road.pts[i]
        const off = road.half + APRON + d / 2
        const h = { x: p.x + nx * off, z: p.z + nz * off, w, d, ry: Math.atan2(-nx, -nz), floor: p.y + 0.15, floors: storeys(), c: color(), road: road.id }
        if (fits(h)) {
          add(h)
          fronts.push({ h, nx, nz })
          out.doors.push({ x: p.x + nx * (road.half + APRON * 0.5), z: p.z + nz * (road.half + APRON * 0.5), y: p.y, road: road.id, area: road.area, house: h })
          s += w + (rnd() < 0.18 ? 1.4 + rnd() * 1.2 : 0) // now and then a gap: a footpath to the rows behind
        } else s += 1.5
      }
    }
  }
  for (const h of placed) build(h)
  const builtFront = placed.length

  // back rows, behind the fronts, facing the same street
  for (let row = 0; row < 2; row++) {
    for (const f of fronts) {
      const { h: fh, nx, nz } = f
      const w = 4 + rnd() * 4, d = 4.5 + rnd() * 3.5
      const off = fh.d / 2 + d / 2 + 0.05 + row * 7
      const h = { x: fh.x + nx * off + (rnd() - 0.5) * 2 * -nz, z: fh.z + nz * off + (rnd() - 0.5) * 2 * nx, w, d, ry: fh.ry, floors: storeys(), c: color() }
      const g = ground.patchAt(h.x - nx * d / 2, h.z - nz * d / 2)
      if (g !== g) continue
      h.floor = g + 0.1
      if (fits(h, 0.8)) add(h)
    }
  }
  // infill over the rest, facing downhill
  const STEP = 6.4
  for (const a of plan.areas) {
    for (let gz = -a.r; gz <= a.r; gz += STEP) for (let gx = -a.r; gx <= a.r; gx += STEP) {
      const x = a.x + gx + (rnd() - 0.5) * STEP * 0.5, z = a.z + gz + (rnd() - 0.5) * STEP * 0.5
      if (rnd() < 0.08 || Math.hypot(x - a.x, z - a.z) > a.r * (0.9 + 0.1 * rnd())) continue
      const g = ground.patchAt(x, z)
      if (g !== g || g < 6) continue
      const e = 3
      const sx = (ground.patchAt(x + e, z) - ground.patchAt(x - e, z)) / (2 * e)
      const sz = (ground.patchAt(x, z + e) - ground.patchAt(x, z - e)) / (2 * e)
      const slope = Math.hypot(sx, sz)
      if (!(slope <= MAX_SLOPE)) continue
      const w = 5 + rnd() * 3, d = w * (0.75 + rnd() * 0.4)
      const ry = (slope > 0.06 ? Math.atan2(-sx, -sz) : Math.round(rnd() * 4) * (Math.PI / 2)) + (rnd() - 0.5) * 0.3
      const h = { x, z, w, d, ry, floor: g, floors: storeys(), c: color() }
      if (fits(h, 0.8)) add(h)
    }
  }
  for (let k = builtFront; k < placed.length; k++) build(placed[k])
  return out
}
