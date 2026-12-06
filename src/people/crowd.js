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
import { routeAt } from './peoplePlan.js'

export const CROWD = {
  spawn: 160, // anchors come alive within this of the rider
  despawn: 215, // and walkers go beyond this
  max: 240,
  refresh: 0.35, // seconds between looks for anchors
  perRefresh: 6, // anchors brought to life per look, once the first crowd is out
  dodge: 1.9, // how far to the side of the rider's line a walker steps
}

const tmp = {}
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a))

export class Crowd {
  constructor(world, { seed = 1 } = {}) {
    this.world = world
    this.walkers = []
    this.active = new Map()
    this.rnd = mulberry32(seed)
    this.timer = 0
    this.night = false
    this.ids = 0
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
      id: this.ids++, anchor, ...spec,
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
}
