// What makes Vidigal's and Cantagalo's streets look lived in, as plain data
// (after delivery-game's favelaProps.ts and favelaLife.ts), planned from the
// roads and the houses (favelaHouses.js `homes`): concrete utility poles down
// every street with the tangle of power, phone and cable-TV lines strung
// between them and dropped to the houses, transformers and street lights on
// some; motorbikes parked at the edge of the road; corner bars with plastic
// tables, beer crates and an awning, and shops behind roller shutters; air
// conditioners under the windows, satellite dishes, parapets, half-built top
// floors with their rebar, washing strung across the lanes and over the roofs;
// gas bottles, pot plants and rubbish bags at the doors; trees in the gaps.
// Own stream (6161), so nothing else shifts.
import { mulberry32 } from '../terrain.js'
import { BIKE_SCALE } from '../../bike/tuning.js'

/** Utility poles: height above the ground, and where the lines hang on them. */
export const POLE = { height: 9, arm: 8.5, armHalf: 0.85, low: 7.1, tel: 5.9, spacing: 26 }
const FLOOR = 3
const BAR_PLASTIC = ['#c8141c', '#bd1219', '#d21c22', '#c8141c'] // red bar plastic
const AWNINGS = ['#1f9d55', '#d9472b', '#f2b632', '#2a6fdb', '#e8e2d0', '#7a3fa0']
const MOTO = ['#d8d8d8', '#c0302a', '#1d1f22', '#2a5fb0', '#e0b020', '#3a3a3c', '#b8b8b8']
const CLOTHES = ['#f7f4ec', '#e8553b', '#3b82f6', '#f2c14e', '#1d1f22', '#ff8fab', '#2a9d8f', '#9bc1e8', '#7a4fa0', '#e6e6e6']
const CRATES = ['#d9312b', '#f2c14e', '#1f6fb8', '#2e7d32']
const GAS = ['#2f5d9e', '#e07a1f', '#8a8f96']
const POTS = ['#b5643c', '#8a4b2a', '#d8d2c4', '#3a3a3a']
const TREES = ['amendoeira', 'amendoeira', 'sibipiruna', 'flamboyant', 'palm']
/** The hand-painted signs over the bars and shops (invented), and which they hang over. */
export const FAVELA_SIGNS = [
  ['Bar do Zé', 'bar'], ['Bar da Tia', 'bar'], ['Birosca do Neném', 'bar'], ['Bar do Tião', 'bar'], ['Bar Recanto', 'bar'], ['Cantinho da Laje', 'bar'],
  ['Mercadinho Bom Preço', 'shop'], ['Açougue Boi Gordo', 'shop'], ['Salão da Cris', 'shop'], ['Depósito de Gás', 'shop'], ['Lanchonete Sabor', 'shop'],
  ['Material de Construção', 'shop'], ['Barbearia Navalha', 'shop'], ['Padaria Pão Quente', 'shop'], ['Mercearia São Jorge', 'shop'], ['Assistência Celular', 'shop'],
]
/**
 * Lettering painted straight onto house fronts (invented, no phone numbers): small trades, rooms to let, a
 * blessing, a warning. Each is [text, ink, outline or null].
 */
export const WALL_ADS = [
  ['DISK GÁS', '#c1272d', '#f7c600'], ['FRETES E MUDANÇAS', '#1d4f91', null], ['VENDE-SE', '#c1272d', null], ['ALUGA-SE', '#1d1d1d', null],
  ['CONSERTO DE GELADEIRA', '#1d4f91', null], ['BORRACHARIA', '#1d1d1d', '#f7c600'], ['CHAVEIRO', '#c1272d', null], ['SALGADOS · AÇAÍ', '#7a3fa0', null],
  ['CORTE R$ 20', '#1d1d1d', null], ['JESUS TE AMA', '#1f6fb8', null], ['PROIBIDO JOGAR LIXO', '#c1272d', null], ['MOTO TÁXI', '#1f8a4c', '#ffe066'],
  ['COSTUREIRA', '#a3324f', null], ['DEPÓSITO DE BEBIDAS', '#1d4f91', '#ffffff'], ['ALUGUEL DE MESAS', '#1f8a4c', null], ['MANICURE', '#d6336c', null],
  ['PASTEL', '#c1272d', '#f7c600'], ['LAVA-JATO', '#1f6fb8', null], ['SE VENDE LAJE', '#1d1d1d', null], ['FAÇO CARRETO', '#c1272d', null],
]
export const WALL_AD_ASPECT = 8 // each is painted in a cell eight times as wide as it is tall
const SIGN_OF = (kind) => FAVELA_SIGNS.map(([, k], i) => (k === kind ? i : -1)).filter((i) => i >= 0)

/**
 * `plan` from planFavelas(), `houses` from planFavelaHouses() (its `homes`),
 * `ground` from buildFavelaGround(). Returns lists of prop items (makeInstanced
 * format: x, y, z, ry, sx, sy, sz, c), `wires` (a flat array of line segment
 * end points, x y z x y z...), `trees` for TreeField and `solids` for
 * addSolid(). Sets `front` (0 house, 1 shop behind a roller shutter, 2 an open
 * bar) and `sheet` (a corrugated roof) on the house boxes, for their shader.
 */
export function planFavelaLife(plan, houses, ground) {
  const rnd = mulberry32(6161)
  const pick = (list) => list[Math.floor(rnd() * list.length)]
  const out = {
    poles: [], lampPoles: [], transformers: [], motos: [], acs: [], dishes: [], roofWalls: [], awnings: [], signs: [],
    tables: [], chairs: [], crates: [], clothes: [], gas: [], pots: [], bags: [], trees: [], solids: [], wires: [], wallAds: [],
  }
  const wire = (a, b, sag, segments = 6) => {
    for (let i = 0; i < segments; i++) {
      for (const t of [i / segments, (i + 1) / segments]) {
        out.wires.push(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - sag * 4 * t * (1 - t), a[2] + (b[2] - a[2]) * t)
      }
    }
  }
  const roads = plan.roads

  // ---- where things are ---------------------------------------------------------
  const BUCKET = 16
  const hash = new Map()
  const put = (x, z, v) => {
    const k = `${Math.floor(x / BUCKET)},${Math.floor(z / BUCKET)}`
    if (!hash.has(k)) hash.set(k, [])
    hash.get(k).push(v)
  }
  const around = (x, z, r) => {
    const list = []
    for (let j = Math.floor((z - r) / BUCKET); j <= Math.floor((z + r) / BUCKET); j++)
      for (let i = Math.floor((x - r) / BUCKET); i <= Math.floor((x + r) / BUCKET); i++) list.push(...(hash.get(`${i},${j}`) || []))
    return list
  }
  for (const road of roads) for (let k = 0; k < road.pts.length; k += 2) put(road.pts[k].x, road.pts[k].z, { kind: 'road', road, p: road.pts[k] })
  for (const h of houses.homes) put(h.x, h.z, { kind: 'home', h })
  /** Whether another road comes within `r` of its edge: a junction, where nothing is parked. */
  const junction = (x, z, r, self) => around(x, z, r + 8).some((o) => o.kind === 'road' && o.road !== self && Math.hypot(o.p.x - x, o.p.z - z) < o.road.half + r)
  /** A point along a road: position, height, heading and the right-hand normal. */
  const along = (road, s) => {
    let i = road.cum.findIndex((c) => c >= s)
    if (i < 0) i = road.pts.length - 1
    i = Math.max(1, i)
    const a = road.pts[i - 1], b = road.pts[i]
    const t = Math.max(0, Math.min(1, (s - road.cum[i - 1]) / ((road.cum[i] - road.cum[i - 1]) || 1)))
    const tx = b.x - a.x, tz = b.z - a.z, l = Math.hypot(tx, tz) || 1
    return { x: a.x + tx * t, y: a.y + (b.y - a.y) * t, z: a.z + tz * t, tx: tx / l, tz: tz / l, nx: -tz / l, nz: tx / l }
  }
  /** A point in a house's own frame (front is local +z) to the world. */
  const world = (h, lx, y, lz) => {
    const c = Math.cos(h.ry), s = Math.sin(h.ry)
    return [h.x + c * lx + s * lz, y, h.z - s * lx + c * lz]
  }

  // ---- poles and the lines between them --------------------------------------------
  const poles = []
  for (const road of roads) {
    let side = rnd() < 0.5 ? 1 : -1
    let prev = null
    const mine = []
    for (let s = 4 + rnd() * 10; s < road.length - 3; s += POLE.spacing * (0.8 + rnd() * 0.4)) {
      if (rnd() < 0.18) side = -side // the line crosses the street now and then
      let spot = null
      for (const ds of [0, 3, -3, 6, -6]) {
        const p = along(road, s + ds)
        const off = road.half + 0.22
        const x = p.x + p.nx * side * off, z = p.z + p.nz * side * off
        const c = ground.clearance(x, z)
        if (c > 0.12 && c < 0.4) { spot = { p, x, z }; break }
      }
      if (!spot) continue
      const { p, x, z } = spot
      const g = ground.groundAt(x, z)
      const y = Math.min(g === g ? g : p.y, p.y) - 0.05
      // local +z toward the road's middle
      const ry = Math.atan2(-p.nx * side, -p.nz * side)
      const pole = { x, y, z, ry, road, lamp: rnd() < 0.55 }
      const item = { x, y, z, ry, sx: 1, sy: 1, sz: 1, c: '#9b9a96' }
      ;(pole.lamp ? out.lampPoles : out.poles).push(item)
      out.solids.push({ x, z, sx: 0.3, sz: 0.3, ry, top: y + POLE.height })
      if (rnd() < 0.12) out.transformers.push({ x, y: y + 6.0, z, ry, sx: 1, sy: 1, sz: 1, c: '#8d9296' })
      // where its lines hang: the cross-arm's ends and middle, the low rack, the phone and cable lines
      const fx = Math.sin(ry), fz = Math.cos(ry)
      pole.arm = [-1, 0, 1].map((k) => [x + fx * k * POLE.armHalf, y + POLE.arm + 0.1, z + fz * k * POLE.armHalf])
      pole.low = [0, 1, 2].map((k) => [x + fx * 0.14, y + POLE.low - k * 0.3, z + fz * 0.14])
      pole.tel = [x + fx * 0.16, y + POLE.tel, z + fz * 0.16]
      if (prev) span(prev, pole)
      prev = pole
      mine.push(pole)
      poles.push(pole)
      drops(pole)
    }
    road.poleEnds = mine.length ? [mine[0], mine.at(-1)] : []
  }
  function span(a, b) {
    const d = Math.hypot(a.x - b.x, a.z - b.z)
    if (d > 48 || d < 3 || Math.abs(a.y - b.y) > Math.max(5, d * 0.25)) return
    for (let k = 0; k < 3; k++) wire(a.arm[k], b.arm[k], 0.18 + d * 0.006)
    for (let k = 0; k < 3; k++) wire(a.low[k], b.low[k], 0.3 + d * 0.012)
    // the phone, internet and cable-TV lines: many, slack, every one hung a little differently
    const n = 3 + Math.floor(rnd() * 5)
    for (let k = 0; k < n; k++) {
      const ja = (rnd() - 0.5) * 0.5, jb = (rnd() - 0.5) * 0.5
      wire([a.tel[0], a.tel[1] + ja, a.tel[2]], [b.tel[0], b.tel[1] + jb, b.tel[2]], 0.35 + rnd() * 0.9 + d * 0.01)
    }
  }
  /** Lines down to the nearest few houses: the service drops, legal or not. */
  function drops(pole) {
    const near = around(pole.x, pole.z, 18)
      .filter((o) => o.kind === 'home')
      .map((o) => o.h)
      .filter((h) => Math.hypot(h.x - pole.x, h.z - pole.z) < 18)
      .sort((a, b) => Math.hypot(a.x - pole.x, a.z - pole.z) - Math.hypot(b.x - pole.x, b.z - pole.z))
      .slice(0, 2 + Math.floor(rnd() * 3))
    for (const h of near) {
      const y = Math.min(h.top - 0.4, pole.y + POLE.low - 0.6)
      if (y < h.floor + 2) continue
      const e = world(h, (rnd() - 0.5) * (h.w - 1), y, h.d / 2 + 0.02)
      const from = rnd() < 0.5 ? pole.low[1 + Math.floor(rnd() * 2)] : pole.tel
      wire(from, e, 0.25 + rnd() * 0.3, 4)
      if (rnd() < 0.3) wire(pole.tel, [e[0], e[1] - 0.3, e[2]], 0.4, 4)
    }
  }
  // where streets meet, the lines carry on from the last pole of one to the nearest of the other
  for (const road of roads) {
    for (const end of road.poleEnds) {
      let best = null, bd = 34
      for (const o of poles) {
        if (o.road === road) continue
        const d = Math.hypot(o.x - end.x, o.z - end.z)
        if (d < bd) { bd = d; best = o }
      }
      if (best && !best.linked?.has(end)) {
        span(end, best)
        ;(end.linked ??= new Set()).add(best)
      }
    }
  }

  // ---- motorbikes at the edge of the road -------------------------------------------
  const S = BIKE_SCALE
  for (const road of roads) {
    if (road.kind === 'avenue') continue
    const wide = road.kind === 'main' || road.kind === 'steep'
    for (let s = 6 + rnd() * 10; s < road.length - 6; s += wide ? 10 + rnd() * 26 : 22 + rnd() * 40) {
      const side = rnd() < 0.5 ? 1 : -1
      const p = along(road, s)
      const off = road.half - 0.32 * S - 0.05
      const x = p.x + p.nx * side * off, z = p.z + p.nz * side * off
      if (junction(x, z, 5, road)) continue
      if (poles.some((o) => Math.abs(o.x - x) < 2.2 && Math.abs(o.z - z) < 2.2)) continue
      const group = wide && rnd() < 0.35 ? 2 : 1
      for (let k = 0; k < group; k++) {
        const bx = x + p.tx * k * 1.7, bz = z + p.tz * k * 1.7
        // parallel to the kerb, either way round, nosed a little in
        const ry = Math.atan2(p.tx, p.tz) + (rnd() < 0.5 ? 0 : Math.PI) + side * 0.08
        out.motos.push({ x: bx, y: p.y, z: bz, sx: S, sy: S, sz: S, ry, rz: 0.12, c: pick(MOTO) })
        out.solids.push({ x: bx, z: bz, sx: 0.7 * S, sz: 1.9 * S, ry, top: p.y + 1.1 * S })
      }
    }
  }

  // ---- the houses -------------------------------------------------------------------
  const fronting = []
  for (const h of houses.homes) {
    const box = h.box
    const sheet = !h.extra && rnd() < 0.3
    if (box) box.sheet = sheet ? 1 : 0
    // air conditioners under the windows of the upper floors, front and sides
    const bays = Math.max(1, Math.floor(h.w / 2.6))
    for (let f = 1; f < h.floors; f++) {
      if (rnd() < 0.3) {
        const b = Math.floor(rnd() * bays)
        const lx = ((b + 0.5) / bays - 0.5) * h.w
        const [x, y, z] = world(h, lx, h.floor + f * FLOOR + 0.62, h.d / 2 + 0.2)
        out.acs.push({ x, y, z, ry: h.ry, sx: 1, sy: 1, sz: 1, c: '#e6e3dc' })
      }
      if (rnd() < 0.08) {
        const sd = rnd() < 0.5 ? 1 : -1
        const [x, y, z] = world(h, sd * (h.w / 2 + 0.2), h.floor + f * FLOOR + 0.62, (rnd() - 0.5) * (h.d - 1.5))
        out.acs.push({ x, y, z, ry: h.ry + sd * Math.PI / 2, sx: 1, sy: 1, sz: 1, c: '#dcd8cf' })
      }
    }
    if (!sheet && !h.extra && rnd() < 0.2) {
      const [x, y, z] = world(h, (rnd() - 0.5) * (h.w - 1.2), h.roof + 0.05, h.d / 2 - 0.5)
      out.dishes.push({ x, y, z, ry: h.ry + (rnd() - 0.5) * 1.2, sx: 1, sy: 1, sz: 1, c: '#d8d8d8' })
    }
    // the roof: a parapet, or the next floor begun and never finished, rebar waiting in the columns
    if (!sheet && !h.extra) {
      const roll = rnd(), top = h.top, w = h.w, d = h.d
      const wallC = rnd() < 0.5 ? '#a8a39a' : h.c
      const wall = (lx, lz, sx, sz, hh) => {
        const [x, , z] = world(h, lx, 0, lz)
        out.roofWalls.push({ x, y: top, z, ry: h.ry, sx, sy: hh, sz, c: wallC })
      }
      if (roll < 0.32) {
        const hh = 0.8 + rnd() * 0.3
        wall(0, d / 2 - 0.08, w, 0.16, hh); wall(0, -d / 2 + 0.08, w, 0.16, hh)
        wall(w / 2 - 0.08, 0, 0.16, d - 0.32, hh); wall(-w / 2 + 0.08, 0, 0.16, d - 0.32, hh)
      } else if (roll < 0.55) {
        const hh = 0.7 + rnd() * 1.5
        wall(0, -d / 2 + 0.08, w, 0.16, hh); wall(-w / 2 + 0.08, 0, 0.16, d - 0.32, hh)
      }
      if (rnd() < 0.5) {
        for (const [cx, cz] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
          const lx = cx * (w / 2 - 0.15), lz = cz * (d / 2 - 0.15)
          for (const o of [-0.05, 0.05]) {
            const a = world(h, lx + o, top, lz + o)
            wire(a, [a[0] + (rnd() - 0.5) * 0.08, top + 0.9 + rnd() * 0.5, a[2] + (rnd() - 0.5) * 0.08], 0, 1)
          }
        }
      }
      // washing on a line over the roof
      if (rnd() < 0.14) {
        const a = world(h, -w / 2 + 0.4, top + 1.6, (rnd() - 0.5) * (d - 1))
        const b = world(h, w / 2 - 0.4, top + 1.6, (rnd() - 0.5) * (d - 1))
        wire([a[0], top, a[2]], a, 0, 1)
        wire([b[0], top, b[2]], b, 0, 1)
        hang(a, b)
      }
    }
    if (h.road !== null) fronting.push(h)
  }

  // ---- along the street fronts: shops, bars, doorsteps --------------------------------
  let bars = 0, shops = 0
  for (const h of fronting) {
    const road = roads[h.road]
    const door = world(h, 0, h.floor, h.d / 2)
    const wide = road.kind === 'main' || road.kind === 'steep' || road.kind === 'avenue'
    const roll = rnd()
    if (h.box && roll < (wide ? 0.13 : 0.05)) {
      // a corner bar, open to the street
      bars++
      h.box.front = 2
      const awn = pick(AWNINGS)
      const [ax, , az] = world(h, 0, 0, h.d / 2 + 0.75)
      out.awnings.push({ x: ax, y: h.floor + 2.55, z: az, ry: h.ry, sx: h.w * 0.92, sy: 1, sz: 1.5, c: awn })
      const [sx, , sz] = world(h, 0, 0, h.d / 2 + 0.06)
      out.signs.push({ x: sx, y: h.floor + 3.0, z: sz, ry: h.ry, sx: Math.min(h.w * 0.7, 3.2), sy: 0.55, sz: 0.06, c: '#ffffff', slot: pick(SIGN_OF('bar')) })
      // beer crates stacked against the wall, either side of the counter
      for (const sd of [-1, 1]) {
        if (rnd() < 0.35) continue
        const levels = 2 + Math.floor(rnd() * 4)
        const [x, , z] = world(h, sd * (h.w / 2 - 0.5), 0, h.d / 2 + 0.35)
        const c = pick(CRATES)
        for (let k = 0; k < levels; k++) out.crates.push({ x, y: h.floor + k * 0.3, z, ry: h.ry + (rnd() - 0.5) * 0.15, sx: 1, sy: 1, sz: 1, c })
      }
      // plastic tables out in the street, where it's wide enough
      if (wide) {
        const color = pick(BAR_PLASTIC)
        for (const lx of [-1.3, 1.3]) {
          if (rnd() < 0.25) continue
          const [x, , z] = world(h, lx, 0, h.d / 2 + 1.25)
          const y = ground.groundAt(x, z)
          if (!(y === y)) continue
          out.tables.push({ x, y, z, ry: h.ry, sx: 1, sy: 1, sz: 1, c: color })
          for (let k = 0; k < 3; k++) {
            const a = h.ry + (k / 3) * Math.PI * 2 + 0.4
            const cx = x + Math.sin(a) * 0.62, cz = z + Math.cos(a) * 0.62
            out.chairs.push({ x: cx, y: ground.groundAt(cx, cz) || y, z: cz, ry: a + Math.PI, sx: 1, sy: 1, sz: 1, c: color })
          }
        }
      }
      continue
    }
    if (h.box && roll < (wide ? 0.25 : 0.1)) {
      // a shop: a roller shutter, a sign over it, often an awning
      shops++
      h.box.front = 1
      const [sx, , sz] = world(h, 0, 0, h.d / 2 + 0.06)
      out.signs.push({ x: sx, y: h.floor + 2.8, z: sz, ry: h.ry, sx: Math.min(h.w * 0.8, 3.6), sy: 0.55, sz: 0.06, c: '#ffffff', slot: pick(SIGN_OF('shop')) })
      if (rnd() < 0.5) {
        const [ax, , az] = world(h, 0, 0, h.d / 2 + 0.55)
        out.awnings.push({ x: ax, y: h.floor + 2.42, z: az, ry: h.ry, sx: h.w * 0.85, sy: 1, sz: 1.1, c: pick(AWNINGS) })
      }
      continue
    }
    // a doorstep: the gas bottle, pot plants, a bag of rubbish waiting
    const lx = (rnd() - 0.5) * (h.w - 1.4)
    if (rnd() < 0.1) {
      const [x, , z] = world(h, lx, 0, h.d / 2 + 0.3)
      out.gas.push({ x, y: h.floor - 0.15, z, ry: rnd() * 6.28, sx: 1, sy: 1, sz: 1, c: pick(GAS) })
    }
    if (rnd() < 0.12) {
      for (const o of [-0.55, 0.55]) {
        const [x, , z] = world(h, (h.w / 2 - 0.4) * Math.sign(lx || 1) + o * 0.6, 0, h.d / 2 + 0.28)
        out.pots.push({ x, y: h.floor - 0.15, z, ry: rnd() * 6.28, sx: 1, sy: 0.8 + rnd() * 0.5, sz: 1, c: pick(POTS) })
      }
    }
    if (rnd() < 0.06) {
      const [x, , z] = world(h, -lx, 0, h.d / 2 + 0.35)
      out.bags.push({ x, y: h.floor - 0.15, z, ry: rnd() * 6.28, sx: 1, sy: 1, sz: 1, c: '#1c1d1f' })
    }
  }

  // ---- washing across the lanes, between fronts facing each other -----------------------
  function hang(a, b) {
    wire(a, b, 0.22, 4)
    const n = 3 + Math.floor(rnd() * 5)
    const len = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1
    const ry = Math.atan2(b[0] - a[0], b[2] - a[2]) + Math.PI / 2
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5 + (rnd() - 0.5) * 0.4) / n
      const sag = 0.22 * 4 * t * (1 - t)
      const w = 0.4 + rnd() * 0.45, hh = 0.45 + rnd() * 0.5
      if (w > len / n + 0.2) continue
      out.clothes.push({ x: a[0] + (b[0] - a[0]) * t, y: a[1] + (b[1] - a[1]) * t - sag - hh / 2, z: a[2] + (b[2] - a[2]) * t, ry, sx: w, sy: hh, sz: 1, c: pick(CLOTHES) })
    }
  }
  let lines = 0
  for (const h of fronting) {
    if (h.floors < 2 || rnd() > 0.3 || lines > 400) continue
    const door = world(h, 0, 0, h.d / 2)
    const other = around(door[0], door[2], 12)
      .filter((o) => o.kind === 'home' && o.h !== h && o.h.road !== null && o.h.floors >= 2 && Math.cos(o.h.ry - h.ry) < -0.6)
      .map((o) => o.h)
      .find((o) => {
        const od = world(o, 0, 0, o.d / 2)
        const d = Math.hypot(od[0] - door[0], od[2] - door[2])
        return d > 3 && d < 11
      })
    if (!other) continue
    const y = Math.max(h.floor, other.floor) + FLOOR + 1.9
    if (y > Math.min(h.top, other.top) - 0.3) continue
    const a = world(h, (rnd() - 0.5) * (h.w - 1.5), y, h.d / 2 + 0.05)
    const b = world(other, (rnd() - 0.5) * (other.w - 1.5), y, other.d / 2 + 0.05)
    hang(a, b)
    lines++
  }

  // ---- trees in the gaps --------------------------------------------------------------
  for (const a of plan.areas) {
    let n = 0
    const STEP = 9
    for (let gz = -a.r; gz <= a.r; gz += STEP) for (let gx = -a.r; gx <= a.r; gx += STEP) {
      if (n > 90 || rnd() > 0.45) continue
      const x = a.x + gx + (rnd() - 0.5) * STEP, z = a.z + gz + (rnd() - 0.5) * STEP
      if (Math.hypot(x - a.x, z - a.z) > a.r) continue
      const y = ground.patchAt(x, z)
      if (!(y === y) || y < 4 || (a.lobe && (y < a.hMin - 10 || y > a.hMax))) continue
      if (!(ground.clearance(x, z) > 2.2)) continue
      const e = 3
      const slope = Math.hypot(ground.patchAt(x + e, z) - ground.patchAt(x - e, z), ground.patchAt(x, z + e) - ground.patchAt(x, z - e)) / (2 * e)
      if (!(slope < 0.9)) continue
      if (around(x, z, 12).some((o) => o.kind === 'home' && Math.hypot(o.h.x - x, o.h.z - z) < Math.max(o.h.w, o.h.d) / 2 + 2)) continue
      out.trees.push({ x, y: y - 0.2, z, ry: rnd() * 6.28, s: 0.7 + rnd() * 0.45, species: pick(TREES) })
      out.solids.push({ x, z, sx: 0.6, sz: 0.6, ry: 0, top: y + 3 })
      n++
    }
  }
  // ---- lettering painted on the house fronts (its own stream, so nothing above moves) -------
  const adRnd = mulberry32(6262)
  for (const h of fronting) {
    if (h.box?.front || adRnd() > 0.16) continue
    // in the clear band over the ground floor's door and windows, under the first slab
    const sy = Math.min(0.42, (h.w - 0.6) / WALL_AD_ASPECT)
    const lx = (adRnd() - 0.5) * Math.max(0, h.w - 0.6 - sy * WALL_AD_ASPECT)
    const [x, , z] = world(h, lx, 0, h.d / 2 + 0.03)
    out.wallAds.push({ x, y: h.floor + 2.6, z, ry: h.ry, sx: sy * WALL_AD_ASPECT, sy, sz: 1, c: '#ffffff', slot: Math.floor(adRnd() * WALL_ADS.length), wear: 0.35 + adRnd() * 0.6 })
  }
  out.stats = { poles: poles.length, bars, shops, lines, wallAds: out.wallAds.length }
  return out
}
