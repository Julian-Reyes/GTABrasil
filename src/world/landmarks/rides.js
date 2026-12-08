// The rides up Pão de Açúcar and Corcovado (tested in landmarks.test.js), played as short films: the courier
// boards at one end (Bike.jsx), the cabin or train runs to the other along legs with their own speed profile, and
// the camera cuts between shots of it (chasing, from the side, fly-bys, from high above, from in front looking back);
// Enter skips to the end. `vehicles` is the state Landmarks.jsx draws: each span's courier-lane cabin (the other
// lane's runs opposite) and where the train is; between rides it carries on by itself (`ambient()`).
import { cabinPose, trackAt, CABIN, TRAIN, TERRACE } from './landmarks.js'
import { TRAM } from './bonde.js'
import { CORCOVADO } from '../terrain.js'
import { terrainAt as heightAt } from '../terrainGrid.js'

const TRAIN_LENGTH = TRAIN.cars * TRAIN.car + (TRAIN.cars - 1) * TRAIN.gap

/** What Landmarks.jsx draws: u of the courier's lane cabin on each span (the other lane at 1 - u); the train's front `s` metres up the track. */
export const vehicles = {
  cabins: [{ u: 0, target: 1, wait: 4 }, { u: 1, target: 0, wait: 0 }],
  train: { s: TRAIN_LENGTH, target: TRAIN_LENGTH },
  tram: { s: TRAM.car, target: TRAM.car },
  riding: false,
}

/** Distance covered at time t through keyframes [time, distance, speed], by cubic Hermite pieces. */
function along(keys, t) {
  if (t <= keys[0][0]) return keys[0][1]
  for (let k = 1; k < keys.length; k++) {
    const [t0, d0, v0] = keys[k - 1], [t1, d1, v1] = keys[k]
    if (t > t1) continue
    const h = t1 - t0, u = (t - t0) / h
    const u2 = u * u, u3 = u2 * u
    return (2 * u3 - 3 * u2 + 1) * d0 + (u3 - 2 * u2 + u) * h * v0 + (-2 * u3 + 3 * u2) * d1 + (u3 - u2) * h * v1
  }
  return keys.at(-1)[1]
}

/** A leg: `T` seconds; `at(t, out)` the vehicle's centre and the way it's going; `shots` the camera's. */
function cableLeg(ride, k, up, T) {
  const span = ride.spans[k], len = span.len
  // eased out of the station and into the next: a steady glide between
  const keys = [[0, 0, 0], [2.5, 6, 5], [T - 2.5, len - 6, 5], [T, len, 0]]
  return {
    T, span: k,
    u: (t) => { const d = along(keys, t) / len; return up ? d : 1 - d },
    at(t, out) {
      cabinPose(span, ride.lane, this.u(t), out)
      out.fx = span.dir.x * (up ? 1 : -1); out.fz = span.dir.z * (up ? 1 : -1)
      return out
    },
  }
}

/** At Morro da Urca: off the cabin that came in (span `from` at `uFrom`), across the station and into the next (span `k` at `u`). */
function dwellLeg(ride, from, uFrom, k, u, T) {
  const a = cabinPose(ride.spans[from], ride.lane, uFrom), b = cabinPose(ride.spans[k], ride.lane, u)
  const floor = ride.stations[1].y
  const len = Math.hypot(b.x - a.x, b.z - a.z), wx = (b.x - a.x) / (len || 1), wz = (b.z - a.z) / (len || 1)
  return {
    T, span: k, other: from, uOther: uFrom, dwell: true, floor, u: () => u,
    /** metres walked by t: a pause in each doorway, a steady walk between */
    walked: (t) => len * Math.min(1, Math.max(0, (t - 0.4) / (T - 0.8))),
    at(t, out) {
      const d = this.walked(t) / (len || 1)
      out.x = a.x + (b.x - a.x) * d; out.z = a.z + (b.z - a.z) * d
      out.y = a.y + (b.y - a.y) * d
      out.fx = wx; out.fz = wz
      return out
    },
  }
}

/** A train's run up or down its track: `len` its length, `h` its height, `key` which of `vehicles` it is. */
function trainLeg(trem, up, T, len = TRAIN_LENGTH, h = TRAIN.h, key = 'train') {
  const TRAIN_LENGTH = len
  const D = trem.length - TRAIN_LENGTH
  // out of the station at a walk, then the climb sped up for the film, then slowing into the top
  // (a steady v in the middle, reached and lost evenly over 6 s at each end)
  const v = D / (T - 6)
  const keys = [[0, 0, 0], [6, 3 * v, v], [T - 6, D - 3 * v, v], [T, D, 0]]
  return {
    T, train: true, key, h,
    s: (t) => (up ? TRAIN_LENGTH + along(keys, t) : trem.length - along(keys, t)),
    at(t, out) {
      // the train's middle
      const s = this.s(t)
      trackAt(trem, s - TRAIN_LENGTH / 2, out)
      out.y += h / 2 + 0.5
      out.fx = out.dx * (up ? 1 : -1); out.fz = out.dz * (up ? 1 : -1)
      return out
    },
  }
}

/** The camera's shots: [until (fraction of the ride), kind, distance, height, side]. */
const SHOTS = {
  bondinho: [[0.14, 'start', 13, 3.5], [0.3, 'side', 30, -2, 1], [0.44, 'lead', 26, 5], [0.56, 'orbit', 34, 12], [0.7, 'side', 34, 4, -1], [0.86, 'high', 170, 70, 1], [1, 'chase', 16, 5]],
  // (no far shots on the upper slopes: the cloud round Corcovado would fill the screen)
  trem: [[0.15, 'side', 10, 2.5, 1], [0.32, 'chase', 24, 8], [0.5, 'flyby', 44, 16, 1], [0.7, 'lead', 30, 6], [0.86, 'chase', 20, 6], [1, 'side', 12, 3, -1]],
  // over the Arcos (looking up at them from the esplanade, then alongside on the deck), then up the hill
  bonde: [[0.16, 'side', 9, 1.5, 1], [0.34, 'side', 26, -14, -1], [0.5, 'flyby', 34, 6, 1], [0.66, 'chase', 16, 5], [0.84, 'high', 90, 40, 1], [1, 'lead', 14, 3]],
}

export class Ride {
  /** `ride`: a landmark ride (landmarks.js); `from`: 'base' or 'top'. */
  constructor(ride, from) {
    this.ride = ride
    this.up = from === 'base'
    this.from = ride.ends.find((e) => e.at === from)
    this.to = ride.ends.find((e) => e.at !== from)
    if (ride.id === 'bondinho') {
      this.legs = this.up
        ? [cableLeg(ride, 0, true, 13), dwellLeg(ride, 0, 1, 1, 0, 9), cableLeg(ride, 1, true, 13)]
        : [cableLeg(ride, 1, false, 13), dwellLeg(ride, 1, 0, 0, 1, 9), cableLeg(ride, 0, false, 13)]
    } else if (ride.id === 'bonde') this.legs = [trainLeg(ride, this.up, 36, TRAM.car, TRAM.h, 'tram')]
    else this.legs = [trainLeg(ride, this.up, 60)]
    this.T = this.legs.reduce((a, l) => a + l.T, 0)
    this.shots = SHOTS[ride.id]
    this.t = 0
    this.done = false
    this.p = {}
    this.q = {}
    this.fixed = null
    this.shot = -1
    /** Where the courier is, for the world round them (streaming, the minimap): the vehicle. */
    this.pose = { x: 0, y: 0, z: 0, heading: 0 }
    this.cam = { x: 0, y: 0, z: 0, lx: 0, ly: 0, lz: 0, fov: 50 }
    this.apply()
  }

  /** The leg at time t, and the time into it. */
  legAt(t) {
    let t0 = 0
    for (const leg of this.legs) {
      if (t <= t0 + leg.T || leg === this.legs.at(-1)) return [leg, Math.min(leg.T, t - t0)]
      t0 += leg.T
    }
  }

  step(dt) {
    if (this.done) return
    this.t = Math.min(this.T, this.t + dt)
    if (this.t >= this.T) this.done = true
    this.apply()
  }

  skip() {
    this.t = this.T
    this.done = true
    this.apply()
  }

  /** The vehicles' state for this moment, and the courier's pose. */
  apply() {
    const [leg, lt] = this.legAt(this.t)
    leg.at(lt, this.p)
    vehicles.riding = true
    this.pose.walking = !!leg.dwell
    if (leg.train) {
      vehicles[leg.key].s = vehicles[leg.key].target = leg.s(lt)
      this.pose.y = this.p.y - leg.h / 2 + (leg.key === 'tram' ? TRAM.floor - 0.5 : 0.6) // (p is the car's middle, h / 2 + 0.5 over the rail)
    } else if (leg.dwell) {
      // both cabins wait at Morro da Urca while the courier walks from one to the other
      vehicles.cabins[leg.span].u = vehicles.cabins[leg.span].target = leg.u()
      vehicles.cabins[leg.other].u = vehicles.cabins[leg.other].target = leg.uOther
      this.pose.y = leg.floor
      this.pose.gait = (leg.walked(lt) * Math.PI * 2) / 1.3
    } else {
      // the courier's cabin on this span; the other span's waits at the station between them
      const k = leg.span, other = 1 - k
      vehicles.cabins[k].u = vehicles.cabins[k].target = leg.u(lt)
      vehicles.cabins[other].u = vehicles.cabins[other].target = this.up ? (other === 0 ? 1 : 0) : (other === 0 ? 1 : 0)
      this.pose.y = this.p.y - CABIN.h / 2 + 0.05
    }
    this.pose.x = this.p.x
    this.pose.z = this.p.z
    // looking back the way they came, out of the window (walking, the way they're going)
    this.pose.heading = leg.dwell ? Math.atan2(this.p.fx, this.p.fz) : Math.atan2(-this.p.fx, -this.p.fz)
    this.pose.inCabin = !leg.train || leg.key === 'tram' // (the bonde is open: the courier stands in it)
  }

  /** The camera for this moment, into `this.cam`. */
  camera() {
    const f = this.t / this.T
    const k = Math.max(0, this.shots.findIndex((s) => f <= s[0]))
    let [, kind, d, h, side = 1] = this.shots[k]
    // leaving the foot station, film the cabin through its open front (behind it is the station's back wall)
    if (kind === 'start') {
      if (this.up) { kind = 'side'; d = 10; h = 0.8; side = this.ride.lane } else kind = 'chase'
    }
    const p = this.p, c = this.cam
    const fx = p.fx, fz = p.fz, lx = -fz * side, lz = fx * side
    if (k !== this.shot) {
      this.shot = k
      // a fly-by: from a point beside where the vehicle will be halfway through the shot
      if (kind === 'flyby') {
        const t0 = (k ? this.shots[k - 1][0] : 0) * this.T, t1 = this.shots[k][0] * this.T
        const [leg, lt] = this.legAt((t0 + t1) / 2)
        leg.at(lt, this.q)
        this.fixed = { x: this.q.x + lx * d, y: this.q.y + h, z: this.q.z + lz * d }
      }
    }
    let x, y, z, ax = p.x, ay = p.y, az = p.z
    if (kind === 'chase') { x = p.x - fx * d; z = p.z - fz * d; y = p.y + h; ax = p.x + fx * d * 0.5; az = p.z + fz * d * 0.5 }
    else if (kind === 'lead') { x = p.x + fx * d; z = p.z + fz * d; y = p.y + h }
    else if (kind === 'side') { x = p.x + lx * d; z = p.z + lz * d; y = p.y + h }
    else if (kind === 'flyby') { x = this.fixed.x; y = this.fixed.y; z = this.fixed.z }
    else if (kind === 'high') { x = p.x - fx * d * 0.5 + lx * d * 0.8; z = p.z - fz * d * 0.5 + lz * d * 0.8; y = p.y + h }
    else { // orbit
      const a = this.t * 0.25
      x = p.x + Math.cos(a) * d; z = p.z + Math.sin(a) * d; y = p.y + h
    }
    // never inside the hill
    y = Math.max(y, heightAt(x, z) + 2.5)
    c.x = x; c.y = y; c.z = z; c.lx = ax; c.ly = ay; c.lz = az
    c.fov = kind === 'high' ? 42 : 55
    return c
  }
}

/** Between rides: the cabins shuttle on their own, and come down (or up) to the station the courier is waiting at; the train waits at the nearer end. */
export function ambient(dt, lm, player) {
  if (vehicles.riding) return
  const b = lm.bondinho
  const near = (e) => Math.hypot(player.x - e.board.x, player.z - e.board.z) < 70 && Math.abs(player.y - e.board.y) < 15
  const atBase = near(b.ends[0]), atTop = near(b.ends[1])
  b.spans.forEach((span, k) => {
    const c = vehicles.cabins[k]
    let speed = 9
    if ((atBase && k === 0) || (atTop && k === 1)) {
      // summoned: on its way to the station, quicker than its usual run
      c.target = atBase ? 0 : 1
      speed = 30
    } else if (c.u === c.target) {
      c.wait -= dt
      if (c.wait <= 0) { c.target = 1 - c.target; c.wait = 6 }
    }
    const du = (speed * dt) / span.len
    c.u = c.u < c.target ? Math.min(c.target, c.u + du) : Math.max(c.target, c.u - du)
  })
  const t = lm.trem
  const dBase = Math.hypot(player.x - t.ends[0].board.x, player.z - t.ends[0].board.z)
  const dTop = Math.hypot(player.x - t.ends[1].board.x, player.z - t.ends[1].board.z)
  vehicles.train.s = dTop < dBase ? t.length : TRAIN_LENGTH
  const m = lm.bonde
  const mBase = Math.hypot(player.x - m.ends[0].board.x, player.z - m.ends[0].board.z)
  const mTop = Math.hypot(player.x - m.ends[1].board.x, player.z - m.ends[1].board.z)
  vehicles.tram.s = mTop < mBase ? m.length : TRAM.car
}

/** The ride end within reach of (x, y, z) on foot, or null: { ride, end }. */
export function boardingAt(lm, x, y, z, reach = 2.6) {
  for (const ride of lm.rides) {
    for (const end of ride.ends) {
      if (Math.hypot(x - end.board.x, z - end.board.z) < reach && Math.abs(y - end.board.y) < 2.5) return { ride, end }
    }
  }
  return null
}

export { TRAIN_LENGTH }

/** On the Christ's terrace, facing the statue: where the camera should look up to (its chest), and how much; else null. */
export function gazeAt(walker, out) {
  const dx = CORCOVADO.x - walker.x, dz = CORCOVADO.z - walker.z, d = Math.hypot(dx, dz)
  if (d > TERRACE.half * 1.6 || walker.y < TERRACE.top - 1.5) return null
  const facing = (Math.sin(walker.heading) * dx + Math.cos(walker.heading) * dz) / (d || 1)
  out.w = 0.7 * Math.max(0, Math.min(1, (facing - 0.2) / 0.6)) // (not all the way: the courier stays in the frame)
  if (out.w <= 0) return null
  out.x = CORCOVADO.x; out.z = CORCOVADO.z; out.y = TERRACE.top + 10.8 + 22 * 1.45
  return out
}
