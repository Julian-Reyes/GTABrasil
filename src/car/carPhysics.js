import { CAR_MODELS } from '../world/cars/carModels.js'

// A car you drive (tested in carPhysics.test.js): arcade handling in the fixed
// step, GTA rather than a simulator. Forward speed from an engine through a
// five-speed automatic (pull falling off toward the top speed), brakes, a
// reverse; steering whose lock narrows with speed, turning the car as a
// bicycle model until the tyres' grip runs out, past which the tail slides
// (`side`, the sideways speed, scrubbed off by grip); the handbrake locks the
// rear wheels, so the tail comes round and it drifts. Sand and grass grip less
// and drag more. It meets the world through `world`: move() (collide.js's
// carMove: the walls, the traffic, the sea and steep ground) and ground();
// a hit scrubs off the speed into the wall and dents the car (`health`), and
// at 0 the engine dies.

export const CAR = {
  accel: 5.2, // m/s² from a standstill, flat out
  top: 42, // m/s (about 150 km/h)
  reverseTop: 9,
  reverseAccel: 3.5,
  brake: 11,
  coast: 0.6, // m/s² rolling and engine braking, off the throttle
  drag: 0.0011, // × v²
  lock: 0.62, // the most the front wheels turn, at a crawl (rad)
  lockAtSpeed: 0.11, // … and at 40 m/s
  steerRate: 2.6, // rad/s the wheel turns
  grip: 10.5, // m/s² sideways before the tyres let go
  scrub: 7, // how fast a slide dies away (1/s)
  handbrake: { grip: 0.42, scrub: 1.2, brake: 5, yaw: 1.5 },
  rough: { grip: 0.6, drag: 3.5 }, // off the paving: sand, grass
  gears: [0, 11, 19, 27, 35], // m/s where each gear starts
  idleRpm: 850,
  redlineRpm: 6400,
  health: 1000,
  dent: 1.3, // health lost per (m/s over `dentFrom`)² into a wall (a 50 km/h crash about 13%, 90 km/h about half)
  dentFrom: 4,
  dead: 0, // the engine dies at this
  shot: 1.4, // health lost per point of a bullet's damage
  smoke: 0.4, // smoking below this share of its health
}

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a))
const moved = { x: 0, z: 0 }

export class Car {
  /** model: an index into CAR_MODELS; paint: a colour. */
  constructor(model = 0, paint = 0xffffff) {
    const m = CAR_MODELS[model]
    this.model = model
    this.paint = paint
    this.hl = m.length / 2
    this.hw = m.width / 2
    this.height = m.height
    this.wheelbase = Math.max(2.2, m.length * 0.6)
    this.x = this.y = this.z = 0
    this.heading = 0
    this.speed = 0 // along the heading (negative backing up)
    this.side = 0 // sideways, to the car's right
    this.steer = 0
    this.yawRate = 0
    this.health = CAR.health
    this.engine = { rpm: CAR.idleRpm, load: 0, gear: 1, spec: { idleRpm: CAR.idleRpm, redlineRpm: CAR.redlineRpm } }
    this.telemetry = { speed: 0, throttle: 0, brake: 0, grounded: true, airtime: 0, landing: 0, scrape: 0, reversing: false }
    this.impact = 0 // the hardest hit this step (m/s into the wall), for the sound and the camera
    this.slip = 0 // how much it's sliding (m/s sideways)
    this.pitch = this.roll = this.slope = 0 // the body's lean and the slope it's on, drawn only
    this.savePrevious()
  }

  get alive() {
    return this.health > CAR.dead
  }

  /** A bullet into it. */
  shot(amount) {
    this.health = Math.max(0, this.health - amount * CAR.shot)
  }

  place(x, y, z, heading) {
    this.x = x; this.y = y; this.z = z
    this.heading = heading
    this.speed = this.side = this.yawRate = this.steer = 0
    this.savePrevious()
  }

  savePrevious() {
    this.px = this.x; this.py = this.y; this.pz = this.z; this.ph = this.heading
  }

  /**
   * One fixed step. input: { throttle 0..1, brake 0..1, steer -1..1 (positive right), handbrake bool }.
   * world: { move(car, dx, dz) → { x, z, hit, nx, nz }, ground(x, z, y) → height, rough(x, z) → bool }.
   */
  step(dt, input, world) {
    this.savePrevious()
    const C = CAR
    const alive = this.alive
    const throttle = alive ? input.throttle : 0
    const hb = !!input.handbrake
    const rough = world.rough ? world.rough(this.x, this.z) : false
    const grip = C.grip * (hb ? C.handbrake.grip : 1) * (rough ? C.rough.grip : 1)

    // the wheel: less lock the faster it goes, eased round
    const v = this.speed
    const av = Math.abs(v)
    const lock = C.lock + (C.lockAtSpeed - C.lock) * Math.min(1, av / 40)
    const want = -input.steer * lock // three.js: a positive heading turns left, so right is negative
    this.steer += Math.max(-C.steerRate * dt, Math.min(C.steerRate * dt, want - this.steer))

    // forward: throttle, brake or reverse, drag
    let accel = 0
    if (input.brake > 0 && v > 0.5) accel = -C.brake * input.brake
    else if (input.brake > 0 && v <= 0.5) accel = alive && v > -C.reverseTop ? -C.reverseAccel * input.brake : 0 // backing up
    else if (throttle > 0 && v < -0.5) accel = C.brake * throttle // braking out of a reverse
    else if (throttle > 0) accel = C.accel * throttle * Math.max(0.08, 1 - v / C.top)
    if (hb) accel -= Math.sign(v) * C.handbrake.brake
    const resist = (C.coast * (throttle > 0 ? 0.3 : 1) + C.drag * v * v + (rough ? C.rough.drag : 0)) * Math.sign(v)
    let next = v + (accel - resist) * dt
    if (Math.sign(next) !== Math.sign(v) && v !== 0 && accel * v >= 0) next = 0 // drag stops it, doesn't reverse it
    if (Math.abs(next) < 0.02 && throttle === 0 && input.brake === 0) next = 0
    this.speed = next

    // turning: a bicycle model's yaw, up to what the grip allows; past it the tail slides out
    const kin = (this.speed / this.wheelbase) * Math.tan(this.steer)
    const maxYaw = grip / Math.max(2, Math.abs(this.speed))
    let yaw = Math.max(-maxYaw * 1.15, Math.min(maxYaw * 1.15, kin))
    if (hb && Math.abs(this.speed) > 4) yaw += Math.sign(this.steer) * Math.sign(this.speed) * C.handbrake.yaw * Math.min(1, Math.abs(this.speed) / 12)
    // what the yaw can't take becomes a slide (the centrifugal push), and grip scrubs the slide away
    const excess = (kin - yaw) * this.speed
    this.side += excess * 3.5 * dt * (hb ? 1.6 : 1)
    this.side *= Math.exp(-(hb ? C.handbrake.scrub : rough ? C.scrub * 0.5 : C.scrub) * dt)
    // a slide turns into the direction of travel bit by bit (the car straightens out of it)
    this.yawRate += (yaw - this.yawRate) * Math.min(1, 12 * dt)
    this.heading = wrap(this.heading + this.yawRate * dt)
    this.slip = Math.abs(this.side)

    // move: along the heading, plus the slide to the right (right of the heading is (-cos h, sin h))
    const fx = Math.sin(this.heading), fz = Math.cos(this.heading)
    const rx = -fz, rz = fx
    const dx = (fx * this.speed + rx * this.side) * dt, dz = (fz * this.speed + rz * this.side) * dt
    const hit = world.move(this, dx, dz, moved)
    this.x += moved.x
    this.z += moved.z
    this.impact = 0
    if (hit.hit) {
      // the speed into the wall is lost (a little bounce), the rest slides along it
      const vx = fx * this.speed + rx * this.side, vz = fz * this.speed + rz * this.side
      const into = -(vx * hit.nx + vz * hit.nz)
      if (into > 0) {
        const nvx = vx + hit.nx * into * 1.1, nvz = vz + hit.nz * into * 1.1
        this.speed = nvx * fx + nvz * fz
        this.side = nvx * rx + nvz * rz
        this.impact = into
        if (into > C.dentFrom) this.health = Math.max(0, this.health - C.dent * (into - C.dentFrom) ** 2)
      }
    }
    // the ground: settle onto it (falling off a drop, lifted up a kerb)
    const g = world.ground(this.x, this.z, this.y + 0.5)
    this.y = g > this.y ? g : Math.max(g, this.y - 9 * dt * 2)
    // tilted to the slope under its wheels (three.js rotation.x: nose up is negative)
    const L = this.hl * 0.8
    const gf = world.ground(this.x + Math.sin(this.heading) * L, this.z + Math.cos(this.heading) * L, this.y + 0.6)
    const gb = world.ground(this.x - Math.sin(this.heading) * L, this.z - Math.cos(this.heading) * L, this.y + 0.6)
    const slope = -Math.atan2(Math.max(-1.5, Math.min(1.5, gf - gb)), 2 * L)
    this.slope = (this.slope ?? slope) + (slope - (this.slope ?? slope)) * Math.min(1, 10 * dt)

    // the body: leaning out of a corner, nose down braking, squatting on the throttle
    const lat = this.yawRate * this.speed
    this.roll += (Math.max(-0.07, Math.min(0.07, lat * 0.006)) - this.roll) * Math.min(1, 6 * dt)
    this.pitch += (Math.max(-0.05, Math.min(0.05, -accel * 0.006)) - this.pitch) * Math.min(1, 6 * dt)

    // the engine: an automatic box picks the gear from the speed, revs within it
    const gears = C.gears
    let gear = 1
    for (let i = gears.length - 1; i >= 1; i--) if (Math.abs(this.speed) >= gears[i]) { gear = i + 1; break }
    if (this.speed < -0.3) gear = -1
    const lo = gear > 0 ? gears[gear - 1] : 0, hi = gear > 0 ? gears[gear] ?? C.top : C.reverseTop
    const inGear = Math.min(1, (Math.abs(this.speed) - lo) / Math.max(1, hi - lo))
    const targetRpm = alive ? C.idleRpm + (C.redlineRpm - C.idleRpm) * (0.18 + inGear * 0.72) * (av < 0.5 && throttle === 0 ? 0 : 1) + throttle * 400 : 0
    this.engine.rpm += (targetRpm - this.engine.rpm) * Math.min(1, 8 * dt)
    this.engine.load = throttle
    this.engine.gear = gear

    const t = this.telemetry
    t.speed = Math.abs(this.speed)
    t.throttle = throttle
    // the tyres squeal when they're sliding (or locked by the handbrake), as the bike's skid
    t.brake = this.slip > 2.5 || (hb && av > 4) ? 1 : input.brake > 0 && v > 5 ? input.brake : 0
    t.scrape = this.impact > 1 ? Math.min(1, this.impact / 8) : t.scrape * Math.exp(-6 * dt)
    if (this.impact > 4) t.landing = Math.max(t.landing, Math.min(10, this.impact)) // the bang, till the sound takes it
    t.reversing = false
    this.braking = (input.brake > 0 && v > 0.5) || (hb && av > 0.5)
    return hit
  }

  /** The hardest bang since last asked (for the sound's thump). */
  takeLanding() {
    const l = this.telemetry.landing
    this.telemetry.landing = 0
    return l
  }

  /** The drawn pose, interpolated between the last two steps (`alpha` 0..1). */
  render(alpha, out) {
    const k = alpha
    out.x = this.px + (this.x - this.px) * k
    out.y = this.py + (this.y - this.py) * k
    out.z = this.pz + (this.z - this.pz) * k
    out.heading = this.ph + wrap(this.heading - this.ph) * k
    return out
  }
}
