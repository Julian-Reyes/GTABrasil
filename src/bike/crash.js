import { slideRider, surfaceAt } from '../world/collide.js'

// Coming off the bike (tested in Node). The Rider measures how hard it hits
// things: the speed a wall, a kerb too tall to ride up or a car takes off it,
// summed over a fraction of a second (a hit mid-step stops the bike over two
// steps), and how fast it lands. Past CRASH.wall or CRASH.landing, Bike.jsx
// starts a Crash: the courier is thrown on over the bars and up, tumbles
// through the air, bounces off walls, slides and rolls along the ground to a
// stop, lies there a moment and gets up, on foot; the bike goes down on its
// side and slides on, spinning, until friction stops it, and lies there until
// the courier walks back and lifts it (getting on, F). Both move with the
// bike's own collision (slideRider), in the fixed step.

export const CRASH = {
  wall: 9, // m/s taken off the bike by what it hits, summed over `window` (≈ 32 km/h head on)
  window: 0.08, // s
  landing: 13, // m/s falling onto the ground (a drop of about 4 m at the bike's gravity)
  gravity: 18,
  throwKeep: 0.6, // of the bike's speed the body flies on with
  throwUp: 3.4, // m/s up
  spin: 7, // rad/s the body tumbles forward through the air
  rebound: 0.3, // of the speed into a wall bounced back
  bounce: 0.28, // of the speed into the ground
  bodyFriction: 8, // m/s² sliding and rolling along the ground
  bikeFriction: 5.5, // m/s² a bike on its side
  bikeKeep: 0.8, // of what is left of its speed after the hit the bike slides on with
  fallen: 1.42, // rad the bike lies over
  fall: 0.45, // s for it to go down
  centre: 0.78, // m the body's middle is above its feet standing (the courier's hips, at COURIER_SCALE)
  lying: 0.17, // and lying on the ground
  lie: 1.5, // s lying still before getting up
  getUp: 0.9, // s getting up
}

const smooth = (t) => t * t * (3 - 2 * t)

/**
 * One crash. `rider` is the Rider (its position, heading, speed and lean become the bike's slide); `impact` how
 * hard it was (m/s). Then step() it each fixed step until `done`, when the courier stands at (x, z) facing
 * `heading`, and the bike lies on its side where the rider left it.
 */
export class Crash {
  constructor(rider, impact, speed) {
    const sin = Math.sin(rider.heading), cos = Math.cos(rider.heading)
    this.impact = impact
    /** The courier: where their middle is, how fast it moves, and how far they have tumbled (rad, forward). */
    this.x = rider.x
    this.z = rider.z
    this.y = rider.y + 1.0
    const fly = Math.max(0, speed) * CRASH.throwKeep
    this.vx = sin * fly
    this.vz = cos * fly
    this.vy = CRASH.throwUp
    this.heading = rider.heading
    this.spin = 0
    this.spinRate = CRASH.spin * Math.min(1, 0.4 + speed / 20)
    this.grounded = false
    this.phase = 'thrown' // then 'lying', 'up', and done
    this.t = 0
    this.done = false
    /** 0 the body as thrown .. 1 flat on the ground, for the model. */
    this.flat = 0
    this.ground = { y: 0, nx: 0, ny: 1, nz: 0, roof: false }
    this.moved = { x: 0, z: 0 }
    // The bike: what's left of its speed carries it on, sliding on its side, spinning a little; it goes down to
    // the side it was leaning to (else its left, the side stand's).
    this.bike = rider
    const left = rider.speed * CRASH.bikeKeep
    this.bvx = sin * left
    this.bvz = cos * left
    this.side = rider.lean > 0.05 ? 1 : rider.lean < -0.05 ? -1 : -1
    this.yaw = this.side * (1.5 + Math.min(2.5, Math.abs(left) * 0.25))
    this.leanFrom = rider.lean
    this.tBike = 0
    rider.speed = 0
    rider.vy = 0
    this.prev = { x: this.x, y: this.y, z: this.z, spin: 0, flat: 0, heading: this.heading }
    /** The pose for the model and the camera, interpolated by render(). */
    this.pose = { x: 0, y: 0, z: 0, heading: 0, spin: 0, flat: 0, feet: 0 }
  }

  /** Move a point by (vx, vz) dt through the world's walls, bouncing; returns the new velocity. */
  slide(x, y, z, vx, vz, dt, rebound, out) {
    const dx = vx * dt, dz = vz * dt
    if (slideRider(x, y, z, dx, dz, this.moved)) {
      // what the wall took, bounced back a little
      const bx = dx - this.moved.x, bz = dz - this.moved.z
      out.vx = (this.moved.x - bx * rebound) / dt
      out.vz = (this.moved.z - bz * rebound) / dt
    } else {
      out.vx = vx
      out.vz = vz
    }
    out.x = x + this.moved.x
    out.z = z + this.moved.z
    return out
  }

  step(dt) {
    const C = CRASH
    const p = this.prev
    p.x = this.x; p.y = this.y; p.z = this.z; p.spin = this.spin; p.flat = this.flat; p.heading = this.heading
    this.t += dt
    const out = this._out || (this._out = { x: 0, z: 0, vx: 0, vz: 0 })

    if (this.phase === 'thrown') {
      // through the air, bouncing off walls; along the ground, sliding and rolling to a stop
      this.slide(this.x, this.y - C.lying, this.z, this.vx, this.vz, dt, C.rebound, out)
      this.x = out.x; this.z = out.z; this.vx = out.vx; this.vz = out.vz
      const floor = surfaceAt(this.x, this.z, this.y + 0.5, this.ground) + C.lying
      this.vy -= C.gravity * dt
      this.y += this.vy * dt
      if (this.y <= floor) {
        this.y = floor
        this.vy = this.vy < -3 ? -this.vy * C.bounce : 0
        this.grounded = this.vy === 0
      } else this.grounded = false
      const h = Math.hypot(this.vx, this.vz)
      if (this.y - floor < 0.05) {
        const slow = Math.max(0, h - C.bodyFriction * dt)
        if (h > 1e-6) { this.vx *= slow / h; this.vz *= slow / h }
        // rolling along the ground, settling face down
        this.spinRate = slow / 0.35
        this.flat = Math.min(1, this.flat + dt * 3)
      }
      // facing the way they slide, unless bounced back off a wall (then they slide back feet first, and the
      // camera doesn't swing round)
      if (h > 0.3) {
        const dir = Math.atan2(this.vx, this.vz)
        if (Math.cos(dir - this.heading) > -0.2) this.heading = dir
      }
      this.spin += this.spinRate * dt
      if (this.grounded && h < 0.25) {
        this.phase = 'lying'
        this.t = 0
        this.vx = this.vz = 0
      }
    } else if (this.phase === 'lying') {
      // the tumble eases out flat, face down
      this.spin += (Math.round(this.spin / (Math.PI * 2)) * Math.PI * 2 + Math.PI / 2 - this.spin) * Math.min(1, 8 * dt)
      this.flat = Math.min(1, this.flat + dt * 3)
      if (this.t > C.lie) { this.phase = 'up'; this.t = 0; this.spinFrom = this.spin }
    } else if (this.phase === 'up') {
      const k = smooth(Math.min(1, this.t / C.getUp))
      const upright = Math.round((this.spinFrom - Math.PI / 2) / (Math.PI * 2)) * Math.PI * 2
      this.spin = this.spinFrom + (upright - this.spinFrom) * k
      const floor = surfaceAt(this.x, this.z, this.y + 0.5, this.ground)
      this.y = floor + C.lying + (C.centre - C.lying) * k
      if (this.t >= C.getUp) this.done = true
    }

    // the bike: going down onto its side, sliding on, spinning, to a stop
    const b = this.bike
    b.savePrevious()
    this.tBike += dt
    const bh = Math.hypot(this.bvx, this.bvz)
    if (bh > 0.01) {
      this.slide(b.x, b.y, b.z, this.bvx, this.bvz, dt, C.rebound, out)
      b.x = out.x; b.z = out.z; this.bvx = out.vx; this.bvz = out.vz
      const slow = Math.max(0, Math.hypot(this.bvx, this.bvz) - C.bikeFriction * dt)
      const nh = Math.hypot(this.bvx, this.bvz)
      if (nh > 1e-6) { this.bvx *= slow / nh; this.bvz *= slow / nh }
    }
    this.yaw *= Math.max(0, 1 - 2.2 * dt)
    b.heading += this.yaw * dt * Math.min(1, bh / 2 + 0.2)
    b.y = surfaceAt(b.x, b.z, b.y + 0.5, b.ground)
    const k = smooth(Math.min(1, this.tBike / C.fall))
    b.lean = this.leanFrom + (this.side * C.fallen - this.leanFrom) * k
    b.pitch *= Math.max(0, 1 - 6 * dt)
    b.feetDown = 0
    b.wheel += (bh / 0.45) * dt * 0.3
    b.grounded = true
    b.speed = 0
    b.telemetry.speed = 0
    b.telemetry.scrape = Math.min(1, bh / 10)
  }

  /** How fast the bike is still sliding (m/s), for the scrape. */
  get bikeSpeed() {
    return Math.hypot(this.bvx, this.bvz)
  }

  /** Where to draw, between the last two steps. `pose.y` is the body's middle; `feet` where the feet would be. */
  render(alpha) {
    const p = this.prev, q = this.pose
    const mix = (a, b) => a + (b - a) * alpha
    q.x = mix(p.x, this.x)
    q.y = mix(p.y, this.y)
    q.z = mix(p.z, this.z)
    q.heading = p.heading + Math.atan2(Math.sin(this.heading - p.heading), Math.cos(this.heading - p.heading)) * alpha
    q.spin = mix(p.spin, this.spin)
    q.flat = mix(p.flat, this.flat)
    q.feet = this.ground.y
    return q
  }
}
