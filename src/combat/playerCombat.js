import * as THREE from 'three'
import { game } from '../game.js'
import { Arsenal, usable } from './arsenal.js'
import { castShot, scatter, damage, alarm } from './ballistics.js'
import { fx } from './fx.js'
import { gunAudio } from './gunAudio.js'
import { mouse, take, MOUSE } from './mouse.js'
import { COURIER_SCALE } from '../foot/courierModel.js'
import { BIKE_SCALE } from '../bike/tuning.js'
import { police } from '../police/police.js'

// The player's side of the gunplay, driven by Bike.jsx, on foot or from the
// bike (one-handed guns only: the pistol and the SMG): the mouse looking round (the orbit camera's yaw and pitch), aiming
// (right button: in over the shoulder, the courier turned to the aim and
// strafing), firing (left button: Arsenal decides when a shot goes; each one
// is a ray from the camera through the crosshair, scattered in the gun's cone,
// to find what's aimed at, then from the muzzle to there, so a wall in front
// of the gun takes the bullet), recoil (the view kicked up and to the side,
// mostly recovering) and what every shot sets off: the flash, the tracer, the
// brass, the impact, the sound, the hurt and the fleeing. The arsenal decides
// in the fixed step when shots go; they're fired once the frame's camera and
// figure are placed (flush()), so at speed the muzzle is where the gun is.
// On the bike the camera orbits the rider while a gun is out and drifts back
// behind the bike when the mouse is left alone and nothing's aimed.

const AIM = {
  pitchMin: -1.2, pitchMax: 1.05,
  ease: 12, // how quickly the camera goes in over the shoulder (1/s)
  gunEase: 16, // and the gun comes up
  recover: 9, // how quickly the kick wears off (1/s)
  climb: 0.45, // the share of each kick that stays (the muzzle climbing through a burst)
  shotAlarm: 50, // how far a shot is heard and scares people (m)
  landAlarm: 9, // and a bullet landing near them
  shoulder: 1.4 * COURIER_SCALE, // the gun's height over the feet, for aiming it (m)
  bikeShoulder: 1.4 * BIKE_SCALE, // and over the road, on the bike
  recentre: 1.1, // on the bike, left alone this long (s) the camera swings back behind it
  recentreRate: 2.6, // (1/s)
  recentrePitch: -0.12,
  bikeMove: 12, // speed (m/s) counted as full movement for the spread on the bike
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
    this.active = false // mouse look on: the mouse captured, on foot or with a gun out on the bike
    this.mode = null // 'foot' | 'bike' | null
    this.pending = 0 // shots the arsenal let go this frame, fired by flush()
    this.idle = 0 // seconds since the mouse last moved
    this.target = new THREE.Vector3() // where the gun points, for the bike's rider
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
   * Start of a frame. `mode`: 'foot' (the courier walking: not tumbling or riding up a mountain), 'bike' (riding)
   * or null; `camera` for where the mouse look starts when it comes on; `heading` the bike's, for the camera to
   * swing back behind it. Returns whether a gun is in hand.
   */
  frame(dt, mode, camera, heading = 0) {
    const m = take()
    const a = this.arsenal
    this.mode = mode
    const bike = mode === 'bike'
    if (game.selectWeapon) {
      const id = game.selectWeapon
      game.selectWeapon = null
      if (usable(id, bike)) a.select(id)
      else if (bike) { game.message = 'Two hands for that one: not on the bike'; game.messageT = 1.6 }
    }
    // a two-handed gun can't come onto the bike (getting on holsters anyway)
    if (bike && a.weapon && !a.weapon.oneHanded) a.holster()
    if (mode && mouse.locked && m.wheel && !mouse.wheelOpen) a.cycle(m.wheel > 0 ? 1 : -1, bike)
    if (game.reloadRequest) {
      a.reload()
      game.reloadRequest = false
    }
    const armed = !!mode && !!a.weapon
    const was = this.active
    this.active = mouse.locked && (mode === 'foot' || (bike && armed))
    if (this.active && !was) {
      // the mouse takes over the view from wherever the camera looks now
      camera.getWorldDirection(camDir)
      this.look.yaw = Math.atan2(camDir.x, camDir.z)
      this.look.pitch = Math.max(AIM.pitchMin, Math.min(0.3, Math.asin(camDir.y)))
    }
    if (this.active) {
      const sens = MOUSE.sensitivity + (MOUSE.aimSensitivity - MOUSE.sensitivity) * this.look.aim
      this.look.yaw -= m.dx * sens
      this.look.pitch = Math.max(AIM.pitchMin, Math.min(AIM.pitchMax, this.look.pitch - m.dy * sens))
      this.idle = m.dx || m.dy ? 0 : this.idle + dt
    }
    if (armed) gunAudio.g // the sounds start rendering as soon as there's a gun in hand
    this.aiming = armed && this.active && mouse.right && !mouse.wheelOpen
    this.trigger = armed && this.active && mouse.left && !mouse.wheelOpen
    this.look.aim += ((this.aiming ? 1 : 0) - this.look.aim) * (1 - Math.exp(-AIM.ease * dt))
    // on the bike, left alone and not aiming or firing, the camera swings back round behind it
    if (bike && this.active && !this.aiming && !a.up(false) && this.idle > AIM.recentre) {
      const k = 1 - Math.exp(-AIM.recentreRate * dt)
      this.look.yaw += Math.atan2(Math.sin(heading - this.look.yaw), Math.cos(heading - this.look.yaw)) * k
      this.look.pitch += (AIM.recentrePitch - this.look.pitch) * k
    }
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
    game.armed = armed
    game.gunReady = armed && this.active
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
    const h = this.mode === 'bike' ? AIM.bikeShoulder : AIM.shoulder
    return Math.max(0, (pose.x - cam.x) * dir.x + (pose.y + h - cam.y) * dir.y + (pose.z - cam.z) * dir.z)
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

  /**
   * One fixed step of the gun: the arsenal lets shots go (fired by flush(), once the frame is placed) and its
   * sounds play. `moveFrac` 0..1 how fast the shooter is moving, for the spread; on the bike, `speed` in m/s.
   */
  step(dt, moveFrac) {
    const a = this.arsenal
    this.moveFrac = this.mode === 'bike' ? Math.min(1, Math.abs(moveFrac) / AIM.bikeMove) : moveFrac
    this.pending += a.step(dt, { trigger: this.trigger, aiming: this.aiming })
    for (const e of a.events) {
      if (e.type === 'dry') gunAudio.dry()
      else if (e.type !== 'shot' && e.type !== 'reloadEnd') gunAudio.mech(e.type, e.weapon)
    }
    a.events.length = 0
  }

  /**
   * Fire the shots let go since the last frame, now the camera and the figure holding the gun (`holder`: the
   * CourierModel, or the bike's model) are placed. `vel` (optional): the shooter's velocity, for the flash and brass.
   */
  flush(camera, pose, holder, vel = null) {
    for (; this.pending > 0; this.pending--) {
      // the gun not yet up off the bike's grip: the first shot waits the moment it takes to come up
      if (!this.fire(camera, pose, holder, vel)) { this.pending = Math.min(this.pending, 1); return }
    }
  }

  fire(camera, pose, courier, vel) {
    const a = this.arsenal, w = a.weapon
    if (!w || !courier.gunPoint('muzzle', muzzle)) return false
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
    fx.muzzle(muzzle, d2, courier.gun.flash, eject, right, vel)
    fx.tracer(muzzle, hitPoint)
    fx.impact(final, d2)
    gunAudio.shot(w.id)
    const p = game.pos
    if (final.kind !== 'none') gunAudio.impact(final.surface, Math.hypot(final.x - p.x, final.y - p.y, final.z - p.z))
    // and the police hear of it: someone hit or killed (an officer worse), a police car shot, or a shot fired
    if (final.kind === 'person') {
      const info = { weapon: w.id, head: final.head, dx: d2.x, dz: d2.z, fromX: p.x, fromZ: p.z, killed: false, cop: false }
      damage(final, w.damage * (final.head ? w.headshot : 1), info)
      game.hitMarker = { at: performance.now(), kill: info.killed, head: final.head }
      police.crime(info.cop ? (info.killed ? 'killCop' : 'hitCop') : info.killed ? 'kill' : 'hit', p.x, p.z)
    } else if (final.kind === 'car' && final.car?.police && !final.car.police.abandoned) police.crime('hitCop', p.x, p.z)
    else police.crime('shot', p.x, p.z)
    if (final.kind === 'car' && final.car?.shot) final.car.shot(w.damage) // a car you've driven (src/car/)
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
    return true
  }

  /**
   * The gun's pose this frame: up when aimed or just fired, lowered while reloading. On foot the courier's
   * { aim, pitch, yaw, kick }; on the bike the rider's { aim, kick, target } (the gun goes back to the grip while
   * reloading, and the target is what the crosshair is on, or far along the look when that's too close).
   */
  pose(dt, pose) {
    const a = this.arsenal
    const bike = this.mode === 'bike'
    const up = a.up(this.aiming) && !a.reloading ? 1 : a.reloading ? (bike ? 0 : 0.25) : 0
    this.gunAim += (up - this.gunAim) * (1 - Math.exp(-AIM.gunEase * dt))
    const g = this.gunPose
    g.aim = this.gunAim
    g.kick = this.recoil.kick
    if (bike) {
      const p = this.aimPoint, h = pose.y + AIM.bikeShoulder
      if (this.aimKind === 'none' || Math.hypot(p.x - pose.x, p.y - h, p.z - pose.z) < 3) {
        const r = this.render, cp = Math.cos(r.pitch)
        this.target.set(pose.x + Math.sin(r.yaw) * cp * 40, h + Math.sin(r.pitch) * 40, pose.z + Math.cos(r.yaw) * cp * 40)
      } else this.target.copy(p)
      g.target = this.target
      return g
    }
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
