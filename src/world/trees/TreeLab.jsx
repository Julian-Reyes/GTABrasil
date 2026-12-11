// A test scene for the trees (open the game with ?treelab): the city's
// old tree beside the current species, a row of variants of each, and
// each species at its three levels of detail, with orbit controls, wind and
// triangle counts. Nothing here touches the city.
import { useMemo } from 'react'
import { Canvas, useFrame } from '@react-three/fiber'
import { OrbitControls, Html } from '@react-three/drei'
import * as THREE from 'three'
import { buildTree, SPECIES } from './treeGen.js'
import { treeMaterials, updateTreeWind, treeWind } from './treeMaterials.js'
import { roundTreeGeo, propMaterial } from '../propParts.js'
import { mulberry32 } from '../terrain.js'
import { SUN_DIR, SUN_COLOR, FOG_COLOR, FOG, TIMES, timeOfDay } from '../env.js'
import { skyEnvironment } from '../skyEnvironment.js'
import Sky from '../Sky.jsx'

const SPECIES_ORDER = Object.keys(SPECIES)

/** One tree, instanced the same way as in the city. */
function treeObjects(species, seed, lod, x, z) {
  const m = treeMaterials()
  const t = buildTree(species, seed, lod)
  const group = new THREE.Group()
  const rnd = mulberry32(seed * 839 + species.length * 173)
  const ry = rnd() * Math.PI * 2
  const s = 0.9 + rnd() * 0.25
  const matrix = new THREE.Matrix4().compose(
    new THREE.Vector3(x, 0, z),
    new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), ry),
    new THREE.Vector3(s, s * (0.92 + rnd() * 0.16), s),
  )
  const cluster = lod !== 0 && species !== 'palm'
  const add = (geometry, material, depth) => {
    if (!geometry) return
    const mesh = new THREE.InstancedMesh(geometry, material, 1)
    mesh.setMatrixAt(0, matrix)
    mesh.setColorAt(0, new THREE.Color().multiplyScalar(0.95 + rnd() * 0.05))
    mesh.castShadow = true
    mesh.receiveShadow = true
    mesh.customDepthMaterial = depth
    group.add(mesh)
  }
  add(t.wood, m.wood, m.woodDepth)
  add(t.canopy, m.canopy, m.woodDepth)
  add(t.cards, cluster ? m.clusterCards : m.cards, cluster ? m.clusterDepth : m.cardDepth)
  return { group, triangles: t.triangles, height: t.height * s }
}

function Scene({ species, lod }) {
  const { objects, labels } = useMemo(() => {
    const objects = [], labels = []
    if (species) {
      const t = treeObjects(species, 1, lod, 0, 0)
      return { objects: [t.group], labels }
    }
    // row 0: the old tree and the current species
    const oldGeo = roundTreeGeo()
    const old = new THREE.InstancedMesh(oldGeo, propMaterial(), 1)
    old.setMatrixAt(0, new THREE.Matrix4().makeTranslation(-18, 0, 0))
    old.setColorAt(0, new THREE.Color(0x356b2c))
    old.castShadow = true
    objects.push(old)
    labels.push({ x: -18, y: 9, z: 0, text: `Old tree\n${oldGeo.attributes.position.count / 3} tris` })
    SPECIES_ORDER.forEach((sp, i) => {
      const x = -4 + i * 16
      const t = treeObjects(sp, 1, 0, x, 0)
      objects.push(t.group)
      labels.push({ x, y: t.height + 2.5, z: 0, text: `${SPECIES[sp].name}\n${t.triangles} tris` })
    })
    // row 1: four more of each, from other seeds: height, crown, branching and colour all vary
    SPECIES_ORDER.forEach((sp, i) => {
      for (let v = 0; v < 4; v++) {
        const t = treeObjects(sp, 2 + v, 0, -8 + i * 16 + (v % 2) * 8, -20 - Math.floor(v / 2) * 12)
        objects.push(t.group)
      }
    })
    labels.push({ x: -22, y: 2, z: -26, text: 'Variants →' })
    // One row per LOD so silhouettes can be compared without overlapping.
    SPECIES_ORDER.forEach((sp, i) => {
      for (let lod = 0; lod < 3; lod++) {
        const x = -4 + i * 16, z = -52 - lod * 15
        const t = treeObjects(sp, 1, lod, x, z)
        objects.push(t.group)
        labels.push({ x, y: t.height + 1.5, z, text: `LOD ${lod}\n${t.triangles}` })
      }
    })
    labels.push({ x: -22, y: 2, z: -52, text: 'Levels of detail →' })
    return { objects, labels }
  }, [species, lod])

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
  const query = new URLSearchParams(window.location.search)
  const selection = query.get('treelab')
  const species = SPECIES_ORDER.includes(selection) ? selection : null
  const requestedLod = Number(query.get('lod'))
  const lod = [0, 1, 2].includes(requestedLod) ? requestedLod : 0
  const preset = TIMES[timeOfDay]
  const environment = useMemo(() => skyEnvironment(), [])
  const sun = SUN_DIR.clone().multiplyScalar(80)
  const distance = [12, 80, 240][lod]
  const angle = Math.atan2(SUN_DIR.z, SUN_DIR.x) + (query.has('backlit') ? Math.PI - 0.22 : 0.92)
  const position = species ? [Math.cos(angle) * distance, 1.65, Math.sin(angle) * distance] : [30, 19, 78]
  const target = species ? [0, SPECIES[species].height[0] * 0.72, 0] : [30, 4, 0]
  const shadowSize = species ? 12 : 83
  return (
    <>
      <Canvas
        shadows
        camera={{ fov: 45, position, near: 0.5, far: 1500 }}
        style={{ position: 'fixed', inset: 0 }}
        gl={{ antialias: true }}
        onCreated={({ scene }) => { scene.environmentIntensity = preset.env }}
      >
        <color attach="background" args={[FOG_COLOR]} />
        <fog attach="fog" args={[FOG_COLOR, FOG.near, FOG.far]} />
        <primitive attach="environment" object={environment} />
        <hemisphereLight args={preset.hemi} />
        <ambientLight intensity={preset.ambient} />
        <directionalLight
          position={sun}
          color={SUN_COLOR}
          intensity={preset.sunIntensity}
          castShadow
          shadow-mapSize={[2048, 2048]}
          shadow-camera-left={-shadowSize}
          shadow-camera-right={shadowSize}
          shadow-camera-top={shadowSize}
          shadow-camera-bottom={-shadowSize}
          shadow-bias={-0.0005}
          shadow-normalBias={0.04}
        />
        <Sky />
        <Ground />
        <Scene species={species} lod={lod} />
        <OrbitControls target={target} maxPolarAngle={Math.PI * 0.65} />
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
