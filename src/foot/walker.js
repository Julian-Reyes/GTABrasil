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
    this.speed = this.turnRate = this.vy = 0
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

    // feet on the ground, down kerbs and steps; off anything higher, a fall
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

    // the walking cycle: a full turn every stride, a step every half turn
    const stride = W.stride + (W.runStride - W.stride) * this.running
    const before = Math.floor(this.gait / Math.PI)
    if (this.grounded) this.gait += (Math.abs(this.speed) * dt * Math.PI * 2) / stride
    if (Math.floor(this.gait / Math.PI) !== before) this.steps++

    const s = this.sample
    s.dt = dt
    s.speed = this.speed
    s.grounded = this.grounded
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
    p.speed = this.speed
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
