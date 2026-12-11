// Close-up additions are planned after the houses and street life. They read
// those plans and use their own hashes, so no existing placement draws change.
import { terrainAt } from '../terrainGrid.js'
import { POLE } from './favelaLife.js'

export const FAVELA_DETAIL_RADIUS = 120
export const FAVELA_DETAIL_MARGIN = 0.4
const FAVELA_DETAIL_AREAS = new Set(['Vidigal', 'Cantagalo'])
const CONCRETE = '#aaa298'
const RAILS = ['#447a64', '#3e6389', '#965545', '#b4a44f']

function hash(x, z, salt) {
  let h = Math.imul(Math.round(x * 100), 374761393) ^ Math.imul(Math.round(z * 100), 668265263) ^ salt
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

// Integer arithmetic shared with FAVELA_FACADE. Small operands keep the bay
// masks identical on the CPU and GPU, including the ground-floor door.
export const favelaBaySeed = ({ x, z }) => 1 + Math.floor(hash(x, z, 7337) * 251)
const doorBay = (seed, bays) => seed % bays
const bayRoll = (seed, bay, floor, axis) => {
  const key = seed + bay * 17 + floor * 53 + axis * 31
  return ((key * (key + 61)) % 253) / 253
}

export function favelaOffset(item, x, z) {
  const c = Math.cos(item.ry), s = Math.sin(item.ry)
  return { x: item.x + x * c + z * s, z: item.z - x * s + z * c }
}

function instance(frame, lx, y, lz, sx, sy, sz, c, ry = frame.ry) {
  return { ...favelaOffset(frame, lx, lz), y, ry, sx, sy, sz, c }
}

function overlap(a, b, margin = 0) {
  const dx = a.x - b.x, dz = a.z - b.z
  const cos = Math.abs(Math.cos(a.ry - b.ry)), sin = Math.abs(Math.sin(a.ry - b.ry))
  for (const [u, v] of [[a, b], [b, a]]) {
    const c = Math.cos(u.ry), s = Math.sin(u.ry)
    if (Math.abs(dx * c - dz * s) >= (u.sx + v.sx * cos + v.sz * sin) / 2 + margin) return false
    if (Math.abs(dx * s + dz * c) >= (u.sz + v.sx * sin + v.sz * cos) / 2 + margin) return false
  }
  return true
}

function footprints(items, intersects = overlap) {
  const cells = new Map()
  const cell = 12
  function visit(rect, fn, grow = 0) {
    const r = Math.hypot(rect.sx, rect.sz) / 2 + grow
    for (let i = Math.floor((rect.x - r) / cell); i <= Math.floor((rect.x + r) / cell); i++) {
      for (let j = Math.floor((rect.z - r) / cell); j <= Math.floor((rect.z + r) / cell); j++) {
        const k = i * 1009 + j
        if (fn(cells.get(k), k)) return true
      }
    }
    return false
  }
  function add(rect) {
    visit(rect, (items, key) => {
      if (items) items.push(rect)
      else cells.set(key, [rect])
    })
  }
  items.forEach(add)
  const hits = (rect, margin = 0) => visit(rect, (items) => items?.some((other) => intersects(rect, other, margin)), margin)
  return { add, hits }
}

function storefrontClearance(life) {
  // Keep the lettering visible through the depth of the largest overhang.
  const lettering = (item, back) => {
    const reach = 1.5
    return instance(item, 0, item.y, (reach - back) / 2, item.sx + 0.04, item.sy + 0.04, reach + back)
  }
  const volumes = [
    ...life.signs.map((item) => lettering(item, item.sz / 2)),
    ...life.wallAds.map((item) => lettering(item, 0.01)),
    // The sloped sheet and hanging flap extend from -0.32 to +0.134 in local y.
    ...life.awnings.map((item) => instance(item, 0, item.y - 0.092 * item.sy, 0, item.sx, 0.456 * item.sy, 1.004 * item.sz)),
  ]
  return footprints(volumes, (a, b, margin) => Math.abs(a.y - b.y) < (a.sy + b.sy) / 2 && overlap(a, b, margin))
}

export function favelaFootprintSamples(rect, spacing = 0.7) {
  const samples = []
  const width = Math.ceil(rect.sx / spacing), depth = Math.ceil(rect.sz / spacing)
  for (let i = 0; i <= width; i++) for (let j = 0; j <= depth; j++) {
    samples.push(favelaOffset(rect, (i / width - 0.5) * rect.sx, (j / depth - 0.5) * rect.sz))
  }
  return samples
}

function roadClear(rect, ground, margin = FAVELA_DETAIL_MARGIN) {
  const center = ground.clearance(rect.x, rect.z)
  if (center < margin) return false
  if (center >= Math.hypot(rect.sx, rect.sz) / 2 + margin) return true
  return favelaFootprintSamples(rect).every(({ x, z }) => ground.clearance(x, z) >= margin)
}

function patchAt(ground, p) {
  return ground.patchAt(p.x, p.z)
}

/** Local x runs uphill on a flight. The landings are level extensions at its ends. */
function flight(start, end, y0, y1, width, c, road = null) {
  const run = Math.hypot(end.x - start.x, end.z - start.z)
  const ry = Math.atan2(start.z - end.z, end.x - start.x)
  const minSteps = Math.max((y1 - y0) / 0.21, run / 0.31)
  const steps = Math.ceil(minSteps / 6) * 6
  return { x: (start.x + end.x) / 2, z: (start.z + end.z) / 2, ry, sx: run + 0.85, sz: width,
    run, y: y0, top: y1, steps, start, end, c, road }
}

function roadFrame(road, i, side) {
  const p = road.pts[i], a = road.pts[i - 1], b = road.pts[i + 1]
  const dx = b.x - a.x, dz = b.z - a.z, len = Math.hypot(dx, dz)
  const nx = -dz / len * side, nz = dx / len * side
  return { p, ry: Math.atan2(-dz, dx), at: (offset) => ({ x: p.x + nx * (road.half + offset), z: p.z + nz * (road.half + offset) }) }
}

function hillsideFlight(road, frame, facing, shift, ground, occupied, front) {
  const { p, at, ry } = frame
  const toe = { ...at(Math.abs(facing) > 0.4 ? 1.2 : 1.04), ry }
  const start = favelaOffset(toe, shift, 0)
  const gap = { ...start, ry: Math.atan2(p.z - toe.z, toe.x - p.x) + facing }
  // Probe both sides of the flight within the front row, including bends.
  if (![-1, 1].every((sgn) => front.hits({ ...favelaOffset(gap, 2.5, sgn * 4.6), ry: gap.ry, sx: 5.0, sz: 7.5 }))) return null
  const y0 = Math.max(patchAt(ground, start), p.y - 0.11) + 0.045
  for (const run of [5.7, 4.2, 3.1, 7.2, 2.5, 1.9]) {
    const end = favelaOffset(gap, run, 0)
    const y1 = patchAt(ground, end) + 0.15
    const grade = (y1 - y0) / run
    if (!(grade >= 0.23 && grade <= 0.93)) continue
    const rail = RAILS[Math.floor(hash(p.x, p.z, 7339) * RAILS.length)]
    const st = flight(start, end, y0, y1, 1.08, rail, road.id)
    if (occupied.hits(st, 0.105) || !roadClear(st, ground)) continue
    const onBank = favelaFootprintSamples(st, 0.45).every((q) => {
      const x = (q.x - start.x) * Math.cos(st.ry) - (q.z - start.z) * Math.sin(st.ry)
      const t = Math.max(0, Math.min(1, x / run))
      const h = patchAt(ground, q), y = y0 + (y1 - y0) * t
      return h < y + 0.24 && h > y - (t > 0 && t < 1 ? 1.40 : 0.32)
    })
    if (onBank) return st
  }
  return null
}

function planEscadarias(roads, ground, occupied, housesByRoad) {
  const stairs = []
  for (const road of roads) {
    if (road.kind === 'avenue') continue
    const fronts = housesByRoad.get(road.id)
    if (!fronts) continue
    const front = footprints(fronts)
    let next = 5
    for (let i = 2; i < road.pts.length - 2; i++) {
      if (road.cum[i] < next) continue
      for (const side of [-1, 1]) {
        const frame = roadFrame(road, i, side)
        let st = null
        const angles = road.kind === 'main' || road.kind === 'steep' ? [0, -0.24, 0.24, -0.50, 0.50, -0.76, 0.76] : [0, -0.24, 0.24]
        for (const shift of [0, -0.68, 0.68]) {
          for (const angle of angles) {
            st = hillsideFlight(road, frame, angle, shift, ground, occupied, front)
            if (st) break
          }
          if (st) break
        }
        if (!st) continue
        occupied.add(st)
        stairs.push(st)
        next = road.cum[i] + 22
        break
      }
    }
  }
  return stairs
}

function planBanks(roads, ground, occupied, guardWalls, fronts) {
  const walls = [], rubble = [], scrub = []
  const oldWalls = footprints(guardWalls)
  const rubbleColors = ['#887b6c', '#aa9d87', '#925740', '#686356', '#c2afa0']
  const scrubColors = ['#657748', '#737c42', '#48633f', '#7c8252']
  for (const road of roads) {
    for (let i = 2; i < road.pts.length - 2; i += 2) for (const side of [-1, 1]) {
      const { at, ry } = roadFrame(road, i, side)
      for (const offset of [1.35, 2.45, 3.75]) {
        const wall = { ...at(offset), ry, sx: 3.75, sz: 0.38, road: road.id }
        if (occupied.hits(wall, 0.25) || oldWalls.hits(wall, 0.15) || !roadClear(wall, ground)) continue
        const front = [-1.8, 0, 1.8].map((x) => patchAt(ground, favelaOffset(wall, x, -side * 0.5)))
        const back = [-1.8, 0, 1.8].map((x) => patchAt(ground, favelaOffset(wall, x, side * 1.05)))
        const relief = Math.max(...back) - Math.min(...front)
        if (!(relief > 0.88 && relief < 4.1 && back[1] - front[1] > 0.68)) continue
        const y = Math.min(...front) - 0.38
        const top = Math.max(...front, ...back) + 0.11
        const section = { ...wall, y: (y + top) / 2, sy: top - y, top, bottom: y, relief }
        if (fronts.hits(section)) continue
        const brick = hash(wall.x, wall.z, 7341) < 0.28
        walls.push({ ...section, brick, c: brick ? '#a06951' : CONCRETE })
        occupied.add(wall)
        break
      }
      // Irregular clusters on exposed shoulders and banks. The ground shader
      // supplies continuous colour and grit between these small silhouettes.
      for (let j = 0; j < 5; j++) {
        const bed = { ...at(1.45 + j * 1.3), ry }
        const u = hash(bed.x, bed.z, 7343)
        const p = favelaOffset(bed, (u - 0.5) * 3.6, (hash(bed.x, bed.z, 7345) - 0.5) * 1.3)
        const y = patchAt(ground, p)
        if (!Number.isFinite(y) || ground.clearance(p.x, p.z) < 1.0) continue
        const patch = { ...p, ry: u * 6.28, sx: 0.75, sz: 0.75 }
        if (occupied.hits(patch, 0.14)) continue
        const g = patchAt(ground, at(0.7))
        if (!(Math.abs(y - g) > 0.45) && u < 0.67) continue
        const s = 0.32 + hash(p.x, p.z, 7347) * 0.47
        if (u < 0.43) {
          scrub.push({ ...p, y: y - 0.1, ry: patch.ry, sx: s, sy: s * 1.16, sz: s, c: scrubColors[j % scrubColors.length] })
        } else {
          const litter = u > 0.87
          rubble.push({ ...p, y: y - 0.06, ry: patch.ry, sx: s, sy: s * (litter ? 0.25 : 0.42), sz: s * 0.74,
            c: litter ? ['#3b3a34', '#aeb1a0', '#676a83'][j % 3] : rubbleColors[j] })
        }
      }
    }
  }
  return { walls, rubble, scrub }
}

function planHouseDetails(homes, ground, occupied, fronts) {
  const details = []
  for (const h of homes) {
    const d = { h, slabs: [], frames: [], grilles: [], balconies: [], stair: null, meter: null, roof: null, prop: null }
    details.push(d)
    for (let f = 1; f <= h.floors; f++) {
      const roof = f === h.floors
      const y = roof ? h.top - 0.08 : h.floor + f * 3 + 0.015
      const overhang = 0.17
      let slab = instance(h, 0, y, 0, h.w + 2 * overhang, roof ? 0.24 : 0.22, h.d + 2 * overhang, CONCRETE)
      if (fronts.hits(slab)) {
        // End just inside the front wall and keep the slab visible at the sides and back.
        const cut = overhang + 0.02
        slab = { ...slab, ...favelaOffset(h, 0, -cut / 2), sz: slab.sz - cut }
        if (fronts.hits(slab)) continue
      }
      d.slabs.push(slab)
    }
    for (const face of [0, -1, 1, 2]) {
      const front = face === 0
      const side = Math.abs(face) === 1
      const w = side ? h.d : h.w, depth = side ? h.w : h.d
      const wall = { x: h.x, z: h.z, ry: h.ry + face * Math.PI / 2 }
      const bays = Math.max(1, Math.floor(w / 2.6)), seed = favelaBaySeed(h)
      for (let f = 0; f < h.floors; f++) for (let b = 0; b < bays; b++) {
        const street = front && f === 0
        if (street && (h.box.front || b === doorBay(seed, bays))) continue
        if (bayRoll(seed, b, f, side ? 1 : 0) > (front ? 0.8 : 0.62)) continue
        const x = ((b + 0.5) / bays - 0.5) * w, y = h.floor + f * 3
        const p = favelaOffset(wall, x, depth / 2 + 0.16)
        if (patchAt(ground, p) > y + 2.1) continue
        const frame = instance(wall, x, y, depth / 2, street ? 0.55 / 0.6 : 1, 1, 1,
          ['#70736e', '#d1cabe', '#829085'][seed % 3])
        d.frames.push(frame)
        if (street || bayRoll(seed + 29, f, b, 2) < 0.32) d.grilles.push({ ...frame, c: '#4d4b43' })
      }
    }
    const roll = hash(h.x, h.z, 7349)
    if (h.box.sheet) {
      d.roof = instance(h, 0, h.top - 0.09, 0, h.w + 0.46, 0.65 + roll * 0.36, h.d + 0.5,
        roll < 0.21 ? '#b07152' : '#93948f')
      d.roof.tile = roll < 0.21
    } else if (!h.extra && !h.tank && roll < 0.19) {
      d.prop = instance(h, h.w * 0.2, h.top, -h.d * 0.22, 1, 1, 1, roll < 0.11 ? '#e3dad0' : '#797369')
      d.prop.chair = roll < 0.11
    }
    if (h.road !== null && roll < 0.74) {
      const bays = Math.max(1, Math.floor(h.w / 2.6)), b = doorBay(favelaBaySeed(h), bays)
      const x = h.box.front ? h.w / 2 - 0.16 : ((b + 0.5) / bays - 0.5) * h.w + (b >= bays / 2 ? -0.86 : 0.86)
      const meter = instance(h, x, h.floor + 1.45, h.d / 2 + 0.045, 1, 1, 1, '#8b8c81')
      // Include the conduit rising above the meter.
      if (!fronts.hits(instance(meter, 0, meter.y + 0.4475, 0.014, 0.32, 1.325, 0.178))) d.meter = meter
    }
    if (h.floors < 2 || h.road === null) continue
    const up = h.floor + 3.13
    if (hash(h.x, h.z, 7351) < 0.46) {
      const w = Math.min(h.w * 0.57, 3.35)
      const x = (roll - 0.5) * (h.w - w - 0.3), z = h.d / 2
      for (const depth of [1.08, 0.77, 0.55]) {
        const slab = instance(h, x, up - 0.11, z + (depth - 0.1) / 2, w, 0.22, depth + 0.1, CONCRETE)
        const clear = instance(h, x, up, z + depth / 2 + 0.045, w, 0.22, depth - 0.09, CONCRETE)
        if (!roadClear(slab, ground, 0.07) || occupied.hits(clear, 0.025)) continue
        const balcony = [slab,
          instance(h, x, up + 0.42, z + depth - 0.075, w, 0.84, 0.15, '#ad9b88'),
          instance(h, x - w / 2 + 0.075, up + 0.42, z + (depth - 0.15) / 2, 0.15, 0.84, depth - 0.15, '#ad9b88'),
          instance(h, x + w / 2 - 0.075, up + 0.42, z + (depth - 0.15) / 2, 0.15, 0.84, depth - 0.15, '#ad9b88')]
        if (balcony.some((part) => fronts.hits(part))) continue
        d.balconies.push(...balcony)
        occupied.add(clear)
        break
      }
    }
    if (hash(h.x, h.z, 7353) > 0.65) continue
    for (const side of (roll < 0.5 ? [-1, 1] : [1, -1])) {
      const x = side * (h.w / 2 + 0.63), z = h.d / 2
      const start = favelaOffset(h, x, z - 0.48), end = favelaOffset(h, x, z - Math.min(h.d - 0.8, 5.8))
      const y = patchAt(ground, start) + 0.12
      if (!(Math.abs(y - h.floor) < 0.6 && (up - y) / Math.hypot(end.x - start.x, end.z - start.z) < 0.87)) continue
      const st = flight(start, end, y, up, 1.12, RAILS[Math.floor(roll * RAILS.length)], h.road)
      if (occupied.hits(st, 0.015) || !roadClear(st, ground)) continue
      if (!favelaFootprintSamples(st).every((p) => patchAt(ground, p) <= y + (up - y) * Math.min(1, Math.hypot(p.x - start.x, p.z - start.z) / st.run) + 0.1)) continue
      st.railSide = side
      d.stair = st
      d.stairDoor = instance(h, side * (h.w / 2 + 0.026), up + 1.0, z - Math.min(h.d - 0.8, 5.8),
        0.86, 2.0, 0.075, '#68766f', h.ry + side * Math.PI / 2)
      occupied.add(st)
      break
    }
  }
  return details
}

function planPoleKnots(life, fronts) {
  const knots = []
  for (const p of [...life.poles, ...life.lampPoles]) {
    const r = hash(p.x, p.z, 7355)
    if (r >= 0.69) continue
    const knot = { ...p, y: p.y + POLE.tel - 0.16 + r * 0.42, sx: 1, sy: 1, sz: 1, c: '#393635' }
    if (!fronts.hits(instance(knot, 0, knot.y, 0.16, 1.45, 0.90, 0.42))) knots.push(knot)
  }
  return knots
}

export function planFavelaDetail(plan, ground, houses, life, guardWalls = []) {
  const roads = plan.roads.filter((r) => FAVELA_DETAIL_AREAS.has(r.area))
  const occupied = footprints([...houses.solids, ...life.solids])
  const fronts = storefrontClearance(life)
  const byRoad = new Map()
  for (const h of houses.homes) {
    if (h.road === null) continue
    if (!byRoad.has(h.road)) byRoad.set(h.road, [])
    byRoad.get(h.road).push({ ...h.box, sx: h.w, sz: h.d })
  }
  const stairs = planEscadarias(roads, ground, occupied, byRoad)
  const homes = planHouseDetails(houses.homes, ground, occupied, fronts)
  return { homes, stairs, ...planBanks(roads, ground, occupied, guardWalls, fronts), knots: planPoleKnots(life, fronts) }
}

/**
 * Guard walls along Niemeyer where the ground drops away from it: boxes for
 * the mesh and solids for the rider, one every few metres.
 */
export function planGuardWalls(roads, ground) {
  const walls = []
  for (const r of roads) {
    if (r.kind !== 'avenue' && r.kind !== 'edge') continue
    for (let k = 2; k < r.pts.length - 2; k += 2) {
      const a = r.pts[k - 1], b = r.pts[k + 1], p = r.pts[k]
      const tx = b.x - a.x, tz = b.z - a.z, tl = Math.hypot(tx, tz)
      const nx = -tz / tl, nz = tx / tl
      for (const side of [-1, 1]) {
        const off = r.half + 0.25
        const gx = p.x + nx * (r.half + 4) * side, gz = p.z + nz * (r.half + 4) * side
        const fine = ground.patchAt(gx, gz)
        const g = fine === fine ? fine : terrainAt(gx, gz)
        if (!(g < p.y - 1.5)) continue
        walls.push({ x: p.x + nx * off * side, y: p.y - 0.3, z: p.z + nz * off * side, ry: Math.atan2(tx, tz), sx: 0.3, sy: 1.2, sz: tl + 0.1, c: '#b8b2a6' })
      }
    }
  }
  return walls
}
