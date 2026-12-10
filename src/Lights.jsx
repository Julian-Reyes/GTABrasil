import { useRef, useEffect } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { SUN_DIR, SUN_COLOR, FOG_COLOR, FOG, onTimeChange } from './world/env.js'
import { game } from './game.js'
import { skyEnvironment } from './world/skyEnvironment.js'

// The sun never moves and every shadow caster is static, so the shadow map is
// only re-rendered when the area it covers has to shift: once on the title
// screen, and every REDRAW_DIST metres of riding. The frustum is padded by
// that distance so coverage around the rider never drops below ~450 m (the
// sun is low, so towers throw long shadows across the streets).
// Moving objects don't cast into it (they would freeze between redraws); the
// bike gets a cheap blob shadow instead (see Bike.jsx).
const TITLE_SIZE = 2200
const RIDE_SIZE = 520
const REDRAW_DIST = 64
const SUN_DISTANCE = 1500
const TITLE_FOCUS = new THREE.Vector3(0, 0, -300)

// Shadow camera axes (same basis lookAt() builds), used to snap the map centre
// to whole texels so shadow edges don't crawl each time it is re-centred.
// Rebuilt when the time of day moves the sun (or the moon).
const lightRight = new THREE.Vector3()
const lightUp = new THREE.Vector3()
function lightBasis() {
  lightRight.crossVectors(new THREE.Vector3(0, 1, 0), SUN_DIR).normalize()
  lightUp.crossVectors(SUN_DIR, lightRight)
}
const center = new THREE.Vector3()
const snapOffset = (v, texel) => Math.round(v / texel) * texel - v

export default function Lights({ shadowMapSize = 2048 }) {
  const sun = useRef()
  const hemi = useRef()
  const ambient = useRef()
  const stale = useRef(true)
  const { scene, gl } = useThree()
  useEffect(() => {
    scene.fog = new THREE.Fog(FOG_COLOR, FOG.near, FOG.far)
    scene.add(sun.current.target)
    // sky light: every standard material is lit by the painted sky and reflects it (three prefilters it)
    scene.environment = skyEnvironment()
    gl.shadowMap.autoUpdate = false
    gl.shadowMap.needsUpdate = true
    // golden hour or night (env.js): the lights, the fog, the exposure, and a fresh shadow map from the new direction
    const off = onTimeChange((_, p) => {
      lightBasis()
      scene.fog.color.copy(FOG_COLOR)
      scene.fog.near = FOG.near
      scene.fog.far = FOG.far
      sun.current.color.copy(SUN_COLOR)
      sun.current.intensity = p.sunIntensity
      hemi.current.color.set(p.hemi[0])
      hemi.current.groundColor.set(p.hemi[1])
      hemi.current.intensity = p.hemi[2]
      ambient.current.intensity = p.ambient
      scene.environmentIntensity = p.env
      stale.current = true
    })
    return () => { off(); gl.shadowMap.autoUpdate = true; scene.environment = null }
  }, [scene, gl])

  // The map size comes from the quality level; three.js only allocates the map
  // once, so drop the old one and let the next frame rebuild and redraw it.
  useEffect(() => {
    const shadow = sun.current.shadow
    shadow.mapSize.set(shadowMapSize, shadowMapSize)
    if (shadow.map) {
      shadow.map.dispose()
      shadow.map = null
    }
    stale.current = true
  }, [shadowMapSize])

  useFrame(() => {
    const title = game.phase === 'title'
    const focus = title ? TITLE_FOCUS : game.pos
    const size = title ? TITLE_SIZE : RIDE_SIZE
    const s = sun.current
    const cam = s.shadow.camera
    const resized = cam.right !== size
    if (!resized && !stale.current && focus.distanceToSquared(center) < REDRAW_DIST * REDRAW_DIST) return

    if (resized) {
      cam.left = -size
      cam.right = size
      cam.top = size
      cam.bottom = -size
      cam.updateProjectionMatrix()
    }
    stale.current = false
    const texel = (2 * size) / shadowMapSize
    center.copy(focus)
      .addScaledVector(lightRight, snapOffset(focus.dot(lightRight), texel))
      .addScaledVector(lightUp, snapOffset(focus.dot(lightUp), texel))
    s.target.position.copy(center)
    s.position.copy(center).addScaledVector(SUN_DIR, SUN_DISTANCE)
    gl.shadowMap.needsUpdate = true
  })

  return (
    <>
      <hemisphereLight ref={hemi} args={['#c4d8ff', '#9a7a5a', 1.05]} />
      <ambientLight ref={ambient} intensity={0.15} />
      <directionalLight
        ref={sun}
        color={SUN_COLOR}
        intensity={3.2}
        castShadow
        shadow-camera-near={10}
        shadow-camera-far={4000}
        shadow-bias={-0.0006}
        shadow-normalBias={0.6}
      />
    </>
  )
}
