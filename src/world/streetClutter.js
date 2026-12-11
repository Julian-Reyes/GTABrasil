// Plan after the existing furniture, so its random streams and positions stay intact.
// Local +z faces traffic. Size is [width along the kerb, depth, height] in metres.
import { CITY, cityCols, cityRows, favelaAt, landmarkSite, mulberry32 } from './terrain.js'
import { terrainAt } from './terrainGrid.js'
import { districtAt, SHOP_KIND } from './buildings.js'
import { SIDEWALK } from './streetGrid.js'
import { CROSSWALK, KERB_RADIUS } from './streets.js'
import { coastAxes, coastPoint, deckHeight, N, onSeafront, SPANS, toCoast } from './coast.js'
import { fringeTrees } from './cityEdge.js'
import { planSpots } from '../delivery/spots.js'

export const CLUTTER_SIZE = {
  shelters: [3.56, 1.42, 2.55],
  stopPoles: [0.32, 0.18, 2.46],
  poleBins: [0.36, 0.44, 1.20],
  wheelieBins: [0.65, 0.80, 1.05],
  bags: [1.16, 0.62, 0.48],
  bollards: [0.21, 0.21, 0.78],
  hydrants: [0.54, 0.43, 0.64],
  planters: [0.78, 0.78, 0.88],
  cabinets: [0.64, 0.42, 0.93],
  atms: [0.88, 0.68, 1.97],
  phones: [0.90, 0.82, 2.03],
}

const CELL = CITY.cell
const SIDES = [-1, 1]
const CLEARANCE = 0.2
const SHELTER_PARTS = [
  // Width, depth and height, then local x and z. The opening and the ends
  // of the bench are accessible. The canopy is above the rider's head.
  [3.19, 0.14, 2.39, 0, -0.56],
  [2.01, 0.44, 0.47, -0.34, -0.31],
  [0.20, 0.91, 2.15, 1.54, 0.03],
  [0.10, 0.10, 2.39, -1.54, 0.49],
  [0.10, 0.10, 2.39, 1.54, 0.49],
]
const FOOTPRINTS = {
  shelters: SHELTER_PARTS,
  stopPoles: [[0.11, 0.11, 2.46, 0, 0]],
  poleBins: [[0.36, 0.44, 1.20, 0, 0]],
  planters: [[0.78, 0.78, 0.44, 0, 0]],
}

function box(x, z, sx, sz, ry = 0) {
  const c = Math.cos(ry), s = Math.sin(ry)
  return { x, z, c, s, hx: sx / 2, hz: sz / 2, ex: (sx * Math.abs(c) + sz * Math.abs(s)) / 2, ez: (sx * Math.abs(s) + sz * Math.abs(c)) / 2 }
}

function overlaps(a, b) {
  const dx = b.x - a.x, dz = b.z - a.z
  if (Math.abs(dx) >= a.ex + b.ex || Math.abs(dz) >= a.ez + b.ez) return false
  const along = Math.abs(a.c * b.c + a.s * b.s)
  const across = Math.abs(a.c * b.s - a.s * b.c)
  return Math.abs(dx * a.c - dz * a.s) < a.hx + b.hx * along + b.hz * across
    && Math.abs(dx * a.s + dz * a.c) < a.hz + b.hx * across + b.hz * along
    && Math.abs(dx * b.c - dz * b.s) < b.hx + a.hx * along + a.hz * across
    && Math.abs(dx * b.s + dz * b.c) < b.hz + a.hx * across + a.hz * along
}

function indexObstacles() {
  const cells = new Map()
  function buckets(b, visit) {
    for (let x = Math.floor((b.x - b.ex) / 12); x <= Math.floor((b.x + b.ex) / 12); x++) {
      for (let z = Math.floor((b.z - b.ez) / 12); z <= Math.floor((b.z + b.ez) / 12); z++) {
        if (visit(x + ',' + z)) return true
      }
    }
    return false
  }
  return {
    add(b) {
      buckets(b, (key) => {
        if (!cells.has(key)) cells.set(key, [])
        cells.get(key).push(b)
      })
    },
    free(b) {
      return !buckets(b, (key) => cells.get(key)?.some((other) => overlaps(b, other)))
    },
  }
}

function obstacles(plan, details, streets, props, coast) {
  const index = indexObstacles()
  const add = (p, w = p.sx, d = p.sz) => index.add(box(p.x, p.z, w, d, p.ry))
  for (const b of plan.buildings) add(b)
  for (const s of props.solids) add(s)
  for (const s of details.solids) add(s)
  for (const s of coast?.solids || []) add(s)
  for (const [kind, w, d] of [
    ['tables', 0.72, 0.72], ['chairs', 0.46, 0.53], ['boards', 0.58, 0.25],
    ['bins', 0.44, 0.78], ['kiosks', 2.6, 2.2], ['trees', 1.2, 1.2],
    ['signPoles', 0.66, 0.66], ['lightPoles', 0.66, 0.66],
  ]) for (const p of props[kind]) add(p, w, d)

  for (const s of details.storefronts) {
    // Keep the whole driveway clear, including the apron out to the kerb.
    if (s.kind === SHOP_KIND.garage) {
      add({ x: s.x + 2.3 * Math.sin(s.ry), z: s.z + 2.3 * Math.cos(s.ry), ry: s.ry }, s.sx + 0.6, 5)
    }
  }

  // These plans also consult solids after street furniture is registered.
  // Reserve their existing locations before introducing any new solids.
  const { pickups, dropoffs } = planSpots({ details, streets, districtAt, solids: [...props.solids, ...(coast?.solids || [])] })
  for (const { stop } of [...pickups, ...dropoffs]) add(stop, 2, 2)
  for (const t of fringeTrees()) add(t, 5.6, 5.6)
  return index
}

/** Continuous streets, with viable sidewalk sites on their built side. */
function gridRuns(plan, streets) {
  const built = new Set(plan.blocks.map(({ i }) => i))
  const runs = []
  for (const ew of [true, false]) {
    const lines = ew ? streets.ew : streets.ns
    const crossing = ew ? streets.ns : streets.ew
    const count = ew ? cityCols : cityRows
    const origin = ew ? CITY.x0 : CITY.z0
    const crossOrigin = ew ? CITY.z0 : CITY.x0
    for (let line = 0; line < lines.length; line++) {
      const street = lines[line]
      for (const side of SIDES) {
        const frontage = line + (side < 0 ? -1 : 0)
        if (frontage < 0 || frontage >= lines.length - 1) continue
        const kerb = crossOrigin + line * CELL + side * street.half
        let run = null
        for (let i = 0; i < count; i++) {
          const open = ew ? streets.hEdges[line * cityCols + i] : streets.vEdges[i * streets.width + line]
          const block = ew ? frontage * cityCols + i : i * cityCols + frontage
          if (!open) {
            run = null
            continue
          }
          if (!run) {
            run = {
              id: `${ew ? 'ew' : 'ns'}:${line}:${side}:${i}`,
              from: origin + i * CELL, to: 0, width: SIDEWALK,
              major: street.major, parking: street.park === side,
              bins: [], ew, line, side, origin, crossing, frontage: new Set(),
              at(along, inset) {
                const lat = kerb + side * inset
                return ew ? { x: along, z: lat, ry: side < 0 ? 0 : Math.PI }
                  : { x: lat, z: along, ry: -side * Math.PI / 2 }
              },
              height: terrainAt,
            }
            runs.push(run)
          }
          if (built.has(block)) run.frontage.add(i)
          run.to = origin + (i + 1) * CELL
        }
      }
    }
  }

  // Count the legacy laranjinhas toward coverage on their own kerb.
  const byBlock = new Map()
  for (const run of runs) {
    for (let along = run.from; along < run.to; along += CELL) {
      byBlock.set(`${run.ew}:${run.line}:${run.side}:${Math.round((along - run.origin) / CELL)}`, run)
    }
  }
  return { runs: runs.filter((run) => run.frontage.size), byBlock }
}

function coastRuns(coast) {
  return SPANS.map((span, si) => {
    // The shore frame's t is an x coordinate. Measure the stop intervals
    // along the curved sidewalk so they stay in metres.
    const arc = [0]
    let previous = coastPoint(span.t0, N.sidewalk)
    for (let t = span.t0 + 1; t <= span.t1; t++) {
      const p = coastPoint(t, N.sidewalk)
      arc.push(arc.at(-1) + Math.hypot(p.x - previous.x, p.z - previous.z))
      previous = p
    }
    const alongAt = (t) => {
      const i = Math.floor(t) - span.t0
      return arc[i] + (arc[i + 1] - arc[i]) * (t - Math.floor(t))
    }
    return {
      id: `coast:${si}`, from: 0, to: arc.at(-1), width: N.end - N.sidewalk,
      major: true, parking: false, bins: [], sea: true,
      openings: coast.spans[si].openings.map((o) => ({ along: alongAt(o.t), half: o.half })),
      at(along, inset) {
        let lo = 0, hi = arc.length - 1
        while (hi - lo > 1) {
          const i = (lo + hi) >> 1
          if (arc[i] > along) hi = i
          else lo = i
        }
        const t = span.t0 + lo + (along - arc[lo]) / (arc[hi] - arc[lo])
        const p = coastPoint(t, N.sidewalk + inset)
        const a = coastAxes(t)
        return { ...p, ry: Math.atan2(-a.nx, -a.nz) }
      },
      height(x, z) {
        const p = toCoast(x, z)
        return deckHeight(si, p.t, p.n, coast)
      },
    }
  })
}

// Match the asphalt shader's manhole hash and longitudinal position.
// The box stands near the kerb beside the cover, outside the traffic lanes.
function roadHash(x, y) {
  const fract = (v) => v - Math.floor(v)
  const a = fract(x * 0.1031), b = fract(y * 0.1031)
  const d = a * (b + 33.33) + b * (a + 33.33) + a * (a + 33.33)
  return fract((a + b + 2 * d) * (a + d))
}

function manhole(run, from) {
  const i = Math.round((from - run.origin) / CELL)
  const line = run.line + (run.ew ? 500 : 0)
  for (const end of [0, 1]) {
    const seg = (i + end) * 2 + 1 - end + (run.ew ? 500 : 0)
    if (roadHash(line + 41.9, seg + 41.9) < 0.3) continue
    const dist = run.crossing[i + end].half + 9.5 + roadHash(line, seg) * 3
    if (dist <= CELL / 2) return from + (end ? CELL - dist : dist)
  }
  return null
}

export function planStreetClutter(plan, details, streets, props, coast) {
  const rnd = mulberry32(2727)
  const out = Object.fromEntries(Object.keys(CLUTTER_SIZE).map((kind) => [kind, []]))
  out.solids = []
  const occupied = obstacles(plan, details, streets, props, coast)
  const { runs, byBlock } = gridRuns(plan, streets)
  for (const p of props.bins) {
    const ew = Math.abs(Math.cos(p.ry)) > 0.5
    const lat = ew ? p.z - CITY.z0 : p.x - CITY.x0
    const line = Math.round(lat / CELL)
    const side = Math.sign(lat - line * CELL)
    const along = ew ? p.x : p.z
    const i = Math.floor((along - (ew ? CITY.x0 : CITY.z0)) / CELL)
    byBlock.get(`${ew}:${line}:${side}:${i}`)?.bins.push(along)
  }
  if (coast) runs.unshift(...coastRuns(coast))

  function place(run, kind, along, inset, color, corner = false) {
    const [w, d, h] = CLUTTER_SIZE[kind]
    const end = w / 2 + CLEARANCE
    if (along - end < run.from || along + end > run.to || inset - d / 2 < 0.12 || inset + d / 2 > run.width - 0.12) return false
    if (run.sea) {
      if (run.openings.some((p) => Math.abs(along - p.along) < p.half + end + (corner ? 1 : 4))) return false
    } else {
      const i = Math.floor((along - run.origin) / CELL)
      if (!run.frontage.has(i)) return false
      const local = along - run.origin - i * CELL
      const arm = (j, forward) => run.ew
        ? (run.line * streets.width + j) * 4 + (forward ? 1 : 3)
        : (j * streets.width + run.line) * 4 + (forward ? 2 : 0)
      const clear = (j, forward) => corner
        ? streets.arms[arm(j, forward)] === 2 ? CROSSWALK.to + 0.45 : KERB_RADIUS + 0.25
        : CROSSWALK.stop + 0.8
      if (local < run.crossing[i].half + clear(i, true) + end
        || CELL - local < run.crossing[i + 1].half + clear(i + 1, false) + end) return false
    }

    const p = run.at(along, inset)
    if (!run.sea && (onSeafront(p.x, p.z, Math.hypot(w, d) / 2 + 1)
      || landmarkSite(p.x, p.z, 4) || favelaAt(p.x, p.z, 8))) return false
    const bounds = box(p.x, p.z, w + 2 * CLEARANCE, d + 2 * CLEARANCE, p.ry)
    if (!occupied.free(bounds)) return false

    const y = run.height(p.x, p.z)
    if (kind === 'shelters' && [-1.55, 1.55].some((x) => [-0.56, 0.49].some((z) =>
      Math.abs(run.height(p.x + x * bounds.c + z * bounds.s, p.z - x * bounds.s + z * bounds.c) - y) > 0.19))) return false
    occupied.add(box(p.x, p.z, w, d, p.ry))
    out[kind].push({ ...p, y, sx: 1, sy: 1, sz: 1, c: color, run: run.id, along })
    if (kind !== 'bags') {
      for (const [sx, sz, height, x, z] of FOOTPRINTS[kind] || [[w, d, h, 0, 0]]) {
        out.solids.push({ x: p.x + x * bounds.c + z * bounds.s, z: p.z - x * bounds.s + z * bounds.c, sx, sz, ry: p.ry, top: y + height })
      }
    }
    return true
  }

  function near(run, kind, at, inset, color, reach, min = run.from, max = run.to, corner = false) {
    for (let delta = 0; delta <= reach; delta++) {
      for (const offset of delta ? [-delta, delta] : [0]) {
        const along = at + offset
        if (along >= min && along <= max && place(run, kind, along, inset, color, corner)) return along
      }
    }
    return null
  }

  // Stop spacing continues across junctions, across a run of several blocks.
  // A short run gets one stop. Where a long run has no viable site in the
  // target band, restart the interval beyond the obstruction.
  for (const run of runs) {
    const length = run.to - run.from
    if (run.parking || length < (run.major ? 80 : 120)) continue
    const kind = run.major ? 'shelters' : 'stopPoles'
    const inset = run.major ? 0.94 : 0.52
    const first = run.from + (run.sea ? 351 + rnd() * 6 : length < 400 ? length / 2 : 195 + rnd() * 135)
    let last = -Infinity
    for (let target = first; target < run.to - 12;) {
      const max = last === -Infinity ? run.to : last + 450
      const along = near(run, kind, target, inset, 0x728287, 50, last + 350, max)
      if (along === null) {
        last = target
        target += 400
      } else {
        last = along
        target = along + 388 + rnd() * 24
      }
    }
  }

  for (const run of runs) {
    // Add pole bins to gaps in the existing service, including the seafront
    // sidewalk, which has no row of legacy bins.
    for (let at = run.from + 30 + rnd() * 10; at < run.to - 8;) {
      const previous = run.bins.filter((v) => v < at && v > at - 80)
      const next = run.bins.filter((v) => v >= at && v < at + 80)
      const lo = Math.max(run.from, ...previous.map((v) => v + 58))
      const hi = Math.min(run.to, ...next.map((v) => v - 58))
      const along = near(run, 'poleBins', at, 0.48, rnd() < 0.74 ? 0xef671d : 0x38924e, 20, lo, hi)
      if (along !== null) run.bins.push(along)
      at = (along ?? at) + 68 + rnd() * 8
    }

    for (let from = run.from; from + 19 < run.to; from += CELL) {
      const i = Math.round((from - run.origin) / CELL)
      if (!run.sea && !run.frontage.has(i)) continue
      const to = Math.min(from + CELL, run.to)
      const mid = (from + to) / 2
      const start = rnd() < 0.5
      const turn = start ? 1 : -1
      const junction = start ? from : to
      const end = junction + turn * (run.sea ? 5 : run.crossing[i + (start ? 0 : 1)].half + 3.6)

      if (rnd() < 0.19) {
        const c = rnd() < 0.6 ? 0x33383a : 0xb2aca0
        const base = near(run, 'bollards', end, 0.38, c, 3, from, to, true)
        if (base !== null) {
          for (const gap of [1.2, 2.4]) place(run, 'bollards', base + turn * gap, 0.38, c, true)
        }
      }
      if (rnd() < 0.047) near(run, 'phones', end + (start ? 2 : -2), 1.25, rnd() < 0.72 ? 0xef6c22 : 0x2376ab, 3, from, to, true)
      if (rnd() < 0.09) near(run, 'wheelieBins', mid, 0.60, rnd() < 0.65 ? 0x38594b : 0x464d50, 4, from, to)
      if (rnd() < 0.13) near(run, 'bags', mid + (rnd() - 0.5) * 11, 0.45, 0x383a3f, 4, from, to)
      if (rnd() < 0.052) near(run, 'hydrants', mid, 0.47, 0xb03125, 6, from, to)
      if (rnd() < 0.040) near(run, 'planters', mid, 0.60, rnd() < 0.65 ? 0xaba398 : 0x8c654d, 6, from, to)
      if (!run.sea && rnd() < 0.056) {
        const along = manhole(run, from)
        if (along !== null) near(run, 'cabinets', along, 0.72, 0x727a6a, 1, from, to)
      }
      if (rnd() < 0.010) near(run, 'atms', mid, 2.34, 0x23748b, 6, from, to)
    }
  }
  return out
}
