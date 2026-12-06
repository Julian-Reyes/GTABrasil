// The city as the crowd sees it (crowd.js's `world`): which places make
// walkers and how many, the routes they walk, and what stands in their way.
// Made by City.jsx once everything is planned and registered.
import { CITY, cityCols, cityRows, cityTop, cityPlaza, heightAt, sstep } from '../world/terrain.js'
import { CELL } from '../world/streets.js'
import { blockEdges, SIDEWALK } from '../world/streetGrid.js'
import { groundAt, allSolids } from '../world/collide.js'
import { SPANS } from '../world/coast.js'
import { coastPoint, coastAxes, headingAlong, toCoast } from '../world/coastFrame.js'
import { blockRoute, parkRoute, outfit, COATS } from './peoplePlan.js'
import { POSE } from './peoplePlan.js'

/** The calçadão (n 62–70): walkers keep to this band, and step inland of the kiosks to `kiosk`. */
export const PROMENADE = { n0: 63.6, n1: 69.2, kiosk: 68.6, segment: 40 }
/** The wet sand along the water, for strollers and the groups standing about. */
export const WATERLINE = { n0: 13, n1: 19 }

const GRID = 6

/** Everything a walker steps round: every registered solid, and the bars' tables and chairs (not solid to the rider). */
function obstacles(circles) {
  const cells = new Map()
  const put = (o, r) => {
    for (let i = Math.floor((o.x - r) / GRID); i <= Math.floor((o.x + r) / GRID); i++) {
      for (let j = Math.floor((o.z - r) / GRID); j <= Math.floor((o.z + r) / GRID); j++) {
        const k = i * 100003 + j
        let list = cells.get(k)
        if (!list) cells.set(k, (list = []))
        list.push(o)
      }
    }
  }
  for (const b of allSolids()) put(b, Math.hypot(b.hx, b.hz))
  for (const c of circles) put(c, c.r)
  return (x, z, r = 0.3) => {
    const list = cells.get(Math.floor(x / GRID) * 100003 + Math.floor(z / GRID))
    if (!list) return false
    for (const o of list) {
      const dx = x - o.x, dz = z - o.z
      if (o.r != null) {
        if (dx * dx + dz * dz < (o.r + r) ** 2) return true
      } else if (Math.abs(dx * o.c - dz * o.s) <= o.hx + r && Math.abs(dx * o.s + dz * o.c) <= o.hz + r) return true
    }
    return false
  }
}

export const groundOf = (x, z) => {
  const y = groundAt(x, z)
  return Number.isFinite(y) ? y : heightAt(x, z)
}

/**
 * `tables`, `chairs`: the sidewalks' (and the favelas'), as circles to step round; `kiosks`: the seafront's;
 * `parks`: [{ x, z, type }].
 */
export function makePeopleWorld({ tables = [], chairs = [], kiosks = [], parks = [] }) {
  const blocked = obstacles([...tables.map((t) => ({ x: t.x, z: t.z, r: 0.55 })), ...chairs.map((c) => ({ x: c.x, z: c.z, r: 0.32 }))])
  const ground = groundOf

  // the shore's anchors: stretches of the calçadão and of the water's edge
  const shore = []
  const kioskT = SPANS.map(() => [])
  for (const k of kiosks) {
    const t = toCoast(k.x, k.z).t
    SPANS.forEach((s, si) => { if (t > s.t0 - 10 && t < s.t1 + 10) kioskT[si].push(t) })
  }
  const p = {}
  SPANS.forEach((s, si) => {
    for (let t = s.t0 + 10, k = 0; t < s.t1 - 10; t += PROMENADE.segment, k++) {
      coastPoint(t, 66, p)
      shore.push({ key: `c${si}:${k}`, x: p.x, z: p.z, kind: 'promenade', si, t })
      coastPoint(t, 16, p)
      shore.push({ key: `w${si}:${k}`, x: p.x, z: p.z, kind: 'waterline', si, t })
    }
  })
  const squares = parks.map((q, i) => ({ key: `p${i}`, x: q.x, z: q.z, kind: 'park', park: q }))

  const walkable = (i) => cityPlaza[i] !== CELL.forecourt && (cityTop[i] > 0 || cityPlaza[i] === CELL.square)

  const dogOf = (rnd, chance) => (rnd() < chance ? { dog: true, coat: COATS[Math.floor(rnd() * COATS.length)], dogSize: 0.7 + rnd() * 0.8 } : {})
  const walker = (rnd, setting, jogChance, dogChance, cruise = [1.05, 0.45]) => {
    if (rnd() < jogChance) return { kind: POSE.jog, cruise: 2.6 + rnd() * 0.9, stride: 2.3, look: outfit(rnd, 'jog') }
    return { kind: POSE.walk, cruise: cruise[0] + rnd() * cruise[1], stride: 1.45, look: outfit(rnd, setting), ...dogOf(rnd, dogChance) }
  }

  return {
    blocked,
    ground,
    kioskT,
    anchorsNear(x, z, r) {
      const out = []
      const c0 = Math.floor((x - r - CITY.x0) / CITY.cell), c1 = Math.floor((x + r - CITY.x0) / CITY.cell)
      const r0 = Math.floor((z - r - CITY.z0) / CITY.cell), r1 = Math.floor((z + r - CITY.z0) / CITY.cell)
      for (let row = Math.max(0, r0); row <= Math.min(cityRows - 1, r1); row++) {
        for (let col = Math.max(0, c0); col <= Math.min(cityCols - 1, c1); col++) {
          const i = row * cityCols + col
          if (!walkable(i)) continue
          const bx = CITY.x0 + (col + 0.5) * CITY.cell, bz = CITY.z0 + (row + 0.5) * CITY.cell
          if ((bx - x) ** 2 + (bz - z) ** 2 < r * r) out.push({ key: `b${i}`, x: bx, z: bz, kind: 'block', col, row })
        }
      }
      for (const a of shore) if ((a.x - x) ** 2 + (a.z - z) ** 2 < r * r) out.push(a)
      for (const a of squares) if ((a.x - x) ** 2 + (a.z - z) ** 2 < r * r) out.push(a)
      // nearest first, so the crowd fills in from the rider outward
      return out.sort((a, b) => (a.x - x) ** 2 + (a.z - z) ** 2 - ((b.x - x) ** 2 + (b.z - z) ** 2))
    },
    spawn(a, rnd, night) {
      const specs = []
      const many = (day, nightly) => Math.floor((night ? nightly : day) * (0.6 + rnd() * 0.8) + rnd())
      if (a.kind === 'block') {
        const e = blockEdges(a.col, a.row)
        const rect = { x0: a.x - e.w, x1: a.x + e.e, z0: a.z - e.n, z1: a.z + e.s }
        for (let k = many(2.4, 1.2); k > 0; k--) {
          const route = blockRoute(rect, 0.8 + rnd() * 1.5, { blocked, ground, width: SIDEWALK })
          specs.push({ mode: 'route', route, s: rnd() * route.len, dir: rnd() < 0.5 ? 1 : -1, ...walker(rnd, 'city', 0.05, 0.16) })
        }
      } else if (a.kind === 'park') {
        for (let k = many(2.5, 0.8); k > 0; k--) {
          const route = parkRoute(a.park, rnd, ground)
          specs.push({ mode: 'route', route, s: rnd() * route.len, dir: rnd() < 0.5 ? 1 : -1, ...walker(rnd, 'park', a.park.type === 2 ? 0.2 : 0.05, 0.25, [0.9, 0.4]) })
        }
      } else {
        const prom = a.kind === 'promenade'
        const span = SPANS[a.si]
        for (let k = prom ? many(3, 1.4) : many(1.4, 0.1); k > 0; k--) {
          const n = prom ? PROMENADE.n0 + rnd() * (PROMENADE.n1 - PROMENADE.n0) : WATERLINE.n0 + rnd() * (WATERLINE.n1 - WATERLINE.n0)
          specs.push({ mode: 'coast', si: a.si, t: a.t + (rnd() - 0.5) * PROMENADE.segment, n, dir: rnd() < 0.5 ? 1 : -1, t0: span.t0 + 4, t1: span.t1 - 4,
            ...(prom ? walker(rnd, 'promenade', 0.25, 0.12) : walker(rnd, 'beach', 0.08, 0.05, [0.8, 0.4])) })
        }
      }
      return specs
    },
    coastPoint,
    coastHeading: headingAlong,
    /** The walker's n at t: its own, stepping inland round the kiosks on the calçadão. */
    coastLane(w, t) {
      let n = w.n
      if (n > 50) {
        for (const tk of kioskT[w.si]) {
          const d = Math.abs(t - tk)
          if (d < 7.5) n += (Math.max(n, PROMENADE.kiosk) - n) * (1 - sstep(5, 7.5, d))
        }
      }
      return n
    },
    /** Spots along the water's edge for planStaticPeople's groups: { x, y, z, ry: facing the sea }. */
    waterline() {
      const out = []
      const q = {}, ax = {}
      SPANS.forEach((s) => {
        for (let t = s.t0 + 20; t < s.t1 - 20; t += 38 + ((t * 7.31) % 14)) {
          const n = WATERLINE.n0 + 2 + ((t * 3.7) % 4)
          coastPoint(t, n, q)
          coastAxes(t, ax)
          out.push({ x: q.x, y: ground(q.x, q.z), z: q.z, ry: Math.atan2(-ax.nx, -ax.nz) })
        }
      })
      return out
    },
  }
}
