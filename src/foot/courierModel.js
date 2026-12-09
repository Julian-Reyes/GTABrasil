import * as THREE from 'three'
import {
  riderBody, helmet, Limbs, joint, BODY_PIVOT, THIGH, SHIN, UPPER_ARM, FOREARM,
  LEG, ARM, BOOT_SHAFT, FOOT, HAND, JACKET, JACKET_DARK, REFLECTIVE, JEANS, GLOVES, BOOTS, SOLE, BOX, BOX_TRIM,
} from '../bike/bikeModel.js'
import { backpack } from '../bike/sportBike.js'
import { blobGeometry, blobMaterial } from '../people/peopleMeshes.js'
import { WALK } from './walker.js'
import { makeGun } from '../combat/gunModels.js'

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

/**
 * How each gun is carried (src/combat/), in the figure's frame from the right shoulder. Aimed: the gun's `anchor`
 * point (the butt in the shoulder, or the pistol's grip out at arm's length) goes `aim` from the shoulder, turned
 * to the aim's pitch about the shoulder. Lowered: its grip at `low`, turned by `lowRot` (x down, y across the body).
 * `kick`: how far a shot throws it back (m) and up (rad).
 */
const CARRY = {
  pistol: { anchor: 'grip', aim: [0.15, -0.03, 0.5], low: [-0.215, 0.86, 0.06], lowRot: [1.3, 0.05], kick: [0.035, 0.32], twoHandsLow: false },
  smg: { anchor: 'butt', aim: [0.06, 0.03, 0.07], low: [-0.13, 1.0, 0.2], lowRot: [0.75, 0.4], kick: [0.03, 0.08], twoHandsLow: true },
  rifle: { anchor: 'butt', aim: [0.07, 0.04, 0.06], low: [-0.12, 1.02, 0.15], lowRot: [0.8, 0.5], kick: [0.04, 0.1], twoHandsLow: true },
}
const qa = new THREE.Quaternion(), qb = new THREE.Quaternion(), ea = new THREE.Euler(0, 0, 0, 'YXZ')
const pa = v(0, 0, 0), pb = v(0, 0, 0), pc = v(0, 0, 0), ONE = v(1, 1, 1)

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
    // the gun in hand (built when first drawn), placed in the figure's frame every frame
    this.guns = {}
    this.gun = null
    this.gunId = null
    this.holder = new THREE.Group()
    this.holder.matrixAutoUpdate = false
    this.figure.add(this.holder)
    this.gripAt = v(0, 0, 0); this.supportAt = v(0, 0, 0)
  }

  /** The gun in hand: 'pistol' | 'smg' | 'rifle', or null for none (holstered, unarmed, on the bike). */
  setGun(id) {
    if (id === this.gunId) return
    if (this.gun) this.gun.mesh.visible = false
    this.gunId = id
    this.gun = null
    if (!id) return
    if (!this.guns[id]) {
      this.guns[id] = makeGun(id)
      this.holder.add(this.guns[id].mesh)
    }
    this.gun = this.guns[id]
    this.gun.mesh.visible = true
  }

  /** A point on the gun (its frame, metres) in the world: the muzzle, the ejection port. */
  gunPoint(name, out) {
    if (!this.gun) return null
    this.object.updateWorldMatrix(true, true)
    return out.copy(this.gun.points[name]).applyMatrix4(this.holder.matrixWorld)
  }

  /** The gun's own right (out of the ejection port) and forward (down the barrel) in the world. */
  gunAxes(right, forward) {
    this.holder.matrixWorld.decompose(pa, qa, pb)
    right.set(-1, 0, 0).applyQuaternion(qa)
    forward.set(0, 0, 1).applyQuaternion(qa)
  }

  /**
   * Place the gun for this frame and work out where the hands go (`gripAt`, `supportAt`, figure frame). `g`:
   * { aim 0 lowered .. 1 aimed, pitch (rad, up positive), yaw (rad, toward the left positive), kick 0..1 }.
   */
  placeGun(g, shoulder) {
    const c = CARRY[this.gunId]
    const pts = this.gun.points
    const t = smooth(Math.max(0, Math.min(1, g.aim)))
    // aimed: about the shoulder, turned to the aim
    ea.set(-g.pitch - c.kick[1] * g.kick, g.yaw, 0, 'YXZ')
    qa.setFromEuler(ea)
    pa.set(c.aim[0], c.aim[1], c.aim[2] - c.kick[0] * g.kick).applyQuaternion(qa).add(shoulder)
    pa.sub(pc.copy(pts[c.anchor]).applyQuaternion(qa))
    // lowered: at the hip, or across the body at the ready
    ea.set(c.lowRot[0], c.lowRot[1], 0, 'YXZ')
    qb.setFromEuler(ea)
    pb.set(c.low[0], c.low[1], c.low[2]).sub(pc.copy(pts.grip).applyQuaternion(qb))
    qb.slerp(qa, t)
    pb.lerp(pa, t)
    this.holder.matrix.compose(pb, qb, ONE)
    this.holder.matrixWorldNeedsUpdate = true
    // the hands: wrists a little behind and under where the fingers close
    this.gripAt.set(0, -0.012, -0.06).add(pts.grip).applyQuaternion(qb).add(pb)
    this.supportAt.set(0, -0.03, -0.045).add(pts.support).applyQuaternion(qb).add(pb)
    return c.twoHandsLow ? 1 : t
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
    // which way the feet travel in the body's frame: ahead, back, or sideways while strafing with a gun up
    const move = pose.moveAngle ?? (pose.speed < 0 ? Math.PI : 0)
    const mx = Math.sin(move), mz = Math.cos(move)
    const dir = mz >= 0 ? 1 : -1
    const gun = this.gun && pose.gun && !pose.flail ? pose.gun : null

    // the body: bobbing (lowest as each foot comes down), leaning into the walk, more into a run
    const bob = -amp * (0.014 + 0.03 * run) * (0.5 + 0.5 * Math.cos(2 * gait))
    const tilt = UPRIGHT + (0.06 * amp + 0.2 * run) * dir
    this.torso.rotation.set(tilt, 0, 0)
    this.torso.position.set(0, HIPS + bob, 0).sub(this.tmp.copy(this.pivot).applyAxisAngle(X, tilt))
    this.torso.updateMatrix()
    this.helmet.rotation.x = 0.04 - tilt - (gun ? gun.pitch * 0.5 * Math.min(1, gun.aim) : 0) // the head held level, or looking along the aim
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
      const zz = z * amp * (1 - 0.25 * Math.abs(mx)) // shorter steps sideways
      this.ankle.set(side * (0.11 + 0.03 * Math.abs(mx)) + mx * zz, 0.1 + (lift + heelLift * 0.5) * amp, mz * zz)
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
    // a gun in hand: placed from the right shoulder, the hands on it
    let support = 0
    if (gun) {
      this.shoulder.set(-0.178, 1.395, -0.08).applyMatrix4(this.torso.matrix)
      support = this.placeGun(gun, this.shoulder)
      this.holder.visible = true
    } else this.holder.visible = false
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
      if (gun) {
        // the right hand on the grip; the left on the foregrip (or cupping the pistol's grip, once it's up)
        const k = side < 0 ? 1 : support
        this.wrist.lerp(side < 0 ? this.gripAt : this.supportAt, k)
        this.elbowBend.lerp(this.tmp.set(side * 0.55, -0.85, -0.15), k)
      }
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
