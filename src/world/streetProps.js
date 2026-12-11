// Life on the sidewalks, as plain data: tables and chairs outside the bars,
// crates of fruit outside the grocers, A-frame menu boards, motorbikes parked
// at the kerb, Rio's orange "laranjinha" litter bins and the green newsstands
// (bancas de jornal) on the corners; and the street furniture: trees in their
// pits along most streets, street lights, and cars parked down one side of
// each one-way street. Planned once for the whole city from the
// building plan; StreetProps.jsx only draws what is near the rider.
//
// Every item is { x, y, z, sx, sy, sz, rx?, ry?, rz?, c } like makeInstanced();
// `solids` are boxes { x, z, sx, sz, ry, top } the rider collides with.
import { heightAt, mulberry32, CITY, cityCols } from './terrain.js'
import { SHOP_KIND, districtAt } from './buildings.js'
import { SIDEWALK, blockEdges } from './streetGrid.js'
import { BIKE_SCALE } from '../bike/tuning.js'
import { CAR_MODELS, MODEL } from './cars/carModels.js'
import { planStreetSigns } from './streetSigns.js'
import { coastPlan } from './coast.js'
import { planStreetClutter } from './streetClutter.js'

const TABLE = [0xc8141c, 0xc8141c, 0xbd1219, 0xd21c22, 0xc8141c] // the classic red plastic of a brewery's bar set, a little faded on some
const FRUIT = [0xa11208, 0xe06a0a, 0xe2c21a, 0x3f8a1a, 0x5a1440, 0x8fbf3a]
const CRATE = [0x8a5a2b, 0x9c6b35, 0x2f6fb0, 0x3f8a3f] // wooden, or blue and green plastic
const MOTO = [0xc62828, 0x161616, 0xeeeeee, 0x1d4f91, 0x7a7d80, 0xe2c21a, 0x2f7f86]
const KIOSK = [0x1f5a32, 0x245f3a, 0x1d4f3a]

const pick = (rnd, arr) => arr[Math.floor(rnd() * arr.length)]

/** A coarse record of where things already stand, so props don't pile into each other. */
class Occupancy {
  constructor() {
    this.cells = new Map()
    this.boxes = []
  }
  /** A turned box nothing may stand in: { x, z, hx, hz, c, s } (cos and sin of its yaw). */
  addBox(b) {
    this.boxes.push(b)
  }
  inBox(x, z, r) {
    for (const b of this.boxes) {
      const dx = x - b.x, dz = z - b.z
      if (dx * dx + dz * dz > (b.r + r + 1) ** 2) continue
      const lx = dx * b.c - dz * b.s, lz = dx * b.s + dz * b.c
      if (Math.abs(lx) < b.hx + r && Math.abs(lz) < b.hz + r) return true
    }
    return false
  }
  key(x, z) {
    return `${Math.floor(x / 4)},${Math.floor(z / 4)}`
  }
  free(x, z, r) {
    if (this.inBox(x, z, r)) return false
    for (let i = -1; i <= 1; i++) {
      for (let j = -1; j <= 1; j++) {
        const list = this.cells.get(`${Math.floor(x / 4) + i},${Math.floor(z / 4) + j}`)
        if (list && list.some((c) => Math.hypot(c.x - x, c.z - z) < c.r + r)) return false
      }
    }
    return true
  }
  add(x, z, r) {
    const k = this.key(x, z)
    if (!this.cells.has(k)) this.cells.set(k, [])
    this.cells.get(k).push({ x, z, r })
  }
}

export function planStreetProps(plan, details, streets = null, edgeArms = null, coast = coastPlan()) {
  const rnd = mulberry32(9001)
  const out = { tables: [], chairs: [], crates: [], fruit: [], boards: [], motos: [], bins: [], kiosks: [], cars: [], lights: [], trees: [], solids: [] }
  const taken = new Occupancy()
  // along the seafront the buildings come forward to the avenue, over what
  // would be a block's sidewalk; nothing goes inside them
  const seafront = plan.buildings.filter((b) => b.ry || b.toAvenue)
  for (const b of seafront) {
    const c = Math.cos(b.ry || 0), s = Math.sin(b.ry || 0)
    const r = Math.hypot(b.sx, b.sz) / 2
    taken.addBox({ x: b.x, z: b.z, hx: b.sx / 2, hz: b.sz / 2, c, s, r })
  }
  // traffic lights and street signs first: everything else keeps clear of their posts
  if (streets) {
    const signs = planStreetSigns(streets, taken, edgeArms)
    for (const k of ['signPoles', 'lightPoles', 'arms', 'heads', 'signs', 'plates', 'plaques']) out[k] = signs[k]
    out.solids.push(...signs.solids)
    out.streets = streets // the plaques are named from it
  }

  for (const s of details.storefronts) {
    if (s.kind >= SHOP_KIND.lobby) continue
    // the storefront's frame: n out to the street, t along the wall
    const nx = Math.sin(s.ry), nz = Math.cos(s.ry)
    const tx = nz, tz = -nx
    const at = (along, outward) => ({ x: s.x + tx * along + nx * outward, z: s.z + tz * along + nz * outward })
    const floorY = s.y - s.sy / 2
    const open = !s.closed

    // tables and chairs out on the sidewalk in front of bars and some bakeries
    if (open && ((s.kind === SHOP_KIND.bar && rnd() < 0.8) || (s.kind === SHOP_KIND.bakery && rnd() < 0.3))) {
      const c = pick(rnd, TABLE)
      const n = Math.max(1, Math.floor(s.sx / 1.7))
      const outward = Math.min(1.3, s.kerb - 0.6)
      for (let k = 0; k < n; k++) {
        const p = at(-s.sx / 2 + (k + 0.5) * s.sx / n, outward)
        if (!taken.free(p.x, p.z, 0.6)) continue
        taken.add(p.x, p.z, 0.85)
        const spin = (rnd() - 0.5) * 0.5
        out.tables.push({ x: p.x, y: floorY, z: p.z, sx: 1, sy: 1, sz: 1, ry: s.ry + spin, c })
        // chairs either side along the wall, and sometimes one on the street side, all facing the table
        const seats = [[-0.58, 0], [0.58, 0], [0, 0.55]]
        for (const [da, dn] of seats) {
          if (dn > 0 && rnd() < 0.5) continue
          const q = { x: p.x + tx * da + nx * dn, z: p.z + tz * da + nz * dn }
          out.chairs.push({ x: q.x, y: floorY, z: q.z, sx: 1, sy: 1, sz: 1, ry: Math.atan2(p.x - q.x, p.z - q.z) + (rnd() - 0.5) * 0.4, c })
        }
      }
    }

    // crates of fruit stacked along a grocer's front
    if (open && s.kind === SHOP_KIND.grocer) {
      const n = Math.floor((s.sx - 0.2) / 0.55)
      const crate = pick(rnd, CRATE)
      for (let k = 0; k < n; k++) {
        const p = at(-((n - 1) * 0.55) / 2 + k * 0.55, 0.32)
        const stack = rnd() < 0.6 ? 2 : 1
        for (let h = 0; h < stack; h++) out.crates.push({ x: p.x, y: floorY + h * 0.3, z: p.z, sx: 1, sy: 1, sz: 1, ry: s.ry, c: crate })
        out.fruit.push({ x: p.x, y: floorY + stack * 0.3, z: p.z, sx: 1, sy: 1, sz: 1, ry: s.ry, c: pick(rnd, FRUIT) })
        taken.add(p.x, p.z, 0.35)
      }
      if (n > 0) {
        const p = at(0, 0.32)
        out.solids.push({ x: p.x, z: p.z, sx: n * 0.55, sz: 0.4, ry: s.ry, top: floorY + 0.6 })
      }
    }

    // an A-frame menu board beside the door, side-on to the passing street
    if (open && s.kind !== SHOP_KIND.grocer && s.kind !== SHOP_KIND.pharmacy && rnd() < 0.3) {
      const p = at(s.sx / 2 - 0.35, Math.min(1.3, s.kerb - 0.5))
      if (taken.free(p.x, p.z, 0.4)) {
        taken.add(p.x, p.z, 0.4)
        out.boards.push({ x: p.x, y: floorY, z: p.z, sx: 1, sy: 1, sz: 1, ry: s.ry + Math.PI / 2 + (rnd() - 0.5) * 0.3, c: 0xffffff })
      }
    }

    // motorbikes parked at the kerb, rear to the kerb, leaning on their stands
    if (rnd() < 0.22) {
      const n = rnd() < 0.4 ? 2 : 1
      for (let k = 0; k < n; k++) {
        const p = at((rnd() - 0.5) * (s.sx - 0.8), s.kerb + 0.05 + 0.95 * BIKE_SCALE)
        if (!taken.free(p.x, p.z, 0.5)) continue
        taken.add(p.x, p.z, 0.55)
        const ry = s.ry + (rnd() - 0.5) * 0.7
        out.motos.push({ x: p.x, y: heightAt(p.x, p.z), z: p.z, sx: BIKE_SCALE, sy: BIKE_SCALE, sz: BIKE_SCALE, ry, rz: 0.12, c: pick(rnd, MOTO) })
        out.solids.push({ x: p.x, z: p.z, sx: 0.7 * BIKE_SCALE, sz: 1.9 * BIKE_SCALE, ry, top: heightAt(p.x, p.z) + 1.1 * BIKE_SCALE })
      }
    }
  }

  // per block: a laranjinha on most sides, and now and then a newsstand on a corner
  for (const { i } of plan.blocks) {
    const c = i % cityCols, r = Math.floor(i / cityCols)
    const cx = CITY.x0 + (c + 0.5) * CITY.cell
    const cz = CITY.z0 + (r + 0.5) * CITY.cell
    const ed = blockEdges(c, r)
    const edge = (nx, nz) => (nx > 0 ? ed.e : nx < 0 ? ed.w : nz > 0 ? ed.s : ed.n)
    const sides = [[1, 0], [-1, 0], [0, 1], [0, -1]]
    for (const [nx, nz] of sides) {
      if (rnd() < 0.25) continue
      const E = edge(nx, nz), lo = nx ? (ed.n + ed.s) / 2 : (ed.w + ed.e) / 2, mid = (nx + nz) * (nx ? (ed.s - ed.n) / 2 : (ed.e - ed.w) / 2)
      const along = mid + (rnd() - 0.5) * (2 * lo - 6)
      const x = cx + nx * (E + SIDEWALK - 0.3) + nz * along
      const z = cz + nz * (E + SIDEWALK - 0.3) + nx * along
      if (!taken.free(x, z, 0.4)) continue
      taken.add(x, z, 0.4)
      out.bins.push({ x, y: heightAt(x, z), z, sx: 1, sy: 1, sz: 1, ry: Math.atan2(nx, nz), c: 0xffffff })
    }
    if (rnd() < 0.18) {
      const sx = rnd() < 0.5 ? -1 : 1, sz = rnd() < 0.5 ? -1 : 1
      const alongX = rnd() < 0.5 // which of the corner's two streets it faces
      const ex = edge(sx, 0), ez = edge(0, sz)
      // a few metres up from the corner, clear of the sign post by the stop line
      const x = alongX ? cx + sx * (ex - 4.6) : cx + sx * (ex + 1.5)
      const z = alongX ? cz + sz * (ez + 1.5) : cz + sz * (ez - 4.6)
      if (taken.free(x, z, 1.3)) {
        taken.add(x, z, 1.4)
        const ry = alongX ? (sz > 0 ? 0 : Math.PI) : (sx > 0 ? Math.PI / 2 : -Math.PI / 2)
        const y = heightAt(x, z)
        out.kiosks.push({ x, y, z, sx: 1, sy: 1, sz: 1, ry, c: pick(rnd, KIOSK) })
        out.solids.push({ x, z, sx: 2.2, sz: 1.3, ry, top: y + 2.3 })
      }
    }
  }
  if (streets) {
    streetFurniture(out, plan, details, streets, taken)
    out.clutter = planStreetClutter(plan, details, streets, out, coast)
    out.solids.push(...out.clutter.solids)
  }
  return out
}

// Brazil's car colours: mostly white, silver, grey and black, now and then a red, blue or beige
const CAR = [0xf4f4f1, 0xf4f4f1, 0xf4f4f1, 0xb9bdc1, 0xb9bdc1, 0xb9bdc1, 0x75797d, 0x75797d, 0x1a1b1d, 0x1a1b1d, 0x2a2d31, 0x9c1b17, 0x1f3a70, 0x8c7b62, 0x2f4a3a]
const TAXI_YELLOW = 0xf2c418
/** Which model a parked car is: mostly hatches, then sedans and SUVs; Rio's yellow taxis, more of them in Copacabana and Ipanema. */
function pickModel(r, district) {
  const taxi = district === 'other' ? 0.04 : 0.09
  if (r < taxi) return MODEL.taxi
  r = (r - taxi) / (1 - taxi)
  return r < 0.5 ? MODEL.hatch : r < 0.75 ? MODEL.sedan : MODEL.suv
}
const STREET_TREES = {
  copacabana: ['amendoeira', 'amendoeira', 'sibipiruna', 'oiti', 'flamboyant', 'ipe'],
  ipanema: ['amendoeira', 'oiti', 'sibipiruna', 'ipe', 'flamboyant'],
  other: ['sibipiruna', 'sibipiruna', 'amendoeira', 'ipe', 'flamboyant'],
}

/**
 * Along every block side with a street: trees in pits near the kerb on most
 * streets, a street light at each end of the block's north and east sides,
 * and cars parked down the kerb of the street's parking strip (streets.js
 * `park`), clear of the junctions' zebras and of garage entrances.
 */
function streetFurniture(out, plan, details, streets, taken) {
  const rnd = mulberry32(9101)
  for (const g of details.storefronts) if (g.kind === SHOP_KIND.garage) taken.add(g.x, g.z, 3.8)
  const W = cityCols + 1
  for (const { i } of plan.blocks) {
    const c = i % cityCols, r = Math.floor(i / cityCols)
    const cx = CITY.x0 + (c + 0.5) * CITY.cell, cz = CITY.z0 + (r + 0.5) * CITY.cell
    const d = districtAt(cx, cz)
    const district = d === 'copacabana' ? 'copacabana' : d === 'ipanema' || d === 'leblon' ? 'ipanema' : 'other'
    const ed = blockEdges(c, r)
    // `edge` the building line, `from` / `to` the side's ends (the corners), all from the block's middle
    const sides = [
      { on: streets.hEdges[r * cityCols + c], nx: 0, nz: -1, line: r, ew: true, edge: ed.n, from: -ed.w, to: ed.e },
      { on: streets.hEdges[(r + 1) * cityCols + c], nx: 0, nz: 1, line: r + 1, ew: true, edge: ed.s, from: -ed.e, to: ed.w },
      { on: streets.vEdges[r * W + c], nx: -1, nz: 0, line: c, ew: false, edge: ed.w, from: -ed.s, to: ed.n },
      { on: streets.vEdges[r * W + c + 1], nx: 1, nz: 0, line: c + 1, ew: false, edge: ed.e, from: -ed.n, to: ed.s },
    ]
    for (const s of sides) {
      if (!s.on) continue
      const K = s.edge + SIDEWALK // from the block's middle to this side's kerb
      const tx = -s.nz, tz = s.nx
      const at = (along, out) => ({ x: cx + s.nx * out + tx * along, z: cz + s.nz * out + tz * along })
      // trees down most streets (each street decides once, all along its length)
      const lined = ((s.line * 2654435761 + (s.ew ? 7 : 13)) >>> 0) % 100 < 70
      if (lined) {
        for (let along = s.from + 2.5 + rnd() * 1.5; along < s.to - 2; along += 6.5 + rnd() * 1.5) {
          const p = at(along, K - 0.7)
          const roll = rnd()
          if (!taken.free(p.x, p.z, 1.0)) continue
          taken.add(p.x, p.z, 1.3)
          const list = STREET_TREES[district]
          const y = heightAt(p.x, p.z)
          out.trees.push({ x: p.x, y, z: p.z, species: list[Math.floor(roll * list.length)], s: 0.72 + rnd() * 0.25, ry: rnd() * 6.28 })
          out.solids.push({ x: p.x, z: p.z, sx: 0.5, sz: 0.5, ry: 0, top: y + 3 })
        }
      }
      // a street light at either end of the north and east sides (so each street gets one row)
      if (s.nz < 0 || s.nx > 0) {
        for (const along of [s.from + 1, s.to - 1]) {
          const p = at(along, K - 0.3)
          if (!taken.free(p.x, p.z, 0.4)) continue
          taken.add(p.x, p.z, 0.5)
          const y = heightAt(p.x, p.z)
          out.lights.push({ x: p.x, y, z: p.z, ry: Math.atan2(s.nx, s.nz), sx: 1, sy: 1, sz: 1, c: 0x8a9096 })
          out.solids.push({ x: p.x, z: p.z, sx: 0.3, sz: 0.3, ry: 0, top: y + 7 })
        }
      }
      // cars parked down the street's parking strip, if it is on this side
      // (the block's north side meets the street at its south kerb, and so on),
      // facing the way the traffic beside them goes; clear of the zebras
      const street = s.ew ? streets.ew[s.line] : streets.ns[s.line]
      if (street.park && street.park === -(s.ew ? s.nz : s.nx)) {
        const facing = street.oneWay ? street.dir : -street.park // two-way: keep right
        // bumper to bumper down the kerb, a gap now and then, clear of the zebras at either end
        let pos = s.from + 2.6 + rnd() * 0.8
        for (;;) {
          const model = pickModel(rnd(), district)
          const m = CAR_MODELS[model]
          const gap = 0.6 + rnd() * 0.9, empty = rnd() < 0.2, color = rnd(), jitter = rnd(), skew = rnd()
          if (pos + m.length > s.to - 2.6) break
          const along = pos + m.length / 2
          pos += m.length + gap
          if (empty) continue
          const p = at(along, K + 0.15 + m.width / 2 + jitter * 0.12)
          if (!taken.free(p.x, p.z, 1.2)) continue
          taken.add(p.x, p.z, 2)
          const y = heightAt(p.x, p.z)
          const ry = (s.ew ? (facing > 0 ? Math.PI / 2 : -Math.PI / 2) : facing > 0 ? 0 : Math.PI) + (skew - 0.5) * 0.04
          const c = m.taxi ? TAXI_YELLOW : CAR[Math.floor(color * CAR.length)]
          out.cars.push({ x: p.x, y, z: p.z, ry, sx: 1, sy: 1, sz: 1, c, model })
          out.solids.push({ x: p.x, z: p.z, sx: m.width + 0.05, sz: m.length, ry, top: y + m.height })
        }
      }
    }
  }
}
