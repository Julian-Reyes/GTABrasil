import { useEffect, useRef, useState } from 'react'
import { game, startRide, startShift, resumeShift, endShift, saveShiftResult, cycleView, keys } from '../game.js'
import { coastZ, favelaAt } from '../world/terrain.js'
import { terrainAt, allSolids } from '../world/collide.js'
import { favelaWorld } from '../world/favelas/favelaWorld.js'
import { coastKindAt } from '../world/coast.js'
import { bikeAudio } from '../bike/bikeAudio.js'
import { ENGINE } from '../bike/tuning.js'
import TouchControls from './TouchControls.jsx'
import CargoIcon, { cargoIconKind } from './CargoIcon.jsx'
import { resetTouchInput } from '../input.js'
import { QUALITY_LEVELS, QUALITY_CHOICES } from '../quality.js'
import { acceptOffer, cancelOrder, dismissResult, currentTarget } from '../delivery/delivery.js'
import { courierRating, payFactor, formatRating } from '../delivery/rating.js'
import { formatMoney, rushBonus } from '../delivery/pay.js'
import { guideBearing } from '../delivery/route.js'
import { HOLD_TIME, OFFER_REFRESH, RUSH } from '../delivery/tuning.js'
import { currentTraffic } from '../traffic/trafficWorld.js'

/** The rush orders' flame. */
function Flame({ size = 14 }) {
  return <svg className="flame" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
    <path d="M12 1.5c.6 4-3.2 5.6-4.9 9-1.9 3.8-.4 9.7 4.9 11.9 5.4-1 8.2-5.6 7-10.7-.6-2.6-2.2-4.1-3.2-5.6-.2 2.2-1 3.4-2.2 4-.3-3.6-.5-6.2-1.6-8.6z" fill="#ff7a1a" />
    <path d="M12.2 10.5c-.9 2.3-3.4 3.6-3 6.9.3 2.3 1.6 3.9 3 4.5 2.3-.5 3.8-2.6 3.4-5-.3-1.6-1.3-2.4-2-3.4-.3 1.1-.7 1.6-1.3 1.9-.1-1.7.3-3.3-.1-4.9z" fill="#ffd23a" />
  </svg>
}

const CARGO_LABEL = { fragile: 'Marmita', drinks: 'Bebidas', pizza: 'Pizza', frozen: 'Açaí', parcel: 'Remédios', groceries: 'Compras' }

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
  // the favelas' streets, over their houses' colour
  const fw = favelaWorld()
  if (fw) {
    ctx.setTransform(1 / BAKE.mpp, 0, 0, 1 / BAKE.mpp, -BAKE.x0 / BAKE.mpp, -BAKE.z0 / BAKE.mpp)
    ctx.lineCap = ctx.lineJoin = 'round'
    for (const r of [...fw.plan.roads].sort((a, b) => a.rank - b.rank)) {
      ctx.strokeStyle = r.kind === 'avenue' ? 'rgb(150,148,144)' : 'rgb(206,198,184)'
      ctx.lineWidth = Math.max(r.half * 2, 1.6 * BAKE.mpp)
      ctx.beginPath()
      r.pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.z) : ctx.moveTo(p.x, p.z)))
      ctx.stroke()
    }
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0)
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
      // the traffic, as small dark dots
      const traffic = currentTraffic()
      if (traffic) {
        ctx.fillStyle = 'rgba(24, 34, 48, 0.7)'
        for (const v of traffic.vehicles) {
          const x = MM / 2 + (v.x - game.pos.x) * MM / VIEW, y = MM / 2 + (v.z - game.pos.z) * MM / VIEW
          if (x < 0 || y < 0 || x > MM || y > MM) continue
          const r = v.kind === 'bike' ? 1.2 : 1.8
          ctx.fillRect(x - r, y - r, r * 2, r * 2)
        }
      }
      const target = game.mode === 'shift' ? currentTarget(game.shift) : null
      if (target && game.shift.phase !== 'result') {
        const dx = (target.stop.x - game.pos.x) * MM / VIEW
        const dz = (target.stop.z - game.pos.z) * MM / VIEW
        const distance = Math.hypot(dx, dz)
        const radius = MM / 2 - 12
        const x = MM / 2 + dx * Math.min(1, radius / Math.max(1, distance))
        const y = MM / 2 + dz * Math.min(1, radius / Math.max(1, distance))
        ctx.fillStyle = target.kind === 'pickup' ? '#33e07a' : '#3aa0ff'
        ctx.strokeStyle = '#10243a'
        ctx.lineWidth = 2
        ctx.beginPath()
        if (distance <= radius) ctx.arc(x, y, 6, 0, Math.PI * 2)
        else {
          const angle = Math.atan2(dz, dx)
          ctx.moveTo(x + Math.cos(angle) * 8, y + Math.sin(angle) * 8)
          ctx.lineTo(x + Math.cos(angle + 2.5) * 7, y + Math.sin(angle + 2.5) * 7)
          ctx.lineTo(x + Math.cos(angle - 2.5) * 7, y + Math.sin(angle - 2.5) * 7)
          ctx.closePath()
        }
        ctx.fill()
        ctx.stroke()
      }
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
        if (game.mode === 'shift' && game.shift) {
          const index = ['Digit1', 'Digit2', 'Digit3', 'Numpad1', 'Numpad2', 'Numpad3'].indexOf(e.code)
          if (index >= 0) acceptOffer(game.shift, index % 3)
          if (e.code === 'KeyX' && cancelOrder(game.shift)) saveShiftResult()
          if (e.code === 'Enter' || e.code === 'Space') dismissResult(game.shift)
        }
        if (e.code === 'KeyR') game.respawn = true
        if (e.code === 'KeyV') cycleView()
        if (e.code === 'Escape') { game.phase = 'title'; resetTouchInput(); keys.clear() }
      } else if (e.code === 'Enter') {
        if (game.summary) game.summary = null
        else if (game.shift) { bikeAudio.start(); resumeShift() }
        else { bikeAudio.start(); startShift() }
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const begin = () => {
    bikeAudio.start() // starting to ride is the user gesture browsers require for sound
    keys.clear()
    startRide()
  }
  const beginShift = () => { bikeAudio.start(); keys.clear(); startShift() }
  const resume = () => { bikeAudio.start(); keys.clear(); resumeShift() }
  const finishShift = () => { endShift(); keys.clear() }

  const g = game
  const riding = g.phase === 'riding'
  const shift = g.mode === 'shift' ? g.shift : null
  const target = shift && currentTarget(shift)
  const active = shift && ['toPickup', 'loading', 'toDropoff', 'handover'].includes(shift.phase)
  const targetDistance = target ? Math.hypot(target.stop.x - g.pos.x, target.stop.z - g.pos.z) : 0
  const bearing = target ? guideBearing(g.pos, target, g.heading) : 0
  const elapsed = active && shift.order.pickedAt != null ? shift.clock - shift.order.pickedAt + (shift.order.timePenalty || 0) : 0
  const clockText = (seconds) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`
  const distanceText = (metres) => metres < 1000 ? `${Math.round(metres)} m` : `${(metres / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} km`
  const rating = courierRating(shift ? shift.ratings : g.progress?.ratings || [])
  const percent = (factor) => factor === 1 ? 'standard pay' : `pay ${factor > 1 ? '+' : '−'}${Math.round(Math.abs(factor - 1) * 100)}%`
  const scoreColor = (x) => x > 0.65 ? '#33e07a' : x > 0.3 ? '#f2c230' : '#ff5a4a'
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
            {g.summary ? <div className="shift-summary">
              <h2>Shift summary</h2>
              <p>{g.summary.deliveries} deliveries · {g.summary.failed} failed</p>
              <p>{formatMoney(g.summary.earnings)} earned · {g.summary.averageStars.toFixed(1)} ★ average</p>
              <p>Courier rating ★ {formatRating(g.summary.rating)} · {percent(payFactor(g.summary.rating))}</p>
              <p>Best delivery {formatMoney(g.summary.bestDelivery)}{g.summary.rushes > 0 && ` · ${g.summary.rushes} urgent on time`}</p>
              <button className="primary" onClick={() => { g.summary = null }}>OK</button>
            </div> : <div className="buttons">
              {g.shift ? <>
                <button className="primary" onClick={resume}>Resume shift</button>
                <button onClick={finishShift}>End shift</button>
              </> : <>
                <button className="primary" onClick={beginShift}>Start shift <span>deliveries · earn R$</span></button>
                <button onClick={begin}>Free ride</button>
              </>}
            </div>}
            <div className="lifetime">★ {formatRating(rating)} · {formatMoney(g.progress?.earnings || 0)} total · {g.progress?.deliveries || 0} deliveries</div>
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
              <div><kbd>1</kbd><kbd>2</kbd><kbd>3</kbd> accept · <kbd>X</kbd> cancel · <kbd>Enter</kbd> continue</div>
            </div>}
          </div>
        </div>
      )}

      {riding && (
        <>
          <div className="topleft">
            <div className="small">{shift ? `Turno · ${formatMoney(shift.earnings)} · ${shift.deliveries} entregas · ★ ${formatRating(rating)}` : 'Free ride'}{!touch && ' · V camera · Esc for menu'}</div>
            {active && <div className={`order-card${shift.order.offer.rush ? ' rush' : ''}`}>
              <strong>{shift.order.offer.rush && <Flame />}{shift.order.target === 'pickup' ? 'Coletar em' : 'Entregar em'} {target.name}</strong>
              <div className="order-meta"><span className={`cargo-chip ${shift.order.offer.cargo}`}>{CARGO_LABEL[shift.order.offer.cargo]}</span>
                {shift.order.offer.rush ? (() => {
                  // urgent: a countdown from pickup instead of the time taken
                  const left = shift.order.offer.par - elapsed
                  if (shift.order.pickedAt == null) return <span className="rush-clock">Urgente · {clockText(shift.order.offer.par)} após coleta</span>
                  return left >= 0
                    ? <span className={`rush-clock ${left <= RUSH.warn ? 'hurry' : ''}`}>Urgente · {clockText(Math.ceil(left))} restantes</span>
                    : <span className="late">Bônus perdido · +{clockText(-left)}</span>
                })() : <span className={elapsed > shift.order.offer.par ? 'late' : ''}>{clockText(elapsed)} / {clockText(shift.order.offer.par)}</span>}</div>
              <div key={shift.order.cargo.events.length} className={`condition ${shift.order.cargo.events.length ? 'hit' : ''}`}>
                <div style={{ width: `${shift.order.cargo.condition * 100}%`, background: shift.order.cargo.condition > 0.65 ? '#33e07a' : shift.order.cargo.condition > 0.3 ? '#f2c230' : '#ff5a4a' }} /></div>
              <div className="order-foot"><span>{Math.round(shift.order.cargo.condition * 100)}% condition</span>
                <button onClick={() => { if (cancelOrder(shift)) saveShiftResult() }}>{touch ? 'Cancel' : 'X cancelar'}</button></div>
            </div>}
          </div>
          {active && (() => {
            // what's on order, on the right under the map: greyed out until it's collected
            const picked = shift.order.target === 'dropoff'
            const cargo = shift.order.cargo
            const label = cargoIconKind(shift.order.offer) === 'icecream' ? 'Sorvete' : CARGO_LABEL[shift.order.offer.cargo]
            return <div key={picked ? 'in' : 'out'} className={`cargo-slot ${picked ? 'picked' : 'waiting'}${picked && cargo.condition < 0.35 ? ' damaged' : ''}`}>
              <div key={picked ? cargo.events.length : 0} className={`cargo-art${picked && cargo.events.length ? ' hit' : ''}`}>
                <CargoIcon kind={cargoIconKind(shift.order.offer)} size={touch ? 46 : 70} />
              </div>
              <b>{label}</b>
              <span>{picked ? 'No baú' : 'A coletar'}</span>
            </div>
          })()}
          {shift?.phase === 'offers' && <div className="order-board">
            <div className="board-title"><span>Orders nearby</span><span className={`board-rating ${payFactor(rating) > 1 ? 'up' : payFactor(rating) < 1 ? 'down' : ''}`}>★ {formatRating(rating)} · {percent(payFactor(rating))}</span></div>
            {shift.offers.map((offer, i) => <button key={offer.id} className={`offer${offer.rush ? ' rush' : ''}`} onClick={() => acceptOffer(shift, i)}>
              <span className="offer-head"><span className="offer-icon"><CargoIcon kind={cargoIconKind(offer)} size={26} /></span><b>[{i + 1}] {offer.pickup.name}</b><span className={`cargo-chip ${offer.cargo}`}>{CARGO_LABEL[offer.cargo]}</span></span>
              <span>→ {offer.dropoff.name} · {offer.dropoff.street}</span>
              <span>{distanceText(offer.route)} · até {formatMoney(offer.estPay)}</span>
              {offer.rush && <span className="rush-tag"><Flame size={13} />Urgente · {clockText(offer.par)} para entregar · bônus {formatMoney(rushBonus(offer.route) * (offer.factor ?? 1))}</span>}
            </button>)}
            <div className="refresh"><div style={{ width: `${Math.max(0, 100 * (1 - shift.offersAge / OFFER_REFRESH))}%` }} /></div>
          </div>}
          {target && shift.phase !== 'result' && targetDistance >= 12 && <div className="guide">
            <div className="guide-plane" aria-hidden="true">
              <div className="guide-arrow" style={{ transform: `rotate(${bearing}rad)` }}>
                <svg viewBox="0 0 64 64">
                  <path d="M34 8 58 36 45 36 45 57 23 57 23 36 10 36Z" fill="#24435a" />
                  <path d="M54 31 58 36 45 36 41 31ZM41 31 45 36 45 57 41 52ZM19 52 41 52 45 57 23 57Z" fill="#597b8b" />
                  <path d="M6 31 10 36 23 36 19 31Z" fill="#9db7bb" />
                  <path d="M30 3 54 31 41 31 41 52 19 52 19 31 6 31Z" fill="#e6f4f5" stroke="#e8ffff" strokeWidth="1.2" strokeLinejoin="round" />
                  <path d="M30 3 6 31 19 31 19 52 30 52Z" fill="#fff9df" />
                  <path d="M30 3 54 31 41 31 41 52 30 52Z" fill="#9dd8dd" />
                  <path d="M30 5 30 51" stroke="#ffffff" strokeOpacity="0.85" strokeWidth="1.4" />
                </svg>
              </div>
            </div>
            <div>{distanceText(targetDistance)}</div>
          </div>}
          {active && shift.hold > 0 && <div className="hold-progress">
            <div className="hold-circle" style={{ background: `conic-gradient(${target.kind === 'pickup' ? '#33e07a' : '#3aa0ff'} ${shift.hold / HOLD_TIME * 100}%, rgba(255,255,255,.2) 0)` }} />
            <span>{shift.phase === 'loading' ? 'Coletando…' : 'Entregando…'}</span>
          </div>}
          {shift?.phase === 'result' && <div className="delivery-result">
            <div className="result-card">
              <h2>{shift.result.rush && <Flame size={22} />}{shift.result.ok ? 'Entregue!' : 'Pedido perdido'}</h2>
              <div className="stars">{'★'.repeat(shift.result.stars)}{'☆'.repeat(5 - shift.result.stars)}</div>
              <p>{shift.result.offer.pickup.name} → {shift.result.offer.dropoff.name}</p>
              <div className="scores">
                <span>Speed</span><div className="score-bar"><div style={{ width: `${shift.result.timeScore * 100}%`, background: scoreColor(shift.result.timeScore) }} /></div>
                <span className={shift.result.time > shift.result.par ? 'late' : ''}>{clockText(shift.result.time)} / {clockText(shift.result.par)}</span>
                <span>Condition</span><div className="score-bar"><div style={{ width: `${shift.result.condition * 100}%`, background: scoreColor(shift.result.condition) }} /></div>
                <span>{Math.round(shift.result.condition * 100)}%</span>
              </div>
              {[...shift.result.events].sort((a, b) => b.amount - a.amount).slice(0, 3).map((event, i) =>
                <div key={i} className="damage-event">{event.what} −{Math.round(event.amount * 100)}%</div>)}
              <p>Base {formatMoney(shift.result.base)} · Approach {formatMoney(shift.result.approach)} · Tip {formatMoney(shift.result.tip)}
                {shift.result.deductions > 0 && ` · Guincho −${formatMoney(shift.result.deductions)}`}</p>
              {shift.result.rush && shift.result.ok && (shift.result.bonus > 0
                ? <div className="rush-result"><Flame />Bônus urgente {formatMoney(shift.result.bonus)}</div>
                : <div className="rush-result late">Urgente, mas atrasado · sem bônus</div>)}
              <strong>Total {formatMoney(shift.result.total)}</strong>
              {(() => {
                const { ratingBefore: before, rating: after } = shift.result
                const delta = Math.round((after - before) * 100) / 100
                return <div className={`rating-change ${delta > 0 ? 'up' : delta < 0 ? 'down' : ''}`}>
                  <div>Courier rating ★ {formatRating(before)} → <b>{formatRating(after)}</b> {delta > 0 ? '▲' : delta < 0 ? '▼' : ''}</div>
                  <span>next orders: {percent(payFactor(after))}</span>
                </div>
              })()}
              <button className="primary" onClick={() => dismissResult(shift)}>Continue <span>{touch ? 'Tap' : 'Enter'} to continue</span></button>
            </div>
          </div>}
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
