import * as THREE from 'three'
import { game } from '../game.js'
import { Arsenal } from './arsenal.js'
import { castShot, scatter, damage, alarm } from './ballistics.js'
import { fx } from './fx.js'
import { gunAudio } from './gunAudio.js'
import { mouse, take, MOUSE } from './mouse.js'
import { COURIER_SCALE } from '../foot/courierModel.js'

// The player's side of the gunplay, driven by Bike.jsx while the courier is
// on foot: the mouse looking round (the orbit camera's yaw and pitch), aiming
// (right button: in over the shoulder, the courier turned to the aim and
// strafing), firing (left button: Arsenal decides when a shot goes; each one
// is a ray from the camera through the crosshair, scattered in the gun's cone,
// to find what's aimed at, then from the muzzle to there, so a wall in front
// of the gun takes the bullet), recoil (the view kicked up and to the side,
// mostly recovering) and what every shot sets off: the flash, the tracer, the
// brass, the impact, the sound, the hurt and the fleeing.

const AIM = {
  pitchMin: -1.2, pitchMax: 1.05,
  ease: 12, // how quickly the camera goes in over the shoulder (1/s)
  gunEase: 16, // and the gun comes up
  recover: 9, // how quickly the kick wears off (1/s)
  climb: 0.45, // the share of each kick that stays (the muzzle climbing through a burst)
  shotAlarm: 50, // how far a shot is heard and scares people (m)
  landAlarm: 9, // and a bullet landing near them
  shoulder: 1.4 * COURIER_SCALE, // the gun's height over the feet, for aiming it (m)
}

const camDir = new THREE.Vector3(), shotDir = { x: 0, y: 0, z: 0 }
const muzzle = new THREE.Vector3(), eject = new THREE.Vector3(), right = new THREE.Vector3(), forward = new THREE.Vector3()
const target = new THREE.Vector3(), d2 = new THREE.Vector3(), hitPoint = new THREE.Vector3()
const camHit = {}, hit = {}, aimHit = {}

export class PlayerCombat {
  constructor() {
    this.arsenal = new Arsenal()
    this.look = { yaw: 0, pitch: 0, aim: 0, first: false }
    this.recoil = { pitch: 0, yaw: 0, kick: 0 }
    this.active = false // mouse look on: on foot with the mouse captured
    this.aiming = false
    this.trigger = false
    this.gunAim = 0 // the gun's pose: 0 lowered .. 1 up
    this.gunPose = { aim: 0, pitch: 0, yaw: 0, kick: 0 }
    this.aimPoint = new THREE.Vector3()
    this.aimKind = 'none'
    this.moveFrac = 0
    this.render = { yaw: 0, pitch: 0, aim: 0, first: false } // the look as the camera gets it, kick included
    game.arsenal = this.arsenal
    game.combat = this
    gunAudio.onCasing = null
    fx.onCasing = (x, y, z, speed) => gunAudio.casing(Math.hypot(x - game.pos.x, z - game.pos.z), speed)
  }

  /**
   * Start of a frame. `onFoot`: the courier walking (not tumbling, riding up a mountain or on the bike); `camera`
   * for where the mouse look starts when it comes on.
   */
  frame(dt, onFoot, camera) {
    const m = take()
    const a = this.arsenal
    const was = this.active
    this.active = onFoot && mouse.locked
    if (this.active && !was) {
      // the mouse takes over the view from wherever the camera looks now
      camera.getWorldDirection(camDir)
      this.look.yaw = Math.atan2(camDir.x, camDir.z)
      this.look.pitch = Math.max(AIM.pitchMin, Math.min(0.3, Math.asin(camDir.y)))
    }
    if (game.selectWeapon) {
      a.select(game.selectWeapon)
      game.selectWeapon = null
    }
    if (game.reloadRequest) {
      a.reload()
      game.reloadRequest = false
    }
    if (this.active) {
      const sens = MOUSE.sensitivity + (MOUSE.aimSensitivity - MOUSE.sensitivity) * this.look.aim
      this.look.yaw -= m.dx * sens
      this.look.pitch = Math.max(AIM.pitchMin, Math.min(AIM.pitchMax, this.look.pitch - m.dy * sens))
      if (m.wheel && !mouse.wheelOpen) a.cycle(m.wheel > 0 ? 1 : -1)
    }
    const armed = onFoot && !!a.weapon
    if (armed) gunAudio.g // the sounds start rendering as soon as there's a gun in hand
    this.aiming = armed && this.active && mouse.right && !mouse.wheelOpen
    this.trigger = armed && this.active && mouse.left && !mouse.wheelOpen
    this.look.aim += ((this.aiming ? 1 : 0) - this.look.aim) * (1 - Math.exp(-AIM.ease * dt))
    // the kick wears off
    const r = this.recoil, k = Math.exp(-AIM.recover * dt)
    r.pitch *= k
    r.yaw *= k
    r.kick *= Math.exp(-18 * dt)
    this.look.first = game.view === 'first'
    const out = this.render
    out.yaw = this.look.yaw + r.yaw
    out.pitch = Math.max(AIM.pitchMin, Math.min(AIM.pitchMax, this.look.pitch + r.pitch))
    out.aim = this.look.aim
    out.first = this.look.first
    game.aiming = this.aiming
    return armed
  }

  /** What the crosshair is on (once a frame, after the camera has moved): for the gun's aim and the HUD. */
  aimRay(camera, pose) {
    camera.getWorldDirection(camDir)
    const w = this.arsenal.weapon
    const cam = camera.position
    const skip = this.skipTo(cam, camDir, pose)
    castShot(cam.x + camDir.x * skip, cam.y + camDir.y * skip, cam.z + camDir.z * skip, camDir.x, camDir.y, camDir.z, w ? w.range : 150, aimHit)
    this.aimPoint.set(aimHit.x, aimHit.y, aimHit.z)
    this.aimKind = aimHit.kind
    game.crosshairOn = aimHit.kind === 'person' ? 'person' : 'none'
  }

  /** How far along the ray to start, so the camera's ray only meets things beyond the courier. */
  skipTo(cam, dir, pose) {
    return Math.max(0, (pose.x - cam.x) * dir.x + (pose.y + AIM.shoulder - cam.y) * dir.y + (pose.z - cam.z) * dir.z)
  }

  /**
   * The walker's input steered with the mouse: WASD relative to the camera, the gun up (aimed, or just fired from
   * the hip) turning the courier to the aim.
   */
  footInput(keys, run, out) {
    const f = keys.forward, s = keys.strafe
    const sy = Math.sin(this.look.yaw), cy = Math.cos(this.look.yaw)
    let wx = f * sy - s * cy, wz = f * cy + s * sy
    const l = Math.hypot(wx, wz)
    if (l > 1) { wx /= l; wz /= l }
    out.wx = wx
    out.wz = wz
    out.run = run
    out.aim = this.arsenal.up(this.aiming)
    out.face = this.faceHeading(out.face)
    return out
  }

  /** Which way the courier turns to shoot: at what the crosshair is on, unless it's right on top of them. */
  faceHeading(fallback) {
    const p = game.pos
    const dx = this.aimPoint.x - p.x, dz = this.aimPoint.z - p.z
    return dx * dx + dz * dz > 4 ? Math.atan2(dx, dz) : this.look.yaw ?? fallback
  }

  /** One fixed step of the gun: the shots that go, fired. `courier` (CourierModel) for the muzzle. */
  step(dt, camera, pose, courier, moveFrac) {
    const a = this.arsenal
    this.moveFrac = moveFrac
    const shots = a.step(dt, { trigger: this.trigger, aiming: this.aiming })
    for (let i = 0; i < shots; i++) this.fire(camera, pose, courier)
    for (const e of a.events) {
      if (e.type === 'dry') gunAudio.dry()
      else if (e.type !== 'shot' && e.type !== 'reloadEnd') gunAudio.mech(e.type, e.weapon)
    }
    a.events.length = 0
  }

  fire(camera, pose, courier) {
    const a = this.arsenal, w = a.weapon
    if (!courier.gunPoint('muzzle', muzzle)) return
    // through the crosshair, somewhere in the cone
    camera.getWorldDirection(camDir)
    scatter(camDir.x, camDir.y, camDir.z, a.spread(this.aiming, this.moveFrac), Math.random, shotDir)
    const cam = camera.position
    const skip = this.skipTo(cam, shotDir, pose)
    castShot(cam.x + shotDir.x * skip, cam.y + shotDir.y * skip, cam.z + shotDir.z * skip, shotDir.x, shotDir.y, shotDir.z, w.range, camHit)
    target.set(camHit.x, camHit.y, camHit.z)
    // then from the muzzle to there: something right in front of the gun takes it instead
    d2.subVectors(target, muzzle)
    const len = d2.length()
    d2.divideScalar(len || 1)
    castShot(muzzle.x, muzzle.y, muzzle.z, d2.x, d2.y, d2.z, len + 0.15, hit)
    const final = hit.kind !== 'none' ? hit : camHit
    hitPoint.set(final.x, final.y, final.z)

    courier.gunPoint('eject', eject)
    courier.gunAxes(right, forward)
    fx.muzzle(muzzle, d2, courier.gun.flash, eject, right)
    fx.tracer(muzzle, hitPoint)
    fx.impact(final, d2)
    gunAudio.shot(w.id)
    const p = game.pos
    if (final.kind !== 'none') gunAudio.impact(final.surface, Math.hypot(final.x - p.x, final.y - p.y, final.z - p.z))
    if (final.kind === 'person') {
      const info = { weapon: w.id, head: final.head, dx: d2.x, dz: d2.z, fromX: p.x, fromZ: p.z, killed: false }
      damage(final, w.damage * (final.head ? w.headshot : 1), info)
      game.hitMarker = { at: performance.now(), kill: info.killed, head: final.head }
    }
    alarm(p.x, p.z, AIM.shotAlarm, p.x, p.z)
    if (final.kind !== 'none') alarm(final.x, final.z, AIM.landAlarm, p.x, p.z)
    // the kick: some of it stays (the muzzle climbs), the rest wears off
    const kick = w.kick * (this.aiming ? 1 : 1.35)
    this.look.pitch = Math.min(AIM.pitchMax, this.look.pitch + kick * AIM.climb)
    this.recoil.pitch += kick * (1 - AIM.climb)
    const side = (Math.random() * 2 - 1) * w.kickYaw
    this.look.yaw += side * AIM.climb
    this.recoil.yaw += side * (1 - AIM.climb)
    this.recoil.kick = 1
    game.shake = Math.min(1, (game.shake || 0) + w.shake)
  }

  /** The gun's pose for the courier this frame: up when aimed or just fired, lowered while reloading. */
  pose(dt, pose) {
    const a = this.arsenal
    const up = a.up(this.aiming) && !a.reloading ? 1 : a.reloading ? 0.25 : 0
    this.gunAim += (up - this.gunAim) * (1 - Math.exp(-AIM.gunEase * dt))
    const g = this.gunPose
    g.aim = this.gunAim
    g.kick = this.recoil.kick
    // pitched to what the crosshair is on, from the shoulder, and turned to it from where the body faces
    const dx = this.aimPoint.x - pose.x, dz = this.aimPoint.z - pose.z
    const flat = Math.hypot(dx, dz)
    const pitch = flat > 1.2 ? Math.atan2(this.aimPoint.y - (pose.y + AIM.shoulder), flat) : this.render.pitch
    g.pitch = a.reloading ? -0.7 : Math.max(-1.1, Math.min(1.1, pitch))
    const yaw = flat > 1.2 ? Math.atan2(dx, dz) - pose.heading : 0
    g.yaw = Math.max(-0.5, Math.min(0.5, Math.atan2(Math.sin(yaw), Math.cos(yaw))))
    return g
  }
}
