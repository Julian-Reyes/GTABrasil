// The people walking about near the rider (tested in Node). Places that make
// walkers (`anchors`: a block's sidewalk, a stretch of the calçadão or of the
// water's edge, a square) come alive as the rider nears them and the walkers
// go when the rider has left them behind, so only a couple of hundred exist at
// once. Each walks its route (round a block, through a square: a closed
// polyline from peoplePlan.js) or up and down the shore (t along it, n inland,
// stepping wide of the kiosks), at its own pace, some jogging, some with a
// dog trotting at their side. When the rider comes at them they stop and step
// out of the way, then drift back to their line. They are scenery: nothing
// collides with them, so this runs per frame (People.jsx), not in the fixed step.
//
// `world` supplies the city: anchorsNear(x, z, r) → [{ key, x, z }],
// spawn(anchor, rnd, night) → walker specs, coastPoint(t, n, out),
// coastHeading(t), coastLane(walker, t) → n, ground(x, z).
import { mulberry32 } from '../world/terrain.js'
import { routeAt, POSE } from './peoplePlan.js'
import { CIVILIAN_HEALTH } from '../combat/weapons.js'

export const CROWD = {
  spawn: 160, // anchors come alive within this of the rider
  despawn: 215, // and walkers go beyond this
  max: 240,
  refresh: 0.35, // seconds between looks for anchors
  perRefresh: 6, // anchors brought to life per look, once the first crowd is out
  dodge: 1.9, // how far to the side of the rider's line a walker steps
}

/** Gunfire (src/combat/): how the people take it. */
export const PANIC = {
  flee: [8, 16], // seconds running away, at least .. at most
  speed: [3.6, 5.4], // m/s running
  calm: 1.2, // m/s walking on afterwards, still away from it
  stagger: 0.35, // seconds stopped dead by a hit that doesn't kill
  fall: 0.55, // seconds toppling over
  wander: 0.5, // radians either side of straight away
  dodgeTurn: 0.7, // seconds turned aside after running into a wall
}

const tmp = {}
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a))

export class Crowd {
  constructor(world, { seed = 1, slide = null } = {}) {
    this.world = world
    /** slide(x, y, z, dx, dz, out) → blocked: the free walkers' collision (collide.js slideRider in the game). */
    this.slide = slide
    this.moved = { x: 0, z: 0 }
    this.walkers = []
    this.active = new Map()
    this.rnd = mulberry32(seed)
    this.timer = 0
    this.night = false
    this.ids = 0
    /**
     * The police on foot (src/police/) are free walkers with `cop` set: they don't run from gunfire, and this
     * (set by the police) steers them each frame: copBrain(w, dt) sets their heading, speed and gait.
     */
    this.copBrain = null
  }

  /** Take a walker away (an officer back in the car). */
  remove(w) {
    const i = this.walkers.indexOf(w)
    if (i >= 0) this.walkers.splice(i, 1)
  }

  /** Bring walkers to life round the rider and let go of the far ones. */
  manage(rider) {
    const { spawn, despawn, max } = CROWD
    const far = (x, z) => (x - rider.x) ** 2 + (z - rider.z) ** 2 > despawn * despawn
    this.walkers = this.walkers.filter((w) => !far(w.x, w.z))
    for (const [key, a] of this.active) if (far(a.x, a.z)) this.active.delete(key)
    let budget = this.walkers.length ? CROWD.perRefresh : Infinity
    for (const a of this.world.anchorsNear(rider.x, rider.z, spawn)) {
      if (this.active.has(a.key)) continue
      if (budget-- <= 0) break
      this.active.set(a.key, a)
      for (const spec of this.world.spawn(a, this.rnd, this.night)) {
        if (this.walkers.length >= max) break
        this.walkers.push(this.make(spec, a.key))
      }
    }
  }

  make(spec, anchor) {
    const rnd = this.rnd
    const w = {
      id: this.ids++, anchor, ...spec, health: CIVILIAN_HEALTH,
      speed: spec.cruise, gait: rnd() * 6.28, heading: 0, x: 0, y: 0, z: 0, offX: 0, offZ: 0, i: 0, moving: true,
    }
    this.place(w, 0)
    w.heading = w.target
    if (spec.dog) {
      w.dog = { coat: spec.coat, size: spec.dogSize, side: rnd() < 0.5 ? -1 : 1, gait: rnd() * 6.28, x: w.x, y: w.y, z: w.z, heading: w.heading, moving: true }
      this.follow(w, 1)
    }
    return w
  }

  /** Advance a walker `ds` metres along its way and put it there. */
  place(w, ds) {
    const world = this.world
    if (w.mode === 'free') {
      // off their way (running from gunfire): straight on along the heading, round whatever is in it
      const dx = Math.sin(w.heading) * ds, dz = Math.cos(w.heading) * ds
      let mx = dx, mz = dz
      if (this.slide && ds > 0) {
        this.slide(w.x, w.y, w.z, dx, dz, this.moved)
        mx = this.moved.x; mz = this.moved.z
        // stuck against something: turn aside for a moment
        if (mx * dx + mz * dz < 0.5 * ds * ds) { w.blocked = PANIC.dodgeTurn; w.turnSide = w.turnSide || (this.rnd() < 0.5 ? -1 : 1) }
      }
      w.x += mx
      w.z += mz
      w.y = world.ground(w.x, w.z)
      return
    }
    if (w.mode === 'coast') {
      w.t += w.dir * ds
      if (w.t < w.t0) { w.t = w.t0; w.dir = 1 }
      if (w.t > w.t1) { w.t = w.t1; w.dir = -1 }
      world.coastPoint(w.t, world.coastLane(w, w.t), tmp)
      w.baseX = tmp.x
      w.baseZ = tmp.z
      w.y = world.ground(tmp.x, tmp.z)
      w.target = world.coastHeading(w.t) + (w.dir < 0 ? Math.PI : 0)
    } else {
      w.s += w.dir * ds
      routeAt(w.route, w.s, tmp, w.i)
      w.i = tmp.i
      w.baseX = tmp.x
      w.baseZ = tmp.z
      w.y = tmp.y
      w.target = tmp.heading + (w.dir < 0 ? Math.PI : 0)
    }
    w.x = w.baseX + w.offX
    w.z = w.baseZ + w.offZ
  }

  /** Someone off their way: a body, or someone running. `look`, `kind`, `stride` as a walker spec has them. */
  addFree(look, x, y, z, heading, extra = {}) {
    const w = {
      id: this.ids++, anchor: null, mode: 'free', look, kind: POSE.walk, cruise: PANIC.calm, stride: 1.45, health: CIVILIAN_HEALTH,
      speed: 0, gait: this.rnd() * 6.28, heading, target: heading, x, y, z, offX: 0, offZ: 0, i: 0, moving: false, ...extra,
    }
    this.walkers.push(w)
    return w
  }

  /** Off their route and running, away from (fromX, fromZ). */
  flee(w, fromX, fromZ) {
    if (w.dead != null || w.cop) return
    const rnd = this.rnd
    if (w.mode !== 'free') {
      w.mode = 'free'
      w.offX = w.offZ = 0
    }
    w.fleeing = PANIC.flee[0] + rnd() * (PANIC.flee[1] - PANIC.flee[0])
    w.runSpeed = PANIC.speed[0] + rnd() * (PANIC.speed[1] - PANIC.speed[0])
    w.fromX = fromX
    w.fromZ = fromZ
    w.wander = (rnd() * 2 - 1) * PANIC.wander
    w.kind = POSE.jog
    w.stride = 2.3
    if (w.dog) w.dog.side = w.dog.side || 1
  }

  /** A shot heard, or a body falling: everyone alive within `radius` of (x, z) runs from (fromX, fromZ). */
  alarm(x, z, radius, fromX = x, fromZ = z) {
    for (const w of this.walkers) {
      if (w.dead != null || w.cop) continue
      if ((w.x - x) ** 2 + (w.z - z) ** 2 < radius * radius) this.flee(w, fromX, fromZ)
    }
  }

  /**
   * A bullet: `amount` off their health. `info`: { dx, dz (the shot's direction), fromX, fromZ }. Returns true
   * if it killed them. They fall back if shot from in front, else forward; a wounded one flinches and runs.
   */
  hurt(w, amount, info = {}) {
    if (w.dead != null) return false
    w.health -= amount
    if (w.health > 0) {
      this.flee(w, info.fromX ?? w.x - (info.dx || 0), info.fromZ ?? w.z - (info.dz || 0))
      w.stagger = w.cop ? PANIC.stagger * 0.6 : PANIC.stagger // the police flinch, and carry on
      return false
    }
    if (w.mode !== 'free') { w.mode = 'free'; w.offX = w.offZ = 0 }
    const front = Math.sin(w.heading) * (info.dx || 0) + Math.cos(w.heading) * (info.dz || 0) < 0
    w.dead = 0
    w.deadKind = front ? POSE.lieBack : POSE.lieFront
    w.speed = 0
    w.moving = false
    w.fleeing = 0
    return true
  }

  /** The dog trots a little ahead at the walker's side, catching up when it lags. */
  follow(w, k) {
    const d = w.dog
    const fx = Math.sin(w.heading), fz = Math.cos(w.heading)
    const tx = w.x + fx * 0.9 + fz * d.side * 0.45, tz = w.z + fz * 0.9 - fx * d.side * 0.45
    d.x += (tx - d.x) * k
    d.z += (tz - d.z) * k
    d.y = w.y
    d.heading += wrap(w.heading - d.heading) * k
  }

  /** One frame: `rider` is { x, z, vx, vz }. */
  update(dt, rider) {
    this.timer -= dt
    if (this.timer <= 0) {
      this.timer = CROWD.refresh
      this.manage(rider)
    }
    const sp = Math.hypot(rider.vx, rider.vz)
    const fx = sp > 0 ? rider.vx / sp : 0, fz = sp > 0 ? rider.vz / sp : 0
    for (const w of this.walkers) {
      if (w.mode === 'free') {
        this.updateFree(w, dt)
        continue
      }
      // the rider coming at them: stop, and step to whichever side of its line they're on
      const dx = w.x - rider.x, dz = w.z - rider.z
      let wait = false
      if (sp > 1.5 && dx * dx + dz * dz < 144) {
        const along = dx * fx + dz * fz, lat = dx * fz - dz * fx
        if (along > -1.5 && along < 2 + sp * 1.2 && Math.abs(lat) < CROWD.dodge) {
          wait = true
          const side = lat >= 0 ? 1 : -1
          const push = Math.min(4 * dt, CROWD.dodge - Math.abs(lat))
          w.offX += fz * side * push
          w.offZ += -fx * side * push
          const m = Math.hypot(w.offX, w.offZ)
          if (m > 2.5) { w.offX *= 2.5 / m; w.offZ *= 2.5 / m }
        }
      }
      if (!wait && dx * dx + dz * dz > 16) {
        // back to their line
        const m = Math.hypot(w.offX, w.offZ)
        if (m > 0) {
          const k = Math.max(0, m - 0.7 * dt) / m
          w.offX *= k
          w.offZ *= k
        }
      }
      const want = wait ? 0 : w.cruise
      w.speed += Math.max(-3 * dt, Math.min(2 * dt, want - w.speed))
      this.place(w, w.speed * dt)
      w.heading += Math.max(-5 * dt, Math.min(5 * dt, wrap(w.target - w.heading)))
      w.moving = w.speed > 0.15
      w.gait += (w.speed * dt * Math.PI * 2) / w.stride
      if (w.dog) {
        this.follow(w, Math.min(1, dt * 4))
        w.dog.moving = w.moving
        w.dog.gait += (w.speed * dt * Math.PI * 2) / (0.55 * w.dog.size)
      }
    }
  }

  /** A walker off their way: dead (lying, after toppling), staggering, running from gunfire, or walking on after. */
  updateFree(w, dt) {
    if (w.dead != null) {
      w.dead += dt
      w.speed = 0
      w.moving = false
      if (w.dog) { w.dog.moving = false; this.follow(w, Math.min(1, dt * 2)) }
      return
    }
    if (w.stagger > 0) {
      w.stagger -= dt
      w.speed = Math.max(0, w.speed - 12 * dt)
    } else if (w.cop && this.copBrain) {
      this.copBrain(w, dt)
    } else {
      const running = w.fleeing > 0
      if (running) w.fleeing -= dt
      if (!running && w.kind === POSE.jog && w.speed < 2) { w.kind = POSE.walk; w.stride = 1.45 }
      // away from the danger, a little to one side; turned aside for a moment after running into a wall
      let target = w.fromX != null ? Math.atan2(w.x - w.fromX, w.z - w.fromZ) + (w.wander || 0) : w.heading
      if (w.blocked > 0) {
        w.blocked -= dt
        target = w.heading + w.turnSide * 1.6
      } else w.turnSide = 0
      w.heading += Math.max(-6 * dt, Math.min(6 * dt, wrap(target - w.heading)))
      const want = running ? w.runSpeed : w.cruise
      w.speed += Math.max(-4 * dt, Math.min(6 * dt, want - w.speed))
    }
    this.place(w, w.speed * dt)
    w.target = w.heading
    w.moving = w.speed > 0.15
    w.gait += (w.speed * dt * Math.PI * 2) / w.stride
    if (w.dog) {
      this.follow(w, Math.min(1, dt * 6))
      w.dog.moving = w.moving
      w.dog.gait += (w.speed * dt * Math.PI * 2) / (0.55 * w.dog.size)
    }
  }
}
