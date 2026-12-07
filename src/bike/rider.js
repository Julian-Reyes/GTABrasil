import * as THREE from 'three'
import { BikeModel } from './bikeModel.js'
import { createEngine, stepEngine } from './engine.js'
import { RIDE, BIKE_SCALE, POTHOLE } from './tuning.js'
import { bikeById } from './bikes.js'
import { slideRider, surfaceAt, groundAt } from '../world/collide.js'
import { CRASH } from './crash.js'
import { potholeAt } from '../world/potholeWorld.js'

// The rider's handling, ported from delivery-game (src/bike/rider.ts): arcade
// throttle / brake / drag, steering that tightens when full lock is held,
// lean, terrain following, airtime off crests, sliding along walls, and
// paddling backwards with the feet when the brake is held at a standstill.
//
// It runs at a fixed 60 Hz step (see Bike.jsx); render() interpolates between
// the last two steps. Heading 0 faces +z (south); forward is
// (sin heading, 0, cos heading), the same as three.js rotation.y.


/**
 * Forward acceleration on the ground, m/s², going forwards at `speed`. The
 * engine pushes through its current gear (none while it shifts); the air
 * holds the bike back, and so does the engine when the throttle is closed.
 */
export function driveAccel(speed, throttle, brake, engine, ride = RIDE) {
  const push = engine.shifting > 0 ? 0 : (throttle * ride.drive) / engine.spec.ratios[engine.gear - 1]
  return push - brake * ride.brake - ride.aero * speed * speed - (1 - throttle) * ride.drag * speed
}

/** Below this the rider has fallen out of the world somehow; put them back. */
const LOST_Y = -30

export class Rider {
  constructor(spawn) {
    this.spawn = spawn
    this.object = new THREE.Group()
    /** Interpolated pose from the last render() call, for the camera and lighting. */
    this.pose = { x: 0, y: 0, z: 0, heading: 0, lean: 0 }
    /**
     * What the rider is doing, refreshed every step, for sound now and the
     * cargo model later: speed (m/s along the heading, negative backing up),
     * throttle, brake, grounded, airtime (s), landing (strongest downward speed
     * since takeLanding()), scrape (0..1 against a wall), reversing.
     */
    this.telemetry = {
      speed: 0, throttle: 0, brake: 0, grounded: true, airtime: 0, landing: 0, scrape: 0, reversing: false,
    }
    // Reused by the delivery simulation: no per-step object allocation.
    this.sample = { dt: 0, speed: 0, accel: 0, yawRate: 0, lateral: 0, lean: 0,
      grounded: true, airtime: 0, landing: 0, scrape: 0, pothole: 0, crash: 0 }
    /** The pothole each wheel (front, rear) is in, or -1; and the body's bounce after a jolt (height, pitch, and their rates). */
    this.wheelHole = [-1, -1]
    this.bumpY = this.bumpV = this.bumpPitch = this.bumpPitchV = 0
    this.skipSample = true
    /** How hard it has hit things lately (m/s of speed taken off it, fading over CRASH.window); and, set by a step
     * that hit or landed hard enough to throw the rider off, { impact, speed } until Bike.jsx takes it. */
    this.hit = 0
    this.crash = null
    /** Which bike (bikes.js), its handling numbers, and its revs, gear and load, for the engine sound. */
    this.bike = bikeById('cg')
    this.ride = this.bike.ride
    this.engine = createEngine(this.bike.engine)
    /** The ground under the rider after the last step: y, normal, roof. */
    this.ground = { y: 0, nx: 0, ny: 1, nz: 0, roof: false }

    this.body = new THREE.Group()
    this.models = {}
    this.model = this.modelFor('cg')
    this.body.add(this.model.object)
    this.body.rotation.order = 'YXZ'
    this.object.add(this.body)

    this.moved = { x: 0, z: 0 }
    this.stoppedFor = 0
    /** Seconds full lock has been held in one direction; signed by the direction. */
    this.lockHeld = 0
    /** The steering actually applied, easing toward the input. */
    this.steer = 0
    this.x = this.y = this.z = 0
    this.heading = this.lean = this.pitch = this.speed = this.vy = 0
    this.grounded = true
    this.bars = this.wheel = 0
    this.feetDown = 1
    this.paddle = 0
    this.savePrevious()
    this.respawn()
  }

  modelFor(id) {
    if (!this.models[id]) {
      const model = this.models[id] = new BikeModel(id)
      model.object.scale.setScalar(BIKE_SCALE)
    }
    return this.models[id]
  }

  /** Ride a different bike (bikes.js): its model, handling and engine. */
  setBike(id) {
    const bike = bikeById(id)
    if (bike === this.bike) return
    this.body.remove(this.model.object)
    this.bike = bike
    this.ride = bike.ride
    this.engine = createEngine(bike.engine)
    this.model = this.modelFor(bike.id)
    this.body.add(this.model.object)
  }

  get speedKmh() {
    return this.speed * 3.6
  }

  /** Where the rider's eyes are, for the first-person camera. */
  get eye() {
    return this.model.eye
  }

  setFirstPerson(firstPerson) {
    this.model.setFirstPerson(firstPerson)
  }

  get airborne() {
    return !this.grounded
  }

  respawn() {
    this.teleport(this.spawn.x, this.spawn.z, this.spawn.heading)
  }

  /** Put the rider on the ground at a point, stationary. */
  teleport(x, z, heading) {
    this.x = x
    this.z = z
    this.heading = heading
    this.y = surfaceAt(x, z, groundAt(x, z) + 0.5, this.ground)
    this.speed = 0
    this.vy = 0
    this.stoppedFor = 0
    this.lockHeld = 0
    this.steer = 0
    this.lean = 0
    this.pitch = 0
    this.grounded = true
    this.skipSample = true
    this.sample.accel = this.sample.yawRate = this.sample.lateral = this.sample.landing = this.sample.pothole = 0
    this.wheelHole[0] = this.wheelHole[1] = -1
    this.bumpY = this.bumpV = this.bumpPitch = this.bumpPitchV = 0
    this.hit = 0
    this.crash = null
    this.feetDown = 1
    this.savePrevious()
  }

  /** One fixed step. `input` is { throttle 0..1, brake 0..1, steer -1 (left)..1 (right) }. */
  step(dt, input) {
    const R = this.ride
    this.savePrevious()
    const prevSpeed = this.speed
    const prevHeading = this.heading

    const braking = input.brake > 0.5 && input.throttle < 0.1
    this.stoppedFor = Math.abs(this.speed) < R.stopped && braking ? this.stoppedFor + dt : 0
    const reversing = this.grounded && braking && (this.speed < -R.stopped || this.stoppedFor > R.reverseDelay)

    if (reversing) {
      this.speed = Math.max(-R.reverseSpeed, this.speed - R.reverseAccel * dt)
    } else if (this.speed < 0) {
      // Feet down: rolling backwards stops as soon as the brake is let go.
      this.speed = Math.min(0, this.speed + R.reverseAccel * 3 * dt)
    } else {
      const accel = this.grounded
        ? driveAccel(this.speed, input.throttle, input.brake, this.engine, R)
        : -R.aero * this.speed * this.speed
      this.speed += accel * dt
      this.speed = Math.min(R.maxSpeed, Math.max(0, this.speed))
    }

    // Steering fades in with speed so the bike cannot spin on the spot. Pushed
    // backwards, the turned front wheel swings the bike the other way, and only
    // slowly. Holding full lock one way builds up; easing off or switching
    // sides starts again.
    this.steer += (input.steer - this.steer) * Math.min(1, R.steerResponse * dt)
    const steer = this.steer
    const fullLock = Math.abs(input.steer) >= R.fullLock ? Math.sign(input.steer) : 0
    this.lockHeld = fullLock !== 0 && Math.sign(this.lockHeld) !== -fullLock ? this.lockHeld + fullLock * dt : 0
    const ramp = Math.min(1, Math.abs(this.lockHeld) / R.holdRamp)
    const held = ramp * ramp * (3 - 2 * ramp)
    const turnRate = R.turnRate + (R.heldTurnRate - R.turnRate) * held
    const fullSteer = R.fullSteerSpeed + (R.heldFullSteerSpeed - R.fullSteerSpeed) * held
    const maxLean = R.maxLean + (R.heldMaxLean - R.maxLean) * held
    const grip = this.speed >= 0
      ? Math.min(1, this.speed / fullSteer) * (1 - (1 - R.highSpeedSteer) * Math.min(1, this.speed / R.maxSpeed)) *
        (this.grounded ? 1 : R.airSteer)
      : -R.reverseSteer * (-this.speed / R.reverseSpeed)
    this.heading -= steer * turnRate * grip * dt

    const targetLean = steer * maxLean * Math.min(1, Math.max(0, this.speed) / 14)
    this.lean += (targetLean - this.lean) * Math.min(1, 8 * dt)

    const sin = Math.sin(this.heading)
    const cos = Math.cos(this.heading)
    const dx = sin * this.speed * dt
    const dz = cos * this.speed * dt

    let scrape = 0
    this.hit *= Math.exp(-dt / CRASH.window)
    if (slideRider(this.x, this.y, this.z, dx, dz, this.moved)) {
      // Keep only the speed that still points where the wall let us go, and
      // bleed some off for the scrape.
      const wanted = Math.hypot(dx, dz)
      const along = wanted > 1e-6 ? (this.moved.x * dx + this.moved.z * dz) / (wanted * wanted) : 0
      const kept = Math.max(0, Math.min(1, along))
      scrape = Math.min(1, (Math.abs(this.speed) / 12) * (1 - kept * 0.5))
      this.hit += Math.abs(this.speed) * (1 - kept) // what the wall took, head on
      this.speed *= kept * Math.pow(R.scrapeKeep, dt)
    }
    this.x += this.moved.x
    this.z += this.moved.z

    // Vertical: follow the ground while it is there, fly when it falls away.
    const ballisticY = this.y + this.vy * dt - 0.5 * R.gravity * dt * dt
    const hit = this.ground
    surfaceAt(this.x, this.z, this.y + 1.5, hit)
    let targetPitch

    const wasGrounded = this.grounded
    const fallSpeed = -this.vy
    let landing = 0
    if (hit.y >= ballisticY - R.stick) {
      if (!wasGrounded) {
        landing = Math.max(0, fallSpeed)
        this.telemetry.landing = Math.max(this.telemetry.landing, landing)
      }
      this.grounded = true
      this.y = hit.y
      // Rate of climb of a point sliding over this surface at our speed. Using
      // the surface normal rather than the change in height means kerbs and
      // roof edges do not launch us.
      const slope = -(hit.nx * sin + hit.nz * cos) / Math.max(0.2, hit.ny)
      this.vy = slope * this.speed
      targetPitch = Math.atan(slope)
    } else {
      this.grounded = false
      this.y = ballisticY
      this.vy -= R.gravity * dt
      // Nose follows the arc.
      targetPitch = Math.atan2(this.vy, Math.max(4, this.speed)) * 0.6
    }
    this.pitch += (targetPitch - this.pitch) * Math.min(1, 10 * dt)
    if (this.y < LOST_Y) this.respawn()
    // hit or landed hard enough to come off (Bike.jsx starts the Crash)
    let crashed = 0
    if (!this.crash && !this.skipSample && (this.hit > CRASH.wall || landing > CRASH.landing)) {
      crashed = Math.min(1, 0.55 + Math.max(this.hit, landing) / 40)
      this.crash = { impact: Math.max(this.hit, landing), speed: Math.max(prevSpeed, Math.abs(this.speed)), landing: landing > CRASH.landing }
    }

    // Potholes: each wheel drops into one once, jolting the bike (it loses a
    // little speed, the body bounces and pitches), the cargo and the ears.
    let jolt = 0
    const P = POTHOLE
    for (let w = 0; w < 2; w++) {
      const side = w === 0 ? 1 : -1, reach = 0.65 * BIKE_SCALE * side
      const hole = this.grounded ? potholeAt(this.x + sin * reach, this.z + cos * reach, this.y) : -1
      if (hole === this.wheelHole[w]) continue
      this.wheelHole[w] = hole
      if (hole < 0) continue
      const j = Math.min(P.max, Math.max(0, (Math.abs(this.speed) - P.speed) / P.scale))
      if (j <= 0) continue
      jolt = Math.max(jolt, j)
      this.speed *= 1 - P.drag * j
      this.bumpV -= P.drop * j
      this.bumpPitchV -= side * P.kick * j // the front wheel dips the nose, the rear lifts it
      this.telemetry.landing = Math.max(this.telemetry.landing, 3 + 5 * j) // the thump
    }
    this.bumpV += (-P.k * this.bumpY - P.c * this.bumpV) * dt
    this.bumpY += this.bumpV * dt
    this.bumpPitchV += (-P.k * this.bumpPitch - P.c * this.bumpPitchV) * dt
    this.bumpPitch += this.bumpPitchV * dt

    const t = this.telemetry
    t.speed = this.speed
    t.throttle = input.throttle
    t.brake = input.brake
    t.grounded = this.grounded
    t.airtime = this.grounded ? 0 : t.airtime + dt
    t.scrape = scrape
    t.reversing = this.speed < -R.stopped
    const sample = this.sample
    const yaw = Math.atan2(Math.sin(this.heading - prevHeading), Math.cos(this.heading - prevHeading)) / dt
    sample.dt = dt
    sample.speed = this.speed
    sample.accel = this.skipSample ? 0 : (this.speed - prevSpeed) / dt
    sample.yawRate = this.skipSample ? 0 : yaw
    sample.lateral = Math.abs(this.speed * sample.yawRate)
    sample.lean = this.lean
    sample.grounded = this.grounded
    sample.airtime = t.airtime
    sample.landing = this.skipSample ? 0 : landing
    sample.scrape = scrape
    sample.pothole = this.skipSample ? 0 : jolt
    sample.crash = crashed // the box hitting the ground with the bike (0..1)
    this.skipSample = false
    stepEngine(this.engine, { speed: this.speed, throttle: input.throttle, grounded: this.grounded }, dt)

    // What the model shows: bars turned by the steering, wheels rolling, feet
    // down when nearly stopped, paddling when backing up.
    const lock = R.barLockFast + (R.barLockSlow - R.barLockFast) * Math.max(0, 1 - Math.abs(this.speed) / 10)
    this.bars += (steer * lock - this.bars) * Math.min(1, 10 * dt)
    if (this.grounded) this.wheel += (this.speed / (R.wheelRadius * BIKE_SCALE)) * dt
    const down = this.grounded && Math.abs(this.speed) < R.feetDownSpeed ? 1 : 0
    this.feetDown += (down - this.feetDown) * Math.min(1, 6 * dt)
    if (this.speed < -R.stopped) this.paddle += -this.speed * 5 * dt
  }

  /** The strongest landing since the last call, then forget it. */
  takeLanding() {
    const landing = this.telemetry.landing
    this.telemetry.landing = 0
    return landing
  }

  /** Position the visuals between the last two simulation steps. */
  render(alpha) {
    const { pose } = this
    const mix = (a, b) => a + (b - a) * alpha
    pose.x = mix(this.prevX, this.x)
    pose.y = mix(this.prevY, this.y)
    pose.z = mix(this.prevZ, this.z)
    pose.heading = mix(this.prevHeading, this.heading)
    pose.lean = mix(this.prevLean, this.lean)

    this.object.position.set(pose.x, pose.y + mix(this.prevBumpY, this.bumpY), pose.z)
    this.object.rotation.y = pose.heading
    // Positive rotation about x dips the nose, so pitch-up is negative.
    this.body.rotation.x = -mix(this.prevPitch + this.prevBumpPitch, this.pitch + this.bumpPitch)
    this.body.rotation.z = pose.lean
    this.model.update(
      mix(this.prevBars, this.bars),
      mix(this.prevWheel, this.wheel),
      mix(this.prevFeetDown, this.feetDown),
      this.speed < -this.ride.stopped ? this.paddle : null,
    )
  }

  /**
   * Draw the bike left standing while the courier is off it: `t` 0..1 how far it has settled onto its side
   * stand, leaning `lean` to its left with the bars turned to `steer` (the parked bikes' numbers).
   */
  renderParked(t, lean, steer) {
    const { pose } = this
    pose.x = this.x
    pose.y = this.y
    pose.z = this.z
    pose.heading = this.heading
    pose.lean = -lean * t
    this.object.position.set(this.x, this.y, this.z)
    this.object.rotation.y = this.heading
    this.body.rotation.x = -this.pitch
    this.body.rotation.z = pose.lean
    this.model.update(steer * t, this.wheel, 0, null)
  }

  savePrevious() {
    this.prevX = this.x
    this.prevY = this.y
    this.prevZ = this.z
    this.prevHeading = this.heading
    this.prevLean = this.lean
    this.prevPitch = this.pitch
    this.prevBumpY = this.bumpY
    this.prevBumpPitch = this.bumpPitch
    this.prevBars = this.bars
    this.prevWheel = this.wheel
    this.prevFeetDown = this.feetDown
  }
}
