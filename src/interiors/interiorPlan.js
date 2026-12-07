// The shops you can walk into, as plain data (tested in Node): botecos,
// pizzerias, padarias (and the lanchonetes, cafés and juice bars like them)
// and pharmacies. Each is the room the storefront shader already draws behind
// the glass (buildingMeshes.js ROOM), made real when the courier is near on
// foot (Interiors.jsx): the same width, depth and height, the counter across
// the back where the shader puts it, the staff behind it, and the furniture of
// its kind in front. Pickups at these shops are collected at the counter
// (delivery.js `spot.inside`).
//
// Room coordinates: x across the opening from its left edge (0..W, the side
// walls 0.2 m beyond), y up from the floor, d into the room from the opening
// (0..D). In the world, x runs along the storefront's t = (cos ry, -sin ry)
// and d against its outward normal n = (sin ry, cos ry).
import { mulberry32 } from '../world/terrain.js'
import { walkInKind, SHOP_OPENING } from '../world/buildings.js'
import { outfit, POSE, FLAG } from '../people/peoplePlan.js'

export const ROOM = {
  height: 3.1, // the ceiling, as in the shader
  wall: 0.2, // side walls this far beyond the opening's edges
  minDepth: 4.5,
  minWidth: 3.0,
  step: 0.4, // the most the floor may sit above or below the sidewalk outside
  counterBack: 1.4, // the counter's front this far from the back wall
  counterDepth: 0.6,
}
export const OVEN_WIDTH = 4.4 // pizzerias at least this wide have a real wood oven in the back corner

/** The counter across the back: { x0, x1, d0, d1, h }, the same numbers as the storefront shader's. */
export function counterOf(kind, W, D) {
  const d0 = D - ROOM.counterBack
  const x1 = kind === 'pizzeria' && W >= OVEN_WIDTH ? W - 1.9 : W - 1.0
  return { x0: -ROOM.wall, x1, d0, d1: d0 + ROOM.counterDepth, h: kind === 'farmacia' ? 1.0 : 1.05 }
}

/**
 * The enterable shops among the storefronts: [{ id (storefront index), kind, x, z, ry, floor, W, D, seed,
 * building: { x, z, sx, sz, ry, top } }]. `groundAt(x, z)` is the ground outside: a shop whose floor is more than
 * `ROOM.step` above or below the sidewalk in front isn't enterable.
 */
export function planInteriors(storefronts, buildings, groundAt) {
  const out = []
  for (let id = 0; id < storefronts.length; id++) {
    const s = storefronts[id]
    const kind = walkInKind(s.slot)
    if (!kind || s.closed || s.building == null || s.depth < ROOM.minDepth || s.sx < ROOM.minWidth) continue
    const floor = s.y - SHOP_OPENING / 2
    const nx = Math.sin(s.ry), nz = Math.cos(s.ry)
    if (groundAt && Math.abs(groundAt(s.x + nx * 1.2, s.z + nz * 1.2) - floor) > ROOM.step) continue
    const b = buildings[s.building]
    out.push({
      id, kind, x: s.x, z: s.z, ry: s.ry, floor, W: s.sx, D: s.depth, seed: s.seed, frame: s.c,
      building: { x: b.groundBox.x, z: b.groundBox.z, sx: b.groundBox.sx, sz: b.groundBox.sz, ry: b.ry || 0, top: b.floorY + b.height },
    })
  }
  return out
}

/** A point in a room (x across, y up, d in) to the world: { x, y, z }. */
export function roomToWorld(room, x, y, d, out = {}) {
  const tx = Math.cos(room.ry), tz = -Math.sin(room.ry), nx = Math.sin(room.ry), nz = Math.cos(room.ry)
  const a = x - room.W / 2
  out.x = room.x + tx * a - nx * d
  out.y = room.floor + y
  out.z = room.z + tz * a - nz * d
  return out
}

/** A world point (x, z) to the room: { x, d }. */
export function worldToRoom(room, x, z, out = {}) {
  const tx = Math.cos(room.ry), tz = -Math.sin(room.ry), nx = Math.sin(room.ry), nz = Math.cos(room.ry)
  const dx = x - room.x, dz = z - room.z
  out.x = dx * tx + dz * tz + room.W / 2
  out.d = -(dx * nx + dz * nz)
  return out
}

/** A box in the room (centre x, d; size sx across, sd deep) as a world box { x, z, sx, sz, ry }. */
export function roomBox(room, x, d, sx, sd) {
  const p = roomToWorld(room, x, 0, d)
  return { x: p.x, z: p.z, sx, sz: sd, ry: room.ry }
}

/**
 * The building's collision box with the room cut out of it: up to four boxes { x, z, sx, sz, ry } turned like
 * the building, whose inner faces are the room's walls. The room reaches from the back wall to just past the
 * opening, and across from wall to wall.
 */
export function cutBuilding(room) {
  const B = room.building
  const c = Math.cos(B.ry), s = Math.sin(B.ry)
  // the room's corners in the building's own frame (axis-aligned there: shops are on its faces)
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity
  for (const [x, d] of [[-ROOM.wall, -0.1], [room.W + ROOM.wall, -0.1], [-ROOM.wall, room.D], [room.W + ROOM.wall, room.D]]) {
    const p = roomToWorld(room, x, 0, d)
    const dx = p.x - B.x, dz = p.z - B.z
    const lx = dx * c - dz * s, lz = dx * s + dz * c
    x0 = Math.min(x0, lx); x1 = Math.max(x1, lx); z0 = Math.min(z0, lz); z1 = Math.max(z1, lz)
  }
  const hx = B.sx / 2, hz = B.sz / 2
  x0 = Math.max(x0, -hx); x1 = Math.min(x1, hx); z0 = Math.max(z0, -hz); z1 = Math.min(z1, hz)
  const pieces = []
  const add = (a0, a1, b0, b1) => {
    if (a1 - a0 < 0.01 || b1 - b0 < 0.01) return
    const lx = (a0 + a1) / 2, lz = (b0 + b1) / 2
    pieces.push({ x: B.x + lx * c + lz * s, z: B.z - lx * s + lz * c, sx: a1 - a0, sz: b1 - b0, ry: B.ry })
  }
  add(-hx, x0, -hz, hz)
  add(x1, hx, -hz, hz)
  add(x0, x1, -hz, z0)
  add(x0, x1, z1, hz)
  return pieces
}

// ---- what's inside --------------------------------------------------------------

const WOOD = 0x5a3418, DARK_WOOD = 0x3a2010, CHROME = 0xb8bcc0, WHITE = 0xeeeeea, STEEL = 0x8a8e92
const CRATE = [0xe8b81a, 0xc8281e, 0x2a6a2e]
const BOTTLE = [0x5a2a08, 0x1e4a1a, 0x6a3a0a]

/**
 * The room's furniture and people, in room coordinates: { counter, point (where the courier collects: { x, d }),
 * parts: [{ s: 'box' | 'cyl' | 'dome', x, y, d, sx, sy, sd, c, glow?, check? }] (centre x, d; base y),
 * solids: [{ x, d, sx, sd, h }], people: [{ x, y, d, ry (0 facing out to the street), pose, look, day, night,
 * staff? }], glass: { panes: [[x0, x1]], door: [x0, x1] } | null, fan: { x, d } | null, tv, oven }.
 */
export function roomLayout(room) {
  const { kind, W, D } = room
  const rnd = mulberry32(Math.floor(room.seed * 2147483000) + 7)
  const counter = counterOf(kind, W, D)
  const point = { x: Math.max(0.6, Math.min(counter.x1 - 0.55, (Math.max(0, counter.x0) + counter.x1) / 2)), d: counter.d0 - 0.55 }
  const parts = [], solids = [], people = []
  const L = { counter, point, parts, solids, people, glass: null, fan: null, tv: null, oven: null }
  const box = (x, y, d, sx, sy, sd, c, more) => parts.push({ s: 'box', x, y, d, sx, sy, sd, c, ...more })
  const cyl = (x, y, d, r, h, c, more) => parts.push({ s: 'cyl', x, y, d, sx: r * 2, sy: h, sd: r * 2, c, ...more })
  const solid = (x, d, sx, sd, h) => solids.push({ x, d, sx, sd, h })
  const pick = (list) => list[Math.floor(rnd() * list.length)]
  const clearOfPoint = (x, d, r) => Math.hypot(x - point.x, d - point.d) > r
  const person = (x, y, d, ry, pose, setting, occupancy, extra = {}) => {
    const look = outfit(rnd, setting)
    if (extra.shirt != null) look.shirt = extra.shirt
    if (extra.sleeve != null) look.style = [look.style[0], 0, extra.sleeve, look.style[3]]
    people.push({ x, y, d, ry, pose: [pose, rnd() * 100, 1, extra.flags || 0], look, day: rnd() < occupancy[0], night: rnd() < occupancy[1], staff: !!extra.staff })
  }

  // the counter: its front is drawn like the shader's (Interiors draws it), its top here
  const cx = (counter.x0 + counter.x1) / 2, cw = counter.x1 - counter.x0, cd = (counter.d0 + counter.d1) / 2
  const top = kind === 'pizzeria' ? 0xd8d4cc : kind === 'farmacia' ? 0xf2f2f0 : kind === 'padaria' ? 0xd0d8dc : DARK_WOOD
  box(cx, counter.h - 0.05, cd, cw, 0.05, ROOM.counterDepth + 0.04, top)
  solid(cx, cd, cw, ROOM.counterDepth, counter.h)
  // the staff behind it, facing the street
  const behind = counter.d1 + 0.38
  const staffShirt = kind === 'boteco' ? pick([0xeeeeee, 0xd8d0c0, 0x2a2a2a]) : kind === 'farmacia' ? 0xf4f4f4 : kind === 'pizzeria' ? 0xf0f0f0 : pick([0xf2f2f2, 0xe8e0d0])
  person(Math.max(0.5, point.x - 0.2 + (rnd() - 0.5) * 0.6), 0, behind, (rnd() - 0.5) * 0.4, POSE.stand, 'city', [1, 1], { shirt: staffShirt, sleeve: kind === 'farmacia' ? 0.5 : 0.17, staff: true })

  if (kind === 'boteco') {
    // stools along the counter, a beer fridge and crates by the door, the TV high on the wall, a fan
    for (let x = 0.42; x < counter.x1 - 0.25; x += 0.72) {
      if (!clearOfPoint(x, counter.d0 - 0.32, 0.6)) continue
      stool(box, cyl, x, counter.d0 - 0.32, 0xb8201a)
      if (rnd() < 0.5) person(x, 0.3, counter.d0 - 0.3, Math.PI, POSE.sit, 'bar', [0.35, 0.75], { flags: FLAG.bottle })
    }
    for (let k = Math.floor(rnd() * 3) + 1, x = 0.3; k > 0; k--, x += 0.22) {
      if (x > counter.x1 - 0.3) break
      cyl(x, counter.h, counter.d0 + 0.2, 0.035, 0.24, pick(BOTTLE))
    }
    fridge(box, solid, -ROOM.wall, 0.55, 1, 0.7)
    for (let k = 0; k < 3; k++) crate(box, -0.2 + 0.24, 1.48, k * 0.3, pick(CRATE), pick(BOTTLE))
    solid(0.04, 1.48, 0.48, 0.4, 0.9)
    if (W >= 4 && counter.d0 >= 3) {
      // a tall round table with a couple standing at it
      const tx = W - 0.65, td = Math.max(1.3, counter.d0 - 1.7)
      cyl(tx, 0, td, 0.22, 0.03, STEEL)
      cyl(tx, 0, td, 0.03, 1.05, STEEL)
      cyl(tx, 1.05, td, 0.34, 0.04, DARK_WOOD)
      solid(tx, td, 0.5, 0.5, 1.1)
      cyl(tx - 0.05, 1.09, td + 0.1, 0.035, 0.24, pick(BOTTLE))
      person(tx - 0.62, 0, td, Math.PI / 2, POSE.stand, 'bar', [0.3, 0.8], { flags: FLAG.bottle })
      person(tx, 0, td - 0.6, Math.PI, POSE.stand, 'bar', [0.15, 0.6], { flags: FLAG.bottle })
    }
    L.tv = { x: W + ROOM.wall - 0.06, y: 2.15, d: Math.min(D * 0.42, counter.d0 - 0.8), w: 0.9, h: 0.52 }
    L.fan = { x: W / 2, d: D * 0.45 }
  } else if (kind === 'pizzeria') {
    // the wood oven in the back corner, pizza boxes on the counter, two tables with checked cloths
    if (W >= OVEN_WIDTH) {
      const ox = W - 0.75, od = D - 0.9
      box(ox, 0, od, 1.7, 1.0, 1.8, 0x8a3a22)
      parts.push({ s: 'dome', x: ox, y: 1.0, d: od, sx: 1.5, sy: 0.85, sd: 1.6, c: 0xa04a2a })
      box(ox, 1.02, od - 0.78, 0.6, 0.42, 0.06, 0xff7a20, { glow: 1 })
      box(ox, 1.0, od - 0.95, 0.9, 0.06, 0.4, 0x6a6a6a)
      cyl(ox + 0.2, 1.7, od + 0.2, 0.16, ROOM.height - 1.7, 0x5a5a5a)
      solid(ox, od, 1.7, 1.8, 2)
      for (let k = 0; k < 5; k++) box(W - 1.75 + 0.02 * k, 0.12 * k, D - 0.3, 0.12, 0.12, 0.5, 0x7a5030)
      L.oven = { x: ox, d: od }
      person(ox - 0.1, 0, od - 1.35, Math.PI, POSE.stand, 'city', [1, 1], { shirt: 0xf6f6f6, staff: true })
    }
    for (let k = 0, n = 2 + Math.floor(rnd() * 4); k < n; k++) box(counter.x0 + 0.5, counter.h + k * 0.055, cd, 0.4, 0.05, 0.4, k % 2 ? 0xc8a070 : 0xf0ece0)
    box(counter.x1 - 0.35, counter.h, cd - 0.05, 0.36, 0.24, 0.3, 0x2a2a2a)
    for (let td = 1.1; td < counter.d0 - 1.1 && td < 4.5; td += 1.55) {
      table(box, solid, 0.55, td, 0xf4f0ea)
      if (rnd() < 0.7) person(0.55, 0, td + 0.55, 0, POSE.sit, 'bar', [0.35, 0.7])
      if (rnd() < 0.5) person(0.55, 0, td - 0.55, Math.PI, POSE.sit, 'bar', [0.25, 0.6])
    }
  } else if (kind === 'padaria') {
    // the glass case of salgados is the counter's front; a coffee machine on it, a ledge to stand at, a drinks fridge
    box(counter.x1 - 0.35, counter.h, cd + 0.1, 0.45, 0.42, 0.36, 0xc8ccd0)
    box(counter.x1 - 0.35, counter.h + 0.25, cd - 0.09, 0.3, 0.04, 0.02, 0xff3020, { glow: 1 })
    for (let x = counter.x0 + 0.5, k = 0; x < counter.x1 - 0.9 && k < 3; x += 0.6, k++) {
      cyl(x, counter.h, cd, 0.16, 0.03, 0xdddddd)
      cyl(x, counter.h + 0.03, cd, 0.12, 0.09, pick([0x6a3010, 0xe8c070, 0xf0e0f0]))
    }
    const l0 = 0.8, l1 = counter.d0 - 0.8
    if (l1 - l0 > 0.8) {
      box(-0.05, 1.05, (l0 + l1) / 2, 0.36, 0.05, l1 - l0, WOOD)
      solid(-0.05, (l0 + l1) / 2, 0.36, l1 - l0, 1.1)
      for (let d = l0 + 0.35; d < l1 - 0.2; d += 0.75) {
        stool(box, cyl, 0.45, d, 0x3a3a3a)
        if (rnd() < 0.55) person(0.42, 0, d, -Math.PI / 2, POSE.stand, 'city', [0.6, 0.35], { flags: FLAG.bottle })
      }
    }
    fridge(box, solid, W + ROOM.wall, 0.5, -1, 0.65)
  } else {
    // pharmacy: gondolas of boxes (or a wall unit if it's narrow), a blood-pressure machine, the glass front
    const g0 = 0.9, g1 = counter.d0 - 0.9
    if (g1 - g0 > 0.8) {
      if (W >= 4.8) {
        gondola(box, solid, rnd, W / 2 + 0.3, g0, g1, true)
        if (rnd() < 0.6) person(W / 2 - 0.45, 0, (g0 + g1) / 2, Math.PI / 2, POSE.stand, 'city', [0.6, 0.4])
      } else {
        gondola(box, solid, rnd, 0.05, g0, g1, false)
      }
    }
    box(W - 0.1, 0, 0.9, 0.5, 1.2, 0.45, 0xd8d8d8)
    box(W - 0.33, 0.95, 0.9, 0.04, 0.2, 0.25, 0x30c060, { glow: 1 })
    solid(W - 0.1, 0.9, 0.5, 0.45, 1.2)
    L.glass = { panes: [[0, W - 1.0]], door: [W - 1.0, W - 0.07] }
    solid((W - 1.0) / 2, 0.04, W - 1.0, 0.08, 2.75)
    box(counter.x1 - 0.3, counter.h, cd, 0.32, 0.12, 0.28, 0x3a3a3a)
  }
  return L
}

function stool(box, cyl, x, d, seat) {
  cyl(x, 0, d, 0.17, 0.03, CHROME)
  cyl(x, 0, d, 0.025, 0.7, CHROME)
  cyl(x, 0.7, d, 0.17, 0.07, seat)
}

/** A fridge of drinks against a side wall (`face` +1: the glass faces +x, -1: -x), front `d0`..`d0 + width`. */
function fridge(box, solid, x, d0, face, width) {
  const cx = x + face * 0.33, cd = d0 + width / 2
  box(cx, 0, cd, 0.66, 1.9, width, WHITE)
  box(cx + face * 0.335, 0.2, cd, 0.02, 1.45, width - 0.12, 0xb8d8f0, { glow: 1, shelves: 1 })
  box(cx, 1.9, cd, 0.66, 0.22, width, 0xc8201a)
  solid(cx, cd, 0.66, width, 1.9)
}

function crate(box, x, d, y, colour, bottle) {
  box(x, y, d, 0.4, 0.28, 0.32, colour)
  box(x, y + 0.28, d, 0.34, 0.02, 0.26, bottle)
}

function table(box, solid, x, d, cloth) {
  box(x, 0, d, 0.06, 0.74, 0.06, DARK_WOOD)
  box(x, 0.74, d, 0.72, 0.03, 0.72, cloth, { check: 1 })
  box(x, 0.6, d, 0.78, 0.17, 0.78, cloth, { check: 1, skirt: 1 })
  for (const s of [-1, 1]) {
    const cd = d + s * 0.55
    box(x, 0, cd, 0.4, 0.45, 0.4, WOOD)
    box(x, 0.45, cd + s * 0.18, 0.4, 0.45, 0.04, WOOD)
  }
  solid(x, d, 0.78, 0.78, 0.77)
}

/** Shelves of boxes from d0 to d1: in the middle of the room, faced both ways (`double`), or against the left wall. */
function gondola(box, solid, rnd, x, d0, d1, double) {
  const w = double ? 0.7 : 0.4, h = double ? 1.45 : 1.8
  const cx = double ? x : -0.2 + w / 2
  box(cx, 0, (d0 + d1) / 2, w, h, d1 - d0, 0xe8e8e8)
  const faces = double ? [-1, 1] : [1]
  for (const f of faces) {
    for (let shelf = 0; shelf < (double ? 4 : 5); shelf++) {
      const y = 0.15 + shelf * 0.34
      for (let d = d0 + 0.1; d < d1 - 0.12; d += 0.14 + rnd() * 0.06) {
        const bw = 0.1 + rnd() * 0.04, bh = 0.12 + rnd() * 0.1
        const c = [0xd83a3a, 0x3a7ad8, 0xf0f0f0, 0x30a050, 0xf0c030, 0xe070a0, 0x8a50c0][Math.floor(rnd() * 7)]
        box(cx + f * (w / 2 + 0.04), y, d + bw / 2, 0.08, bh, bw, c)
      }
      box(cx + f * (w / 2 + 0.06), y - 0.02, (d0 + d1) / 2, 0.14, 0.02, d1 - d0, 0xcccccc)
    }
  }
  solid(cx, (d0 + d1) / 2, w + (double ? 0.3 : 0.15), d1 - d0, h)
}
