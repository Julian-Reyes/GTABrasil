import { useEffect, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { game, keys, startRide } from '../game.js'
import { coastPoint, coastAxes, N, roadLevel } from '../world/coast.js'
import { roomToWorld } from '../interiors/interiorPlan.js'
import { setTimeOfDay, timeOfDay } from '../world/env.js'

// Development-only, repeatable views. The ride position stays on a real road;
// the camera is locked after Bike's camera update so screenshots are comparable.
const coast = (t, n, lift = 0) => {
  const p = coastPoint(t, n)
  return [p.x, roadLevel(1, t) + lift, p.z]
}
const roadSpot = (t) => {
  const p = coastPoint(t, N.oceanRoad + 1.9)
  const a = coastAxes(t)
  return { x: p.x, z: p.z, heading: Math.atan2(a.tx, a.tz) }
}
const view = (label, t, eyeT, eyeN, eyeY, lookT, lookN, lookY, extra = {}) => ({
  label, spot: roadSpot(t), eye: coast(eyeT, eyeN, eyeY), look: coast(lookT, lookN, lookY), fov: 62, ...extra,
})

export const REVAMP_VIEWS = {
  'copa-city': view('Waterfront toward city', 180, 180, 64, 2.4, 195, 113, 12),
  'copa-ocean': view('Waterfront toward ocean', 180, 180, 78, 2.6, 180, 12, 1),
  'copa-street': view('Copacabana street and facades', 310, 305, 95, 2.2, 360, 111, 4),
  'copa-traffic': view('Waterfront traffic', 310, 290, 87, 5, 365, 76, 1.6),
  'copa-bike': view('Player bike closeup', 180, 174, 81, 2.3, 180, 74.5, 1.2, { fov: 48 }),
  'copa-person': view('Courier closeup', 180, 176, 79, 2.2, 180, 74.5, 1.4, { fov: 48, foot: true }),
  arpoador: {
    label: 'Pedra do Arpoador', spot: { x: -270, z: -22, heading: 0.9 },
    eye: [-266, 7, -16], look: [-150, 34, 115], fov: 62,
  },
  fort: {
    label: 'Forte de Copacabana', spot: { x: -24, z: -13, heading: 0.45 },
    eye: [-38, 6, -15], look: [25, 11, 83], fov: 58,
  },
  'night-street': view('Copacabana night street', 310, 305, 95, 2.2, 360, 111, 4, { time: 'night' }),
  'shop-interior': {
    label: 'Shop interior near Copacabana', spot: roadSpot(180),
    eye: null, look: null, fov: 64, foot: true, shop: true,
  },
  route: {
    label: 'Scripted Copacabana streaming route', spot: roadSpot(60),
    eye: null, look: null, fov: 62, route: true,
  },
}

const query = new URLSearchParams(window.location.search)
export const revampViewId = query.get('revamp')
export const revampView = REVAMP_VIEWS[revampViewId] || null
const showStats = query.get('stats') === '1'
const ROUTE_START = 60
const ROUTE_END = 470
const ROUTE_SPEED = 11

const round = (n, places = 1) => Number(n.toFixed(places))
const percentile = (sorted, q) => sorted[Math.min(sorted.length - 1, Math.floor((sorted.length - 1) * q))]

function report(samples, gl, viewId, quality) {
  const ms = samples.map((s) => s.ms).sort((a, b) => a - b)
  const mean = ms.length ? ms.reduce((a, b) => a + b, 0) / ms.length : 0
  const last = samples.at(-1)
  return {
    view: viewId || 'free', quality, timeOfDay,
    viewport: [gl.domElement.clientWidth, gl.domElement.clientHeight],
    pixelRatio: gl.getPixelRatio(), userAgent: navigator.userAgent,
    frames: ms.length,
    frameIntervalMs: ms.length ? {
      median: round(percentile(ms, 0.5)), p95: round(percentile(ms, 0.95)),
      p99: round(percentile(ms, 0.99)), averageFps: round(1000 / mean),
      onePercentLowFps: round(1000 / percentile(ms, 0.99)),
    } : null,
    // These counts refer to the last completed render, not GPU execution time.
    render: last ? { calls: last.calls, triangles: last.triangles } : null,
    memory: { geometries: gl.info.memory.geometries, textures: gl.info.memory.textures },
    capturedAt: new Date().toISOString(),
  }
}

function downloadJson(value) {
  const blob = new Blob([JSON.stringify(value, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `revamp-${value.view}-${Date.now()}.json`
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export default function RevampHarness({ quality }) {
  const { gl } = useThree()
  const qualityRef = useRef(quality)
  qualityRef.current = quality
  const samples = useRef([])
  const phase = useRef(0)
  const roomView = useRef(null)
  const look = useRef(new THREE.Vector3())
  const overlay = useRef(null)
  const lastOverlay = useRef(0)
  const routeElapsed = useRef(0)
  const routePosition = useRef(ROUTE_START)

  useEffect(() => {
    const previousMute = game.muted
    const previousAutoReset = gl.info.autoReset
    gl.info.autoReset = false // count the scene and all composer passes together
    if (revampView) {
      keys.clear()
      setTimeOfDay(query.get('time') === 'night' ? 'night' : query.get('time') === 'day' ? 'day' : revampView.time || 'day')
      startRide()
      game.travel = revampView.spot
      game.muted = true // no live radio or audio variation during captures
    }
    if (showStats) {
      const el = document.createElement('div')
      el.style.cssText = 'position:fixed;top:10px;left:10px;z-index:99999;padding:9px 11px;color:#fff;background:#101820dc;font:12px/1.45 monospace;white-space:pre;pointer-events:none;border-radius:5px'
      document.body.appendChild(el)
      overlay.current = el
    }
    window.__revamp = {
      views: Object.keys(REVAMP_VIEWS),
      report: () => report(samples.current, gl, revampViewId, qualityRef.current),
      download: () => downloadJson(report(samples.current, gl, revampViewId, qualityRef.current)),
      clear: () => { samples.current.length = 0 },
      restartRoute: () => {
        if (!revampView?.route || !game.teleport) return false
        routeElapsed.current = 0
        routePosition.current = ROUTE_START
        const spot = roadSpot(ROUTE_START)
        game.teleport(spot.x, spot.z, spot.heading)
        samples.current.length = 0
        return true
      },
    }
    return () => {
      overlay.current?.remove()
      delete window.__revamp
      game.muted = previousMute
      gl.info.autoReset = previousAutoReset
    }
  }, [gl])

  useFrame(() => gl.info.reset(), -1)

  useFrame(({ camera: activeCamera }, dt) => {
    if (revampView) {
      if (revampView.route && game.phase === 'riding' && !game.travel && game.teleport) {
        routeElapsed.current = Math.min((ROUTE_END - ROUTE_START) / ROUTE_SPEED, routeElapsed.current + Math.min(dt, 0.1))
        const t = Math.min(ROUTE_END, ROUTE_START + routeElapsed.current * ROUTE_SPEED)
        if (t - routePosition.current >= 4) {
          const spot = roadSpot(t)
          game.teleport(spot.x, spot.z, spot.heading)
          routePosition.current = t
        }
        roomView.current = {
          eye: coast(t - 11, 84, 4),
          look: coast(t + 16, 77, 1.8),
        }
      }
      if (revampView.foot && phase.current === 0 && game.phase === 'riding' && !game.travel && !game.respawn) {
        game.footToggle = true
        phase.current = 1
      }
      if (revampView.shop && phase.current === 1 && game.onFoot && game.teleport && window.__interiors?.rooms?.length) {
        const near = coastPoint(180, N.end + 20)
        const rooms = window.__interiors.rooms
        const room = rooms.reduce((best, r) => {
          const d = (r.x - near.x) ** 2 + (r.z - near.z) ** 2
          return !best || d < best.d ? { room: r, d } : best
        }, null).room
        const at = roomToWorld(room, room.W / 2, 0, Math.min(2, room.D / 3))
        game.teleport(at.x, at.z, room.ry + Math.PI)
        const p = roomToWorld(room, room.W / 2, 1.6, 0.8)
        const q = roomToWorld(room, room.W / 2, 1.5, Math.min(room.D - 1, 4))
        roomView.current = { eye: [p.x, p.y, p.z], look: [q.x, q.y, q.z] }
        phase.current = 2
      }
      const v = roomView.current || revampView
      if (v.eye) {
        activeCamera.position.fromArray(v.eye)
        look.current.fromArray(v.look)
        activeCamera.up.set(0, 1, 0)
        activeCamera.lookAt(look.current)
        if (activeCamera.fov !== revampView.fov || activeCamera.near !== 0.1) {
          activeCamera.fov = revampView.fov
          activeCamera.near = 0.1
          activeCamera.updateProjectionMatrix()
        }
      }
    }
  })

  // EffectComposer renders at priority 1. Read counters after it has finished.
  useFrame((_, dt) => {
    const routeDone = revampView?.route && routeElapsed.current >= (ROUTE_END - ROUTE_START) / ROUTE_SPEED
    if (!document.hidden && !routeDone && dt > 0 && dt < 0.25) {
      const all = samples.current
      all.push({ ms: dt * 1000, calls: gl.info.render.calls, triangles: gl.info.render.triangles })
      if (all.length > 3600) all.shift()
    }
    if (overlay.current && performance.now() - lastOverlay.current > 500) {
      const r = report(samples.current, gl, revampViewId, qualityRef.current)
      overlay.current.textContent = `${r.view} · ${r.quality} · ${r.timeOfDay}\n${r.frameIntervalMs?.averageFps ?? '—'} FPS avg · p95 ${r.frameIntervalMs?.p95 ?? '—'} ms\n${r.render?.calls ?? '—'} calls · ${r.render?.triangles ?? '—'} triangles\n${r.memory.geometries} geos · ${r.memory.textures} textures`
      lastOverlay.current = performance.now()
    }
  }, 2)
  return null
}
