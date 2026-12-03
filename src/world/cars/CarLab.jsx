// A test scene for the parked cars (open the game with ?carlab): each model
// close up in a few of the city's colours, then each at its three levels of
// detail, on a strip of road with a kerb, with orbit controls and triangle
// counts. Nothing here touches the city.
import { useMemo } from 'react'
import { Canvas, useThree } from '@react-three/fiber'
import { OrbitControls, Html } from '@react-three/drei'
import * as THREE from 'three'
import { buildCar } from './carGen.js'
import { CAR_MODELS } from './carModels.js'
import { carMaterial, carShadow } from './carMaterial.js'
import { SUN_DIR, SUN_COLOR, FOG_COLOR } from '../env.js'

const COLORS = [0xf4f4f1, 0xb9bdc1, 0x1a1b1d, 0x9c1b17, 0x1f3a70]

function carObject(model, lod, color, x, z, ry) {
  const group = new THREE.Group()
  const m = CAR_MODELS[model]
  const car = new THREE.InstancedMesh(buildCar(model, lod).geometry, carMaterial(), 1)
  car.setMatrixAt(0, new THREE.Matrix4().compose(new THREE.Vector3(x, 0, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), ry), new THREE.Vector3(1, 1, 1)))
  car.setColorAt(0, new THREE.Color(color))
  car.receiveShadow = true
  group.add(car)
  const sh = carShadow()
  const shadow = new THREE.InstancedMesh(sh.geometry, sh.material, 1)
  shadow.setMatrixAt(0, new THREE.Matrix4().compose(new THREE.Vector3(x, 0.03, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), ry), new THREE.Vector3(m.width + 0.5, 1, m.length + 0.55)))
  shadow.renderOrder = 2
  group.add(shadow)
  return group
}

function Scene() {
  const { objects, labels } = useMemo(() => {
    const objects = [], labels = []
    // row 0: each model, side on to the camera, parked along the kerb
    CAR_MODELS.forEach((m, i) => {
      const x = -9 + i * 6
      objects.push(carObject(i, 0, m.taxi ? 0xf2c418 : COLORS[i], x, 0, i % 2 ? Math.PI / 2 : -Math.PI / 2))
      labels.push({ x, y: 2.2, z: 0, text: `${m.name}\n${buildCar(i, 0).triangles} tris` })
    })
    // row 1: the hatch in the city's colours, nose to tail
    COLORS.forEach((c, k) => objects.push(carObject(0, 0, c, -12 + k * 4.6, -5, Math.PI / 2)))
    // row 2: every model at its three levels of detail
    CAR_MODELS.forEach((m, i) => {
      for (let lod = 0; lod < 3; lod++) {
        const x = -14 + i * 7.5, z = -12 - lod * 5
        objects.push(carObject(i, lod, COLORS[(i + 1) % COLORS.length], x, z, 0.6))
        labels.push({ x: x + 2, y: 1.2, z, text: `LOD ${lod}: ${buildCar(i, lod).triangles}` })
      }
    })
    return { objects, labels }
  }, [])
  return (
    <>
      {objects.map((o, i) => (
        <primitive key={i} object={o} />
      ))}
      {labels.map((l, i) => (
        <Html key={i} position={[l.x, l.y, l.z]} center style={{ whiteSpace: 'pre', textAlign: 'center', font: '12px system-ui', color: '#222', background: 'rgba(255,255,255,0.75)', padding: '2px 6px', borderRadius: 4, pointerEvents: 'none' }}>
          {l.text}
        </Html>
      ))}
    </>
  )
}

/** window.__carlabView(px, py, pz, tx, ty, tz): put the camera somewhere exact (for checking views). */
function ViewHook() {
  const { camera, controls } = useThree()
  window.__carlabView = (px, py, pz, tx, ty, tz) => {
    camera.position.set(px, py, pz)
    controls?.target.set(tx, ty, tz)
    controls?.update()
  }
  return null
}

function Road() {
  return (
    <>
      <mesh rotation-x={-Math.PI / 2} receiveShadow>
        <planeGeometry args={[80, 60]} />
        <meshStandardMaterial color={0x2a2a2e} roughness={0.95} />
      </mesh>
      <mesh position={[0, 0.08, 3]} receiveShadow castShadow>
        <boxGeometry args={[80, 0.16, 3]} />
        <meshStandardMaterial color={0xb8b2a6} roughness={0.9} />
      </mesh>
    </>
  )
}

export default function CarLab() {
  const sun = SUN_DIR.clone().multiplyScalar(60)
  return (
    <>
      <Canvas shadows camera={{ fov: 40, position: [6, 3.2, 11], near: 0.1, far: 500 }} style={{ position: 'fixed', inset: 0 }} gl={{ antialias: true }}>
        <color attach="background" args={[FOG_COLOR]} />
        <fog attach="fog" args={[FOG_COLOR, 80, 300]} />
        <hemisphereLight args={['#c4d8ff', '#9a7a5a', 1.05]} />
        <ambientLight intensity={0.15} />
        <directionalLight position={[sun.x, Math.max(25, sun.y), sun.z]} color={SUN_COLOR} intensity={3} castShadow shadow-mapSize={[2048, 2048]} shadow-camera-left={-30} shadow-camera-right={30} shadow-camera-top={30} shadow-camera-bottom={-30} shadow-bias={-0.0005} />
        <Road />
        <Scene />
        <OrbitControls makeDefault target={[0, 0.7, 0]} maxPolarAngle={Math.PI * 0.49} />
        <ViewHook />
      </Canvas>
      <div style={{ position: 'fixed', left: 12, top: 10, font: '13px system-ui', color: '#222', background: 'rgba(255,255,255,0.8)', padding: '6px 10px', borderRadius: 6 }}>Car lab · drag to orbit, scroll to zoom</div>
    </>
  )
}
