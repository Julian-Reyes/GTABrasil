// The full map: the baked street map (cityMap.js) north-up, with the
// neighbourhoods and landmarks named, the order on the go (pickup, drop-off,
// a line from you to where you're headed) or the board's offers numbered, and
// you as an arrow. It follows the rider until dragged; drag (or one finger)
// pans, the wheel or a pinch zooms about the pointer, + / − zoom about the
// middle and ◎ comes back to the rider. Used by the phone's map app and the
// menu's map (HUD.jsx). Drawn on its own rAF from the mutable game.
import { useEffect, useRef, useState } from 'react'
import { game } from '../game.js'
import { LANDMARKS } from '../world/terrain.js'
import { landmarks } from '../world/landmarks/landmarks.js'
import { BAKE, cityMapImage } from './cityMap.js'
import { interiorRooms, ROOM_MARK } from '../interiors/interiorsWorld.js'

const LABELS = LANDMARKS.filter((l, i) => LANDMARKS.findIndex((m) => m.name === l.name) === i && l.name !== 'Oceano Atlântico')
const ZOOM = { min: 0.1, max: 2.5 } // screen pixels per metre
const PICK = '#33e07a', DROP = '#3aa0ff', INK = '#10243a'

const clamp = (v, a, b) => Math.max(a, Math.min(b, v))

/**
 * The shops you can walk into: a dot in the kind's colour once the map is close enough to tell them apart, a
 * round badge with its icon closer still. Returns whether any were drawn (for the legend).
 */
export function drawRooms(ctx, X, Y, scale, w, h, minScale = 0.7) {
  if (scale < minScale) return false
  const badge = scale >= 1.6
  const r = badge ? 8 : scale < 1 ? 2.5 : 3.5
  let any = false
  ctx.lineWidth = badge ? 1.5 : 1
  ctx.strokeStyle = INK
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.font = `${badge ? 10 : 6}px system-ui, sans-serif`
  for (const room of interiorRooms()) {
    const x = X(room.x), y = Y(room.z)
    if (x < -r || y < -r || x > w + r || y > h + r) continue
    const mark = ROOM_MARK[room.kind]
    ctx.fillStyle = mark.colour
    ctx.beginPath()
    ctx.arc(x, y, r, 0, Math.PI * 2)
    ctx.fill()
    ctx.stroke()
    if (badge) ctx.fillText(mark.icon, x, y + 0.5)
    any = true
  }
  return any
}

/** The landmarks you can go up: the cable car's line, the rack railway, and a badge at each station. */
export function drawRides(ctx, X, Y, scale, w, h) {
  const lm = landmarks()
  ctx.lineCap = 'round'
  // the cable car: a dark line between its stations
  ctx.strokeStyle = 'rgba(16, 36, 58, 0.85)'
  ctx.lineWidth = Math.max(1.5, Math.min(3, scale * 4))
  ctx.setLineDash([4, 3])
  ctx.beginPath()
  lm.bondinho.stations.forEach((s, i) => (i ? ctx.lineTo(X(s.x), Y(s.z)) : ctx.moveTo(X(s.x), Y(s.z))))
  ctx.stroke()
  ctx.setLineDash([])
  // the railway: red sleepers on a dark line
  for (const [t, red] of [[lm.trem.track, '#d8463a'], [lm.bonde.track, '#e8b923']]) for (const [colour, width, dash] of [['rgba(16, 36, 58, 0.85)', 3, []], [red, 1.6, [3, 3]]]) {
    ctx.strokeStyle = colour
    ctx.lineWidth = Math.max(width * 0.6, Math.min(width * 1.4, width * scale * 2))
    ctx.setLineDash(dash)
    ctx.beginPath()
    for (let i = 0; i < t.length; i += 4) (i ? ctx.lineTo(X(t[i].x), Y(t[i].z)) : ctx.moveTo(X(t[i].x), Y(t[i].z)))
    ctx.lineTo(X(t.at(-1).x), Y(t.at(-1).z))
    ctx.stroke()
  }
  ctx.setLineDash([])
  // the stations you board at
  const r = scale >= 0.5 ? 7 : 5
  ctx.font = `${Math.round(r * 1.3)}px system-ui, sans-serif`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  for (const ride of lm.rides) for (const end of ride.ends) {
    const x = X(end.board.x), y = Y(end.board.z)
    if (x < -r || y < -r || x > w + r || y > h + r) continue
    ctx.fillStyle = '#e3742d'
    ctx.strokeStyle = INK
    ctx.lineWidth = 1.5
    ctx.beginPath()
    ctx.arc(x, y, r, 0, Math.PI * 2)
    ctx.fill()
    ctx.stroke()
    ctx.fillStyle = '#fff'
    ctx.fillText(ride.id === 'bondinho' ? '🚡' : ride.id === 'bonde' ? '🚋' : '🚞', x, y + 0.5)
  }
}

function pin(ctx, x, y, colour, text, r = 8, alpha = 1) {
  ctx.globalAlpha = alpha
  ctx.fillStyle = colour
  ctx.strokeStyle = INK
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.arc(x, y, r, 0, Math.PI * 2)
  ctx.fill()
  ctx.stroke()
  if (text) {
    ctx.fillStyle = INK
    ctx.font = `800 ${Math.round(r * 1.25)}px 'DM Sans', system-ui, sans-serif`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(text, x, y + 0.5)
  }
  ctx.globalAlpha = 1
}

export default function MapView({ zoom = 0.5, compact = false }) {
  const canvasRef = useRef()
  const view = useRef({ x: game.pos.x, z: game.pos.z, scale: zoom, follow: true, w: 1, h: 1 })
  const [follow, setFollow] = useState(true)

  const zoomAt = (factor, sx, sy) => {
    const v = view.current
    const scale = clamp(v.scale * factor, ZOOM.min, ZOOM.max)
    // keep the point under (sx, sy) where it is
    const wx = v.x + (sx - v.w / 2) / v.scale, wz = v.z + (sy - v.h / 2) / v.scale
    v.scale = scale
    if (!v.follow) {
      v.x = wx - (sx - v.w / 2) / scale
      v.z = wz - (sy - v.h / 2) / scale
    }
  }
  const unfollow = () => { if (view.current.follow) { view.current.follow = false; setFollow(false) } }

  useEffect(() => {
    const canvas = canvasRef.current
    const ctx = canvas.getContext('2d')
    const v = view.current
    let raf, dpr = 1
    const resize = () => {
      const r = canvas.getBoundingClientRect()
      dpr = Math.min(2, window.devicePixelRatio || 1)
      v.w = Math.max(1, r.width)
      v.h = Math.max(1, r.height)
      canvas.width = Math.round(v.w * dpr)
      canvas.height = Math.round(v.h * dpr)
    }
    const ro = new ResizeObserver(resize)
    ro.observe(canvas)
    resize()

    const draw = () => {
      raf = requestAnimationFrame(draw)
      const { w, h } = v
      if (v.follow) { v.x = game.pos.x; v.z = game.pos.z }
      v.x = clamp(v.x, BAKE.x0, BAKE.x1)
      v.z = clamp(v.z, BAKE.z0, BAKE.z1)
      const X = (x) => w / 2 + (x - v.x) * v.scale
      const Y = (z) => h / 2 + (z - v.z) * v.scale
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.fillStyle = '#2e6f7a'
      ctx.fillRect(0, 0, w, h)
      const img = cityMapImage()
      if (img) {
        ctx.imageSmoothingEnabled = v.scale * BAKE.mpp < 2.5 // sharp pixels close up, smooth far out
        ctx.drawImage(img, X(BAKE.x0), Y(BAKE.z0), (BAKE.x1 - BAKE.x0) * v.scale, (BAKE.z1 - BAKE.z0) * v.scale)
      }

      drawRides(ctx, X, Y, v.scale, w, h)
      // names: the big places always, the small ones once there's room
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.lineJoin = 'round'
      for (const l of LABELS) {
        if (l.r * v.scale < (compact ? 34 : 28)) continue
        const x = X(l.x), y = Y(l.z)
        if (x < -80 || y < -20 || x > w + 80 || y > h + 20) continue
        const size = clamp(Math.round(9 + l.r * v.scale * 0.025), compact ? 9 : 10, compact ? 12 : 17)
        ctx.font = `800 ${size}px 'DM Sans', system-ui, sans-serif`
        ctx.strokeStyle = 'rgba(12, 22, 40, 0.75)'
        ctx.lineWidth = 3
        ctx.strokeText(l.name, x, y)
        ctx.fillStyle = '#fff6e6'
        ctx.fillText(l.name, x, y)
      }

      const rooms = drawRooms(ctx, X, Y, v.scale, w, h)

      const shift = game.mode === 'shift' ? game.shift : null
      const order = shift?.order
      if (order && shift.phase !== 'result') {
        const { pickup, dropoff } = order.offer
        const picked = order.target === 'dropoff'
        const target = picked ? dropoff : pickup
        // a dashed line from you to where you're headed
        ctx.setLineDash([6, 6])
        ctx.strokeStyle = picked ? DROP : PICK
        ctx.lineWidth = 2.5
        ctx.beginPath()
        ctx.moveTo(X(game.pos.x), Y(game.pos.z))
        ctx.lineTo(X(target.stop.x), Y(target.stop.z))
        ctx.stroke()
        ctx.setLineDash([])
        pin(ctx, X(pickup.stop.x), Y(pickup.stop.z), PICK, '', compact ? 6 : 8, picked ? 0.4 : 1)
        pin(ctx, X(dropoff.stop.x), Y(dropoff.stop.z), DROP, '', compact ? 6 : 8)
        // off the edge: a pin where the line leaves the map
        const rx = X(game.pos.x), ry = Y(game.pos.z), tx = X(target.stop.x), ty = Y(target.stop.z), m = 14
        if (tx < m || ty < m || tx > w - m || ty > h - m) {
          let t = 1
          const edge = (from, to, lo, hi) => { if (to < lo) t = Math.min(t, (lo - from) / (to - from)); if (to > hi) t = Math.min(t, (hi - from) / (to - from)) }
          edge(rx, tx, m, w - m)
          edge(ry, ty, m, h - m)
          t = Math.max(0, t)
          pin(ctx, rx + (tx - rx) * t, ry + (ty - ry) * t, picked ? DROP : PICK, '', 6, 0.85)
        }
      } else if (shift?.phase === 'offers') {
        // the board: each offer's pickup and drop-off, numbered, joined
        shift.offers.forEach((o, i) => {
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.7)'
          ctx.lineWidth = 1.5
          ctx.beginPath()
          ctx.moveTo(X(o.pickup.stop.x), Y(o.pickup.stop.z))
          ctx.lineTo(X(o.dropoff.stop.x), Y(o.dropoff.stop.z))
          ctx.stroke()
          pin(ctx, X(o.pickup.stop.x), Y(o.pickup.stop.z), PICK, String(i + 1), compact ? 7 : 9)
          pin(ctx, X(o.dropoff.stop.x), Y(o.dropoff.stop.z), DROP, String(i + 1), compact ? 7 : 9)
        })
      }

      // you: forward is (sin h, cos h) in world x / z, and z points down the map
      const s = compact ? 1 : 1.35
      ctx.translate(X(game.pos.x), Y(game.pos.z))
      ctx.rotate(Math.atan2(Math.cos(game.heading), Math.sin(game.heading)) + Math.PI / 2)
      ctx.scale(s, s)
      ctx.fillStyle = '#ffffff'
      ctx.strokeStyle = '#0b2540'
      ctx.lineWidth = 1.5
      ctx.beginPath()
      ctx.moveTo(0, -8)
      ctx.lineTo(6, 7)
      ctx.lineTo(0, 3.5)
      ctx.lineTo(-6, 7)
      ctx.closePath()
      ctx.fill()
      ctx.stroke()
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)

      // the legend for the shops, while they're shown
      if (rooms && !compact) {
        const kinds = Object.values(ROOM_MARK)
        const lh = 18, bw = 150, bh = 26 + kinds.length * lh
        const bx = 10, by = h - bh - 10
        ctx.fillStyle = 'rgba(12, 22, 40, 0.72)'
        ctx.beginPath()
        ctx.roundRect(bx, by, bw, bh, 8)
        ctx.fill()
        ctx.textAlign = 'left'
        ctx.textBaseline = 'middle'
        ctx.fillStyle = '#fff6e6'
        ctx.font = "800 11px 'DM Sans', system-ui, sans-serif"
        ctx.fillText('Walk in on foot', bx + 10, by + 14)
        kinds.forEach((k, i) => {
          const y = by + 30 + i * lh
          ctx.fillStyle = k.colour
          ctx.strokeStyle = INK
          ctx.lineWidth = 1.5
          ctx.beginPath()
          ctx.arc(bx + 18, y, 7, 0, Math.PI * 2)
          ctx.fill()
          ctx.stroke()
          ctx.font = '9px system-ui, sans-serif'
          ctx.textAlign = 'center'
          ctx.fillText(k.icon, bx + 18, y + 0.5)
          ctx.textAlign = 'left'
          ctx.fillStyle = '#fff6e6'
          ctx.font = "700 12px 'DM Sans', system-ui, sans-serif"
          ctx.fillText(k.name, bx + 32, y)
        })
      }
    }
    draw()

    // drag to pan, pinch or wheel to zoom
    const pointers = new Map()
    let pinch = null
    const local = (e) => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top] }
    const down = (e) => {
      canvas.setPointerCapture(e.pointerId)
      pointers.set(e.pointerId, local(e))
      pinch = null
    }
    const move = (e) => {
      const last = pointers.get(e.pointerId)
      if (!last) return
      const now = local(e)
      pointers.set(e.pointerId, now)
      if (pointers.size === 1) {
        if (now[0] === last[0] && now[1] === last[1]) return
        unfollow()
        v.x -= (now[0] - last[0]) / v.scale
        v.z -= (now[1] - last[1]) / v.scale
      } else if (pointers.size === 2) {
        const [a, b] = [...pointers.values()]
        const d = Math.hypot(a[0] - b[0], a[1] - b[1])
        const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
        if (pinch) {
          unfollow()
          v.x -= (mid[0] - pinch.mid[0]) / v.scale
          v.z -= (mid[1] - pinch.mid[1]) / v.scale
          zoomAt(d / pinch.d, mid[0], mid[1])
        }
        pinch = { d: Math.max(1, d), mid }
      }
    }
    const up = (e) => { pointers.delete(e.pointerId); pinch = null }
    const wheel = (e) => {
      e.preventDefault()
      const [sx, sy] = local(e)
      zoomAt(Math.exp(-e.deltaY * 0.0015), sx, sy)
    }
    canvas.addEventListener('pointerdown', down)
    canvas.addEventListener('pointermove', move)
    canvas.addEventListener('pointerup', up)
    canvas.addEventListener('pointercancel', up)
    canvas.addEventListener('wheel', wheel, { passive: false })
    return () => {
      cancelAnimationFrame(raf)
      ro.disconnect()
      canvas.removeEventListener('pointerdown', down)
      canvas.removeEventListener('pointermove', move)
      canvas.removeEventListener('pointerup', up)
      canvas.removeEventListener('pointercancel', up)
      canvas.removeEventListener('wheel', wheel)
    }
  }, [compact])

  // buttons give the keys back to the ride once clicked
  const tap = (fn) => (e) => { fn(); e.currentTarget.blur() }
  return <div className={`map-view${compact ? ' compact' : ''}`}>
    <canvas ref={canvasRef} />
    <span className="map-n" aria-hidden="true">N</span>
    <div className="map-buttons">
      <button aria-label="Zoom in" onClick={tap(() => zoomAt(1.5, view.current.w / 2, view.current.h / 2))}>+</button>
      <button aria-label="Zoom out" onClick={tap(() => zoomAt(1 / 1.5, view.current.w / 2, view.current.h / 2))}>−</button>
      {!follow && <button aria-label="Back to you" onClick={tap(() => { view.current.follow = true; setFollow(true) })}>◎</button>}
    </div>
  </div>
}
