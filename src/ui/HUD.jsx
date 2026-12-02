import { useEffect, useRef, useState } from 'react'
import { game, startRide, cycleView, keys } from '../game.js'
import { coastZ, favelaAt } from '../world/terrain.js'
import { terrainAt, allSolids } from '../world/collide.js'
import { coastKindAt } from '../world/coast.js'
import { bikeAudio } from '../bike/bikeAudio.js'
import { ENGINE } from '../bike/tuning.js'
import TouchControls from './TouchControls.jsx'
import { resetTouchInput } from '../input.js'
import { QUALITY_LEVELS, QUALITY_CHOICES } from '../quality.js'

// ---------- minimap ----------------------------------------------------------
// A street map of the whole ridable area, baked once into a canvas the first
// time the ride starts (City.jsx has registered the buildings by then), then
// drawn north-up around the rider.
const MM = 180
const VIEW = 520 // metres shown across the minimap
const BAKE = { x0: -3300, x1: 2500, z0: -2300, z1: 1000, mpp: 4 } // metres per pixel
const SOLID_COLORS = { building: '#6b655c', house: '#9a5a3c', wall: '#55504a' }
const COAST_COLORS = { sand: [236, 214, 162], calcadao: [222, 220, 212], bike: [190, 90, 70], road: [150, 148, 144], median: [130, 165, 110], sidewalk: [214, 208, 196] }
function bakeMinimap() {
  const w = Math.round((BAKE.x1 - BAKE.x0) / BAKE.mpp)
  const h = Math.round((BAKE.z1 - BAKE.z0) / BAKE.mpp)
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const ctx = c.getContext('2d')
  const img = ctx.createImageData(w, h)
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const x = BAKE.x0 + (i + 0.5) * BAKE.mpp
      const z = BAKE.z0 + (j + 0.5) * BAKE.mpp
      const y = terrainAt(x, z)
      const coast = Math.abs(coastZ(x) - z) < 130 ? coastKindAt(x, z) : ''
      let r, g, b
      if (coast && y > -0.2) [r, g, b] = COAST_COLORS[coast]
      else if (y < 0) { const k = Math.min(1, -y / 30); r = 40 - 20 * k; g = 150 - 60 * k; b = 170 - 30 * k }
      else if (coastZ(x) - z < 60.5 && y < 5) { r = 236; g = 214; b = 162 }
      else if (favelaAt(x, z)) { r = 176; g = 120; b = 88 }
      else if (y < 22) { r = 196; g = 190; b = 178 } // streets: everything not built on
      else { const k = Math.min(1, y / 800); r = 60 + 120 * k; g = 105 + 90 * k; b = 55 + 110 * k }
      const o = (j * w + i) * 4
      img.data[o] = r; img.data[o + 1] = g; img.data[o + 2] = b; img.data[o + 3] = 235
    }
  ctx.putImageData(img, 0, 0)
  for (const s of allSolids()) {
    const fill = SOLID_COLORS[s.kind]
    if (!fill) continue // trees and poles are too small to show
    ctx.fillStyle = fill
    // world (lx, lz) -> (x, z) is [c s; -s c], which is a canvas transform of the same form
    ctx.setTransform(s.c / BAKE.mpp, -s.s / BAKE.mpp, s.s / BAKE.mpp, s.c / BAKE.mpp, (s.x - BAKE.x0) / BAKE.mpp, (s.z - BAKE.z0) / BAKE.mpp)
    ctx.fillRect(-s.hx, -s.hz, s.hx * 2, s.hz * 2)
  }
  return c
}

function Minimap() {
  const ref = useRef()
  useEffect(() => {
    let bg = null
    const ctx = ref.current.getContext('2d')
    let raf
    const draw = () => {
      raf = requestAnimationFrame(draw)
      if (game.phase === 'title') return
      if (!bg && allSolids().length) bg = bakeMinimap()
      if (!bg) return
      const span = VIEW / BAKE.mpp
      const cx = (game.pos.x - BAKE.x0) / BAKE.mpp
      const cz = (game.pos.z - BAKE.z0) / BAKE.mpp
      ctx.clearRect(0, 0, MM, MM)
      ctx.save()
      ctx.beginPath()
      ctx.arc(MM / 2, MM / 2, MM / 2 - 1, 0, Math.PI * 2)
      ctx.clip()
      ctx.fillStyle = '#2e6f7a'
      ctx.fillRect(0, 0, MM, MM)
      ctx.drawImage(bg, cx - span / 2, cz - span / 2, span, span, 0, 0, MM, MM)
      // heading arrow: forward is (sin h, cos h) in world x/z, and z points down the map
      ctx.translate(MM / 2, MM / 2)
      ctx.rotate(Math.atan2(Math.cos(game.heading), Math.sin(game.heading)) + Math.PI / 2)
      ctx.fillStyle = '#ffffff'
      ctx.strokeStyle = '#0b2540'
      ctx.lineWidth = 1.5
      ctx.beginPath()
      ctx.moveTo(0, -7)
      ctx.lineTo(5, 6)
      ctx.lineTo(0, 3)
      ctx.lineTo(-5, 6)
      ctx.closePath()
      ctx.fill()
      ctx.stroke()
      ctx.restore()
    }
    draw()
    return () => cancelAnimationFrame(raf)
  }, [])
  return (
    <div className="minimap">
      <canvas ref={ref} width={MM} height={MM} />
      <span className="n">N</span>
    </div>
  )
}

// ---------- HUD --------------------------------------------------------------
export default function HUD({ quality, level, onQuality }) {
  const [, setTick] = useState(0)
  const flashRef = useRef()
  const lastLandmark = useRef('')
  const [landmark, setLandmark] = useState({ name: '', key: 0 })
  const [touch, setTouch] = useState(() => window.matchMedia('(any-pointer: coarse)').matches || navigator.maxTouchPoints > 0)

  useEffect(() => {
    const detect = (e) => { if (e.pointerType === 'touch') setTouch(true) }
    window.addEventListener('pointerdown', detect)
    return () => window.removeEventListener('pointerdown', detect)
  }, [])

  useEffect(() => {
    let raf
    let acc = 0
    let last = performance.now()
    const loop = (now) => {
      const dt = (now - last) / 1000
      last = now
      game.messageT = Math.max(0, game.messageT - dt)
      game.flash = Math.max(0, game.flash - dt * 1.5)
      if (flashRef.current) flashRef.current.style.opacity = game.flash * 0.9
      if (game.landmark !== lastLandmark.current) {
        lastLandmark.current = game.landmark
        if (game.landmark) setLandmark((l) => ({ name: game.landmark, key: l.key + 1 }))
      }
      acc += dt
      if (acc > 0.08) {
        acc = 0
        setTick((t) => t + 1)
      }
      raf = requestAnimationFrame(loop)
    }
    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [])

  useEffect(() => {
    const onKey = (e) => {
      if (e.repeat) return
      if (e.code === 'KeyM') game.muted = !game.muted
      if (game.phase === 'riding') {
        if (e.code === 'KeyR') game.respawn = true
        if (e.code === 'KeyV') cycleView()
        if (e.code === 'Escape') { game.phase = 'title'; resetTouchInput(); keys.clear() }
      } else if (e.code === 'Enter') begin()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const begin = () => {
    bikeAudio.start() // starting to ride is the user gesture browsers require for sound
    keys.clear()
    startRide()
  }

  const g = game
  const riding = g.phase === 'riding'
  const revs = Math.max(0, Math.min(1, (g.rpm - ENGINE.idleRpm) / (ENGINE.redlineRpm - ENGINE.idleRpm)))

  return (
    <div className={`hud${touch ? ' touch-ui' : ''}`}>
      <div ref={flashRef} className="flash" />

      {g.phase === 'title' && (
        <div className="title">
          <div className="card">
            <div className="kicker">Rio de Janeiro · golden hour</div>
            <h1>Groundrunner</h1>
            <p className="sub">Ride a delivery motorcycle through Rio's South Zone: the beachfront at Copacabana and Ipanema, the streets around the Lagoa, up to the foot of the favelas on the hills.</p>
            <div className="buttons">
              <button className="primary" onClick={begin}>
                Ride <span>free ride · deliveries coming soon</span>
              </button>
            </div>
            <div className="quality" role="group" aria-label="Graphics quality">
              <span className="qlabel">Quality</span>
              {QUALITY_CHOICES.map((c) => (
                <button key={c} className={c === quality ? 'on' : ''} aria-pressed={c === quality} onClick={() => onQuality(c)}>
                  {c === 'auto' ? 'Auto' : QUALITY_LEVELS[c].label}
                </button>
              ))}
              {quality === 'auto' && <span className="qnote">running at {QUALITY_LEVELS[level].label}</span>}
            </div>
            {touch ? <div className="controls touch-instructions">
              <div>Drag the bottom stick sideways to steer.</div>
              <div>Hold Gas or Brake with your other thumb. Hold Brake when stopped to back up.</div>
              <div className="touchnote">Turn your phone sideways for a wider view.</div>
            </div> : <div className="controls">
              <div><kbd>W</kbd> / <kbd>↑</kbd> throttle · <kbd>S</kbd> / <kbd>↓</kbd> brake</div>
              <div>Hold brake when stopped to back up</div>
              <div><kbd>A</kbd><kbd>D</kbd> / <kbd>←</kbd><kbd>→</kbd> steer (hold for a tighter turn)</div>
              <div><kbd>V</kbd> camera · <kbd>R</kbd> respawn · <kbd>M</kbd> mute · <kbd>Esc</kbd> menu</div>
            </div>}
          </div>
        </div>
      )}

      {riding && (
        <>
          <div className="topleft">
            <div className="small">Free ride{!touch && ' · V camera · Esc for menu'}</div>
          </div>
          <Minimap />
          {touch && <>
            <div className="ride-toolbar">
              <button onClick={() => { resetTouchInput(); keys.clear(); g.phase = 'title' }}>Menu</button>
              <button onClick={() => { g.respawn = true }}>Respawn</button>
              <button onClick={cycleView}>Camera</button>
              <button aria-label={g.muted ? 'Unmute sound' : 'Mute sound'} aria-pressed={g.muted}
                onClick={() => { bikeAudio.start(); g.muted = !g.muted }}>{g.muted ? 'Unmute' : 'Mute'}</button>
            </div>
            <TouchControls />
          </>}
          <div key={landmark.key} className="landmark">{landmark.name}</div>
          {g.messageT > 0 && <div className="message">{g.message}</div>}
          <div className="gauges">
            <div className="g"><label>Speed</label><b>{Math.round(Math.abs(g.speed) * 3.6)}</b><i>km/h</i></div>
            <div className="g"><label>Gear</label><b>{g.speed < -0.05 ? 'R' : g.gear}</b></div>
            <div className="g rev">
              <label>Revs</label>
              <div className="bar"><div style={{ width: `${revs * 100}%` }} className={revs > 0.85 ? 'on' : ''} /></div>
            </div>
          </div>
        </>
      )}
    </div>
  )
}
