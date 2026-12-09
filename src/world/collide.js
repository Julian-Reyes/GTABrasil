// Ground and collision queries for the rider and the chase camera.
//
// The ground is the rendered terrain mesh, not the analytic heightAt(): the
// mesh is a 420×420 grid of ~16.7 m flat triangles, and following heightAt()
// would leave the bike floating over or sunk into the faces you actually see.
// So the height grid is sampled once here, Terrain.jsx builds its mesh from the
// same numbers, and terrainAt() interpolates with the same triangle split.
//
// Solids are boxes turned about the vertical (towers, favela houses, palm
// trunks...), registered by City.jsx while it builds the scenery. They reach
// down into the ground, so each is a column from below the terrain up to its
// roof. A roof can be ridden on; a wall pushes the rider's circle back out.
// Two variations (the Aterro's footbridges): a ramp, whose roof rises `rise`
// metres along its local x to `top` at its +x end, and a slab, with a
// `bottom` the rider passes under when there is head room.
import { inland, HALF, FORT, fortDist, onQuayDeck, squareAt, squareY } from './terrain.js'
import { DECK_Y } from './quays.js'
import { TERRAIN_SEG, terrainGrid, terrainAt } from './terrainGrid.js'
import { favelaWorld } from './favelas/favelaWorld.js'
import { coastGround } from './coast.js'
import { BIKE_SCALE } from '../bike/tuning.js'

export { TERRAIN_SEG, terrainGrid, terrainAt }

// The seafront (coast.js) is its own set of surfaces: sand, then the avenue's
// bands, each at its own height. Inside its footprint they replace the terrain.
const cg = { nx: 0, ny: 1, nz: 0, sand: false }
let onCoast = false // whether the last groundAt() landed on the seafront
let onSand = false
const fg = { nx: 0, ny: 1, nz: 0, road: null }
let onFavela = false, onFavelaRoad = false
let onFort = false
let onQuay = false

/** Height of the ground the rider rides on at (x, z): the seafront where it is, else the terrain mesh. */
export function groundAt(x, z, out) {
  const h = coastGround(x, z, cg)
  if (h === h) {
    onCoast = true
    onSand = cg.sand
    if (out) {
      out.nx = cg.nx
      out.ny = cg.ny
      out.nz = cg.nz
    }
    return h
  }
  onCoast = false
  onSand = false
  // the Forte de Copacabana's level grounds, out over the sea
  if (x > -52 && x < 46 && z > -8 && z < 98 && fortDist(x, z) < 0) {
    onFort = true
    onFavela = false
    if (out) { out.nx = 0; out.ny = 1; out.nz = 0 }
    return FORT.y
  }
  onFort = false
  // the downtown squares' paving (Praça Mauá and Praça XV level with the quays, Candelária's island, Cinelândia, Lapa)
  const sq = x > 2440 ? squareAt(x, z) : null
  if (sq) {
    onQuay = true
    onFavela = false
    if (out) { out.nx = 0; out.ny = 1; out.nz = 0 }
    return squareY(sq) + 0.01
  }
  // the bay's quays: their decks over the terrain's slope into the water (a hill rising through the back edge wins)
  if (onQuayDeck(x, z)) {
    onQuay = true
    onFavela = false
    const t = terrainAt(x, z, out)
    if (t > DECK_Y) return t
    if (out) { out.nx = 0; out.ny = 1; out.nz = 0 }
    return DECK_Y
  }
  onQuay = false
  // the favelas with streets have their own roads and finer ground
  const fw = favelaWorld()
  if (fw) {
    const f = fw.ground.groundAt(x, z, fg)
    if (f === f) {
      onFavelaRoad = fg.road !== null
      onFavela = true
      if (out) { out.nx = fg.nx; out.ny = fg.ny; out.nz = fg.nz }
      return f
    }
  }
  onFavela = false
  return terrainAt(x, z, out)
}

// ---- solids -----------------------------------------------------------------

const BUCKET = 16 // metres per spatial-hash cell
const solids = []
const buckets = new Map()
const bucketKey = (i, j) => (i + 4096) * 8192 + (j + 4096)
let visit = 0 // stamp so a box spanning several buckets is only tested once per query

/** Forget every solid (City.jsx calls this before it rebuilds the scenery). */
export function resetSolids() {
  solids.length = 0
  buckets.clear()
  halls.length = 0
}

/** The registered solids, for the minimap. Read-only. */
export function allSolids() {
  return solids
}

/**
 * Register a box obstacle: centre (x, z), width w along its local x, depth d
 * along its local z, turned by ry about the vertical (three.js rotation.y),
 * with its roof at `top`. `kind` is only used to colour the minimap. `shape`
 * (optional): { rise } makes it a ramp (its roof `rise` lower at its -x end),
 * { bottom } a slab with open space under it.
 */
export function addSolid(x, z, w, d, ry, top, kind = 'wall', shape = null) {
  const b = makeSolid(x, z, w, d, ry, top, kind, shape)
  solids.push(b)
  const r = Math.hypot(b.hx, b.hz)
  for (let i = Math.floor((x - r) / BUCKET); i <= Math.floor((x + r) / BUCKET); i++) {
    for (let j = Math.floor((z - r) / BUCKET); j <= Math.floor((z + r) / BUCKET); j++) {
      const k = bucketKey(i, j)
      let list = buckets.get(k)
      if (!list) buckets.set(k, (list = []))
      list.push(b)
    }
  }
}

/** A solid box like addSolid()'s, not registered (for the room's furniture and walls). */
export function makeSolid(x, z, w, d, ry, top, kind = 'wall', shape = null) {
  return { x, z, hx: w / 2, hz: d / 2, c: Math.cos(ry), s: Math.sin(ry), top, kind, seen: 0, rise: shape?.rise || 0, bottom: shape?.bottom ?? -Infinity }
}
/** A solid's roof at its local x (a ramp's slopes along it). */
const roofAt = (b, lx) => (!b.rise ? b.top : b.top - (b.rise * (b.hx - Math.max(-b.hx, Math.min(b.hx, lx)))) / (2 * b.hx))
/** Head room the rider needs to pass under a slab, metres over the ground it's on. */
const HEAD = 2.1

/** The registered solid centred at (x, z) with roof `top`, or null. */
export function findSolid(x, z, top) {
  const list = buckets.get(bucketKey(Math.floor(x / BUCKET), Math.floor(z / BUCKET))) || []
  return list.find((b) => Math.abs(b.x - x) < 1e-6 && Math.abs(b.z - z) < 1e-6 && Math.abs(b.top - top) < 1e-6) || null
}

// The shop the courier can walk into (src/interiors/), or null: while it's set, the building it's in is replaced
// by `pieces` (the building with the room cut out, and the room's furniture), the room's floor is the ground
// inside its footprint (x, z, hx, hz, c, s like a solid), and its ceiling stops the camera's rays.
let room = null
/** { x, z, hx, hz, c, s, floor, ceiling, cut (the building's solid), pieces: [solids], reach } or null. */
export function setRoom(r) {
  room = r
}
export function currentRoom() {
  return room
}
// The landmarks' halls you walk into (the Colombo's salon, the Real Gabinete's reading room): always there, their
// walls ordinary solids, their floor the ground inside them and their ceiling stopping the camera's rays.
const halls = []
/** A hall: { x, z, hx, hz, c, s (cos and sin of its turn), floor, ceiling, roof (the top of the roof over it) }. */
export function addHall(h) {
  halls.push(h)
}
function hallAt(x, z) {
  for (let i = 0; i < halls.length; i++) if (inside(halls[i], x, z)) return halls[i]
  return null
}
/** Whether (x, z) is on the floor of the room or of a hall. */
export function inRoom(x, z) {
  return (room !== null && inside(room, x, z)) || (halls.length > 0 && hallAt(x, z) !== null)
}
const groundHere = (x, z, out) => {
  const r = room !== null && inside(room, x, z) ? room : halls.length > 0 ? hallAt(x, z) : null
  if (r !== null) {
    if (out) { out.nx = 0; out.ny = 1; out.nz = 0 }
    onCoast = onSand = onFavela = false
    return r.floor
  }
  return groundAt(x, z, out)
}

// Moving boxes (the traffic near the rider), the same shape as the solids,
// replaced every step by setMovers(). Walls to the rider; left out of the
// camera's rays so it doesn't jump at every passing car.
let movers = []
/** The moving solids this step: [{ x, z, hx, hz, c, s, top }] (c, s: cos and sin of the box's turn). */
export function setMovers(list) {
  movers = list
}

// Boxes whose bounding cells touch the square of half-size r around (x, z),
// and the moving ones near it unless `still`. Fills `found` (reused, so
// queries allocate nothing) and returns its length.
const found = []
function near(x, z, r, still = false) {
  found.length = 0
  visit++
  for (let i = Math.floor((x - r) / BUCKET); i <= Math.floor((x + r) / BUCKET); i++) {
    for (let j = Math.floor((z - r) / BUCKET); j <= Math.floor((z + r) / BUCKET); j++) {
      const list = buckets.get(bucketKey(i, j))
      if (!list) continue
      for (const b of list) {
        if (b.seen === visit) continue
        b.seen = visit
        found.push(b)
      }
    }
  }
  if (room !== null) {
    // the building with the shop cut out of it
    const i = found.indexOf(room.cut)
    if (i >= 0) { found[i] = found[found.length - 1]; found.pop() }
    if (Math.abs(room.x - x) < r + room.reach && Math.abs(room.z - z) < r + room.reach) for (const p of room.pieces) found.push(p)
  }
  if (!still) {
    for (const m of movers) {
      const reach = r + m.hx + m.hz
      if (Math.abs(m.x - x) < reach && Math.abs(m.z - z) < reach) found.push(m)
    }
  }
  return found.length
}

const inside = (b, x, z) => {
  const dx = x - b.x, dz = z - b.z
  return Math.abs(dx * b.c - dz * b.s) <= b.hx && Math.abs(dx * b.s + dz * b.c) <= b.hz
}

/** Highest solid thing at (x, z): the terrain or a roof (not a slab whose underside is above `y`). For camera rays. */
export function solidTopAt(x, z, y = Infinity) {
  let h = groundHere(x, z)
  const n = near(x, z, 0, true)
  for (let i = 0; i < n; i++) {
    const b = found[i]
    if (b.top > h && !(b.bottom >= y) && inside(b, x, z)) h = Math.max(h, roofAt(b, (x - b.x) * b.c - (z - b.z) * b.s))
  }
  return h
}

/**
 * The surface a rider at (x, z) stands on: the terrain, or the highest roof
 * under that point no higher than `reachY`. Fills `out` with y, the normal and
 * `roof` (true on a roof), and returns y.
 */
export function surfaceAt(x, z, reachY, out) {
  let h = groundHere(x, z, out)
  out.roof = false
  const n = near(x, z, 0)
  let ramp = null
  for (let i = 0; i < n; i++) {
    const b = found[i]
    if (b.top <= h || !inside(b, x, z)) continue
    const top = roofAt(b, (x - b.x) * b.c - (z - b.z) * b.s)
    if (top > h && top <= reachY) {
      h = top
      out.roof = true
      ramp = b.rise ? b : null
    }
  }
  if (ramp) {
    // up its slope: the local x axis is (c, -s) in the world
    const g = ramp.rise / (2 * ramp.hx), k = 1 / Math.sqrt(1 + g * g)
    out.nx = -g * ramp.c * k
    out.ny = k
    out.nz = g * ramp.s * k
  } else if (out.roof) {
    out.nx = 0
    out.ny = 1
    out.nz = 0
  }
  out.y = h
  return h
}

/**
 * Whether the ground at (x, z) is paved: city streets, the seafront avenue and
 * roofs are; the beach and the wild hills are not. Used for the rumble sound.
 */
export function isPaved(x, z, onRoof) {
  if (onRoof || inRoom(x, z)) return true
  const h = groundAt(x, z)
  if (onCoast) return !onSand
  if (onFort || onQuay) return true
  if (onFavela) return onFavelaRoad
  return inland(x, z) > 60.5 && h < 22
}

// ---- moving the rider ---------------------------------------------------------

/** Rider collision circle radius, metres. */
export const RIDER_RADIUS = 0.45 * BIKE_SCALE
/** A roof this little above the wheels can be ridden straight onto. */
const STEP_UP = 0.35
/** Terrain up to this far above the rider still catches it (landing on an upslope). */
const CATCH = 1.2
/** Steepest slope the bike can ride up (rise over run). */
const MAX_GRADE = 0.75
/**
 * Terrain below this counts as water, so the coast is a wall. The sea sits at
 * y = -0.3, but its swell reaches ~1.6 m higher (Water.jsx), so the bike stops
 * on the wet sand above the surf rather than wading into it.
 */
const WATER_EDGE = 0.6
/** Keep well inside the terrain mesh. */
const LIMIT = HALF - 200

const tn = { nx: 0, ny: 1, nz: 0 }
const P = { x: 0, z: 0, hit: false }

// Push the rider's circle at P out of every wall it overlaps. Returns true if
// anything moved it.
function pushOut(y) {
  const R = RIDER_RADIUS
  let moved = false
  const n = near(P.x, P.z, R)
  for (let i = 0; i < n; i++) {
    const b = found[i]
    if (b.top <= y + STEP_UP || b.bottom > y + HEAD) continue
    const dx = P.x - b.x, dz = P.z - b.z
    let lx = dx * b.c - dz * b.s
    let lz = dx * b.s + dz * b.c
    const qx = Math.max(-b.hx, Math.min(b.hx, lx))
    const qz = Math.max(-b.hz, Math.min(b.hz, lz))
    if (b.rise && roofAt(b, qx) <= y + STEP_UP) continue // up a ramp from its foot
    const ex = lx - qx, ez = lz - qz
    const d2 = ex * ex + ez * ez
    if (d2 >= R * R) continue
    if (d2 > 1e-10) {
      const d = Math.sqrt(d2)
      lx = qx + (ex / d) * R
      lz = qz + (ez / d) * R
    } else if (b.hx - Math.abs(lx) < b.hz - Math.abs(lz)) {
      lx = Math.sign(lx || 1) * (b.hx + R) // centre inside: leave by the nearest face
    } else {
      lz = Math.sign(lz || 1) * (b.hz + R)
    }
    P.x = b.x + lx * b.c + lz * b.s
    P.z = b.z - lx * b.s + lz * b.c
    moved = true
  }
  return moved
}

function overlapsWall(y) {
  const R = RIDER_RADIUS - 0.02
  const n = near(P.x, P.z, R)
  for (let i = 0; i < n; i++) {
    const b = found[i]
    if (b.top <= y + STEP_UP || b.bottom > y + HEAD) continue
    const dx = P.x - b.x, dz = P.z - b.z
    const lx = dx * b.c - dz * b.s, lz = dx * b.s + dz * b.c
    if (b.rise && roofAt(b, lx) <= y + STEP_UP) continue
    const ex = lx - Math.max(-b.hx, Math.min(b.hx, lx))
    const ez = lz - Math.max(-b.hz, Math.min(b.hz, lz))
    if (ex * ex + ez * ez < R * R) return true
  }
  return false
}

// Try to move the rider from (x, z) to (tx, tz). Leaves the reachable spot in
// P and returns true, or returns false if the spot is not allowed. Fills `tn`
// with the terrain normal at the target either way.
function tryMove(x, y, z, tx, tz) {
  P.x = tx
  P.z = tz
  P.hit = false
  for (let i = 0; i < 3 && pushOut(y); i++) P.hit = true
  const h = groundHere(P.x, P.z, tn)
  if (P.hit && overlapsWall(y)) return false
  if (Math.abs(P.x) > LIMIT || Math.abs(P.z) > LIMIT) return false
  if (h < WATER_EDGE || h > y + CATCH) return false
  // the seafront's steps are walls when they're taller than a kerb (the calçadão above the sand where there are no steps)
  if (onCoast && !onSand && h > y + STEP_UP) return false
  const mx = P.x - x, mz = P.z - z
  const dist = Math.hypot(mx, mz)
  // Only the slope we would actually ride on counts, not the hill under a roof.
  if (dist > 1e-6 && h > y - 0.5) {
    const grade = -(tn.nx * mx + tn.nz * mz) / (tn.ny * dist)
    if (grade > MAX_GRADE) return false
  }
  return true
}

/**
 * Move the rider horizontally by (dx, dz) from a ground contact at (x, y, z),
 * sliding along walls, the shoreline and slopes too steep to climb. Writes the
 * movement that was possible into `out` and returns true if something was hit.
 */
export function slideRider(x, y, z, dx, dz, out) {
  // A step longer than the circle's radius could jump right over a thin pole
  // (and the bike covers ~0.47 m a step at top speed), so split long moves.
  const len = Math.hypot(dx, dz)
  const parts = Math.max(1, Math.ceil(len / (RIDER_RADIUS * 0.75)))
  if (parts === 1) return slideOnce(x, y, z, dx, dz, out)
  let hit = false, mx = 0, mz = 0
  for (let i = 0; i < parts; i++) {
    hit = slideOnce(x + mx, y, z + mz, dx / parts, dz / parts, out) || hit
    mx += out.x
    mz += out.z
  }
  out.x = mx
  out.z = mz
  return hit
}

function slideOnce(x, y, z, dx, dz, out) {
  if (tryMove(x, y, z, x + dx, z + dz)) {
    out.x = P.x - x
    out.z = P.z - z
    return P.hit
  }
  // Blocked by the terrain (a box wall alone is handled by pushOut). Slide
  // along the contour of the face that stopped us, which follows a shoreline
  // or a hillside, else along whichever axis gets furthest.
  let best = 1e-9, bx = 0, bz = 0
  const take = () => {
    const along = (P.x - x) * dx + (P.z - z) * dz
    if (along > best) {
      best = along
      bx = P.x - x
      bz = P.z - z
    }
  }
  const cl = Math.hypot(tn.nx, tn.nz)
  if (cl > 1e-4) {
    const cx = -tn.nz / cl, cz = tn.nx / cl
    const t = dx * cx + dz * cz
    if (tryMove(x, y, z, x + cx * t, z + cz * t)) take()
  }
  if (tryMove(x, y, z, x + dx, z)) take()
  if (tryMove(x, y, z, x, z + dz)) take()
  out.x = bx
  out.z = bz
  return true
}

/**
 * Distance along a ray to the first solid (terrain or building), or
 * `maxDistance` if clear. The direction must be normalized. Marches in short
 * steps, which is plenty for keeping the camera out of walls.
 */
export function rayDistance(ox, oy, oz, dx, dy, dz, maxDistance) {
  const step = 0.25
  for (let t = step; t < maxDistance; t += step) {
    const x = ox + dx * t, y = oy + dy * t, z = oz + dz * t
    if (solidTopAt(x, z, y) > y) return t - step
    if (room !== null && y > room.ceiling && inside(room, x, z)) return t - step
    if (halls.length > 0) { const h = hallAt(x, z); if (h !== null && y > h.ceiling && y < h.roof) return t - step }
  }
  return maxDistance
}
