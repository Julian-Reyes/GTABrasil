import { useEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { game, keys, SPAWN } from './game.js'
import { touchInput } from './input.js'
import { Rider } from './bike/rider.js'
import { ChaseCamera } from './bike/chaseCamera.js'
import { bikeAudio } from './bike/bikeAudio.js'
import { BIKE_SCALE } from './bike/tuning.js'
import { isPaved } from './world/collide.js'
import { landmarkAt } from './world/terrain.js'
import { SUN_DIR } from './world/env.js'

// The player's motorcycle: reads input, runs the rider at a fixed 60 Hz step
// with interpolated rendering (as delivery-game does), drives the chase camera
// and the engine sound, and publishes the rider's state on `game` for the HUD
// and the shadow map (Lights.jsx follows game.pos).

const STEP = 1 / 60
/** After a long stall, simulate at most this much time rather than spiralling. */
const MAX_FRAME_DT = 0.1

// ---- blob shadow -------------------------------------------------------------
// The shadow map only holds static scenery (see Lights.jsx), so the rider's
// shadow is a soft dark ellipse on the ground. The sun is low, so it stretches
// away from the sun, offset from the wheels.
const sunFlat = new THREE.Vector3(-SUN_DIR.x, 0, -SUN_DIR.z).normalize()
const sn = new THREE.Vector3()
const sx = new THREE.Vector3()
const sy = new THREE.Vector3()
const sm = new THREE.Matrix4()
const SHADOW_LENGTH = 4.2 * BIKE_SCALE
const SHADOW_WIDTH = 1.3 * BIKE_SCALE
const shadowVert = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`
const shadowFrag = /* glsl */ `
  uniform float uOpacity;
  varying vec2 vUv;
  void main() {
    float d = length(vUv - 0.5) * 2.0;
    gl_FragColor = vec4(0.04, 0.05, 0.09, (1.0 - smoothstep(0.35, 1.0, d)) * uOpacity);
  }
`

function placeShadow(mesh, pose, ground, airborne) {
  sn.set(ground.nx, ground.ny, ground.nz)
  // lie flat on the surface, long axis pointing away from the sun
  sx.copy(sunFlat).addScaledVector(sn, -sunFlat.dot(sn)).normalize()
  sy.crossVectors(sn, sx)
  mesh.quaternion.setFromRotationMatrix(sm.makeBasis(sx, sy, sn))
  const above = Math.max(0, pose.y - ground.y)
  const offset = SHADOW_LENGTH * 0.38 + above * 4 // the sun is ~11° up, so height pushes the shadow out
  mesh.position.set(pose.x, ground.y, pose.z).addScaledVector(sx, offset).addScaledVector(sn, 0.06)
  mesh.scale.set(SHADOW_LENGTH, SHADOW_WIDTH, 1)
  mesh.material.uniforms.uOpacity.value = 0.42 * Math.max(0, 1 - above / 12) * (airborne ? 0.8 : 1)
}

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
  const shadow = useRef()
  const shadowUniforms = useMemo(() => ({ uOpacity: { value: 0 } }), [])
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
      shadow.current.visible = false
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
    placeShadow(shadow.current, pose, ground, rider.airborne)
    shadow.current.visible = true

    bikeAudio.update(dt, rider.telemetry, rider.engine, !isPaved(pose.x, pose.z, ground.roof), rider.takeLanding())
  })

  return (
    <>
      <primitive object={rider.object} />
      <mesh ref={shadow} visible={false}>
        <planeGeometry args={[1, 1]} />
        <shaderMaterial vertexShader={shadowVert} fragmentShader={shadowFrag} uniforms={shadowUniforms}
          transparent depthWrite={false} polygonOffset polygonOffsetFactor={-2} polygonOffsetUnits={-2} />
      </mesh>
    </>
  )
}
