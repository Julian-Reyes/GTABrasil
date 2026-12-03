import { useEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { game, keys, SPAWN } from './game.js'
import { touchInput } from './input.js'
import { Rider } from './bike/rider.js'
import { ChaseCamera } from './bike/chaseCamera.js'
import { bikeAudio } from './bike/bikeAudio.js'
import { isPaved } from './world/collide.js'
import { landmarkAt } from './world/terrain.js'

// The player's motorcycle: reads input, runs the rider at a fixed 60 Hz step
// with interpolated rendering (as delivery-game does), drives the chase camera
// and the engine sound, and publishes the rider's state on `game` for the HUD
// and the shadow map (Lights.jsx follows game.pos). The rider casts no
// shadow: the shadow map only holds static scenery.

const STEP = 1 / 60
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
  const sim = useRef({ acc: 0, input: { throttle: 0, brake: 0, steer: 0 }, wasTitle: true, view: null })

  useEffect(() => {
    game.teleport = (x, z, heading = 0) => {
      rider.teleport(x, z, heading)
      chase.snap()
    }
    game.rider = rider
    return () => {
      game.teleport = null
      game.rider = null
    }
  }, [rider, chase])

  useFrame((state, rawDt) => {
    const dt = Math.min(rawDt, MAX_FRAME_DT)
    const s = sim.current

    if (game.phase === 'title') {
      rider.object.visible = false
      bikeAudio.setLevel(0)
      s.wasTitle = true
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

    if (s.wasTitle) {
      s.wasTitle = false
      chase.applyLens()
      chase.snap()
    }
    if (s.view !== game.view) {
      s.view = game.view
      chase.setView(game.view)
      chase.applyLens()
      rider.setFirstPerson(game.view === 'first')
    }
    if (game.respawn) {
      game.respawn = false
      rider.respawn()
      chase.snap()
      s.acc = 0
    }
    rider.object.visible = true
    bikeAudio.setLevel(game.muted ? 0 : 1)

    readInput(s.input)
    s.acc += dt
    while (s.acc >= STEP) {
      rider.step(STEP, s.input)
      s.acc -= STEP
    }
    rider.render(s.acc / STEP)
    const pose = rider.pose
    chase.update(dt, pose, rider.eye)

    game.pos.set(pose.x, pose.y, pose.z)
    game.heading = pose.heading
    game.speed = rider.telemetry.speed
    game.rpm = rider.engine.rpm
    game.gear = rider.engine.gear
    game.grounded = rider.telemetry.grounded
    game.landmark = landmarkAt(pose.x, pose.z)

    const ground = rider.ground

    bikeAudio.update(dt, rider.telemetry, rider.engine, !isPaved(pose.x, pose.z, ground.roof), rider.takeLanding())
  })

  return <primitive object={rider.object} />
}
