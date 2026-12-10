// Moving traffic: cars on every street and the seafront avenue, and the
// motoboys, weaving between them. Plain numbers stepped at the fixed 60 Hz
// rate with the rider (Bike.jsx); TrafficView.jsx interpolates between steps.
// Tested in Node.
//
// Vehicles follow the lanes of trafficNet.js, choosing a turn at random at each
// junction from those their lane allows. Each step a vehicle works out the
// speed it wants: its road's limit, slower for the turn coming up, stopped at
// the line for a red light (or an amber it can still stop for: the same
// signal the lamps show, signalState()), and stopped short of whatever is in
// its path, found by probing along its own route, round corners too: another
// vehicle, or the player, who is always waited for (and honked at).
//
// Motorbikes ride faster, accelerate harder and keep moving: stuck behind a
// car they ride between the lanes (or down the centre line) past it, and the
// reckless ones run red lights when nothing is crossing.
//
// Traffic only exists round the rider: vehicles start out of sight, between
// SPAWN.near and SPAWN.far metres away, and are dropped beyond SPAWN.drop.
import { mulberry32 } from '../world/terrain.js'
import { signalState } from '../world/streetSigns.js'
import { pointAt } from './trafficNet.js'

export const TRAFFIC = { cars: 110, bikes: 36 }
export const SPAWN = { near: 150, far: 300, drop: 340, first: 30 }

const COMFORT = 2.6 // m/s², braking for a stop line or a slower road
const HARD = 6 // m/s², braking for something in the way
const BRAKE = 8 // the most a vehicle slows in a step, m/s²
const AMBER = 3.2 // stop at amber only if it takes no more braking than this
const PROBE = 1.4 // metres between probes along the route
const one = [null], none = [] // the player's parked vehicles, as a list
const DEADLOCK = 3 // seconds stuck with nothing moving before shoving through
const PUSH = 1.6
const HONK = 2.5 // seconds waiting for the player before honking

/** Sizes, metres: half length and half width, and height for the collision box. */
const CAR_SIZES = [[1.975, 0.85, 1.48], [2.2, 0.865, 1.47], [2.15, 0.9, 1.63], [2.2, 0.865, 1.47]]
const BIKE_SIZE = [0.75, 0.32, 1.45]

// Brazil's car colours (as the parked cars'), mostly white, silver, grey and black
const CAR_PAINT = [0xf4f4f1, 0xf4f4f1, 0xf4f4f1, 0xb9bdc1, 0xb9bdc1, 0xb9bdc1, 0x75797d, 0x75797d, 0x1a1b1d, 0x1a1b1d, 0x2a2d31, 0x9c1b17, 0x1f3a70, 0x8c7b62, 0x2f4a3a]
const TAXI_YELLOW = 0xf2c418
const BIKE_PAINT = [0xc62828, 0x161616, 0xeeeeee, 0x1d4f91, 0x7a7d80, 0xe2c21a, 0x2f7f86]
const JACKET = [0x1d2b44, 0x161616, 0xc62828, 0xe0c020, 0x2f6a3a, 0x3a3f47, 0xd2601a]
const HELMET = [0x161616, 0xeeeeee, 0xc62828, 0x1d4f91, 0xe2c21a, 0x7a7d80]

const CELL = 16 // metres per neighbour-grid cell
/**
 * Police cars (src/police/): a sedan in white, driven hard, through reds with the siren on, choosing each turn
 * toward `police.target`. `drop`: how far they can get before they're let go (further than the traffic's).
 */
export const POLICE_CAR = { model: 1, paint: 0xf2f3f5, aggression: 1.55, drop: 560, siren: 20 } // siren: m/s down a straight with it on
const policeEnd = { x: 0, z: 0 }
const cellKey = (i, j) => (i + 4096) * 8192 + (j + 4096)
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a))
const pick = (rnd, list) => list[Math.floor(rnd() * list.length)]

/** A binary min-heap of { f } nodes (the police's route search). */
class Heap {
  constructor() { this.a = [] }
  get size() { return this.a.length }
  push(n) {
    const a = this.a
    a.push(n)
    let i = a.length - 1
    while (i > 0) {
      const p = (i - 1) >> 1
      if (a[p].f <= a[i].f) break
      ;[a[p], a[i]] = [a[i], a[p]]
      i = p
    }
  }
  pop() {
    const a = this.a, top = a[0], last = a.pop()
    if (a.length) {
      a[0] = last
      let i = 0
      for (;;) {
        const l = i * 2 + 1, r = l + 1
        let m = i
        if (l < a.length && a[l].f < a[m].f) m = l
        if (r < a.length && a[r].f < a[m].f) m = r
        if (m === i) break
        ;[a[m], a[i]] = [a[i], a[m]]
        i = m
      }
    }
    return top
  }
}

export class Traffic {
  /**
   * net: buildTrafficNet()'s network. ground(x, z): the road's height.
   * counts: how many cars and bikes to keep round the rider.
   */
  constructor(net, { seed = 1, ground = () => 0, counts = TRAFFIC } = {}) {
    this.net = net
    this.ground = ground
    this.counts = counts
    this.rnd = mulberry32(seed * 2654435761 + 7)
    this.vehicles = []
    this.time = 0 // the signal clock: the lamps read it too
    this.nextId = 0
    this.manage = 0
    this.horns = [] // { x, z } of honks this step, for the sound
    this.grid = new Map()
    this.onEdge = new Map() // edge → vehicles on it, this step
    this.p = {} // scratch point
    this.near = [] // scratch: the vehicles a probe checks
    this.freeDriver = null // (v, dt) for a police car off its lanes in a chase (v.free), set by the police
    this.around_ = []
  }

  /** Advance everything one fixed step. `player` is the rider: { x, z, heading, y (optional) }, on foot with `also`, the parked bike { x, z }. */
  step(dt, player) {
    this.time += dt
    this.horns.length = 0
    this.manage -= dt
    if (this.manage <= 0) {
      this.manage = 0.25
      this.populate(player)
    }
    this.index()
    for (const v of this.vehicles) {
      v.px = v.x; v.py = v.y; v.pz = v.z; v.ph = v.heading; v.pl = v.lean
    }
    for (const v of this.vehicles) {
      if (v.free && this.freeDriver) this.freeDriver(v, dt)
      else this.drive(v, dt, player)
    }
    this.vehicles = this.vehicles.filter((v) => !v.gone)
  }

  /** The vehicles within r of v (not v), from this step's grid: { x, z, sin, cos, hl, hw }. Reused array. */
  around(v, r) {
    const out = this.around_
    out.length = 0
    const i0 = Math.floor((v.x - r) / CELL), i1 = Math.floor((v.x + r) / CELL)
    const j0 = Math.floor((v.z - r) / CELL), j1 = Math.floor((v.z + r) / CELL)
    for (let i = i0; i <= i1; i++) {
      for (let j = j0; j <= j1; j++) {
        const list = this.grid.get(cellKey(i, j))
        if (!list) continue
        for (const o of list) if (o !== v && !o.gone && (o.x - v.x) ** 2 + (o.z - v.z) ** 2 < r * r) out.push(o)
      }
    }
    return out
  }

  // ---- population ------------------------------------------------------------------

  populate(player) {
    const drop2 = SPAWN.drop * SPAWN.drop
    const policeDrop2 = POLICE_CAR.drop * POLICE_CAR.drop
    for (const v of this.vehicles) if ((v.x - player.x) ** 2 + (v.z - player.z) ** 2 > (v.police ? policeDrop2 : drop2)) v.gone = true
    this.vehicles = this.vehicles.filter((v) => !v.gone)
    let cars = 0, bikes = 0
    for (const v of this.vehicles) if (!v.police) v.kind === 'bike' ? bikes++ : cars++
    const total = this.counts.cars + this.counts.bikes
    // the first fill (or after a teleport) starts close by; after that, out of sight
    const sparse = this.vehicles.length < total * 0.5
    const near = this.vehicles.length === 0 ? SPAWN.first : sparse ? 60 : SPAWN.near
    const candidates = this.net.lanesNear(player.x, player.z, near, SPAWN.far)
    if (!candidates.length) return
    let budget = this.vehicles.length === 0 ? total : sparse ? 12 : 3
    while (budget-- > 0 && (cars < this.counts.cars || bikes < this.counts.bikes)) {
      const bike = bikes < this.counts.bikes && (cars >= this.counts.cars || this.rnd() < this.counts.bikes / total)
      if (this.spawn(candidates, bike, player, near)) bike ? bikes++ : cars++
    }
  }

  spawn(candidates, bike, player, near) {
    const rnd = this.rnd
    let total = 0
    for (const e of candidates) total += e.share
    for (let attempt = 0; attempt < 8; attempt++) {
      let r = rnd() * total
      let e = candidates[candidates.length - 1]
      for (const c of candidates) if ((r -= c.share) <= 0) { e = c; break }
      if (e.length < 8) continue
      const s = 4 + rnd() * (e.length - 8)
      const p = pointAt(e, s, this.p)
      const dx = p.x - player.x, dz = p.z - player.z
      if (dx * dx + dz * dz < near * near * 0.8) continue
      // mostly out of sight: behind the player or off to the side, not up the road ahead
      if (player.heading != null && attempt < 6 && (dx * Math.sin(player.heading) + dz * Math.cos(player.heading)) / Math.hypot(dx, dz) > 0.5 && rnd() < 0.8) continue
      if (this.vehicles.some((o) => (o.x - p.x) ** 2 + (o.z - p.z) ** 2 < 144)) continue
      this.vehicles.push(this.make(e, s, bike))
      return true
    }
    return false
  }

  /**
   * A police car on a lane `near`..`far` metres from the player (out of sight if it can be), heading for
   * `target`; null if there's nowhere to put one. `police` is the state the police keep on it.
   */
  addPolice(player, near, far, police) {
    const candidates = this.net.lanesNear(player.x, player.z, near, far)
    for (let attempt = 0; attempt < 16 && candidates.length; attempt++) {
      const e = candidates[Math.floor(this.rnd() * candidates.length)]
      if (e.length < 10 || e.kind === 'turn') continue
      // a lane heading the player's way (the first tries; then any)
      if (attempt < 12) {
        const mid = pointAt(e, e.length / 2, this.p)
        const tx = player.x - mid.x, tz = player.z - mid.z
        if ((tx * mid.hx + tz * mid.hz) / (Math.hypot(tx, tz) || 1) < 0.3) continue
      }
      const s = 4 + this.rnd() * (e.length - 8)
      const p = pointAt(e, s, this.p)
      if (this.vehicles.some((o) => (o.x - p.x) ** 2 + (o.z - p.z) ** 2 < 100)) continue
      const v = this.make(e, s, false, police)
      this.vehicles.push(v)
      return v
    }
    return null
  }

  make(e, s, bike, police = null) {
    const rnd = this.rnd
    let model = 0, paint
    if (police) { model = POLICE_CAR.model; paint = POLICE_CAR.paint }
    else if (bike) paint = pick(rnd, BIKE_PAINT)
    else {
      const m = rnd()
      model = m < 0.08 ? 3 : m < 0.55 ? 0 : m < 0.78 ? 1 : 2
      paint = model === 3 ? TAXI_YELLOW : pick(rnd, CAR_PAINT)
    }
    const [hl, hw, height] = bike ? BIKE_SIZE : CAR_SIZES[model]
    const v = {
      id: this.nextId++, kind: bike ? 'bike' : 'car', model, paint,
      jacket: pick(rnd, JACKET), helmet: pick(rnd, HELMET),
      hl, hw, height,
      // how hard each one drives: a little over or under the limit
      aggression: police ? POLICE_CAR.aggression : bike ? 1.25 + rnd() * 0.25 : 0.85 + rnd() * 0.25,
      police,
      reckless: bike && rnd() < 0.55,
      phase: rnd() * 6.28,
      route: [e], s, speed: e.limit * 0.6,
      lat: 0, latTarget: 0, latVel: 0,
      blocked: 0, pushing: 0, waited: 0, gone: false,
      redPlan: null, // { key, run }: a reckless bike's decision about the red ahead
      x: 0, y: 0, z: 0, heading: 0, lean: 0, pitch: 0, px: 0, py: 0, pz: 0, ph: 0, pl: 0,
    }
    this.extend(v)
    this.place(v, 0)
    v.px = v.x; v.py = v.y; v.pz = v.z; v.ph = v.heading
    return v
  }

  /** Keep a few edges of route ahead, choosing turns as they come. */
  extend(v) {
    while (v.route.length && v.route.length < 4) {
      const options = this.net.next(v.route[v.route.length - 1])
      if (!options.length) return
      const t = v.police?.target
      if (t && options.length > 1) {
        // the police: whichever way gets nearest where they're going (looking through the junction to the street)
        let best = null, bestD = Infinity
        for (const o of options) {
          let d = this.distTo(o, t)
          if (o.kind === 'turn') for (const n of this.net.next(o)) d = Math.min(d, this.distTo(n, t))
          d += this.rnd() * 12 // and not always the same way round a block
          if (d < bestD) { bestD = d; best = o }
        }
        v.route.push(best)
        continue
      }
      let total = 0
      for (const o of options) total += o.weight ?? 1
      let r = this.rnd() * total
      let pickEdge = options[options.length - 1]
      for (const o of options) if ((r -= o.weight ?? 1) <= 0) { pickEdge = o; break }
      v.route.push(pickEdge)
    }
  }

  /**
   * A police car's way to `t` ({ x, z }): an A* search over the lanes from the edge it's on (cost the length
   * driven, the estimate the straight line from an edge's end), to the first edge ending within `near` of it, or
   * after `budget` edges the one that got nearest. Replaces the route ahead (the edge it's on stays).
   */
  routeTo(v, t, near = 18, budget = 2500) {
    const start = v.route[0]
    if (!start) return null
    const open = new Heap()
    const first = { e: start, g: start.length - v.s, f: 0, prev: null }
    open.push(first)
    const seen = new Set([start])
    let best = first, bestD = this.distTo(start, t)
    for (let n = 0; n < budget && open.size; n++) {
      const node = open.pop()
      const d = this.distTo(node.e, t)
      if (d < bestD) { bestD = d; best = node }
      if (d < near) break
      for (const e of this.net.next(node.e)) {
        if (seen.has(e)) continue
        seen.add(e)
        const g = node.g + e.length
        open.push({ e, g, f: g + this.distTo(e, t), prev: node })
      }
    }
    const path = []
    for (let node = best; node && node.e !== start; node = node.prev) path.push(node.e)
    path.reverse()
    v.route.length = 1
    for (const e of path) v.route.push(e)
    this.extend(v)
    return best.e // the edge that gets nearest
  }

  /** How far the end of edge e is from `t` ({ x, z }). */
  distTo(e, t) {
    pointAt(e, e.length, policeEnd)
    return Math.hypot(policeEnd.x - t.x, policeEnd.z - t.z)
  }

  // ---- neighbours ------------------------------------------------------------------

  index() {
    const g = this.grid
    for (const list of g.values()) list.length = 0
    this.onEdge.clear()
    for (const v of this.vehicles) {
      if (v.free) continue // off the lanes
      const e = v.route[0]
      let list = this.onEdge.get(e)
      if (!list) this.onEdge.set(e, (list = []))
      list.push(v)
    }
    for (const v of this.vehicles) {
      v.sin = Math.sin(v.heading)
      v.cos = Math.cos(v.heading)
      const k = cellKey(Math.floor(v.x / CELL), Math.floor(v.z / CELL))
      let list = g.get(k)
      if (!list) g.set(k, (list = []))
      list.push(v)
    }
  }

  /**
   * Walk the route ahead of v, probing for anything in its path. Returns the
   * clear distance from its front, and what is there.
   */
  probe(v, player, range) {
    const p = this.p
    let clear = Infinity, queued = false, isPlayer = false, blocker = null
    const vs = Math.sin(v.heading), vc = Math.cos(v.heading)
    // everything that could be in the way within range, ahead of v, gathered once
    const near = this.near
    near.length = 0
    if (v.pushing <= 0) {
      const reach = range + 4
      const i0 = Math.floor((v.x - reach) / CELL), i1 = Math.floor((v.x + reach) / CELL)
      const j0 = Math.floor((v.z - reach) / CELL), j1 = Math.floor((v.z + reach) / CELL)
      for (let i = i0; i <= i1; i++) {
        for (let j = j0; j <= j1; j++) {
          const list = this.grid.get(cellKey(i, j))
          if (!list) continue
          for (const o of list) {
            if (o === v || o.gone) continue
            const ox = o.x - v.x, oz = o.z - v.z
            // a vehicle beside or behind isn't in the way
            if (ox * vs + oz * vc < 0 || ox * ox + oz * oz > reach * reach) continue
            near.push(o)
          }
        }
      }
    }
    const pdx0 = player.x - v.x, pdz0 = player.z - v.z
    // not the player up on a footbridge over the road
    const playerNear = pdx0 * pdx0 + pdz0 * pdz0 < (range + 2) ** 2 && !(player.y > v.y + 3)
    // the player's parked bike (and the cars they've left), while they're off it: waited for too
    const alsos = player.also ? (Array.isArray(player.also) ? player.also : (one[0] = player.also, one)) : none
    let alsoNear = false
    for (const a of alsos) if ((a.x - v.x) ** 2 + (a.z - v.z) ** 2 < (range + 2 + (a.r || 0)) ** 2) alsoNear = true
    if (!near.length && !playerNear && !alsoNear) return { clear, queued, isPlayer, blocker }

    let k = 0, s = v.s, travelled = 0
    while (travelled < range && k < v.route.length) {
      // closely spaced near the front, further apart beyond
      const step = travelled < 12 ? PROBE : PROBE * 2
      s += step
      travelled += step
      while (k < v.route.length && s > v.route[k].length) {
        s -= v.route[k].length
        k++
      }
      if (k >= v.route.length) break
      if (travelled < v.hl * 0.6) continue
      pointAt(v.route[k], s, p)
      // bikes ride where they are heading across the lane
      const lat = v.lat + (v.latTarget - v.lat) * Math.min(1, travelled / 8)
      const rx = p.x - p.hz * lat, rz = p.z + p.hx * lat // right of the heading is (-hz, hx)
      // the player first: always waited for
      if (playerNear) {
        const pdx = player.x - rx, pdz = player.z - rz
        if (pdx * pdx + pdz * pdz < ((player.r || 0.55) + v.hw) ** 2) {
          clear = travelled - v.hl
          isPlayer = true
          break
        }
      }
      if (alsoNear) {
        let met = false
        for (const a of alsos) {
          const bdx = a.x - rx, bdz = a.z - rz
          if (bdx * bdx + bdz * bdz < ((a.r || 0.7) + v.hw) ** 2) { met = true; break }
        }
        if (met) {
          clear = travelled - v.hl
          isPlayer = true
          break
        }
      }
      let hit = null
      for (const o of near) {
        const sh = o.sin, ch = o.cos
        // oncoming traffic keeps to its own lanes
        if (sh * p.hx + ch * p.hz < -0.6) continue
        const dx = rx - o.x, dz = rz - o.z
        const along = dx * sh + dz * ch
        if (Math.abs(along) >= o.hl + 0.3) continue
        const across = -dx * ch + dz * sh
        if (Math.abs(across) < o.hw + v.hw * 0.85) { hit = o; break }
      }
      if (hit) {
        clear = travelled - v.hl
        queued = hit.sin * vs + hit.cos * vc > 0.85
        blocker = hit
        break
      }
    }
    return { clear, queued, isPlayer, blocker }
  }

  /** Whether there is space for v at the start of edge e (after the junction it is about to cross). */
  room(v, e) {
    const list = this.onEdge.get(e)
    if (!list) return true
    for (const o of list) if (o !== v && o.speed < 3 && o.s - o.hl < v.hl * 2 + 1.5) return false
    return true
  }

  // ---- driving ---------------------------------------------------------------------

  drive(v, dt, player) {
    const e0 = v.route[0]
    if (!e0) { v.gone = true; return } // drove off the end of a dead end
    const bike = v.kind === 'bike'
    const siren = !!v.police?.siren
    if (v.police?.parked) {
      // pulled up with the officers out: stays put
      v.braking = v.speed > 0.05
      v.speed = Math.max(0, v.speed - BRAKE * dt)
      v.s += v.speed * dt
      while (v.route.length > 1 && v.s > v.route[0].length) { v.s -= v.route[0].length; v.route.shift(); this.extend(v) }
      v.s = Math.min(v.s, v.route[0].length)
      this.place(v, dt)
      return
    }
    let want = e0.limit * v.aggression
    // a police car on a call goes flat out down the straights (the turns still slow it)
    if (siren && e0.kind !== 'turn') want = Math.max(want, POLICE_CAR.siren)
    // the roads ahead: slow in time for a slower one (a turn), stop for a red
    let waitingRed = false
    const look = 25 + (v.speed * v.speed) / (2 * COMFORT)
    let start = -v.s // from the vehicle's centre to the start of edge k
    for (let k = 0; k < v.route.length && start < look; k++) {
      const e = v.route[k]
      if (k > 0) {
        const lim = siren && e.kind !== 'turn' ? Math.max(e.limit * v.aggression, POLICE_CAR.siren) : e.limit * (bike ? Math.min(v.aggression, 1.15) : v.aggression)
        want = Math.min(want, Math.sqrt(lim * lim + 2 * COMFORT * Math.max(0, start - v.hl * 0.5)))
      }
      const toEnd = start + e.length - v.hl - 0.4 // front bumper to the stop line at its end
      if (e.stop && !siren && toEnd > -0.3 && toEnd < look) {
        const state = signalState(e.stop.group, e.stop.offset, this.time)
        let stop = false
        if (state === 'red') stop = true
        else if (state === 'amber') stop = toEnd > (v.speed * v.speed) / (2 * AMBER)
        if (stop && v.reckless) {
          // a reckless motoboy decides once per light whether to run it
          if (!v.redPlan || v.redPlan.key !== e.key) v.redPlan = { key: e.key, run: this.rnd() < 0.6 }
          if (v.redPlan.run && toEnd < 12) stop = false
        }
        if (stop) {
          want = Math.min(want, Math.sqrt(2 * COMFORT * Math.max(0, toEnd)))
          if (toEnd < 8) waitingRed = true
          break
        }
      }
      // don't block the box: wait at the line unless there's room past the junction
      if (!siren && k + 2 < v.route.length && v.route[k + 1].kind === 'turn' && toEnd > -0.3 && toEnd < 15 && !this.room(v, v.route[k + 2])) {
        want = Math.min(want, Math.sqrt(2 * COMFORT * Math.max(0, toEnd)))
        if (toEnd < 8) waitingRed = true
        break
      }
      start += e.length
    }

    // whatever is in the way
    const range = Math.min(40, v.hl + 7 + (v.speed * v.speed) / (2 * HARD) + v.speed * 0.6 + 4)
    const hit = this.probe(v, player, range)
    // the player gets room: behind the chase camera, and space to back up
    const gap = hit.isPlayer ? (bike ? 2.5 : 5.5) : bike ? 0.8 : 1.6
    const forTraffic = Math.sqrt(2 * HARD * Math.max(0, hit.clear - gap))
    want = Math.min(want, forTraffic)

    // motoboys: weave, and split the lanes past anything slow in front
    if (bike) this.weave(v, dt, hit)

    // stuck nose to nose with something that isn't queueing or waiting at the lights: shove through
    // (a police car with its siren on doesn't wait in a queue for long either)
    if (want < 0.3 && v.speed < 0.3 && !hit.isPlayer && hit.blocker && (siren || (!hit.queued && !waitingRed))) v.blocked += dt
    else v.blocked = 0
    if (v.blocked > (siren ? DEADLOCK * 0.5 : DEADLOCK)) { v.pushing = PUSH; v.blocked = 0 }
    v.pushing = Math.max(0, v.pushing - dt)
    // waiting on the player: honk now and then
    if (hit.isPlayer && v.speed < 1) {
      v.waited += dt
      if (v.waited > HONK) { this.horns.push({ x: v.x, z: v.z, bike }); v.waited = -4 - this.rnd() * 3 }
    } else v.waited = v.waited < 0 ? Math.min(0, v.waited + dt) : 0

    const accel = bike ? 4.2 : 2.4
    v.braking = want < v.speed - 0.05
    v.speed = want > v.speed ? Math.min(want, v.speed + accel * dt) : Math.max(want, v.speed - BRAKE * dt)
    v.s += v.speed * dt
    while (v.route.length && v.s > v.route[0].length) {
      v.s -= v.route[0].length
      v.route.shift()
      this.extend(v)
    }
    if (!v.route.length) { v.gone = true; return }
    this.place(v, dt)
  }

  weave(v, dt, hit) {
    const e = v.route[0]
    const onStreet = e.kind !== 'turn'
    let target = onStreet ? 0.3 * Math.sin(this.time * 0.8 + v.phase) * (v.reckless ? 1 : 0.5) : 0
    const slow = hit.blocker && hit.clear < 22 && hit.blocker.speed < v.speed + 1.5
    if (onStreet && (slow || (hit.isPlayer && hit.clear < 15))) {
      // between this lane and the next one going the same way, or down the centre line
      const side = e.lane < e.lanes - 1 ? -1 : e.lane > 0 ? 1 : -1
      target = side * e.laneW * 0.55
    }
    v.latTarget = target
    const rate = (v.reckless ? 2.4 : 1.6) * dt
    const before = v.lat
    v.lat += Math.max(-rate, Math.min(rate, v.latTarget - v.lat))
    v.latVel = dt > 0 ? (v.lat - before) / dt : 0
  }

  /**
   * The road's height s metres along edge e, and its slope: sampled every few
   * metres the first time anyone drives it (the ground query is far too slow to
   * make for every vehicle every step), then interpolated.
   */
  heightOn(e, s) {
    let hs = e.heights
    if (!hs) {
      const n = Math.max(2, Math.ceil(e.length / 3) + 1)
      hs = e.heights = new Float32Array(n)
      const q = {}
      for (let i = 0; i < n; i++) {
        pointAt(e, (e.length * i) / (n - 1), q)
        hs[i] = this.ground(q.x, q.z)
      }
    }
    const step = e.length / (hs.length - 1) || 1
    const f = Math.max(0, Math.min(hs.length - 1.0001, s / step))
    const i = Math.floor(f)
    this.slope = (hs[i + 1] - hs[i]) / step
    return hs[i] + (hs[i + 1] - hs[i]) * (f - i)
  }

  /** World position, heading, pitch and lean from where v is along its route. */
  place(v, dt) {
    const p = pointAt(v.route[0], v.s, this.p)
    // right of the heading is (-hz, hx)
    v.x = p.x - p.hz * v.lat
    v.z = p.z + p.hx * v.lat
    v.y = this.heightOn(v.route[0], v.s)
    v.pitch = -Math.atan(this.slope) // nose up on an upslope (three.js rotation.x)
    let heading = Math.atan2(p.hx, p.hz)
    // drifting right turns the heading right (it falls)
    if (v.speed > 0.5) heading -= Math.atan2(v.latVel, v.speed)
    const before = v.heading
    v.heading = heading
    if (v.kind === 'bike' && dt > 0) {
      const rate = wrap(v.heading - before) / dt
      const lean = Math.max(-0.5, Math.min(0.5, Math.atan((-rate * v.speed) / 9.8)))
      v.lean += (lean - v.lean) * Math.min(1, 6 * dt)
    }
  }
}
