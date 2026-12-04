// A test scene for the bike and rider (open the game with ?bikelab): the hero
// model at life size on a strip of road, posed riding (on the pegs, bars a
// little turned) beside a second one stopped with its feet down, and the sport
// bike the same way at -x (window.__bikelabSteer fixes the bars), with orbit
// controls. window.__bikelabView(px, py, pz, tx, ty, tz) puts the camera
// somewhere exact. Nothing here touches the game.
import { useMemo } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { OrbitControls } from '@react-three/drei'
import { BikeModel } from './bikeModel.js'
import { SUN_DIR, SUN_COLOR, FOG_COLOR } from '../world/env.js'

function Bikes() {
  const [riding, stopped, sport, sportStopped] = useMemo(() => [new BikeModel(), new BikeModel(), new BikeModel('sport'), new BikeModel('sport')], [])
  useFrame(({ clock }) => {
    const steer = window.__bikelabSteer ?? Math.sin(clock.elapsedTime * 0.6) * 0.15
    riding.update(steer, clock.elapsedTime * 4, 0, null)
    stopped.update(0, 0, 1, null)
    sport.update(steer, clock.elapsedTime * 4, 0, null)
    sportStopped.update(0, 0, 1, null)
  })
  return (
    <>
      <primitive object={riding.object} />
      <primitive object={stopped.object} position={[2.2, 0, 0]} />
      <primitive object={sport.object} position={[-2.4, 0, 0]} />
      <primitive object={sportStopped.object} position={[-4.8, 0, 0]} />
    </>
  )
}

function ViewHook() {
  const { camera, controls } = useThree()
  window.__bikelabView = (px, py, pz, tx, ty, tz) => {
    camera.position.set(px, py, pz)
    controls?.target.set(tx, ty, tz)
    controls?.update()
  }
  return null
}

export default function BikeLab() {
  const sun = SUN_DIR.clone().multiplyScalar(40)
  return (
    <>
      <Canvas shadows camera={{ fov: 35, position: [3.2, 1.5, 2.6], near: 0.05, far: 200 }} style={{ position: 'fixed', inset: 0 }} gl={{ antialias: true }}>
        <color attach="background" args={[FOG_COLOR]} />
        <hemisphereLight args={['#c4d8ff', '#9a7a5a', 1.05]} />
        <ambientLight intensity={0.15} />
        <directionalLight position={[sun.x, Math.max(20, sun.y), sun.z]} color={SUN_COLOR} intensity={3} castShadow shadow-mapSize={[2048, 2048]} shadow-camera-left={-6} shadow-camera-right={6} shadow-camera-top={6} shadow-camera-bottom={-6} shadow-bias={-0.0003} />
        <mesh rotation-x={-Math.PI / 2} receiveShadow>
          <planeGeometry args={[30, 30]} />
          <meshStandardMaterial color={0x2a2a2e} roughness={0.95} />
        </mesh>
        <Bikes />
        <OrbitControls makeDefault target={[0.6, 0.9, 0]} />
        <ViewHook />
      </Canvas>
      <div style={{ position: 'fixed', left: 12, top: 10, font: '13px system-ui', color: '#222', background: 'rgba(255,255,255,0.8)', padding: '6px 10px', borderRadius: 6 }}>Bike lab · drag to orbit, scroll to zoom</div>
    </>
  )
}
