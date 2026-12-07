import * as THREE from 'three'
import {
  riderBody, helmet, Limbs, joint, BODY_PIVOT, THIGH, SHIN, UPPER_ARM, FOREARM,
  LEG, ARM, BOOT_SHAFT, FOOT, HAND, JACKET, JACKET_DARK, REFLECTIVE, JEANS, GLOVES, BOOTS, SOLE, BOX, BOX_TRIM,
} from '../bike/bikeModel.js'
import { backpack } from '../bike/sportBike.js'
import { blobGeometry, blobMaterial } from '../people/peopleMeshes.js'
import { WALK } from './walker.js'

// The courier off the bike: the rider's own body, jacket and helmet
// (bikeModel.js), stood up, with the legs and arms rewritten every frame by
// the same two-bone IK and smooth sleeves, posed by a walking and running
// cycle: feet planted through the stance and swung through in an arc, the
// body bobbing over them and leaning into a run, the arms swinging against the
// legs (bent at the elbow when running). Built life size in metres and drawn
// at COURIER_SCALE, so the courier stands as tall as the people about; on the
// bike the rider is BIKE_SCALE like the bike.

export const COURIER_SCALE = 0.92
/** Where the base of the spine (BODY_PIVOT) stands, legs nearly straight. */
const HIPS = 0.935
/** The seated rider leans forward to the bars; this stands them up (about BODY_PIVOT, negative tips back). */
const UPRIGHT = -0.29

const v = (x, y, z) => new THREE.Vector3(x, y, z)
const X = v(1, 0, 0)
const smooth = (t) => t * t * (3 - 2 * t)

export class CourierModel {
  constructor() {
    this.object = new THREE.Group()
    this.figure = new THREE.Group()
    this.figure.scale.setScalar(COURIER_SCALE)
    this.object.add(this.figure)
    this.torso = new THREE.Group()
    this.torso.add(riderBody())
    this.pack = backpack(BOX, BOX_TRIM, REFLECTIVE)
    this.pack.visible = false
    this.torso.add(this.pack)
    this.helmet = helmet()
    this.helmet.position.set(0, 1.71, -0.01)
    this.torso.add(this.helmet)
    this.limbs = new Limbs(5200)
    this.figure.add(this.torso, this.limbs.mesh)
    /** For the first-person view, as the bike's: looking down its +z, a little down at the pavement. */
    this.eye = new THREE.Object3D()
    this.eye.rotation.set(-0.16, Math.PI, 0, 'YXZ')
    this.figure.add(this.eye)
    // a soft shadow underfoot, as the people have
    this.shadow = new THREE.InstancedMesh(blobGeometry(), blobMaterial(), 1)
    this.shadow.setMatrixAt(0, new THREE.Matrix4().compose(v(0, 0.03, 0), new THREE.Quaternion(), v(0.75, 1, 0.75)))
    this.shadow.renderOrder = 2
    this.object.add(this.shadow)

    this.hip = v(0, 0, 0); this.knee = v(0, 0, 0); this.ankle = v(0, 0, 0); this.heel = v(0, 0, 0); this.toe = v(0, 0, 0)
    this.heelLow = v(0, 0, 0); this.toeLow = v(0, 0, 0); this.cuff = v(0, 0, 0); this.shin = v(0, 0, 0)
    this.shoulder = v(0, 0, 0); this.elbow = v(0, 0, 0); this.wrist = v(0, 0, 0); this.hand = v(0, 0, 0); this.dir = v(0, 0, 0)
    this.band0 = v(0, 0, 0); this.band1 = v(0, 0, 0); this.reach = v(0, 0, 0)
    this.kneeBend = v(0, 0.15, 1)
    this.elbowBend = v(0, 0, 0)
    this.pivot = BODY_PIVOT.clone()
    this.tmp = v(0, 0, 0)
    this.flailT = 0
  }

  /**
   * Thrown off the bike (crash.js): `pose` = { x, y (the body's middle), z, heading, spin (rad tumbled forward:
   * π/2 face down), flat (0 thrown .. 1 lying) }. The standing figure turned about its middle, limbs flung out.
   */
  updateCrash(pose, dt, centre) {
    this.flailT += dt
    const flat = pose.flat
    this.update({ x: pose.x, y: pose.y, z: pose.z, heading: pose.heading, gait: 0, speed: 0, running: 0, flail: 1 - 0.75 * flat })
    this.figure.rotation.x = pose.spin
    this.figure.position.set(0, -centre, 0).applyAxisAngle(X, pose.spin)
    this.shadow.visible = false
  }

  /** The thermal backpack: worn on the sport bike, which has no box. */
  setPack(on) {
    this.pack.visible = on
  }

  /** In first person the camera is inside the helmet. */
  setFirstPerson(first) {
    this.helmet.visible = !first
  }

  /** Pose for this frame. `pose` is the Walker's: { x, y, z, heading, gait, speed, running }. */
  update(pose) {
    this.object.position.set(pose.x, pose.y, pose.z)
    this.object.rotation.y = pose.heading
    this.figure.rotation.x = 0
    this.figure.position.set(0, 0, 0)
    this.shadow.visible = true
    const flail = pose.flail || 0
    const gait = pose.gait
    const amp = Math.min(1, Math.abs(pose.speed) / 0.6) // standing still, feet together
    const run = pose.running
    const dir = pose.speed < 0 ? -1 : 1

    // the body: bobbing (lowest as each foot comes down), leaning into the walk, more into a run
    const bob = -amp * (0.014 + 0.03 * run) * (0.5 + 0.5 * Math.cos(2 * gait))
    const tilt = UPRIGHT + (0.06 * amp + 0.2 * run) * dir
    this.torso.rotation.set(tilt, 0, 0)
    this.torso.position.set(0, HIPS + bob, 0).sub(this.tmp.copy(this.pivot).applyAxisAngle(X, tilt))
    this.torso.updateMatrix()
    this.helmet.rotation.x = 0.04 - tilt // the head held level
    this.eye.position.set(0, 1.7 + bob, 0.15)

    const L = this.limbs
    const stance = 0.62 - 0.27 * run // the share of a cycle each foot is down
    const stride = (WALK.stride + (WALK.runStride - WALK.stride) * run) / COURIER_SCALE
    const reach = (stance * stride) / 2
    L.begin()
    for (const side of [1, -1]) {
      // the foot: planted and swept back under the body, then lifted and swung through
      const u = (((gait + (side > 0 ? 0 : Math.PI)) / (Math.PI * 2)) % 1 + 1) % 1
      let z, lift = 0, heelLift = 0
      if (u < stance) {
        const s = u / stance
        z = reach * (1 - 2 * s)
        heelLift = 0.07 * Math.max(0, (s - 0.6) / 0.4) // rolling off the toe
      } else {
        const s = (u - stance) / (1 - stance)
        z = -reach + 2 * reach * smooth(s)
        lift = (0.1 + 0.16 * run) * Math.sin(Math.PI * s)
      }
      this.hip.set(side * 0.1, 0.935, -0.215).applyMatrix4(this.torso.matrix)
      this.ankle.set(side * 0.11, 0.1 + (lift + heelLift * 0.5) * amp, z * amp * dir)
      // never further than the leg reaches
      this.reach.subVectors(this.ankle, this.hip)
      const far = THIGH + SHIN - 0.005
      if (this.reach.length() > far) this.ankle.copy(this.hip).addScaledVector(this.reach.normalize(), far)
      joint(this.hip, this.ankle, THIGH, SHIN, this.kneeBend.set(side * 0.05, 0.15, 1), this.knee)
      L.pathStart().pathBones(this.hip, this.knee, this.ankle, 0.09, 7)
      L.sleeve(LEG, JEANS, X, true)
      this.shin.subVectors(this.ankle, this.knee).normalize()
      L.pathStart().pathLine(this.cuff.copy(this.ankle).addScaledVector(this.shin, -0.1), this.ankle, 2, true)
      L.sleeve(BOOT_SHAFT, BOOTS, X)
      this.heel.set(this.ankle.x, this.ankle.y - 0.035 + heelLift * amp, this.ankle.z - 0.055)
      this.toe.set(this.ankle.x, Math.max(this.ankle.y - 0.05, this.ankle.y - 0.05 - heelLift * amp * 0.3), this.ankle.z + 0.17)
      L.pathStart().pathLine(this.heel, this.toe, 6, true)
      L.sleeve(FOOT, BOOTS, X, true, true)
      this.heelLow.set(this.heel.x, this.heel.y - 0.045, this.heel.z - 0.005)
      this.toeLow.set(this.toe.x, this.toe.y - 0.028, this.toe.z + 0.02)
      L.segment(this.heelLow, this.toeLow, 0.098, 0.026, 0.088, 0.022, SOLE)
    }
    for (const side of [1, -1]) {
      // the arms swing against the legs: forward as the other foot is
      this.shoulder.set(side * 0.178, 1.395, -0.08).applyMatrix4(this.torso.matrix)
      const swing = -Math.cos(gait + (side > 0 ? 0 : Math.PI)) * amp * (0.32 + 0.5 * run) * dir
      // hanging nearly straight walking, bent at the elbow running
      this.wrist.set(side * (0.075 - 0.035 * run), -0.555 + 0.22 * run, 0.02 + 0.13 * run).applyAxisAngle(X, -swing)
      // thrown off the bike: arms flung out and up
      if (flail > 0) this.wrist.lerp(this.tmp.set(side * 0.5, 0.05 + 0.2 * Math.sin(this.flailT * 9 + side), 0.22), flail)
      this.wrist.add(this.shoulder)
      this.elbowBend.set(side * 0.25, -0.1, -1)
      joint(this.shoulder, this.wrist, UPPER_ARM, FOREARM, this.elbowBend, this.elbow)
      L.pathStart().pathBones(this.shoulder, this.elbow, this.wrist, 0.06, 6)
      L.sleeve(ARM, JACKET, X, true)
      this.band0.lerpVectors(this.shoulder, this.elbow, 0.5)
      this.band1.lerpVectors(this.shoulder, this.elbow, 0.62)
      L.segment(this.band0, this.band1, 0.106, 0.108, 0.103, 0.104, REFLECTIVE)
      this.band0.lerpVectors(this.elbow, this.wrist, 0.86)
      L.segment(this.band0, this.wrist, 0.084, 0.08, 0.088, 0.084, JACKET_DARK)
      // the gloved hand, loosely closed
      this.dir.subVectors(this.wrist, this.elbow).normalize()
      this.hand.copy(this.wrist).addScaledVector(this.dir, 0.085)
      L.pathStart().pathLine(this.wrist, this.hand, 3, true)
      L.sleeve(HAND, GLOVES, X, false, true)
      L.ball(this.hand.addScaledVector(this.dir, -0.01).addScaledVector(this.tmp.set(0, 0, 1), 0.02), 0.038, GLOVES, 0.9, 1.1, 1)
    }
    L.end()
  }
}
