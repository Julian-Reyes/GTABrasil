import { useRef, useEffect } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { SUN_DIR, SUN_COLOR, FOG_COLOR, FOG, onTimeChange } from './world/env.js'
import { game } from './game.js'
import { skyEnvironment } from './world/skyEnvironment.js'
import { BEACH_SHADOW_LAYER, NEAR_LAYER, NEAR_SHADOW_DEPTH, beachShadowTexel } from './world/nearShadow.js'
import { coastKindAt } from './world/coast.js'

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
// the near cascade (world/nearShadow.js): the moving things within NEAR_SIZE metres, redrawn every frame
const NEAR_SIZE = 42
const NEAR_DISTANCE = 300
const nearCenter = new THREE.Vector3()
// three's shadow pass tests layers against the camera it's given (the view's), so Lights wraps it to draw
// each map with a stand-in that sees only its own casters: the far map layer 0, the near one NEAR_LAYER.
const farView = new THREE.Camera()
const nearView = new THREE.Camera()
nearView.layers.set(NEAR_LAYER)
nearView.layers.enable(BEACH_SHADOW_LAYER)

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
  const near = useRef()
  const hemi = useRef()
  const ambient = useRef()
  const stale = useRef(true)
  const { scene, gl, camera } = useThree()
  useEffect(() => {
    scene.fog = new THREE.Fog(FOG_COLOR, FOG.near, FOG.far)
    scene.add(sun.current.target)
    // sky light: every standard material is lit by the painted sky and reflects it (three prefilters it)
    scene.environment = skyEnvironment()
    // each light's map keeps its own schedule (shadow.needsUpdate, set below): the sun's when it has to
    // move, the near one every frame; each drawn with its own stand-in camera
    const n = near.current
    const sm = gl.shadowMap
    sm.autoUpdate = true
    sun.current.shadow.autoUpdate = false
    n.shadow.autoUpdate = false
    const draw = sm.render
    const farList = [sun.current], nearList = [n]
    sm.render = function (lights, sc) {
      if (lights.includes(sun.current)) draw.call(sm, farList, sc, farView)
      if (lights.includes(n)) draw.call(sm, nearList, sc, nearView)
    }
    scene.add(n.target)
    n.shadow.camera.left = n.shadow.camera.bottom = -NEAR_SIZE
    n.shadow.camera.right = n.shadow.camera.top = NEAR_SIZE
    n.shadow.camera.updateProjectionMatrix()
    camera.layers.enable(NEAR_LAYER)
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
    return () => { off(); scene.environment = null; camera.layers.disable(NEAR_LAYER); delete sm.render; scene.remove(n.target) }
  }, [scene, gl, camera])

  // The map size comes from the quality level; three.js only allocates the map
  // once, so drop the old one and let the next frame rebuild and redraw it.
  useEffect(() => {
    const shadow = sun.current.shadow
    shadow.mapSize.set(shadowMapSize, shadowMapSize)
    if (shadow.map) {
      shadow.map.dispose()
      shadow.map = null
    }
    const ns = near.current.shadow
    const nearSize = Math.max(1024, shadowMapSize / 2)
    ns.mapSize.set(nearSize, nearSize)
    if (ns.map) {
      ns.map.dispose()
      ns.map = null
    }
    stale.current = true
  }, [shadowMapSize])

  useFrame(() => {
    const title = game.phase === 'title'
    const focus = title ? TITLE_FOCUS : game.pos
    if (gl.shadowMap.needsUpdate) { stale.current = true; gl.shadowMap.needsUpdate = false } // (a new shadow filter: QualitySync)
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
    s.shadow.needsUpdate = true
  })

  // The near cascade, after everything has moved this frame (priority between the scene's 0 and the
  // composer's render at 1): follows the rider, snapped to its texels so edges don't crawl, redrawn each frame.
  useFrame(() => {
    const n = near.current
    if (!n.castShadow) return
    const viewOnSand = camera.position.y < 7 && coastKindAt(camera.position.x, camera.position.z) === 'sand'
    const focus = game.phase === 'title' ? TITLE_FOCUS
      : viewOnSand && camera.position.distanceToSquared(game.pos) > 24 ** 2 ? camera.position : game.pos
    const onSand = viewOnSand || coastKindAt(focus.x, focus.z) === 'sand'
    // At low sun the beach projects to a shallow strip in light space. Spend
    // more of the existing map on it, while keeping the city's taller frustum.
    const width = onSand ? 30 : NEAR_SIZE
    const height = onSand ? 8 + 26 * SUN_DIR.y : NEAR_SIZE
    const cam = n.shadow.camera
    if (cam.right !== width || cam.top !== height) {
      cam.left = -width
      cam.right = width
      cam.top = height
      cam.bottom = -height
      cam.updateProjectionMatrix()
    }
    const texel = beachShadowTexel.value.set(2 * width / n.shadow.mapSize.x, 2 * height / n.shadow.mapSize.y)
    nearCenter.copy(focus)
      .addScaledVector(lightRight, snapOffset(focus.dot(lightRight), texel.x))
      .addScaledVector(lightUp, snapOffset(focus.dot(lightUp), texel.y))
    n.target.position.copy(nearCenter)
    n.position.copy(nearCenter).addScaledVector(SUN_DIR, NEAR_DISTANCE)
    n.shadow.needsUpdate = true
  }, 0.5)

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
      {/* the near cascade: no light of its own, only a shadow multiplied into the sun's (world/nearShadow.js) */}
      <directionalLight
        ref={near}
        intensity={0}
        castShadow
        shadow-camera-near={1}
        shadow-camera-far={1 + NEAR_SHADOW_DEPTH}
        shadow-bias={-0.0004}
        shadow-normalBias={0.04}
        shadow-radius={2}
      />
    </>
  )
}
