import { useEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { NIGHT } from './world/env.js'
import { game, keys, SPAWN, saveShiftResult } from './game.js'
import { touchInput } from './input.js'
import { Rider } from './bike/rider.js'
import { Crash, CRASH } from './bike/crash.js'
import { ChaseCamera } from './bike/chaseCamera.js'
import { radio } from './radio/radio.js'
import { bikeAudio } from './bike/bikeAudio.js'
import { isPaved, slideRider, setMovers, inRoom, carGroundAt } from './world/collide.js'
import { Walker, LOST_Y } from './foot/walker.js'
import { CourierModel } from './foot/courierModel.js'
import { PARKED_LEAN, PARKED_STEER } from './bike/parkedBikes.js'
import { landmarkAt } from './world/terrain.js'
import { stepShift, currentTarget, acceptOffer, penalizeRespawn } from './delivery/delivery.js'
import { deliveryWorld } from './delivery/deliveryWorld.js'
import { currentTraffic, syncMovers } from './traffic/trafficWorld.js'
import { syncHead } from './world/headlight.js'
import { ambience } from './audio/ambience.js'
import { landmarks } from './world/landmarks/landmarks.js'
import { Ride, boardingAt, vehicles, gazeAt } from './world/landmarks/rides.js'
import { PlayerCombat } from './combat/playerCombat.js'
import { attachMouse, releaseMouse, mouse } from './combat/mouse.js'
import { fx } from './combat/fx.js'
import { resetTouchInput } from './input.js'
import { gunAudio } from './combat/gunAudio.js'
import { PlayerHealth } from './combat/health.js'
import { police } from './police/police.js'
import { policeAudio } from './police/policeAudio.js'
import { policeVoice } from './police/policeVoice.js'
import { HOSPITALS, DELEGACIAS, nearestStation } from './police/stations.js'
import { currentCrowd } from './people/crowdWorld.js'
import { Car, CAR } from './car/carPhysics.js'
import { carWorld, playerCars, keepCar, parkedBoxes, smokiness } from './car/playerCar.js'
import { nearestCar, takeParked, carjack, boxGap, TAKE } from './car/carWorld.js'
import { CIVILIAN_HEALTH } from './combat/weapons.js'
import { castNear } from './world/nearShadow.js'

/** Wasted or busted: the world slowed to `slow` for `seconds` (real time) under the HUD's card, then back. */
const DOWN = { seconds: 4.2, slow: 0.3 }

// The player's motorcycle: reads input, runs the rider at a fixed 60 Hz step
// with interpolated rendering (as delivery-game does), drives the chase camera
// and the engine sound, and publishes the rider's state on `game` for the HUD
// and the shadow map (Lights.jsx follows game.pos). The rider casts no
// shadow: the shadow map only holds static scenery.
//
// F gets off (stopped) and back on (beside the bike): off it, the courier
// walks (foot/walker.js, in the same fixed step) and the bike stands where it
// was left, on its side stand, solid to the courier and waited for by the
// traffic; the camera, the streaming, the delivery and the people follow the
// courier instead.
//
// Hit something hard enough (bike/crash.js) and the courier comes off: thrown
// on over the bars, tumbling and sliding to a stop, then up on foot; the bike
// slides on, on its side, and lies there until the courier walks back and
// lifts it (F, as getting on).
//
// On foot with the mouse captured (click the game), the gunplay (combat/): the mouse looks round on an orbit
// camera, WASD walks relative to it, the right button aims over the shoulder, the left fires (PlayerCombat).

const STEP = 1 / 60
const look = new THREE.Vector3()
const listener = { x: 0, z: 0, fx: 0, fz: 1 }
/** The headlight at night: a spot light from the lamp down the road ahead (lit only while riding), aimed at the
 * ground `aim` metres on; shaped as a low beam in headlight.js, so decay 0 (it fades out at `distance`). */
const HEADLIGHT = { intensity: 20, distance: 90, angle: 1.45, penumbra: 0.6, decay: 0, height: 0.95, ahead: 0.7, aim: 26 }
/** Getting off: only this slow (m/s); getting on: within this of the bike (m); and where the courier steps off to, to its left. */
const FOOT = { getOff: 1.5, reach: 2.4, side: 0.85, holdToRun: 0.9 }
/** After a long stall, simulate at most this much time rather than spiralling. */
const MAX_FRAME_DT = 0.1

// ---- input ---------------------------------------------------------------------
const any = (...codes) => codes.some((c) => keys.has(c))
function readInput(out) {
  out.throttle = any('KeyW', 'ArrowUp') || touchInput.throttle ? 1 : 0
  out.brake = any('KeyS', 'ArrowDown', 'Space') || touchInput.brake ? 1 : 0
  const steer = (any('KeyD', 'ArrowRight') ? 1 : 0) - (any('KeyA', 'ArrowLeft') ? 1 : 0) + touchInput.steer
  out.steer = Math.max(-1, Math.min(1, steer))
  return out
}
function readCar(out) {
  out.throttle = any('KeyW', 'ArrowUp') || touchInput.throttle ? 1 : 0
  out.brake = any('KeyS', 'ArrowDown') || touchInput.brake ? 1 : 0
  out.handbrake = any('Space')
  const steer = (any('KeyD', 'ArrowRight') ? 1 : 0) - (any('KeyA', 'ArrowLeft') ? 1 : 0) + touchInput.steer
  out.steer = Math.max(-1, Math.min(1, steer))
  return out
}
// a car's sound: the bike's synthesised engine as a four, at a car's revs
const CAR_SOUND = { engine: { idleRpm: 850, redlineRpm: 6400 }, sound: { cylinders: 4 } }
// running someone down: a hit below `kill` m/s, dead at or above it; nothing below `from`
const RUN_OVER = { from: 2.5, kill: 9, cooldown: 0.8 }

function readFoot(out, dt) {
  const ahead = any('KeyW', 'ArrowUp') || touchInput.throttle, back = any('KeyS', 'ArrowDown') || touchInput.brake
  out.forward = (ahead ? 1 : 0) - (back ? 1 : 0)
  const turn = (any('KeyD', 'ArrowRight') ? 1 : 0) - (any('KeyA', 'ArrowLeft') ? 1 : 0) + touchInput.steer
  out.turn = Math.max(-1, Math.min(1, turn))
  // Shift runs; on touch, holding Walk for a moment breaks into a run
  out.held = touchInput.throttle ? out.held + dt : 0
  out.run = any('ShiftLeft', 'ShiftRight') || out.held > FOOT.holdToRun
  return out
}

export default function Bike() {
  const { camera, gl } = useThree()
  const combat = useMemo(() => new PlayerCombat(), [])
  const health = useMemo(() => new PlayerHealth(), [])
  useEffect(() => attachMouse(gl.domElement), [gl])
  // in dev: the gunplay in the console (__combat.mouse.locked = true stands in for a captured mouse)
  useEffect(() => {
    if (import.meta.env.DEV) window.__combat = { combat, mouse, fx, arsenal: combat.arsenal, camera, health, police }
    game.health = health
    game.police = police
  }, [combat, camera])
  const rider = useMemo(() => {
    const r = new Rider(SPAWN)
    castNear(r.object) // the bike and rider cast into the near shadow cascade (world/nearShadow.js)
    return r
  }, [])
  const chase = useMemo(() => new ChaseCamera(camera), [camera])
  const { scene } = useThree()
  const headlight = useMemo(() => {
    const h = HEADLIGHT
    const light = new THREE.SpotLight('#fff1d8', 0, h.distance, h.angle, h.penumbra, h.decay)
    scene.add(light.target)
    return light
  }, [scene])
  useEffect(() => () => scene.remove(headlight.target), [scene, headlight])
  const walker = useMemo(() => new Walker(), [])
  const courier = useMemo(() => {
    const c = new CourierModel()
    castNear(c.object)
    c.object.visible = false
    return c
  }, [])
  const sim = useRef({ acc: 0, input: { throttle: 0, brake: 0, steer: 0 }, wasTitle: true, view: null, back: false,
    foot: false, park: 0, crash: null, fallen: false, ride: null, gaze: { x: 0, y: 0, z: 0, w: 0 }, camPose: { x: 0, y: 0, z: 0, heading: 0 }, shotVel: new THREE.Vector3(), shotFrom: new THREE.Vector3(), shotDir: new THREE.Vector3(), shotTo: new THREE.Vector3(), down: null,
    policeCtx: { traffic: null, crowd: null, player: { x: 0, y: 0, z: 0, speed: 0, onFoot: false, chest: 1 }, alive: true, hurt: null }, footInput: { forward: 0, turn: 0, run: false, held: 0 },
    freeInput: { wx: 0, wz: 0, run: false, aim: false, face: 0 }, moveKeys: { forward: 0, strafe: 0 },
    // the parked bike as the traffic sees it, and as a solid to the courier
    footPlayer: { x: 0, z: 0, heading: 0, also: [] }, bikeAlso: { x: 0, z: 0 },
    // a car (src/car/): the one you're in, getting in, its input, you as the traffic sees you, the solids to sync
    inCar: false, car: null, enter: null, carInput: { throttle: 0, brake: 0, steer: 0, handbrake: false },
    carPlayer: { x: 0, y: 0, z: 0, heading: 0, r: 2.2, also: [] }, moverList: [], smokeT: 0, carPose: { x: 0, y: 0, z: 0, heading: 0 },
    bikeBox: { x: 0, z: 0, hx: 0.24, hz: 0.8, c: 1, s: 0, top: 0, kind: 'bike', seen: 0 } })
  const moved = useMemo(() => ({ x: 0, z: 0 }), [])

  // off the bike: step off to its left (or its right, if the left is a wall), and leave it on its stand
  const getOff = () => {
    const s = sim.current
    if (!rider.grounded || Math.abs(rider.speed) > FOOT.getOff) {
      game.message = 'Stop to get off'
      game.messageT = 1.5
      return
    }
    const lx = Math.cos(rider.heading), lz = -Math.sin(rider.heading)
    let best = null
    for (const side of [1, -1]) {
      slideRider(rider.x, rider.y, rider.z, lx * side * FOOT.side, lz * side * FOOT.side, moved)
      const got = (moved.x * lx + moved.z * lz) * side
      if (!best || got > best.got) best = { got, x: rider.x + moved.x, z: rider.z + moved.z }
      if (got > FOOT.side * 0.8) break
    }
    rider.speed = 0
    rider.telemetry.speed = 0
    rider.model.setRiderOn(false)
    walker.place(best.x, best.z, rider.heading)
    courier.setPack(rider.bike.id === 'sport')
    s.foot = true
    s.park = 0
    game.onFoot = true
    chase.setRig('foot')
  }
  // back on: only beside the bike
  const getOn = (force = false) => {
    const s = sim.current
    const d = Math.hypot(walker.x - rider.x, walker.z - rider.z)
    if (!force && d > FOOT.reach) {
      game.message = `Your bike is ${Math.round(d)} m away`
      game.messageT = 1.5
      return
    }
    s.foot = false
    s.crash = null
    combat.arsenal.holster() // the gun goes away on the bike; drawing it again is the player's choice
    if (s.fallen) {
      // lifting the bike back up off its side
      s.fallen = false
      rider.lean = rider.pitch = 0
      if (!force) { game.message = 'You pick the bike up'; game.messageT = 1.5 }
    }
    game.onFoot = false
    game.nearBike = false
    rider.model.setRiderOn(true)
    rider.setFirstPerson(game.view === 'first' && !s.back)
    rider.skipSample = true
    rider.savePrevious()
    courier.object.visible = false
    chase.setRig('bike')
    if (!force) bikeAudio.starter()
  }

  // thrown off: the courier tumbles away, the bike goes down and slides (crash.js)
  const startCrash = () => {
    const s = sim.current
    const hit = rider.crash
    rider.crash = null
    s.crash = new Crash(rider, hit.impact, hit.speed)
    s.fallen = true
    rider.model.setRiderOn(false)
    courier.setPack(rider.bike.id === 'sport')
    courier.setFirstPerson(false)
    rider.telemetry.landing = Math.max(rider.telemetry.landing, 10) // the bang
    game.onFoot = true
    game.nearBike = false
    game.message = hit.landing ? 'Landed too hard: you came off!' : 'Crash! You came off the bike'
    game.messageT = 2.5
    chase.setRig('foot')
  }
  // up again, on foot, where the tumble ended
  const endCrash = () => {
    const s = sim.current, c = s.crash
    walker.place(c.x, c.z, c.heading)
    s.crash = null
    s.foot = true
    s.park = 1
    game.onFoot = true
  }

  // into a car (src/car/): yours again at once; a parked one broken into, or a driver pulled out of one in the
  // traffic, takes a moment. The car is yours (drawn, solid) from the start; you're in it when the moment's up.
  const beginEnter = (t) => {
    const s = sim.current
    let car = t.ref
    if (t.kind !== 'mine') {
      car = new Car(t.model, t.paint)
      car.place(t.x, t.y, t.z, t.heading)
      if (t.kind === 'parked') {
        takeParked(t.ref)
        car.hot = police.crime('steal', walker.x, walker.z) || police.wanted.level > 0
      } else {
        const cop = !!t.ref.police
        carjack(t.ref, currentCrowd(), walker.x, walker.z)
        police.crime(cop ? 'stealCop' : 'carjack', walker.x, walker.z)
        car.hot = true
        car.cop = cop
      }
      keepCar(car)
    }
    s.enter = { car, t: 0, need: t.kind === 'mine' ? 0.3 : t.kind === 'parked' ? TAKE.breakIn : TAKE.jack, kind: t.kind }
    game.entering = s.enter
    combat.arsenal.holster()
    walker.heading = Math.atan2(car.x - walker.x, car.z - walker.z)
  }
  const enterCar = () => {
    const s = sim.current, car = s.enter.car
    s.enter = null
    game.entering = null
    s.car = car
    s.inCar = true
    s.foot = false
    keepCar(car)
    game.car = car
    game.inCar = true
    game.onFoot = false
    game.nearBike = false
    game.nearCar = null
    courier.object.visible = false
    car.savePrevious()
    chase.setRig('car')
    bikeAudio.setBike(CAR_SOUND)
    if (car.alive) bikeAudio.starter()
    s.wasFoot = null
  }
  // out of the car: on the driver's side (the left), or the right if that's a wall; the car stays where it stopped
  const exitCar = (force = false) => {
    const s = sim.current, car = s.car
    if (!force && Math.abs(car.speed) > 3) {
      game.message = 'Slow down to get out'
      game.messageT = 1.5
      return
    }
    const lx = Math.cos(car.heading), lz = -Math.sin(car.heading)
    let best = null
    for (const side of [1, -1]) {
      const d = car.hw + 0.6
      const sx = car.x + lx * side * 0.4, sz = car.z + lz * side * 0.4
      slideRider(sx, car.y, sz, lx * side * (d - 0.4), lz * side * (d - 0.4), moved)
      const got = (moved.x * lx + moved.z * lz) * side + 0.4
      if (!best || got > best.got) best = { got, x: sx + moved.x, z: sz + moved.z }
      if (got > d * 0.9) break
    }
    car.speed = car.side = 0
    car.braking = false
    s.inCar = false
    s.car = null
    game.car = null
    game.inCar = false
    walker.place(best.x, best.z, car.heading + Math.PI / 2)
    walker.savePrevious()
    courier.setPack(rider.bike.id === 'sport')
    s.foot = true
    s.park = 1
    game.onFoot = true
    chase.setRig('foot')
    bikeAudio.setBike(rider.bike)
    s.wasFoot = null
  }
  // the car within reach of the courier: one of yours first, else the nearest parked or stopped one
  const carBeside = (traffic) => {
    let best = null
    for (const car of playerCars) {
      const gap = boxGap(walker.x, walker.z, car.x, car.z, car.heading, car.hw, car.hl)
      if (gap <= TAKE.reach && (!best || gap < best.gap)) best = { kind: 'mine', ref: car, gap, x: car.x, z: car.z }
    }
    if (best) return best
    return nearestCar(walker.x, walker.z, traffic)
  }
  // back to the bike from wherever: out of the car (or not getting into one)
  const leaveCar = () => {
    const s = sim.current
    if (s.inCar) exitCar(true)
    s.enter = null
    game.entering = null
  }
  // the car someone's in, running into the people in its way
  const runOver = (car, crowd) => {
    const speed = Math.abs(car.speed)
    if (!crowd?.targets || speed < RUN_OVER.from) return
    const now = performance.now() / 1000
    for (const w of crowd.walkers) {
      if (w.dead != null || (w.hitT ?? 0) > now) continue
      if (Math.abs(w.x - car.x) > 4 || Math.abs(w.z - car.z) > 4) continue
      if (boxGap(w.x, w.z, car.x, car.z, car.heading, car.hw + 0.25, car.hl + 0.25) > 0) continue
      w.hitT = now + RUN_OVER.cooldown
      const fx0 = Math.sin(car.heading) * Math.sign(car.speed), fz0 = Math.cos(car.heading) * Math.sign(car.speed)
      const info = { weapon: 'car', head: false, dx: fx0, dz: fz0, fromX: car.x, fromZ: car.z, killed: false, cop: false }
      crowd.targets.damage({ w }, speed >= RUN_OVER.kill ? CIVILIAN_HEALTH * 3 : CIVILIAN_HEALTH * 0.45 * (speed / RUN_OVER.kill), info)
      // thrown aside, out of the car's way
      if (!info.killed) { w.x += fx0 * 0.8; w.z += fz0 * 0.8 }
      car.speed *= 0.86
      game.shake = Math.min(1, (game.shake || 0) + 0.4)
      police.crime(info.cop ? (info.killed ? 'killCop' : 'hitCop') : info.killed ? 'kill' : 'hit', car.x, car.z)
    }
  }

  // up (or down) a landmark: the cable car or the train, played as a film (world/landmarks/rides.js)
  const startRide = (board) => {
    const s = sim.current
    s.ride = new Ride(board.ride, board.end.at)
    courier.setFirstPerson(false)
    game.riding = { name: board.ride.name, to: board.end.to }
    game.board = null
  }
  const endRide = () => {
    const s = sim.current, ex = s.ride.to.exit
    s.ride = null
    vehicles.riding = false
    game.riding = null
    walker.place(ex.x, ex.z, ex.heading, ex.y)
    walker.savePrevious()
    chase.applyLens()
    chase.snap()
    s.wasFoot = null
  }

  const syncShiftEvent = () => {
    if (!game.shift || game.shift.eventId === game.lastShiftEventId) return
    game.lastShiftEventId = game.shift.eventId
    if (game.shift.eventKind === 'delivery' || game.shift.eventKind === 'fail') saveShiftResult()
    if (game.shift.eventKind) bikeAudio.playChime(game.shift.eventKind)
    if (game.shift.message) { game.message = game.shift.message; game.messageT = 2.5 }
  }

  // Enter skips a ride up a landmark (a keydown, so a quick tap between frames still counts)
  useEffect(() => {
    const onKey = (e) => { if ((e.code === 'Enter' || e.code === 'NumpadEnter') && game.riding) game.rideSkip = true }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  useEffect(() => {
    game.teleport = (x, z, heading = 0) => {
      if (sim.current.ride) endRide()
      if (sim.current.crash) getOn(true) // mid-crash, back on the bike and away
      if (sim.current.inCar) exitCar(true) // out of the car, which stays where it is
      if (sim.current.enter) { sim.current.enter = null; game.entering = null }
      if (sim.current.foot) walker.place(x, z, heading) // on foot, the courier goes; the bike stays
      else rider.teleport(x, z, heading)
      chase.snap()
    }
    game.walker = walker
    game.rider = rider
    // the capture harness's car route (src/dev/, development and profiling builds only): off the bike and
    // straight into a fresh car of yours at a point, no break-in and no crime
    if (import.meta.env.DEV || import.meta.env.MODE === 'profile') game.devCar = (x, z, heading, model = 1, paint = 0x8a8f96) => {
      const s = sim.current
      if (s.inCar || s.enter || s.crash || s.ride) return false
      if (!s.foot) getOff()
      if (!s.foot) return false
      const car = new Car(model, paint)
      car.place(x, carGroundAt(x, z, 50), z, heading)
      keepCar(car)
      walker.place(x + Math.cos(heading) * (car.hw + 0.7), z - Math.sin(heading) * (car.hw + 0.7), heading)
      beginEnter({ kind: 'mine', ref: car })
      return true
    }
    if (import.meta.env.DEV) window.__delivery = {
      get world() { return deliveryWorld() },
      goTarget() {
        const target = currentTarget(game.shift)
        if (!target) return false
        game.teleport(target.stop.x, target.stop.z, Math.atan2(target.door.x - target.stop.x, target.door.z - target.stop.z))
        return true
      },
      accept(i) { return game.shift && acceptOffer(game.shift, i) },
      fastForward(seconds) {
        const world = deliveryWorld()
        if (!game.shift || !world) return false
        const n = Math.max(0, Math.floor(seconds * 60))
        for (let i = 0; i < n; i++) stepShift(game.shift, { dt: STEP, pos: rider, sample: { ...rider.sample, dt: STEP, speed: 0, accel: 0, yawRate: 0, lateral: 0, lean: 0, landing: 0, scrape: 0, grounded: true } }, world)
        syncShiftEvent()
        return true
      },
    }
    return () => {
      game.teleport = null
      game.devCar = null
      game.rider = null
      game.walker = null
      if (import.meta.env.DEV) delete window.__delivery
    }
  }, [rider, chase, walker])

  useFrame((state, rawDt) => {
    const s = sim.current
    // wasted or busted: the world slows under the card, then you're back at a hospital or a delegacia
    if (s.down && game.phase === 'riding') {
      s.down.t += Math.min(rawDt, MAX_FRAME_DT)
      game.timeScale = DOWN.slow
      if (s.down.t > DOWN.seconds) {
        const busted = s.down.kind === 'busted'
        police.reset(currentTraffic(), currentCrowd())
        health.reset()
        if (busted) {
          // the guns' spare ammunition taken off you, the gun put away
          for (const id in combat.arsenal.ammo) combat.arsenal.ammo[id].reserve = 0
          combat.arsenal.holster()
        }
        game.travel = nearestStation(busted ? DELEGACIAS : HOSPITALS, game.pos.x, game.pos.z)
        s.down = null
        game.down = null
        game.timeScale = 1
      }
    }
    // the weapon wheel open slows the world down (game.timeScale)
    const dt = Math.min(rawDt, MAX_FRAME_DT) * (game.phase === 'riding' ? game.timeScale ?? 1 : 1)
    if (game.pauseRequest) {
      // the browser let the mouse go (Esc): pause, as Esc does
      game.pauseRequest = false
      if (game.phase === 'riding') { game.phase = 'title'; resetTouchInput(); keys.clear() }
    }

    if (game.phase !== 'riding') {
      releaseMouse()
      headlight.intensity = 0
      syncHead(headlight)
      rider.object.visible = false
      courier.object.visible = false
      bikeAudio.setLevel(0)
      radio.update()
      s.wasTitle = true
      if (game.phase !== 'title') return // the selection screen's showcase has the camera
      const t = state.clock.elapsedTime * 0.04
      camera.position.set(Math.cos(t) * 1700 - 300, 380 + Math.sin(t * 2) * 60, Math.sin(t) * 1100 + 500)
      camera.up.set(0, 1, 0)
      camera.lookAt(0, 120, -500)
      if (camera.fov !== 55 || camera.near !== 0.5) {
        camera.fov = 55
        camera.near = 0.5
        camera.updateProjectionMatrix()
      }
      return
    }

    if (rider.bike.id !== game.bike) {
      rider.setBike(game.bike)
      castNear(rider.object)
      rider.setFirstPerson(game.view === 'first' && !s.back)
      bikeAudio.setBike(rider.bike)
    }
    if (s.wasTitle) {
      s.wasTitle = false
      chase.applyLens()
      chase.snap()
    }
    if (s.view !== game.view) {
      s.view = game.view
      chase.setView(game.view)
      chase.applyLens()
      rider.setFirstPerson(game.view === 'first' && !s.back)
    }
    if (s.down) game.respawn = game.footToggle = false // nothing to be done under the card
    if (game.respawn) {
      game.respawn = false
      if (s.ride) endRide()
      leaveCar()
      if (s.foot || s.crash) getOn(true)
      if (game.mode === 'shift' && game.shift && game.shift.order) penalizeRespawn(game.shift)
      combat.arsenal.refill()
      rider.respawn()
      chase.snap()
      s.acc = 0
    }
    if (game.travel) {
      // the Go to panel (or back from wasted or busted): on the bike, at the place, nobody after you
      const t = game.travel
      game.travel = null
      if (!s.down) police.reset(currentTraffic(), currentCrowd())
      if (s.ride) endRide()
      leaveCar()
      if (s.foot || s.crash) getOn(true)
      rider.teleport(t.x, t.z, t.heading)
      chase.snap()
      s.acc = 0
    }
    if (game.footToggle) {
      game.footToggle = false
      const bikeD = Math.hypot(walker.x - rider.x, walker.z - rider.z)
      if (s.crash || s.ride || s.enter) { /* still picking themselves up; on the way up a mountain; getting into a car */ }
      else if (s.inCar) exitCar()
      else if (s.foot && game.board && bikeD > FOOT.reach) startRide(game.board)
      else if (s.foot && game.nearCar && (bikeD > FOOT.reach || game.nearCar.gap < bikeD - 0.6)) beginEnter(game.nearCar)
      else if (s.foot) getOn()
      else getOff()
    }
    rider.object.visible = true
    courier.object.visible = s.foot || !!s.crash
    bikeAudio.setLevel(game.muted ? 0 : 1)
    radio.update()

    if (s.ride && game.rideSkip) s.ride.skip()
    game.rideSkip = false
    // the gun: on foot, or one-handed from the bike (not tumbling, or riding up a mountain)
    const walking = s.foot && !s.crash && !s.ride && !s.enter
    const onBike = !s.foot && !s.crash && !s.ride && !s.inCar
    const armed = combat.frame(dt, s.down ? null : walking ? 'foot' : onBike ? 'bike' : null, camera, rider.heading)
    courier.setGun(walking && armed ? combat.arsenal.current : null)
    rider.model.setGun(onBike && armed ? combat.arsenal.current : null)
    rider.model.gunPose = null
    if (s.foot) {
      readFoot(s.footInput, dt)
      if (combat.active) {
        // steered with the mouse: WASD relative to the camera
        s.moveKeys.forward = (any('KeyW', 'ArrowUp') ? 1 : 0) - (any('KeyS', 'ArrowDown') ? 1 : 0)
        s.moveKeys.strafe = (any('KeyD', 'ArrowRight') ? 1 : 0) - (any('KeyA', 'ArrowLeft') ? 1 : 0)
        combat.footInput(s.moveKeys, s.footInput.run, s.freeInput)
      }
      if (s.enter) { s.footInput.forward = s.footInput.turn = 0; s.freeInput.wx = s.freeInput.wz = 0 } // breaking in
    } else if (s.inCar) readCar(s.carInput)
    else readInput(s.input)
    if (s.down) {
      s.carInput.throttle = s.carInput.steer = 0; s.carInput.brake = 1; s.carInput.handbrake = true
      // no more riding or walking under the card
      s.input.throttle = 0; s.input.steer = 0; s.input.brake = 1
      s.footInput.forward = 0; s.footInput.turn = 0; s.footInput.run = false
      s.freeInput.wx = 0; s.freeInput.wz = 0; s.freeInput.run = false
    }
    s.acc += dt
    const traffic = currentTraffic()
    const bikeBox = s.bikeBox, player = s.footPlayer
    while (s.acc >= STEP) {
      // the traffic first, so the rider collides with where the cars are this step
      const off = s.foot || !!s.crash || s.inCar // the player is the courier (or a car), the bike is left where it lies or stands
      const me = s.ride ? s.ride.pose : s.crash || (s.inCar ? s.car : s.foot ? walker : rider)
      // you as the traffic sees you, and the vehicles you've left that it waits for too
      const you = s.inCar ? s.carPlayer : off ? player : rider
      you.also = you.also || []
      you.also.length = 0
      if (off) { s.bikeAlso.x = rider.x; s.bikeAlso.z = rider.z; you.also.push(s.bikeAlso) }
      for (const car of playerCars) if (car !== s.car) you.also.push(car)
      if (s.inCar) s.carPlayer.r = s.car.hl * 0.9
      if (off) {
        you.x = me.x; you.y = me.y; you.z = me.z; you.heading = me.heading
        // the bike as a solid: standing on its stand, or lying on its side (wider, low)
        bikeBox.x = rider.x; bikeBox.z = rider.z; bikeBox.top = rider.y + (s.fallen ? 0.6 : 1)
        bikeBox.hx = s.fallen ? 0.55 : 0.24
        bikeBox.c = Math.cos(rider.heading); bikeBox.s = Math.sin(rider.heading)
      }
      if (traffic) {
        traffic.step(STEP, you)
        for (const h of traffic.horns) bikeAudio.horn(Math.hypot(h.x - me.x, h.z - me.z), h.bike)
      }
      // (mid-crash the bike isn't a solid to the courier: they start on top of it)
      const extra = s.moverList
      extra.length = 0
      if (s.foot || s.inCar) extra.push(bikeBox)
      parkedBoxes(s.car, extra)
      if (traffic || extra.length) syncMovers(traffic, me.x, me.z, extra)
      if (s.ride) {
        s.ride.step(STEP)
      } else if (s.inCar) {
        const car = s.car, wasAlive = car.alive
        car.step(STEP, s.carInput, carWorld)
        runOver(car, currentCrowd())
        if (car.impact > 3) game.shake = Math.min(1, (game.shake || 0) + car.impact * 0.05)
        if (wasAlive && !car.alive) { game.message = 'The engine is dead'; game.messageT = 2.5 }
        if (car.y < LOST_Y) { exitCar(true); getOn(true) }
      } else if (s.crash) {
        s.crash.step(STEP)
        if (s.crash.done) endCrash()
        else if (s.crash.y < LOST_Y) getOn(true)
      } else if (s.foot) {
        if (combat.active) walker.stepFree(STEP, s.freeInput)
        else walker.step(STEP, s.footInput)
        if (s.enter && (s.enter.t += STEP) >= s.enter.need) enterCar()
        if (walker.y < LOST_Y) getOn(true)
        else if (armed) combat.step(STEP, Math.min(1, Math.hypot(walker.vx, walker.vz) / 1.5))
      } else {
        rider.step(STEP, s.input)
        if (armed && onBike) combat.step(STEP, rider.speed)
      }
      if (game.mode === 'shift' && game.shift) {
        game.shift.night = NIGHT.value > 0 // night shift: better tips on the next boards
        // on foot the courier carries the order to the door
        stepShift(game.shift, { dt: STEP, pos: me, sample: off ? walker.sample : rider.sample }, deliveryWorld())
        syncShiftEvent()
      }
      if (rider.crash && !off) startCrash()
      s.acc -= STEP
    }
    if (s.ride?.done) endRide()
    if (!s.foot && !s.crash && !s.inCar && !traffic && !playerCars.length) setMovers([])
    game.simAlpha = s.acc / STEP // how far between fixed steps this frame is drawn, for TrafficView
    let pose, eye
    if (s.ride) {
      // in the cabin (seen through its glass) or the train (not seen); the camera filming the ride
      rider.renderParked(1, PARKED_LEAN, PARKED_STEER)
      pose = s.ride.pose
      courier.object.visible = !!pose.inCabin
      courier.update({ x: pose.x, y: pose.y, z: pose.z, heading: pose.heading, gait: pose.walking ? pose.gait : 0, speed: pose.walking ? 1.4 : 0, running: 0 })
      eye = courier.eye
      game.nearBike = false
    } else if (s.crash) {
      // the bike sliding on its side; the courier tumbling, the camera following them
      rider.render(s.acc / STEP)
      const cp = s.crash.render(s.acc / STEP)
      courier.updateCrash(cp, dt, CRASH.centre)
      pose = s.camPose
      pose.x = cp.x; pose.z = cp.z; pose.heading = cp.heading
      pose.y = Math.max(cp.feet, cp.y - CRASH.centre)
      eye = courier.eye
      game.nearBike = false
    } else if (s.inCar) {
      // driving: the bike left where it stands (or lies), the courier out of sight in the car
      if (s.fallen) rider.renderParked(1, -rider.lean, 0.35)
      else rider.renderParked(1, PARKED_LEAN, PARKED_STEER)
      pose = s.car.render(s.acc / STEP, s.carPose)
      eye = null
      courier.object.visible = false
      game.nearBike = false
      game.nearCar = null
      game.board = null
      chase.gaze = null
    } else if (s.foot) {
      // the bike settles onto its stand (or lies where it fell); the courier walks
      s.park = Math.min(1, s.park + dt * 3)
      if (s.fallen) rider.renderParked(1, -rider.lean, 0.35)
      else rider.renderParked(s.park * s.park * (3 - 2 * s.park), PARKED_LEAN, PARKED_STEER)
      pose = walker.render(s.acc / STEP)
      pose.gun = armed ? combat.pose(dt, pose) : null
      courier.update(pose)
      eye = courier.eye
      game.nearBike = Math.hypot(walker.x - rider.x, walker.z - rider.z) < FOOT.reach
      // a car beside the courier: yours, a parked one, or one stopped in the traffic
      game.nearCar = s.enter || s.crash ? null : carBeside(traffic)
      // at a landmark's station: F rides up (or down)
      game.board = boardingAt(landmarks(), walker.x, walker.y, walker.z)
      chase.gaze = gazeAt(walker, s.gaze)
    } else {
      game.board = null
      chase.gaze = null
      // a gun out: the rider turns to the aim, the gun hand off the bars (posed from last frame's position)
      if (armed) rider.model.gunPose = combat.pose(dt, rider.pose)
      rider.render(s.acc / STEP)
      pose = rider.pose
      eye = rider.eye
    }
    // looking back (held C, or the touch button): just the camera, so it lives here and not in the fixed step
    const back = (any('KeyC') || touchInput.lookBack) && !combat.active
    const first = game.view === 'first' && !back
    if (s.crash || s.ride) { s.wasFoot = null } // tumbling, or riding up: the chase view, whatever the view (below)
    else if (back !== s.back || first !== s.first || s.foot !== s.wasFoot) {
      s.back = back
      s.first = first
      s.wasFoot = s.foot
      // the camera is in front of the rider: show their head
      if (s.foot) courier.setFirstPerson(first)
      else rider.setFirstPerson(first)
    }
    // inside a shop you can walk into, a shorter, lower arm
    if (s.foot) chase.setRig(inRoom(pose.x, pose.z) ? 'indoor' : 'foot')
    if (s.ride) {
      const c = s.ride.camera()
      camera.position.set(c.x, c.y, c.z)
      camera.up.set(0, 1, 0)
      camera.lookAt(c.lx, c.ly, c.lz)
      if (camera.fov !== c.fov) { camera.fov = c.fov; camera.updateProjectionMatrix() }
    } else if (combat.active && s.foot) {
      chase.orbit(dt, pose, combat.render, inRoom(pose.x, pose.z))
    } else if (combat.active && onBike) {
      chase.orbit(dt, pose, combat.render, false, rider.eye)
    } else if (s.inCar) {
      // no first person in a car yet: the near chase arm instead
      const view = chase.view
      if (view === 'first') chase.view = 'near'
      chase.update(dt, pose, eye, back)
      chase.view = view
    } else if (s.crash && chase.view === 'first') {
      chase.view = 'near'
      chase.update(dt, pose, eye, back)
      chase.view = 'first'
    } else chase.update(dt, pose, eye, back)

    // the shots the gun let go this frame, from where it is now
    if (armed && combat.pending > 0) {
      const v = s.shotVel
      if (s.foot) v.set(walker.vx || 0, 0, walker.vz || 0)
      else v.set(Math.sin(rider.heading) * rider.speed, rider.vy || 0, Math.cos(rider.heading) * rider.speed)
      combat.flush(camera, pose, s.foot ? courier : rider.model, v)
    } else combat.pending = 0
    // a shot shakes the view a little
    if (game.shake > 0.001) {
      const k = game.shake * 0.006
      camera.rotateX((Math.random() - 0.5) * k)
      camera.rotateY((Math.random() - 0.5) * k)
      game.shake *= Math.exp(-14 * dt)
    }
    // what the crosshair is on, now the camera is placed (the next frame's aim)
    // (every other frame: plenty for the gun's pitch and the crosshair)
    s.aimFrame = (s.aimFrame || 0) + 1
    if (armed && combat.active) { if (s.aimFrame % 2 === 0 || !combat.aimFresh) { combat.aimRay(camera, pose); combat.aimFresh = true } }
    else { game.crosshairOn = 'none'; combat.aimFresh = false }

    game.fov = camera.fov
    game.pos.set(pose.x, pose.y, pose.z)
    // the headlight follows the bike, pitched with it: aimed at the road `aim` metres on up or down the slope the
    // bike is on (pitch is positive nose up), so the low beam's cutoff runs up a climb with it; off while parked
    const hx = Math.sin(pose.heading), hz = Math.cos(pose.heading)
    const slope = Math.tan(Math.max(-0.6, Math.min(0.6, rider.pitch || 0)))
    headlight.intensity = s.foot ? 0 : HEADLIGHT.intensity * NIGHT.value
    headlight.position.set(pose.x + hx * HEADLIGHT.ahead, pose.y + HEADLIGHT.height, pose.z + hz * HEADLIGHT.ahead)
    headlight.target.position.set(pose.x + hx * HEADLIGHT.aim, pose.y + slope * HEADLIGHT.aim, pose.z + hz * HEADLIGHT.aim)
    syncHead(headlight)
    game.heading = pose.heading
    const engine = s.inCar ? s.car.engine : rider.engine
    game.speed = s.crash ? 0 : s.inCar ? s.car.telemetry.speed : s.foot ? walker.speed : rider.telemetry.speed
    game.rpm = engine.rpm
    game.engineSpec = engine.spec
    game.gear = engine.gear
    game.carHealth = s.inCar ? s.car.health / CAR.health : null
    game.grounded = s.crash ? s.crash.grounded : s.inCar ? true : s.foot ? walker.grounded : rider.telemetry.grounded
    game.landmark = landmarkAt(pose.x, pose.z)
    game.bikePos.x = rider.x
    game.bikePos.z = rider.z

    if (s.crash) {
      // the bang, then the bike scraping along on its side
      rider.telemetry.throttle = rider.telemetry.brake = 0
      rider.telemetry.grounded = true
      const e = rider.engine // the engine left ticking over
      e.rpm += (e.spec.idleRpm - e.rpm) * Math.min(1, 3 * dt)
      e.load = 0
      bikeAudio.update(dt, rider.telemetry, rider.engine, false, rider.takeLanding())
    } else if (s.inCar) bikeAudio.update(dt, s.car.telemetry, s.car.engine, carWorld.rough(pose.x, pose.z), s.car.takeLanding())
    else if (s.foot) bikeAudio.walk(walker.steps, walker.running, !isPaved(pose.x, pose.z, walker.ground.roof))
    else bikeAudio.update(dt, rider.telemetry, rider.engine, !isPaved(pose.x, pose.z, rider.ground.roof), rider.takeLanding())
    // a damaged car smokes from under its bonnet, black when it's dying
    for (const car of playerCars) {
      const k = smokiness(car)
      if (k <= 0 || Math.random() > dt * (5 + 16 * k)) continue
      const f = Math.sin(car.heading), g = Math.cos(car.heading), v = car.speed
      fx.smoke(car.x + f * car.hl * 0.75, car.y + car.height * 0.7, car.z + g * car.hl * 0.75, k, f * v, g * v)
    }
    // the police: after you (or not), and what they do about it
    const crowd = currentCrowd()
    health.update(dt)
    const pctx = s.policeCtx
    pctx.hurt ??= (amount, fromX, fromZ) => {
      // in a car, the body takes some of it
      if (s.inCar) { s.car.shot(amount * 0.5); amount *= 0.6 }
      health.hurt(amount, fromX, fromZ)
      game.shake = Math.min(1, (game.shake || 0) + 0.5)
    }
    pctx.knock ??= (speed) => {
      // a police car knocks the bike over (or rams the car you're in)
      if (s.inCar) { s.car.health = Math.max(0, s.car.health - speed * 14); game.shake = 1; return }
      if (s.foot || s.crash || s.ride || rider.crash) return
      rider.crash = { impact: speed * 1.4, speed: Math.max(Math.abs(rider.speed), speed), landing: false }
      game.shake = 1
    }
    pctx.traffic = traffic
    pctx.crowd = crowd
    const P = pctx.player
    P.x = pose.x; P.y = pose.y; P.z = pose.z
    P.speed = Math.abs(game.speed); P.onFoot = s.foot; P.chest = s.foot ? 1.25 : s.inCar ? 0.95 : 1.05
    P.disguised = s.inCar && !s.car.hot // a car they aren't after
    P.inRoom = inRoom(pose.x, pose.z)
    pctx.alive = health.alive && !s.down
    const verdict = s.crash || s.ride ? null : police.update(dt, pctx)
    if (s.inCar && police.seen) s.car.hot = true // seen in it: now they know the car
    if (verdict === 'busted' && !s.down) s.down = game.down = { kind: 'busted', t: 0 }
    if (!health.alive && !s.down) s.down = game.down = { kind: 'wasted', t: 0 }
    for (const e of police.events) {
      // a police shot: the flash, a tracer, where it landed (or blood, if it found you), the bang
      fx.muzzle(s.shotFrom.set(e.from.x, e.from.y, e.from.z), s.shotDir.set(e.dir.x, e.dir.y, e.dir.z), 0.6, null, null)
      fx.tracer(s.shotFrom, s.shotTo.set(e.end.x, e.end.y, e.end.z))
      if (e.end.kind === 'player') fx.impact({ kind: 'person', surface: 'flesh', x: e.end.x, y: e.end.y, z: e.end.z, nx: -e.dir.x, ny: 0, nz: -e.dir.z }, e.dir)
      else if (e.end.kind !== 'none') fx.impact(e.end, e.dir)
      gunAudio.remote(e.burst ? 'smg' : 'pistol', Math.hypot(e.from.x - pose.x, e.from.z - pose.z))
    }
    police.events.length = 0
    for (const a of police.alerts) {
      // spotted, lost, cleared, a shout, a wreck: the HUD's banner, a cue, a voice
      game.policeAlert = { kind: a.kind, at: performance.now() }
      if (a.kind === 'spotted' || a.kind === 'lost' || a.kind === 'cleared') policeAudio.sting(a.kind)
      policeVoice.say(a.kind, { armed: game.armed, onBike: !s.foot && !s.inCar, inCar: s.inCar, d: Math.hypot(a.x - pose.x, a.z - pose.z) })
    }
    police.alerts.length = 0
    game.wanted = police.wanted
    if (traffic) policeAudio.update(traffic.vehicles, pose.x, pose.z, traffic.time)
    // the world round the listener: where the rider or courier is, heard the way the camera faces
    camera.getWorldDirection(look)
    listener.x = pose.x; listener.z = pose.z; listener.fx = look.x; listener.fz = look.z
    game.camYaw = Math.atan2(look.x, look.z) // for the HUD's hit arrow
    ambience.update(dt, listener, traffic)
  })

  return <>
    <primitive object={rider.object} />
    <primitive object={courier.object} />
    <primitive object={headlight} />
  </>
}
