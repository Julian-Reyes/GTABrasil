import * as THREE from 'three'
import { rayDistance, solidTopAt } from '../world/collide.js'
import { BIKE_SCALE as S } from './tuning.js'

// The rider camera, ported from delivery-game (src/bike/chaseCamera.ts). In
// the two chase views it hangs on a spring arm behind the rider, swinging round
// with a little lag, and a ray from the rider to the camera shortens the arm
// before it can pass through a building or dip under a hill. In first person
// it sits at the rider's eyes, turning and pitching with the bike but kept
// level through corners. Held, look back swings it round in front of the rider
// (from any view), looking back past them at the road behind, and back again
// when let go. It drives the R3F default camera.

/** The three points of view: far behind, close behind, and through the rider's eyes. */
export const CAMERA_VIEWS = ['far', 'near', 'first']

const CHASE = {
  far: { distance: 7.5 * S, height: 3.0 * S, focusHeight: 1.3 * S, lookAhead: 4 * S },
  near: { distance: 4.2 * S, height: 2.0 * S, focusHeight: 1.35 * S, lookAhead: 3 * S },
}
/** On foot: the courier is life size, so the arm is longer than the bike's and aims higher, at the shoulders. */
const CHASE_FOOT = {
  far: { distance: 4.6, height: 2.55, focusHeight: 1.45, lookAhead: 3 },
  near: { distance: 3.0, height: 2.05, focusHeight: 1.5, lookAhead: 2.5 },
}
/** Driving a car (src/car/): further back and higher, so the road ahead shows over the roof. */
const CHASE_CAR = {
  far: { distance: 8.2, height: 3.1, focusHeight: 1.35, lookAhead: 6 },
  near: { distance: 5.8, height: 2.45, focusHeight: 1.3, lookAhead: 4.5 },
}
/** Inside a shop (src/interiors/): a short arm, kept under the rolled-up shutter's housing over the opening. */
const CHASE_INDOOR = {
  far: { distance: 2.5, height: 2.0, focusHeight: 1.4, lookAhead: 2 },
  near: { distance: 1.9, height: 1.85, focusHeight: 1.45, lookAhead: 1.8 },
}
/**
 * First person sits close to the bars, so it needs a nearer near plane. The
 * far plane stays where App.jsx put it, beyond the sky dome.
 */
/** How far down the road behind the look back is aimed. */
const LOOK_BACK_AIM = 14
const NEAR_PLANE = 0.25
const FIRST_PERSON_NEAR_PLANE = 0.08
/** A wider view from the saddle, so the mirrors and bars show at the bottom. */
const FIELD_OF_VIEW = 62
const FIRST_PERSON_FIELD_OF_VIEW = 75
/** Closest the camera will be pushed in when something is behind the rider. */
const MIN_DISTANCE = 1.6 * S
const WALL_MARGIN = 0.45
const GROUND_CLEARANCE = 0.6

const dampFactor = (rate, dt) => 1 - Math.exp(-rate * dt)

/**
 * On foot with the mouse (orbit()): the camera swings round the courier wherever the mouse looks, over the right
 * shoulder, and in close over it with a narrower lens while aiming. `side` is how far right of the head it sits.
 */
const ORBIT = {
  free: { distance: 3.3, height: 1.62, side: 0.45, fov: 62 },
  aim: { distance: 1.45, height: 1.58, side: 0.6, fov: 44 },
  indoor: { distance: 1.8 },
  minArm: 0.35,
}
/** The same round the rider with a gun out on the bike: further back (the bike's length), lower (seated). */
const ORBIT_BIKE = {
  free: { distance: 4.4, height: 1.42, side: 0.25, fov: 62 },
  aim: { distance: 2.3, height: 1.4, side: 0.55, fov: 50 },
  indoor: { distance: 1.8 },
  minArm: 0.6,
}
const eyeAt = new THREE.Vector3()

export class ChaseCamera {
  constructor(camera) {
    this.camera = camera
    this.heading = 0
    this.y = 0
    this.arm = CHASE.far.distance
    this.initialized = false
    this.view = 'far'
    this.back = false
    this.rigTarget = 0 // 0 the bike's arm, 1 the courier's
    this.rigT = 0
    this.indoorTarget = 0 // 1 inside a shop
    this.indoorT = 0
    this.carTarget = 0 // 1 driving a car
    this.carT = 0
    this.arm0 = { distance: 0, height: 0, focusHeight: 0, lookAhead: 0 }
    this.eyePosition = new THREE.Vector3()
    this.eyeRotation = new THREE.Quaternion()
    this.eyeScale = new THREE.Vector3()
    this.lookTarget = new THREE.Vector3()
    /** Something tall to look up at (the Christ, from its terrace): { x, y, z, w }, w 0–1 how much; eased. */
    this.gaze = null
    this.gazeT = 0
  }

  /**
   * On foot, steered with the mouse: `look` = { yaw (the camera's heading, as the rider's), pitch (up positive),
   * aim (0..1, eased: in over the shoulder), first (through the courier's eyes) }. The arm and the shoulder offset
   * are shortened by walls as the chase arm is. `eye` (the bike's rider): orbit the bike's rig, and in first
   * person look from that eye.
   */
  orbit(dt, pose, look, indoor = false, eye = null) {
    const camera = this.camera
    camera.up.set(0, 1, 0)
    const k = look.aim
    const R = eye ? ORBIT_BIKE : ORBIT
    const A = R.free, B = R.aim
    const mix = (a, b) => a + (b - a) * k
    let distance = mix(A.distance, B.distance)
    if (indoor) distance = Math.min(distance, R.indoor.distance)
    const fov = look.first ? FIRST_PERSON_FIELD_OF_VIEW - 20 * k : mix(A.fov, B.fov)
    if (Math.abs(camera.fov - fov) > 0.05 || camera.near !== NEAR_PLANE) {
      camera.fov = fov
      camera.near = look.first ? FIRST_PERSON_NEAR_PLANE : NEAR_PLANE
      camera.updateProjectionMatrix()
    }
    if (this.mode !== 'orbit') {
      this.mode = 'orbit'
      this.y = pose.y
      this.orbitArm = distance
    }
    this.y += (pose.y - this.y) * dampFactor(14, dt)
    const cp = Math.cos(look.pitch)
    const fx = Math.sin(look.yaw) * cp, fy = Math.sin(look.pitch), fz = Math.cos(look.yaw) * cp
    if (look.first && eye) {
      eye.updateWorldMatrix(true, false)
      eyeAt.setFromMatrixPosition(eye.matrixWorld)
      camera.position.copy(eyeAt)
      camera.lookAt(eyeAt.x + fx, eyeAt.y + fy, eyeAt.z + fz)
      return
    }
    if (look.first) {
      camera.position.set(pose.x + Math.sin(look.yaw) * 0.1, this.y + 1.62, pose.z + Math.cos(look.yaw) * 0.1)
      camera.lookAt(camera.position.x + fx, camera.position.y + fy, camera.position.z + fz)
      return
    }
    const rx = -Math.cos(look.yaw), rz = Math.sin(look.yaw)
    const hx = pose.x, hy = this.y + mix(A.height, B.height), hz = pose.z
    // out to the shoulder, short of a wall beside them
    const side = mix(A.side, B.side)
    const sideRoom = rayDistance(hx, hy, hz, rx, 0, rz, side + WALL_MARGIN) - WALL_MARGIN
    const s = Math.max(0, Math.min(side, sideRoom))
    const px = hx + rx * s, pz = hz + rz * s
    // and back along the look, pulled in at once by a wall, easing out again
    const clear = rayDistance(px, hy, pz, -fx, -fy, -fz, distance + WALL_MARGIN)
    const allowed = Math.max(R.minArm, Math.min(distance, clear - WALL_MARGIN))
    this.orbitArm = allowed < this.orbitArm ? allowed : this.orbitArm + (allowed - this.orbitArm) * dampFactor(4, dt)
    const arm = Math.min(this.orbitArm, distance)
    const cx = px - fx * arm, cz = pz - fz * arm
    let cy = hy - fy * arm
    const top = solidTopAt(cx, cz, cy)
    if (cy < top + 0.3) cy = top + 0.3
    camera.position.set(cx, cy, cz)
    camera.lookAt(cx + fx, cy + fy, cz + fz)
  }

  /** Put the camera's lens back to this view's settings (the title screen changes them). */
  applyLens() {
    const first = this.view === 'first' && !this.back
    this.camera.near = first ? FIRST_PERSON_NEAR_PLANE : NEAR_PLANE
    this.camera.fov = first ? FIRST_PERSON_FIELD_OF_VIEW : FIELD_OF_VIEW
    this.camera.updateProjectionMatrix()
  }

  setView(view) {
    if (view === this.view) return
    this.view = view
    this.applyLens()
    this.snap()
  }

  /** Follow the bike, the courier on foot, inside a shop or driving a car ('bike' | 'foot' | 'indoor' | 'car'); the arm swings over. */
  setRig(rig) {
    this.rigTarget = rig === 'bike' || rig === 'car' ? 0 : 1
    this.indoorTarget = rig === 'indoor' ? 1 : 0
    this.carTarget = rig === 'car' ? 1 : 0
  }

  /** Jump straight to the resting position, e.g. after a respawn. */
  snap() {
    this.initialized = false
  }

  /** Follow the rider. `eye` is the rider's eye anchor, used in first person. */
  update(dt, pose, eye, back = false) {
    const camera = this.camera
    camera.up.set(0, 1, 0)
    if (this.mode === 'orbit') {
      // back from the mouse's orbit: the chase lens and arm, from where the camera looks now
      this.mode = 'chase'
      this.applyLens()
      this.initialized = false
    }
    if (back !== this.back) {
      // turn round at once (no swing past the rider) and start the arm afresh
      this.back = back
      this.applyLens()
      this.initialized = false
    }
    if (this.view === 'first' && !back) {
      // From the rider's eyes, but with the head held level the way riders do:
      // follow where the bike points and its pitch, not its lean into the corner.
      eye.updateWorldMatrix(true, false)
      eye.matrixWorld.decompose(this.eyePosition, this.eyeRotation, this.eyeScale)
      this.lookTarget.set(0, 0, -1).applyQuaternion(this.eyeRotation).add(this.eyePosition)
      camera.position.copy(this.eyePosition)
      camera.lookAt(this.lookTarget)
      return
    }
    // looking back from first person uses the close chase arm, turned round
    const key = this.view === 'first' ? 'near' : this.view
    this.rigT = this.initialized ? this.rigT + (this.rigTarget - this.rigT) * dampFactor(4, dt) : this.rigTarget
    this.indoorT = this.initialized ? this.indoorT + (this.indoorTarget - this.indoorT) * dampFactor(5, dt) : this.indoorTarget
    this.carT = this.initialized ? this.carT + (this.carTarget - this.carT) * dampFactor(4, dt) : this.carTarget
    const arm0 = this.arm0, a = CHASE[key], b = CHASE_FOOT[key], c = CHASE_INDOOR[key], d = CHASE_CAR[key], t = this.rigT, u = this.indoorT, cw = this.carT
    for (const k in arm0) arm0[k] = ((a[k] + (b[k] - a[k]) * t) * (1 - u) + c[k] * u) * (1 - cw) + d[k] * cw
    const { distance, focusHeight } = arm0
    // looking back: a little higher, and aimed well down the road behind, so it shows over the rider's shoulder
    const height = back ? arm0.height * 1.3 : arm0.height
    const lookAhead = back ? LOOK_BACK_AIM : arm0.lookAhead
    if (!this.initialized) {
      this.heading = pose.heading
      this.y = pose.y
      this.arm = distance
      this.initialized = true
    }

    // Shortest way round to the rider's heading.
    const turn = Math.atan2(Math.sin(pose.heading - this.heading), Math.cos(pose.heading - this.heading))
    this.heading += turn * dampFactor(5, dt)
    this.y += (pose.y - this.y) * dampFactor(9, dt)

    const focusX = pose.x
    const focusY = this.y + focusHeight
    const focusZ = pose.z

    // Unit vector from the focus point back to where the camera wants to be
    // (in front of the rider when looking back).
    const flip = back ? -1 : 1
    const backX = -Math.sin(this.heading) * distance * flip
    const backY = height - focusHeight
    const backZ = -Math.cos(this.heading) * distance * flip
    const length = Math.hypot(backX, backY, backZ)
    const dirX = backX / length
    const dirY = backY / length
    const dirZ = backZ / length

    const clear = rayDistance(focusX, focusY, focusZ, dirX, dirY, dirZ, length)
    const allowed = Math.max(MIN_DISTANCE, clear - WALL_MARGIN)
    // Pull in at once so the wall never shows through; ease back out.
    this.arm = allowed < this.arm ? allowed : this.arm + (allowed - this.arm) * dampFactor(3, dt)
    const arm = Math.min(this.arm, length)

    let cameraY = focusY + dirY * arm
    const cameraX = focusX + dirX * arm
    const cameraZ = focusZ + dirZ * arm
    // Never let a hill crest or a roof come between the camera and the ground under it.
    const top = solidTopAt(cameraX, cameraZ, cameraY) // a footbridge's deck overhead doesn't count
    if (cameraY < top + GROUND_CLEARANCE) cameraY = Math.min(top + GROUND_CLEARANCE, cameraY + 3 + GROUND_CLEARANCE)

    camera.position.set(cameraX, cameraY, cameraZ)
    let lx = pose.x + Math.sin(pose.heading) * lookAhead * flip, ly = this.y + focusHeight - 0.1, lz = pose.z + Math.cos(pose.heading) * lookAhead * flip
    // tilted up toward something tall the courier is facing, the camera dropping a little to look up at it
    const w = this.gaze && !back ? this.gaze.w : 0
    this.gazeT += (w - this.gazeT) * dampFactor(2.5, dt)
    if (this.gazeT > 0.001) {
      const g = this.gaze ?? this.lastGaze, k = this.gazeT
      this.lastGaze = g
      camera.position.y -= k * Math.min(1.2, cameraY - top - GROUND_CLEARANCE)
      // aim along the line to it, at the same distance as the usual aim, so only the angle swings
      const dx = g.x - camera.position.x, dy = g.y - camera.position.y, dz = g.z - camera.position.z
      const dl = Math.hypot(dx, dy, dz) || 1, d0 = Math.hypot(lx - camera.position.x, ly - camera.position.y, lz - camera.position.z)
      lx += (camera.position.x + (dx / dl) * d0 - lx) * k
      ly += (camera.position.y + (dy / dl) * d0 - ly) * k
      lz += (camera.position.z + (dz / dl) * d0 - lz) * k
    }
    camera.lookAt(lx, ly, lz)
  }
}
