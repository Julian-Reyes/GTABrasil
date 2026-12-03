// A test scene for the trees (open the game with ?treelab): the city's
// current tree beside the five new species, a row of variants of each, and
// each species at its three levels of detail, with orbit controls, wind and
// triangle counts. Nothing here touches the city.
import { useMemo } from 'react'
import { Canvas, useFrame } from '@react-three/fiber'
import { OrbitControls, Html } from '@react-three/drei'
import * as THREE from 'three'
import { buildTree, SPECIES } from './treeGen.js'
import { treeMaterials, updateTreeWind, treeWind } from './treeMaterials.js'
import { roundTreeGeo, propMaterial } from '../propParts.js'
import { SUN_DIR, SUN_COLOR, FOG_COLOR } from '../env.js'

const NEW = ['sibipiruna', 'flamboyant', 'ipe', 'amendoeira', 'palm']
// the foliage bodies sit inside the leaf cards, so they're painted the leaves' average colour
export const FOLIAGE = { sibipiruna: 0x5c8040, flamboyant: 0x617c3c, ipe: 0xb8901e, amendoeira: 0x4e7636, palm: 0x6e5a3a }
const CARD_TINT = { sibipiruna: 0xffffff, flamboyant: 0xffffff, ipe: 0xffffff, amendoeira: 0xffffff, palm: 0xf2f4e8 }

/** One tree as three instanced meshes (count 1), the way the city would draw them. */
function treeObjects(species, seed, lod, x, z, rnd) {
  const m = treeMaterials()
  const t = buildTree(species, seed, lod)
  const group = new THREE.Group()
  const ry = rnd() * Math.PI * 2
  const s = 0.9 + rnd() * 0.25
  const add = (geometry, material, color, cast = true) => {
    if (!geometry) return
    const mesh = new THREE.InstancedMesh(geometry, material, 1)
    mesh.setMatrixAt(0, new THREE.Matrix4().compose(new THREE.Vector3(x, 0, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), ry), new THREE.Vector3(s, s * (0.92 + rnd() * 0.16), s)))
    mesh.setColorAt(0, new THREE.Color(color).offsetHSL((rnd() - 0.5) * 0.02, (rnd() - 0.5) * 0.08, (rnd() - 0.5) * 0.05))
    mesh.castShadow = cast
    mesh.receiveShadow = true
    if (material === m.cards) mesh.customDepthMaterial = m.cardDepth
    group.add(mesh)
  }
  add(t.wood, m.wood, 0xffffff)
  add(t.canopy, m.canopy, FOLIAGE[species])
  add(t.cards, m.cards, CARD_TINT[species])
  return { group, triangles: t.triangles, height: t.height * s }
}

function Scene() {
  const { objects, labels } = useMemo(() => {
    const objects = [], labels = []
    let seed = 1
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
    // row 0: the current tree, then the five species
    const oldGeo = roundTreeGeo()
    const old = new THREE.InstancedMesh(oldGeo, propMaterial(), 1)
    old.setMatrixAt(0, new THREE.Matrix4().makeTranslation(-18, 0, 0))
    old.setColorAt(0, new THREE.Color(0x356b2c))
    old.castShadow = true
    objects.push(old)
    labels.push({ x: -18, y: 9, z: 0, text: `Current tree\n${oldGeo.attributes.position.count / 3} tris` })
    NEW.forEach((sp, i) => {
      const x = -4 + i * 16
      const t = treeObjects(sp, 1, 0, x, 0, rnd)
      objects.push(t.group)
      labels.push({ x, y: t.height + 2.5, z: 0, text: `${SPECIES[sp].name}\n${t.triangles} tris` })
    })
    // row 1: four more of each, from other seeds: height, crown, branching and colour all vary
    NEW.forEach((sp, i) => {
      for (let v = 0; v < 4; v++) {
        const t = treeObjects(sp, 2 + v, 0, -8 + i * 16 + (v % 2) * 8, -20 - Math.floor(v / 2) * 12, rnd)
        objects.push(t.group)
      }
    })
    labels.push({ x: -22, y: 2, z: -26, text: 'Variants →' })
    // row 2: each species at its three levels of detail
    NEW.forEach((sp, i) => {
      for (let lod = 0; lod < 3; lod++) {
        const x = -10 + i * 16 + lod * 6
        const t = treeObjects(sp, 1, lod, x, -52, rnd)
        objects.push(t.group)
        labels.push({ x, y: t.height + 1.5, z: -52, text: `LOD ${lod}\n${t.triangles}` })
      }
    })
    labels.push({ x: -22, y: 2, z: -52, text: 'Levels of detail →' })
    return { objects, labels }
  }, [])

  useFrame(({ clock }) => updateTreeWind(clock.elapsedTime))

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

function Ground() {
  const material = useMemo(() => {
    const m = new THREE.MeshStandardMaterial({ color: 0x6f8f4a, roughness: 1 })
    return m
  }, [])
  return (
    <mesh rotation-x={-Math.PI / 2} receiveShadow material={material}>
      <circleGeometry args={[120, 48]} />
    </mesh>
  )
}

export default function TreeLab() {
  const sun = SUN_DIR.clone().multiplyScalar(80)
  return (
    <>
      <Canvas shadows camera={{ fov: 45, position: [22, 9, 26], near: 0.5, far: 1000 }} style={{ position: 'fixed', inset: 0 }} gl={{ antialias: true }}>
        <color attach="background" args={[FOG_COLOR]} />
        <fog attach="fog" args={[FOG_COLOR, 120, 400]} />
        <hemisphereLight args={['#c4d8ff', '#9a7a5a', 1.05]} />
        <ambientLight intensity={0.15} />
        <directionalLight
          position={[sun.x, Math.max(30, sun.y), sun.z]}
          color={SUN_COLOR}
          intensity={3}
          castShadow
          shadow-mapSize={[2048, 2048]}
          shadow-camera-left={-60}
          shadow-camera-right={60}
          shadow-camera-top={60}
          shadow-camera-bottom={-60}
          shadow-bias={-0.0005}
        />
        <Ground />
        <Scene />
        <OrbitControls target={[24, 4, 0]} maxPolarAngle={Math.PI * 0.49} />
      </Canvas>
      <div style={{ position: 'fixed', left: 12, top: 10, font: '13px system-ui', color: '#222', background: 'rgba(255,255,255,0.8)', padding: '6px 10px', borderRadius: 6 }}>
        Tree lab · drag to orbit, scroll to zoom ·{' '}
        <label>
          wind <input type="range" min="0" max="3" step="0.1" defaultValue="1" onChange={(e) => (treeWind.uStrength.value = +e.target.value)} />
        </label>
      </div>
    </>
  )
}
