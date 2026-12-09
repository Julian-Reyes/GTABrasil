import { slideRider, surfaceAt, groundAt } from '../world/collide.js'

// The courier on foot (tested in Node): walking, running, turning on the spot
// and stepping backwards, sliding along walls with the bike's own collision
// (slideRider: buildings, kerb-high steps, the sea, slopes too steep), up and
// down kerbs and steps, falling off anything higher. Runs in Bike.jsx's fixed
// 60 Hz step like the Rider, with render() interpolating between steps.
// Heading 0 faces +z, forward is (sin heading, 0, cos heading), as the rider.

export const WALK = {
  walk: 1.55, // m/s
  run: 4.6,
  back: 0.9, // stepping backwards
  accel: 7, // m/s² speeding up
  decel: 11, // and slowing down
  turn: 3.0, // rad/s turning, walking or standing
  runTurn: 2.2, // and running
  turnResponse: 14, // how quickly turning eases in and out (1/s)
  stride: 1.3, // metres a full walking cycle covers (two steps)
  runStride: 2.5,
  stepDown: 0.45, // walks straight down a step or kerb this high; anything higher, a fall
  gravity: 18,
  // steered with the mouse (stepFree): turning to face where they're pushed, or to the aim
  freeTurn: 10, // rad/s turning toward where they're pushed
  freeRunTurn: 7,
  aimTurn: 16, // and toward the aim, gun up
  aimWalk: 1.7, // m/s walking with a gun up, any direction
  aimRun: 2.6, // with Shift
}

/** Below this the courier has fallen out of the world somehow (Bike.jsx puts them back on the bike). */
export const LOST_Y = -30

export class Walker {
  constructor() {
    this.x = this.y = this.z = 0
    this.heading = 0
    this.speed = 0 // m/s along the heading, negative stepping back
    this.turnRate = 0
    this.vy = 0
    this.grounded = true
    /** The walking cycle: radians, a full cycle two steps; and how many steps so far (for the footsteps). */
    this.gait = 0
    this.steps = 0
    /** 0 walking .. 1 running, for the model's stride and pose. */
    this.running = 0
    this.vx = this.vz = 0 // m/s over the ground (stepFree)
    /** Which way the feet are going, in the body's frame (0 ahead, π/2 to the left); null walking ahead or back. */
    this.moveAngle = null
    this.ground = { y: 0, nx: 0, ny: 1, nz: 0, roof: false }
    this.moved = { x: 0, z: 0 }
    this.pose = { x: 0, y: 0, z: 0, heading: 0, gait: 0, speed: 0, running: 0 }
    /** For the delivery simulation: on foot the cargo is in the courier's hands and takes no knocks. */
    this.sample = { dt: 0, speed: 0, accel: 0, yawRate: 0, lateral: 0, lean: 0, grounded: true, airtime: 0, landing: 0, scrape: 0, pothole: 0 }
    this.savePrevious()
  }

  /** Stand at a point, still (on whatever is there up to `y` + 0.5, if given: a platform, a terrace). */
  place(x, z, heading, y = null) {
    this.x = x
    this.z = z
    this.heading = heading
    this.y = surfaceAt(x, z, (y ?? groundAt(x, z)) + 0.5, this.ground)
    this.speed = this.turnRate = this.vy = this.vx = this.vz = 0
    this.grounded = true
    this.running = 0
    this.savePrevious()
  }

  /** One fixed step. `input`: { forward -1 (back)..1, turn -1 (left)..1 (right), run }. */
  step(dt, input) {
    const W = WALK
    this.savePrevious()
    const want = input.forward > 0 ? input.forward * (input.run ? W.run : W.walk) : input.forward * W.back
    const rate = Math.abs(want) > Math.abs(this.speed) && Math.sign(want || 1) === Math.sign(this.speed || want || 1) ? W.accel : W.decel
    this.speed += Math.max(-rate * dt, Math.min(rate * dt, want - this.speed))
    if (!this.grounded) this.speed *= 1 - 0.5 * dt
    this.running += ((this.speed > W.walk + 0.4 ? 1 : 0) - this.running) * Math.min(1, 6 * dt)

    const turnTo = input.turn * (W.turn + (W.runTurn - W.turn) * this.running)
    this.turnRate += (turnTo - this.turnRate) * Math.min(1, W.turnResponse * dt)
    this.heading -= this.turnRate * dt

    const dx = Math.sin(this.heading) * this.speed * dt, dz = Math.cos(this.heading) * this.speed * dt
    if (slideRider(this.x, this.y, this.z, dx, dz, this.moved)) {
      // walking into a wall: slow to what it lets through
      const wanted = Math.hypot(dx, dz)
      if (wanted > 1e-6) this.speed *= Math.max(0, Math.min(1, (this.moved.x * dx + this.moved.z * dz) / (wanted * wanted)))
    }
    this.x += this.moved.x
    this.z += this.moved.z
    this.vx = Math.sin(this.heading) * this.speed
    this.vz = Math.cos(this.heading) * this.speed
    this.moveAngle = null
    this.settle(dt)
    this.stepGait(dt, Math.abs(this.speed))

    const s = this.sample
    s.dt = dt
    s.speed = this.speed
    s.grounded = this.grounded
  }

  /**
   * One fixed step steered with the mouse. `input`: { wx, wz (where to go, in the world: length 0..1), run,
   * aim (gun up: face `face` and walk any way), face (heading) }. Not aiming, they turn to where they're pushed
   * and go that way; aiming, they face the aim and strafe.
   */
  stepFree(dt, input) {
    const W = WALK
    this.savePrevious()
    const mag = Math.min(1, Math.hypot(input.wx, input.wz))
    const turnTo = (target, rate) => {
      const d = Math.atan2(Math.sin(target - this.heading), Math.cos(target - this.heading))
      const step = Math.max(-rate * dt, Math.min(rate * dt, d))
      this.heading += step
      this.turnRate = -step / dt
      return d - step
    }
    let wantX = 0, wantZ = 0
    if (input.aim) {
      turnTo(input.face, W.aimTurn)
      if (mag > 0.05) {
        const sp = (input.run ? W.aimRun : W.aimWalk) * mag
        wantX = (input.wx / mag) * sp
        wantZ = (input.wz / mag) * sp
      }
    } else if (mag > 0.05) {
      const left = turnTo(Math.atan2(input.wx, input.wz), input.run ? W.freeRunTurn : W.freeTurn)
      // slow through a sharp turn, so they turn round rather than skid
      const sp = (input.run ? W.run : W.walk) * mag * Math.max(0.15, Math.cos(Math.min(Math.PI / 2, Math.abs(left))))
      wantX = Math.sin(this.heading) * sp
      wantZ = Math.cos(this.heading) * sp
    } else this.turnRate = 0
    // speed up and slow down, as stepping does
    const dvx = wantX - this.vx, dvz = wantZ - this.vz
    const dv = Math.hypot(dvx, dvz)
    const rate = Math.hypot(wantX, wantZ) > Math.hypot(this.vx, this.vz) ? W.accel : W.decel
    const k = dv > 1e-6 ? Math.min(1, (rate * dt) / dv) : 0
    this.vx += dvx * k
    this.vz += dvz * k
    if (!this.grounded) { this.vx *= 1 - 0.5 * dt; this.vz *= 1 - 0.5 * dt }

    const dx = this.vx * dt, dz = this.vz * dt
    if (slideRider(this.x, this.y, this.z, dx, dz, this.moved)) {
      // into a wall: keep only what slides along it
      if (dt > 0) { this.vx = this.moved.x / dt; this.vz = this.moved.z / dt }
    }
    this.x += this.moved.x
    this.z += this.moved.z
    const sh = Math.sin(this.heading), ch = Math.cos(this.heading)
    this.speed = this.vx * sh + this.vz * ch
    const lateral = this.vx * ch - this.vz * sh // toward the body's left (+x in its frame)
    const ground = Math.hypot(this.vx, this.vz)
    this.moveAngle = ground > 0.05 ? Math.atan2(lateral, this.speed) : 0
    this.running += ((ground > W.walk + 0.4 ? 1 : 0) - this.running) * Math.min(1, 6 * dt)
    this.settle(dt)
    this.stepGait(dt, ground)

    const s = this.sample
    s.dt = dt
    s.speed = ground
    s.grounded = this.grounded
  }

  /** Feet on the ground, down kerbs and steps; off anything higher, a fall. */
  settle(dt) {
    const W = WALK
    const hit = this.ground
    surfaceAt(this.x, this.z, this.y + 0.6, hit)
    const fallen = this.y + this.vy * dt - 0.5 * W.gravity * dt * dt
    if (hit.y >= (this.grounded ? this.y - W.stepDown : fallen)) {
      this.y = hit.y
      this.vy = 0
      this.grounded = true
    } else {
      this.grounded = false
      this.y = fallen
      this.vy -= W.gravity * dt
    }
  }

  /** The walking cycle: a full turn every stride, a step every half turn. */
  stepGait(dt, ground) {
    const W = WALK
    const stride = W.stride + (W.runStride - W.stride) * this.running
    const before = Math.floor(this.gait / Math.PI)
    if (this.grounded) this.gait += (ground * dt * Math.PI * 2) / stride
    if (Math.floor(this.gait / Math.PI) !== before) this.steps++
  }

  /** Where to draw, between the last two steps. */
  render(alpha) {
    const p = this.pose
    const mix = (a, b) => a + (b - a) * alpha
    p.x = mix(this.prevX, this.x)
    p.y = mix(this.prevY, this.y)
    p.z = mix(this.prevZ, this.z)
    p.heading = mix(this.prevHeading, this.heading)
    p.gait = mix(this.prevGait, this.gait)
    // steered with the mouse, the feet's direction says which way; the pace is over the ground
    p.speed = this.moveAngle === null ? this.speed : Math.hypot(this.vx, this.vz)
    p.moveAngle = this.moveAngle
    p.running = this.running
    return p
  }

  savePrevious() {
    this.prevX = this.x
    this.prevY = this.y
    this.prevZ = this.z
    this.prevHeading = this.heading
    this.prevGait = this.gait
  }
}
