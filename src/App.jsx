import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { Canvas, useThree } from '@react-three/fiber'
import { PerformanceMonitor } from '@react-three/drei'
import { EffectComposer, N8AO, Bloom, Vignette, ToneMapping, SMAA } from '@react-three/postprocessing'
import { ToneMappingMode } from 'postprocessing'
import { GradeEffect } from './post/grade.js'
import { onTimeChange } from './world/env.js'
import { HILL_DETAIL } from './world/hills/hillShader.js'
import * as THREE from 'three'
import Terrain from './world/Terrain.jsx'
import Water from './world/Water.jsx'
import Sky from './world/Sky.jsx'
import City from './world/City.jsx'
import HillCrowns from './world/hills/HillCrowns.jsx'
import Bike from './Bike.jsx'
import BikeShowcase from './BikeShowcase.jsx'
import TrafficView from './traffic/TrafficView.jsx'
import DeliveryMarkers from './delivery/DeliveryMarkers.jsx'
import CombatFX from './combat/CombatFX.jsx'
import Lights from './Lights.jsx'
import HUD from './ui/HUD.jsx'
import { QUALITY_LEVELS, AUTO_START, AUTO_FALLBACK, loadQuality, saveQuality } from './quality.js'

// The revamp's capture harness (src/dev/): in development and in the profiling build
// (`npm run build:profile`, Rio-Revamp.md P0) only; a release build leaves it out.
const PROFILE = import.meta.env.DEV || import.meta.env.MODE === 'profile'
const RevampHarness = PROFILE ? lazy(() => import('./dev/RevampHarness.jsx')) : null
const revampParams = PROFILE ? new URLSearchParams(window.location.search) : null
const hideRevampHud = revampParams?.has('revamp') && revampParams.get('hud') !== '1'
const showRevampHarness = revampParams?.has('revamp') || revampParams?.get('stats') === '1'
const initialQuality = () => {
  const requested = revampParams?.get('quality')
  return requested && QUALITY_LEVELS[requested] ? requested : loadQuality()
}

function MobileCamera() {
  const { camera, size } = useThree()
  useEffect(() => {
    const touch = window.matchMedia('(any-pointer: coarse)').matches || navigator.maxTouchPoints > 0
    // Crop a little of the peripheral view on wide phone screens.
    camera.zoom = touch && size.width > size.height ? 1.08 : 1
    camera.updateProjectionMatrix()
  }, [camera, size.width, size.height])
  return null
}

// Applies the parts of a quality level that R3F doesn't handle by itself, and
// reports when the machine can't hold ~30 fps (used by the Auto setting: Medium's look is worth a frame rate in the 30s).
function QualitySync({ composer, shadowType, onDecline }) {
  const dpr = useThree((s) => s.viewport.dpr)
  const gl = useThree((s) => s.gl)
  const scene = useThree((s) => s.scene)
  // The post-processing buffers only follow canvas size, not pixel ratio.
  useEffect(() => { composer.current?.setSize() }, [composer, dpr])
  // The shadow filter is compiled into every lit material's shader.
  useEffect(() => {
    gl.shadowMap.type = shadowType
    gl.shadowMap.needsUpdate = true
    scene.traverse((o) => {
      if (!o.material) return
      for (const m of Array.isArray(o.material) ? o.material : [o.material]) m.needsUpdate = true
    })
  }, [gl, scene, shadowType])
  return <PerformanceMonitor bounds={() => [30, Infinity]} onDecline={onDecline} />
}

export default function App() {
  const composer = useRef()
  // colour grading per time of day (post/grade.js), one effect kept for the page's life
  const [grade] = useState(() => new GradeEffect())
  useEffect(() => onTimeChange((t, p) => grade.set(p.grade)), [grade])
  // `quality` is the player's choice; `level` is what is actually running
  // (they differ only on Auto, which starts at medium and can fall back to low).
  const [quality, setQuality] = useState(initialQuality)
  const [autoLevel, setAutoLevel] = useState(AUTO_START)
  const level = quality === 'auto' ? autoLevel : quality
  const q = QUALITY_LEVELS[level]
  useEffect(() => { HILL_DETAIL.value = q.hillDetail ?? 1 }, [q]) // the forest's single crowns (hills/hillShader.js)
  const dpr = Math.min(window.devicePixelRatio || 1, q.maxDpr)
  const chooseQuality = (choice) => {
    saveQuality(choice)
    setQuality(choice)
    setAutoLevel(AUTO_START) // re-measure when switching back to Auto
  }

  useEffect(() => {
    let frame
    const refreshViewport = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        const viewport = document.querySelector('meta[name="viewport"]')
        // Reassert cover after rotation/tab restoration so iOS browsers
        // that observe viewport mutations refresh their native safe-area layout.
        if (viewport) viewport.setAttribute('content', 'width=device-width, initial-scale=1.0, viewport-fit=cover')
      })
    }
    const visible = () => { if (!document.hidden) refreshViewport() }
    const landscape = window.matchMedia('(orientation: landscape)')
    refreshViewport()
    landscape.addEventListener('change', refreshViewport)
    window.addEventListener('pageshow', refreshViewport)
    document.addEventListener('visibilitychange', visible)
    return () => {
      cancelAnimationFrame(frame)
      landscape.removeEventListener('change', refreshViewport)
      window.removeEventListener('pageshow', refreshViewport)
      document.removeEventListener('visibilitychange', visible)
    }
  }, [])

  return (
    <>
      <Canvas
        className="game-canvas"
        style={{ position: 'fixed', inset: 0 }}
        shadows={{ type: q.shadowType }}
        dpr={dpr}
        gl={{ antialias: false, powerPreference: 'high-performance', stencil: true }}
        camera={{ fov: 60, near: 0.5, far: 12000, position: [0, 400, 1500] }}
      >
        <MobileCamera />
        <QualitySync composer={composer} shadowType={q.shadowType} onDecline={() => setAutoLevel(AUTO_FALLBACK)} />
        <Sky />
        <Lights shadowMapSize={q.shadowMap} />
        <Terrain />
        <Water />
        <City />
        <HillCrowns />
        <Bike />
        <BikeShowcase />
        <TrafficView />
        <DeliveryMarkers />
        <CombatFX />
        <EffectComposer ref={composer} multisampling={0} disableNormalPass stencilBuffer>
          {/* ambient occlusion in metres, half resolution, before the bloom and tone mapping */}
          {q.ao ? <N8AO halfRes aoRadius={1.6} distanceFalloff={0.6} intensity={2.4} aoSamples={8} denoiseSamples={4} denoiseRadius={8} /> : <></>}
          <Bloom mipmapBlur intensity={0.7} luminanceThreshold={0.85} luminanceSmoothing={0.2} />
          <Vignette offset={0.25} darkness={0.55} />
          <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
          <primitive object={grade} dispose={null} />
          <SMAA preset={q.smaa} />
        </EffectComposer>
        {showRevampHarness && <Suspense fallback={null}><RevampHarness quality={level} composer={composer} /></Suspense>}
      </Canvas>
      {!hideRevampHud && <HUD quality={quality} level={level} onQuality={chooseQuality} />}
    </>
  )
}
