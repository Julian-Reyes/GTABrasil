import { useEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { NIGHT } from './world/env.js'
import { game, keys, SPAWN, saveShiftResult } from './game.js'
import { touchInput } from './input.js'
import { Rider } from './bike/rider.js'
import { ChaseCamera } from './bike/chaseCamera.js'
import { radio } from './radio/radio.js'
import { bikeAudio } from './bike/bikeAudio.js'
import { isPaved } from './world/collide.js'
import { landmarkAt } from './world/terrain.js'
import { stepShift, currentTarget, acceptOffer, penalizeRespawn } from './delivery/delivery.js'
import { deliveryWorld } from './delivery/deliveryWorld.js'
import { currentTraffic, syncMovers } from './traffic/trafficWorld.js'
import { syncHead } from './world/headlight.js'

// The player's motorcycle: reads input, runs the rider at a fixed 60 Hz step
// with interpolated rendering (as delivery-game does), drives the chase camera
// and the engine sound, and publishes the rider's state on `game` for the HUD
// and the shadow map (Lights.jsx follows game.pos). The rider casts no
// shadow: the shadow map only holds static scenery.

const STEP = 1 / 60
/** The headlight at night: a spot light from the lamp down the road ahead (lit only while riding), aimed at the
 * ground `aim` metres on; shaped as a low beam in headlight.js, so decay 0 (it fades out at `distance`). */
const HEADLIGHT = { intensity: 20, distance: 90, angle: 1.45, penumbra: 0.6, decay: 0, height: 0.95, ahead: 0.7, aim: 26 }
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

export default function Bike() {
  const { camera } = useThree()
  const rider = useMemo(() => new Rider(SPAWN), [])
  const chase = useMemo(() => new ChaseCamera(camera), [camera])
  const { scene } = useThree()
  const headlight = useMemo(() => {
    const h = HEADLIGHT
    const light = new THREE.SpotLight('#fff1d8', 0, h.distance, h.angle, h.penumbra, h.decay)
    scene.add(light.target)
    return light
  }, [scene])
  useEffect(() => () => scene.remove(headlight.target), [scene, headlight])
  const sim = useRef({ acc: 0, input: { throttle: 0, brake: 0, steer: 0 }, wasTitle: true, view: null, back: false })
  const syncShiftEvent = () => {
    if (!game.shift || game.shift.eventId === game.lastShiftEventId) return
    game.lastShiftEventId = game.shift.eventId
    if (game.shift.eventKind === 'delivery' || game.shift.eventKind === 'fail') saveShiftResult()
    if (game.shift.eventKind) bikeAudio.playChime(game.shift.eventKind)
    if (game.shift.message) { game.message = game.shift.message; game.messageT = 2.5 }
  }

  useEffect(() => {
    game.teleport = (x, z, heading = 0) => {
      rider.teleport(x, z, heading)
      chase.snap()
    }
    game.rider = rider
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
      game.rider = null
      if (import.meta.env.DEV) delete window.__delivery
    }
  }, [rider, chase])

  useFrame((state, rawDt) => {
    const dt = Math.min(rawDt, MAX_FRAME_DT)
    const s = sim.current

    if (game.phase !== 'riding') {
      headlight.intensity = 0
      syncHead(headlight)
      rider.object.visible = false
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
    if (game.respawn) {
      game.respawn = false
      if (game.mode === 'shift' && game.shift && game.shift.order) penalizeRespawn(game.shift)
      rider.respawn()
      chase.snap()
      s.acc = 0
    }
    rider.object.visible = true
    bikeAudio.setLevel(game.muted ? 0 : 1)
    radio.update()

    readInput(s.input)
    s.acc += dt
    const traffic = currentTraffic()
    while (s.acc >= STEP) {
      // the traffic first, so the rider collides with where the cars are this step
      if (traffic) {
        traffic.step(STEP, rider)
        syncMovers(traffic, rider.x, rider.z)
        for (const h of traffic.horns) bikeAudio.horn(Math.hypot(h.x - rider.x, h.z - rider.z), h.bike)
      }
      rider.step(STEP, s.input)
      if (game.mode === 'shift' && game.shift) {
        game.shift.night = NIGHT.value > 0 // night shift: better tips on the next boards
        stepShift(game.shift, { dt: STEP, pos: rider, sample: rider.sample }, deliveryWorld())
        syncShiftEvent()
      }
      s.acc -= STEP
    }
    game.simAlpha = s.acc / STEP // how far between fixed steps this frame is drawn, for TrafficView
    rider.render(s.acc / STEP)
    const pose = rider.pose
    // looking back (held C, or the touch button): just the camera, so it lives here and not in the fixed step
    const back = any('KeyC') || touchInput.lookBack
    if (back !== s.back) {
      s.back = back
      rider.setFirstPerson(game.view === 'first' && !back) // the camera is in front of the rider: show their head
    }
    chase.update(dt, pose, rider.eye, back)

    game.pos.set(pose.x, pose.y, pose.z)
    // the headlight follows the bike, pitched with it a little
    const hx = Math.sin(pose.heading), hz = Math.cos(pose.heading)
    headlight.intensity = HEADLIGHT.intensity * NIGHT.value
    headlight.position.set(pose.x + hx * HEADLIGHT.ahead, pose.y + HEADLIGHT.height, pose.z + hz * HEADLIGHT.ahead)
    headlight.target.position.set(pose.x + hx * HEADLIGHT.aim, pose.y - Math.sin(rider.pitch || 0) * HEADLIGHT.aim, pose.z + hz * HEADLIGHT.aim)
    syncHead(headlight)
    game.heading = pose.heading
    game.speed = rider.telemetry.speed
    game.rpm = rider.engine.rpm
    game.engineSpec = rider.engine.spec
    game.gear = rider.engine.gear
    game.grounded = rider.telemetry.grounded
    game.landmark = landmarkAt(pose.x, pose.z)

    const ground = rider.ground

    bikeAudio.update(dt, rider.telemetry, rider.engine, !isPaved(pose.x, pose.z, ground.roof), rider.takeLanding())
  })

  return <>
    <primitive object={rider.object} />
    <primitive object={headlight} />
  </>
}
