// Where the city's people are, as plain data (tested in Node): who sits at
// the bars' tables and on the kiosks' decks, on the squares' benches, in the
// beach chairs and on the towels, who plays footvolley at the nets and stands
// about by the vendors' tents, and what each of them wears; and the routes the
// walkers follow, round a block's sidewalk or through a square. Everything is
// picked by a hash of the place, so the same chair always has the same person
// (or nobody), and nothing here draws from the city's RNG streams.
import { mulberry32 } from '../world/terrain.js'

/** Pose kinds, as peopleMeshes.js's shader reads them (aPose.x). */
export const POSE = { walk: 0, sit: 1, recline: 2, lieBack: 3, lieFront: 4, stand: 5, jog: 6, play: 7, aim: 8 } // aim: a pistol held out two-handed (the police)
/** Pose flags (aPose.w, summed). */
export const FLAG = { bottle: 1, lead: 2, glass: 4 } // glass: a small glass of beer, poured from the 600 on the table
/** Tops (aStyle.y). */
export const TOP = { shirt: 0, bare: 1, bikini: 2 }
/** Shoes (aStyle.w): dark shoes, white trainers, barefoot or flip-flops. */
export const SHOES = { dark: 0, white: 1, bare: 2 }

/** How likely a place is taken, by day and by night. */
export const OCCUPANCY = {
  bar: [0.45, 0.7], kiosk: [0.45, 0.4], bench: [0.3, 0.12], beachChair: [0.6, 0.02], towel: [0.65, 0], net: [0.85, 0], tent: [0.6, 0.05], waterline: [0.7, 0.05],
}

const SKIN = [0xf1c7a5, 0xe6b48f, 0xd49d74, 0xc08458, 0xa86b45, 0x8a5434, 0x6b3f26, 0x4e2c1b]
const HAIR = [0x1b1410, 0x2a1d14, 0x3d2a1c, 0x5a3c22, 0x111111, 0x8a6a3c, 0xc9a265, 0x9a9a9a]
const SHIRT = [0xf2f2f2, 0xeeeeee, 0x232323, 0x3a5fa0, 0xc0392b, 0x2e8b57, 0xf2c200, 0x1f3a6e, 0xe67e22, 0x8e44ad, 0xd8d0c0, 0x76a9d6, 0xe75480, 0x7a7d80, 0x1abc9c]
const PANTS = [0x2b3a55, 0x3b4d6b, 0x2b3a55, 0x222222, 0xbfae8a, 0x555555, 0xf0f0f0, 0x6b6b3a, 0x8a2b2b]
const SWIM = [0xe74c3c, 0x1abc9c, 0xf39c12, 0x2c3e50, 0xff69b4, 0x8e44ad, 0x16a085, 0xf1c40f, 0x111111, 0x2f6fb0]
export const COATS = [0xc8a070, 0x3a2a1e, 0xeeeae0, 0x8a6a48, 0x1a1a1a, 0xd8b890, 0x6a5a4a, 0xb07040]

const pick = (rnd, a) => a[Math.floor(rnd() * a.length)]

/** A number from a place, for seeding: the same point always gives the same person. */
export function placeSeed(x, z, salt = 0) {
  let h = Math.imul(Math.round(x * 10) | 0, 73856093) ^ Math.imul(Math.round(z * 10) | 0, 19349663) ^ Math.imul(salt + 1, 83492791)
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d)
  return (h ^ (h >>> 13)) >>> 0
}
export const placeRnd = (x, z, salt) => mulberry32(placeSeed(x, z, salt))

/**
 * What someone wears where: { shirt, pants, skin, hair, style: [trouser length (m down from the hip), top, sleeve
 * length (m), shoes], sx, sy }. Settings: city, bar, park, beach, promenade (half beach, half street), jog, play.
 */
export function outfit(rnd, setting) {
  const woman = rnd() < 0.5
  const skin = pick(rnd, SKIN)
  const hair = rnd() < 0.08 ? 0x9a9a9a : pick(rnd, HAIR)
  const sy = woman ? 0.93 + rnd() * 0.07 : 0.98 + rnd() * 0.1
  const sx = 0.92 + rnd() * 0.2
  const beach = setting === 'beach' || setting === 'play' || (setting === 'promenade' && rnd() < 0.5)
  if (beach) {
    const swim = pick(rnd, SWIM)
    return woman
      ? { shirt: swim, pants: swim, skin, hair, style: [0.1, TOP.bikini, 0, SHOES.bare], sx: sx * 0.95, sy }
      : { shirt: skin, pants: rnd() < 0.5 ? swim : pick(rnd, PANTS), skin, hair, style: [0.16 + rnd() * 0.18, TOP.bare, 0, SHOES.bare], sx, sy }
  }
  if (setting === 'jog') {
    const bare = !woman && rnd() < 0.4
    return { shirt: pick(rnd, SHIRT), pants: pick(rnd, [0x222222, 0x2c3e50, 0x555555, 0xe74c3c]), skin, hair,
      style: [0.22, bare ? TOP.bare : TOP.shirt, rnd() < 0.5 ? 0 : 0.17, SHOES.white], sx, sy }
  }
  const long = rnd() < (setting === 'promenade' ? 0.2 : 0.5)
  const bare = setting === 'bar' && !woman && rnd() < 0.12
  const shoes = setting === 'promenade' ? (rnd() < 0.7 ? SHOES.bare : SHOES.white) : rnd() < 0.45 ? SHOES.dark : rnd() < 0.65 ? SHOES.white : SHOES.bare
  return { shirt: pick(rnd, SHIRT), pants: pick(rnd, PANTS), skin, hair,
    style: [long ? 0.88 : 0.3 + rnd() * 0.12, bare ? TOP.bare : TOP.shirt, rnd() < 0.75 ? 0.17 : rnd() < 0.5 ? 0 : 0.28, shoes], sx, sy }
}

function person(x, y, z, ry, kind, rnd, setting, occupancy, extra = {}) {
  const look = outfit(rnd, setting)
  return { x, y, z, ry, pose: [kind, rnd() * 100, 1, extra.flags || 0], look, day: rnd() < occupancy[0], night: rnd() < occupancy[1] }
}

/**
 * The people who stay put: [{ x, y, z, ry, pose: [kind, phase, pace, flags], look, day, night }], `day` / `night`
 * whether they're there then. From lists of { x, y, z, ry } (y the floor), the beach's nets (ry: the net's axis
 * inland) and tents (ry: facing the sea), and `waterline` points { x, y, z, ry: facing the sea }.
 */
export function planStaticPeople({ chairs = [], kioskChairs = [], benches = [], beachChairs = [], towels = [], nets = [], tents = [], waterline = [], crowd = [] }) {
  const out = []
  // a landmark's own people (landmarks/): { x, y, z, ry, pose (POSE), setting, day, night (chances), pace?, flags? }
  for (const c of crowd) {
    const rnd = placeRnd(c.x, c.z, 11)
    const p = person(c.x, c.y, c.z, c.ry, c.pose, rnd, c.setting || 'promenade', [c.day, c.night], { flags: c.flags || 0 })
    if (c.pace) p.pose[2] = c.pace
    out.push(p)
  }
  const sit = (list, setting, occupancy, bottle, drink = FLAG.bottle) => {
    for (const c of list) {
      const rnd = placeRnd(c.x, c.z, 1)
      const fx = Math.sin(c.ry), fz = Math.cos(c.ry)
      // a little back on the seat
      out.push(person(c.x - fx * 0.06, c.y, c.z - fz * 0.06, c.ry, POSE.sit, rnd, setting, occupancy, { flags: rnd() < bottle ? drink : 0 }))
    }
  }
  sit(chairs, 'bar', OCCUPANCY.bar, 0.85, FLAG.glass)
  sit(kioskChairs, 'promenade', OCCUPANCY.kiosk, 0.6, FLAG.glass)
  for (const b of benches) {
    const fx = Math.sin(b.ry), fz = Math.cos(b.ry)
    for (const along of [-0.45, 0.45]) {
      const x = b.x + fz * along - fx * 0.02, z = b.z - fx * along - fz * 0.02
      out.push(person(x, b.y, z, b.ry, POSE.sit, placeRnd(x, z, 2), 'park', OCCUPANCY.bench))
    }
  }
  for (const c of beachChairs) {
    const rnd = placeRnd(c.x, c.z, 3)
    out.push(person(c.x, c.y, c.z, c.ry, POSE.recline, rnd, 'beach', OCCUPANCY.beachChair, { flags: rnd() < 0.3 ? FLAG.bottle : 0 }))
  }
  for (const t of towels) {
    const rnd = placeRnd(t.x, t.z, 4)
    const back = rnd() < 0.6
    // lying along the towel, feet at the figure's origin and the head at the towel's striped end (+z); lying face
    // up turns the head to the figure's -z, so it faces the other way
    const hx = Math.sin(t.ry), hz = Math.cos(t.ry)
    out.push(person(t.x - hx * 0.86, t.y, t.z - hz * 0.86, back ? t.ry + Math.PI : t.ry, back ? POSE.lieBack : POSE.lieFront, rnd, 'beach', OCCUPANCY.towel))
  }
  for (const n of nets) {
    const rnd = placeRnd(n.x, n.z, 5)
    const together = rnd() < OCCUPANCY.net[0]
    // across the net (local x), two a side, facing it
    const ax = Math.cos(n.ry), az = -Math.sin(n.ry), ix = Math.sin(n.ry), iz = Math.cos(n.ry)
    for (const side of [-1, 1]) {
      for (const deep of [-1.5, 1.5]) {
        const x = n.x + ax * side * (2.6 + rnd() * 0.8) + ix * deep, z = n.z + az * side * (2.6 + rnd() * 0.8) + iz * deep
        const p = person(x, n.y, z, Math.atan2(-ax * side, -az * side), POSE.play, rnd, 'play', OCCUPANCY.net)
        p.day = together
        p.pose[2] = 4.5 + rnd() * 1.5
        out.push(p)
      }
    }
  }
  for (const t of tents) {
    // the regulars, standing about at the front of their tent
    const fx = Math.sin(t.ry), fz = Math.cos(t.ry), sx = fz, sz = -fx
    for (const k of [-1, 1]) {
      const rnd = placeRnd(t.x, t.z, 6 + k)
      const x = t.x + fx * 2.2 + sx * k * 0.55, z = t.z + fz * 2.2 + sz * k * 0.55
      const p = person(x, t.y, z, Math.atan2(-sx * k, -sz * k) + (rnd() - 0.5) * 0.8, POSE.stand, rnd, 'beach', OCCUPANCY.tent)
      p.pose[2] = 0.8 + rnd() * 0.4
      out.push(p)
    }
  }
  for (const w of waterline) {
    // two or three at the water's edge, talking or looking out to sea
    const rnd = placeRnd(w.x, w.z, 8)
    const n = rnd() < 0.6 ? 2 : 3
    const here = rnd()
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2 + rnd()
      const x = w.x + Math.sin(a) * 0.6, z = w.z + Math.cos(a) * 0.6
      const p = person(x, w.y, z, rnd() < 0.5 ? w.ry : a + Math.PI, POSE.stand, rnd, 'beach', OCCUPANCY.waterline)
      p.day = here < OCCUPANCY.waterline[0]
      p.night = here < OCCUPANCY.waterline[1]
      out.push(p)
    }
  }
  return out
}

// ---- walking routes -------------------------------------------------------------

/** A closed polyline [{ x, y, z }] as a route: { pts, cum (distance to each point), len }. */
export function makeRoute(pts) {
  const cum = [0]
  for (let i = 1; i <= pts.length; i++) {
    const a = pts[i - 1], b = pts[i % pts.length]
    cum.push(cum[i - 1] + Math.hypot(b.x - a.x, b.z - a.z))
  }
  return { pts, cum, len: cum[pts.length] }
}

/** The point s metres round a route (any s; it wraps), its heading (0 faces +z) and the segment it's on. */
export function routeAt(route, s, out = {}, hint = 0) {
  const { pts, cum, len } = route
  s = ((s % len) + len) % len
  let i = Math.min(Math.max(hint, 0), pts.length - 1)
  while (cum[i + 1] < s) i = (i + 1) % pts.length
  while (cum[i] > s) i = (i - 1 + pts.length) % pts.length
  const a = pts[i], b = pts[(i + 1) % pts.length]
  const f = (s - cum[i]) / Math.max(1e-6, cum[i + 1] - cum[i])
  out.x = a.x + (b.x - a.x) * f
  out.y = a.y + (b.y - a.y) * f
  out.z = a.z + (b.z - a.z) * f
  out.heading = Math.atan2(b.x - a.x, b.z - a.z)
  out.i = i
  return out
}

/**
 * The walk round a block's sidewalk: the building line (x0..x1, z0..z1) offset outward by the walker's lane
 * `pref` (metres out from the wall; the sidewalk is `width` wide), stepping out of the way of whatever stands
 * there (`blocked(x, z)` → true) and back, smoothed. `ground(x, z)` gives each point's height.
 */
export function blockRoute({ x0, x1, z0, z1 }, pref, { blocked, ground, width = 3, step = 1 }) {
  const corners = [[x0, z0, -1, -1], [x1, z0, 1, -1], [x1, z1, 1, 1], [x0, z1, -1, 1]]
  const base = []
  for (let k = 0; k < 4; k++) {
    const [ax, az, anx, anz] = corners[k]
    const [bx, bz] = corners[(k + 1) % 4]
    base.push({ x: ax, z: az, nx: anx, nz: anz, corner: true })
    const L = Math.hypot(bx - ax, bz - az)
    // the edge's outward normal: north edge -z, east +x, south +z, west -x
    const nx = k === 1 ? 1 : k === 3 ? -1 : 0, nz = k === 0 ? -1 : k === 2 ? 1 : 0
    for (let d = step; d < L - step / 2; d += step) base.push({ x: ax + ((bx - ax) * d) / L, z: az + ((bz - az) * d) / L, nx, nz })
  }
  const lanes = []
  for (let d = 0.6; d <= width - 0.45; d += 0.25) lanes.push(d)
  lanes.sort((a, b) => Math.abs(a - pref) - Math.abs(b - pref))
  // a corner's normal is diagonal (±1, ±1), so it lands d out from both edges
  const at = (b, d) => ({ x: b.x + b.nx * d, z: b.z + b.nz * d })
  const offs = base.map((b) => {
    for (const d of lanes) {
      const p = at(b, d)
      if (!blocked(p.x, p.z)) return d
    }
    return pref
  })
  // widen each step out by two samples either side, then smooth, so the walk eases out round things (and is
  // fully out beside them) rather than stepping sideways
  const n = offs.length
  const wide = offs.map((_, i) => {
    let m = 0
    for (let k = -2; k <= 2; k++) m = Math.max(m, offs[(i + k + n) % n])
    return m
  })
  const smooth = wide.map((_, i) => {
    let sum = 0
    for (let k = -2; k <= 2; k++) sum += wide[(i + k + n) % n]
    return sum / 5
  })
  const pts = base.map((b, i) => {
    const p = at(b, smooth[i])
    return { x: p.x, y: ground(p.x, p.z), z: p.z }
  })
  return makeRoute(pts)
}

/**
 * A walk through a square (parks.js's layouts, centre cx, cz): round the ring path, or in along one arm, round
 * the plaza in the middle and out along the next, back in, and so on round all four.
 */
export function parkRoute({ x: cx, z: cz, type }, rnd, ground) {
  const pts = []
  const add = (x, z) => pts.push({ x: cx + x, y: ground(cx + x, cz + z), z: cz + z })
  if (type === 2) {
    const r = 8 + (rnd() - 0.5) * 0.6
    for (let k = 0; k < 32; k++) add(Math.cos((k / 32) * Math.PI * 2) * r, Math.sin((k / 32) * Math.PI * 2) * r)
    if (rnd() < 0.5) pts.reverse()
    return makeRoute(pts)
  }
  // fountain: arms along the axes; bandstand: along the diagonals
  const a0 = type === 0 ? 0 : Math.PI / 4
  const r0 = type === 0 ? 3.7 : 4.0 // round the plaza
  const r1 = 11 // the arm's end, at the square's edge
  const lane = (rnd() - 0.5) * 0.6
  for (let k = 0; k < 4; k++) {
    const a = a0 + (k * Math.PI) / 2
    const ux = Math.cos(a), uz = Math.sin(a), vx = -uz, vz = ux
    // out along arm k and back
    for (const r of [r0, r1]) add(ux * r + vx * lane, uz * r + vz * lane)
    for (const r of [r1, r0]) add(ux * r - vx * lane, uz * r - vz * lane)
    // round the plaza to the next arm
    for (let j = 1; j < 6; j++) {
      const b = a + (j / 6) * (Math.PI / 2)
      add(Math.cos(b) * r0, Math.sin(b) * r0)
    }
  }
  return makeRoute(pts)
}

/** The insulating sleeves a 600 ml bottle stands in on a bar table: silver, red, black, white, blue. */
export const SLEEVES = [0xb8bcc0, 0xc8141c, 0x1a1a1a, 0xf0f0ec, 0x1f4fa8]
const TABLE_TOP = 0.74 // a bar table's top, above its feet

/**
 * What's on the bar tables while someone sits at them: a 600 ml bottle in its insulating sleeve (two with
 * three or more at the table), and a glass in front of each person, all only when someone is there.
 * `tables` [{ x, y, z }], `statics` from planStaticPeople(). Returns [{ kind: 'bottle' | 'glass', x, y, z,
 * ry, c (a bottle's sleeve), day, night }]. Hashes, not the city's streams.
 */
export function planTableware(tables, statics) {
  const CELL = 2
  const seated = new Map()
  for (const p of statics) {
    if (p.pose[0] !== POSE.sit) continue
    const k = `${Math.floor(p.x / CELL)},${Math.floor(p.z / CELL)}`
    if (!seated.has(k)) seated.set(k, [])
    seated.get(k).push(p)
  }
  const out = []
  for (const t of tables) {
    const near = []
    for (let i = Math.floor((t.x - 1) / CELL); i <= Math.floor((t.x + 1) / CELL); i++)
      for (let j = Math.floor((t.z - 1) / CELL); j <= Math.floor((t.z + 1) / CELL); j++)
        for (const p of seated.get(`${i},${j}`) || []) if (Math.hypot(p.x - t.x, p.z - t.z) < 0.85) near.push(p)
    if (!near.length) continue
    const rnd = placeRnd(t.x, t.z, 9)
    const y = t.y + TABLE_TOP
    const bottles = near.length >= 3 ? 2 : 1
    for (let b = 0; b < bottles; b++) {
      const a = rnd() * Math.PI * 2, r = bottles > 1 ? 0.1 : 0.04 + rnd() * 0.06
      // there while enough are: the first with anyone, the second with three
      const count = (key) => near.filter((p) => p[key]).length
      out.push({ kind: 'bottle', x: t.x + Math.cos(a + b * Math.PI) * r, y, z: t.z + Math.sin(a + b * Math.PI) * r, ry: rnd() * 6.28,
        c: SLEEVES[Math.floor(rnd() * SLEEVES.length)], day: count('day') > b * 2, night: count('night') > b * 2 })
    }
    for (const p of near) {
      const dx = p.x - t.x, dz = p.z - t.z, l = Math.hypot(dx, dz) || 1
      out.push({ kind: 'glass', x: t.x + (dx / l) * 0.23, y, z: t.z + (dz / l) * 0.23, ry: rnd() * 6.28, day: p.day, night: p.night })
    }
  }
  return out
}
