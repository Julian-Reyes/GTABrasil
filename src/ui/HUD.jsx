import { useEffect, useRef, useState } from 'react'
import { game, chooseBike, rideSelected, resumeShift, endShift, saveShiftResult, cycleView, keys, travelTo } from '../game.js'
import { PLACES, placeSpot } from '../world/places.js'
import { BAKE, cityMapImage } from './cityMap.js'
import { bikeAudio } from '../bike/bikeAudio.js'
import { ENGINE } from '../bike/tuning.js'
import { BIKE_ORDER, bikeById } from '../bike/bikes.js'
import TouchControls from './TouchControls.jsx'
import CargoIcon, { cargoIconKind } from './CargoIcon.jsx'
import { resetTouchInput } from '../input.js'
import { QUALITY_LEVELS, QUALITY_CHOICES } from '../quality.js'
import { TIMES, TIME_CHOICES, timeOfDay, setTimeOfDay, saveTimeOfDay } from '../world/env.js'

/** Golden hour or night: switch, and remember it. */
function chooseTime(t) {
  setTimeOfDay(t)
  saveTimeOfDay(t)
}
import { acceptOffer, cancelOrder, dismissResult, currentTarget, stopPoint } from '../delivery/delivery.js'
import { courierRating, payFactor, formatRating } from '../delivery/rating.js'
import { formatMoney } from '../delivery/pay.js'
import { guideBearing } from '../delivery/route.js'
import { HOLD_TIME, RUSH } from '../delivery/tuning.js'
import { currentTraffic } from '../traffic/trafficWorld.js'
import { Flame, CARGO_LABEL, clockText, distanceText, percent, Trophy, AchievementList, Reaction } from './deliveryText.jsx'
import Phone, { APPS } from './Phone.jsx'
import RadioDisplay from './RadioDisplay.jsx'
import WeaponHUD from './WeaponHUD.jsx'
import PoliceHUD from './PoliceHUD.jsx'
import MapView, { drawRooms, drawRides } from './MapView.jsx'
import { radio } from '../radio/radio.js'
import { levelOf, xpToNext, ACHIEVEMENTS, LEVEL } from '../delivery/levels.js'

// what F does at a car (src/car/)
const CAR_VERB = { mine: 'Get in', parked: 'Steal car', traffic: 'Carjack', police: 'Steal police car' }


// ---------- minimap ----------------------------------------------------------
// The street map baked by cityMap.js, drawn north-up around the rider.
const MM = 180
const VIEW = 520 // metres shown across the minimap

function Minimap() {
  const ref = useRef()
  useEffect(() => {
    let bg = null
    const ctx = ref.current.getContext('2d')
    let raf
    const draw = () => {
      raf = requestAnimationFrame(draw)
      if (game.phase === 'title') return
      if (!bg) bg = cityMapImage()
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
      // the cable car and the rack railway, their stations; the shops you can walk into, as dots in their kind's colour
      drawRides(ctx, (x) => MM / 2 + (x - game.pos.x) * MM / VIEW, (z) => MM / 2 + (z - game.pos.z) * MM / VIEW, MM / VIEW, MM, MM)
      drawRooms(ctx, (x) => MM / 2 + (x - game.pos.x) * MM / VIEW, (z) => MM / 2 + (z - game.pos.z) * MM / VIEW, MM / VIEW, MM, MM, 0)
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
      // the police: where they're searching (a pulsing circle), their cars and officers flashing red and blue
      const W = game.wanted
      if (W?.level > 0) {
        const at = (x, z) => [MM / 2 + (x - game.pos.x) * MM / VIEW, MM / 2 + (z - game.pos.z) * MM / VIEW]
        const blink = Math.floor(performance.now() / 260) % 2
        if (W.searching) {
          const [x, y] = at(W.lastX, W.lastZ)
          ctx.fillStyle = blink ? 'rgba(220, 40, 40, 0.18)' : 'rgba(40, 90, 230, 0.18)'
          ctx.strokeStyle = blink ? 'rgba(220, 40, 40, 0.7)' : 'rgba(40, 90, 230, 0.7)'
          ctx.lineWidth = 1.5
          ctx.beginPath()
          ctx.arc(x, y, W.radius * MM / VIEW, 0, Math.PI * 2)
          ctx.fill()
          ctx.stroke()
        }
        const P = game.police
        if (P) {
          // what each of them can see: a cone ahead (red when it has you)
          const cone = (cn) => {
            if (!cn || !cn.r) return
            const [cx, cy] = at(cn.x, cn.z)
            const r = cn.r * MM / VIEW
            // the map is north-up with world x, z as screen x, y: heading h points at canvas angle π/2 − h
            const mid = Math.PI / 2 - cn.h
            ctx.fillStyle = cn.sees ? 'rgba(255, 50, 40, 0.33)' : 'rgba(255, 255, 255, 0.16)'
            ctx.beginPath()
            ctx.moveTo(cx, cy)
            ctx.arc(cx, cy, r, mid - cn.a, mid + cn.a)
            ctx.closePath()
            ctx.fill()
          }
          for (const c of P.cars) if (!c.state.abandoned) cone(c.state.cone)
          for (const w of P.officers) if (w.dead == null) cone(w.cone)
          ctx.strokeStyle = '#0b1424'
          ctx.lineWidth = 1
          const dot = (x, z, r, k) => {
            const [px, py] = at(x, z)
            ctx.fillStyle = (blink + k) % 2 ? '#ff3b3b' : '#3b7bff'
            ctx.beginPath()
            ctx.arc(px, py, r, 0, Math.PI * 2)
            ctx.fill()
            ctx.stroke()
          }
          for (const c of P.cars) if (!c.state.abandoned) dot(c.v.x, c.v.z, 3.6, 0)
          P.officers.forEach((w, i) => { if (w.dead == null) dot(w.x, w.z, 2.4, i) })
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
      // on foot, where the bike was left: a yellow dot, or a pin on the edge
      if (game.onFoot || game.inCar) {
        const dx = (game.bikePos.x - game.pos.x) * MM / VIEW, dz = (game.bikePos.z - game.pos.z) * MM / VIEW
        const distance = Math.hypot(dx, dz), radius = MM / 2 - 10
        const k = Math.min(1, radius / Math.max(1, distance))
        ctx.fillStyle = '#ffd23a'
        ctx.strokeStyle = '#10243a'
        ctx.lineWidth = 2
        ctx.beginPath()
        ctx.arc(MM / 2 + dx * k, MM / 2 + dz * k, distance > radius ? 4 : 5, 0, Math.PI * 2)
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

/** A folded map, for the menu's map button and panel. */
function MapIcon() {
  return <svg className="map-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M3.5 6.5l5.5-2.5 6 2.5 5.5-2.5v13.5l-5.5 2.5-6-2.5-5.5 2.5z M9 4v13.5 M15 6.5V20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" /></svg>
}

// ---------- level and achievements ----------------------------------------------

/** A small trophy, for achievements. */

/** Top of the screen: the courier's level and a yellow bar to the next, with what was just earned. */
function LevelBar({ xp }) {
  const { level, into, need, frac } = levelOf(xp)
  const last = useRef({ xp, level })
  const [gain, setGain] = useState(null)
  useEffect(() => {
    if (xp > last.current.xp) setGain({ amount: xp - last.current.xp, key: performance.now(), up: level > last.current.level })
    last.current = { xp, level }
  }, [xp, level])
  return <div className="level-bar">
    <div key={level} className="level-badge"><small>LV</small>{level}</div>
    <div className="level-track"><div className="level-fill" style={{ width: `${frac * 100}%` }} /></div>
    <div className="level-xp">{into} / {need} XP</div>
    {gain && <div key={gain.key} className="xp-gain">+{gain.amount} XP</div>}
  </div>
}

/** Banners for achievements, level-ups and unlocks, one after another, each with a chime as it comes up. */
const SHOW = { achievement: 2600, level: 3200, unlock: 3600 }
function Rewards() {
  const queue = useRef({ last: 0, end: 0 })
  const now = performance.now()
  for (const r of game.rewards) {
    if (r.start) continue
    r.start = Math.max(now, queue.current.end)
    r.end = r.start + SHOW[r.kind]
    queue.current.end = r.end
  }
  game.rewards = game.rewards.filter((r) => r.end > now)
  const r = game.rewards.find((x) => x.start <= now)
  if (r && r.id > queue.current.last) {
    queue.current.last = r.id
    bikeAudio.playChime(r.kind === 'achievement' ? 'achievement' : 'levelup')
  }
  if (!r) return null
  return <div className="rewards">
    <div key={r.id} className={`reward ${r.kind}`} style={{ animationDuration: `${r.end - r.start}ms` }}>
      {r.kind === 'achievement' ? <Trophy size={30} /> : <span className="reward-star">{r.kind === 'level' ? '▲' : '★'}</span>}
      <div><small>{r.kind === 'achievement' ? 'Achievement' : r.kind === 'level' ? 'Level up' : 'Unlocked'}</small><b>{r.title}</b><span>{r.text}</span></div>
      {r.xp > 0 && <em>+{r.xp} XP</em>}
    </div>
  </div>
}

/** The title screen's list of achievements, earned ones lit. */

// ---------- bike selection ---------------------------------------------------

function Padlock({ size = 16 }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
    <path d="M7 10V7.5a5 5 0 0 1 10 0V10" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
    <rect x="4.5" y="10" width="15" height="11" rx="2.5" fill="currentColor" />
    <circle cx="12" cy="15.2" r="1.7" fill="#1a1a1a" />
  </svg>
}

const Chevron = ({ left }) => <svg viewBox="0 0 24 24" aria-hidden="true"><path d={left ? 'M15 4 7 12l8 8' : 'M9 4l8 8-8 8'} fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" /></svg>

/** Step the bike on show: -1 back, +1 on. */
export function stepBike(dir) {
  const i = BIKE_ORDER.indexOf(game.selectBike)
  const next = BIKE_ORDER[Math.max(0, Math.min(BIKE_ORDER.length - 1, i + dir))]
  if (next === game.selectBike) return false
  game.selectBike = next
  return true
}

/** Over the turning bike: its name, what it's like, how it compares, and Ride (or what unlocks it). */
function BikeSelect({ onRide, onBack, onStep, touch }) {
  const bike = bikeById(game.selectBike)
  const index = BIKE_ORDER.indexOf(bike.id)
  const locked = !game.progress.unlocked.bikes.includes(bike.id)
  const lv = levelOf(game.progress.xp)
  const STATS = [['Top speed', 'speed', bike.stats.speed], ['Acceleration', 'accel', bike.stats.accel], ['Handling', 'handling', bike.bars.handling > 0.7 ? 'Sharp' : 'Easy']]
  return <div className="select">
    <div className="select-top">
      <small>{game.pendingMode === 'shift' ? 'Start shift' : 'Free ride'}</small>
      <h2>Choose your bike</h2>
      <div className="select-dots">{BIKE_ORDER.map((id) => <i key={id} className={id === bike.id ? 'on' : ''} />)}</div>
    </div>
    {index > 0 && <button className="select-arrow left" onClick={() => onStep(-1)} aria-label="Previous bike"><Chevron left /></button>}
    {index < BIKE_ORDER.length - 1 && <button className="select-arrow right" onClick={() => onStep(1)} aria-label="Next bike"><Chevron /></button>}
    <div key={bike.id} className={`select-card${locked ? ' locked' : ''}`}>
      <div className="select-name">
        <b>{bike.name}</b>
        {locked ? <span className="select-lock"><Padlock size={14} />Level {bike.level}</span> : <span className="select-owned">{index === 0 ? 'Your bike' : 'Unlocked'}</span>}
      </div>
      <div className="select-kind">{bike.kind}</div>
      <p>{bike.blurb}</p>
      <div className="select-stats">
        {STATS.map(([label, key, value]) => <div key={key}>
          <span>{label}</span>
          <div className="select-bar"><div style={{ width: `${bike.bars[key] * 100}%` }} /></div>
          <em>{value}</em>
        </div>)}
      </div>
      {locked && <div className="select-unlock">
        <span>Reach level {bike.level} to unlock · you're level {lv.level}</span>
        <div className="level-track"><div className="level-fill" style={{ width: `${Math.min(1, unlockProgress(game.progress.xp, bike.level)) * 100}%` }} /></div>
      </div>}
      <div className="select-buttons">
        <button onClick={onBack}>{touch ? 'Back' : 'Esc · Back'}</button>
        <button className="primary" disabled={locked} onClick={onRide}>
          {locked ? <><Padlock size={15} /> Locked</> : game.pendingMode === 'shift' ? 'Start shift' : 'Ride'}
          {!locked && !touch && <span>Enter</span>}
        </button>
      </div>
    </div>
    {!touch && <div className="select-hint"><kbd>←</kbd><kbd>→</kbd> switch bike</div>}
  </div>
}

/** How far the courier's XP has come toward the start of a level, 0..1. */
function unlockProgress(xp, level) {
  let need = 0
  for (let n = 1; n < level; n++) need += xpToNext(n)
  return need ? xp / need : 1
}

// ---------- HUD --------------------------------------------------------------
export default function HUD({ quality, level, onQuality }) {
  const [, setTick] = useState(0)
  const flashRef = useRef()
  const lastLandmark = useRef('')
  const [landmark, setLandmark] = useState({ name: '', key: 0 })
  const [touch, setTouch] = useState(() => window.matchMedia('(any-pointer: coarse)').matches || navigator.maxTouchPoints > 0)
  // the phone: up on its own while there are orders to take, down while one is on the go,
  // unless the player raised or lowered it (Tab) since the shift last changed between the two
  const [phoneChoice, setPhoneChoice] = useState(null) // { group, up }
  const phoneNow = useRef({ group: '', up: false })
  const buzz = useRef({ board: -1, at: -1e9, banner: null })
  // which app is open: motoca in a shift, Sintonia in free ride, a new board of orders opens motoca
  const phoneApp = useRef({ app: 'music', mode: null })
  const rideStart = useRef(performance.now())
  const setApp = (app) => { phoneApp.current.app = app; setTick((t) => t + 1) }
  const [showAchievements, setShowAchievements] = useState(false)
  // the menu's full map (the key handler reads the ref)
  const [mapOpen, setMapOpenState] = useState(false)
  const mapOpenRef = useRef(false)
  const setMapOpen = (open) => { mapOpenRef.current = open; setMapOpenState(open) }
  const [goOpen, setGoOpenState] = useState(false)
  const goOpenRef = useRef(false)
  const setGoOpen = (open) => { goOpenRef.current = open; setGoOpenState(open) }
  // Ride on the selection screen: starting to ride is the user gesture browsers require for sound
  function rideNow() {
    if (!game.progress.unlocked.bikes.includes(game.selectBike)) return
    bikeAudio.start()
    bikeAudio.setBike(bikeById(game.selectBike))
    keys.clear()
    rideSelected()
  }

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
        // Tab: on foot the weapon wheel (WeaponHUD.jsx); on the bike a tap is the phone (on letting go, below)
        // and holding it the weapon wheel
        if (e.code === 'Tab') e.preventDefault()
        // R reloads with a gun in hand; otherwise it puts you back at the start
        if (e.code === 'KeyR') {
          if (game.armed && game.arsenal?.weapon) game.reloadRequest = true
          else game.respawn = true
        }
        if (e.code === 'KeyF') game.footToggle = true
        if (e.code === 'KeyN') { chooseTime(timeOfDay === 'night' ? 'day' : 'night'); setTick((t) => t + 1) }
        if (e.code === 'KeyV') cycleView()
        if (e.code === 'KeyQ' || e.code === 'KeyE') { radio.turn(e.code === 'KeyE' ? 1 : -1); setTick((t) => t + 1) }
        if (e.code === 'Minus' || e.code === 'NumpadSubtract' || e.code === 'Equal' || e.code === 'NumpadAdd') {
          radio.setVolume(radio.volume + (e.code === 'Minus' || e.code === 'NumpadSubtract' ? -0.1 : 0.1))
          setTick((t) => t + 1)
        }
        if (e.code === 'KeyT') {
          // the next app, with the phone up
          const p = phoneApp.current
          p.app = APPS[(APPS.indexOf(p.app) + 1) % APPS.length]
          setPhoneChoice({ group: phoneNow.current.group, up: true })
        }
        if (e.code === 'Escape') { game.phase = 'title'; resetTouchInput(); keys.clear() }
      } else if (mapOpenRef.current) {
        if (e.code === 'Escape') setMapOpen(false)
      } else if (goOpenRef.current) {
        if (e.code === 'Escape') setGoOpen(false)
      } else if (game.phase === 'select') {
        if (e.code === 'ArrowRight' || e.code === 'KeyD') { stepBike(1); setTick((t) => t + 1) }
        if (e.code === 'ArrowLeft' || e.code === 'KeyA') { stepBike(-1); setTick((t) => t + 1) }
        if (e.code === 'Enter') rideNow()
        if (e.code === 'Escape') game.phase = 'title'
      } else if (e.code === 'Enter') {
        if (game.summary) game.summary = null
        else if (game.shift) { bikeAudio.start(); resumeShift() }
        else chooseBike('shift')
      }
    }
    // on the bike, a Tab let go before the weapon wheel opened (WeaponHUD.jsx) raises or lowers the phone
    let tabOnBike = false
    const onTabDown = (e) => { if (e.code === 'Tab' && !e.repeat) tabOnBike = game.phase === 'riding' && !game.onFoot }
    const onTabUp = (e) => {
      if (e.code !== 'Tab') return
      if (tabOnBike && !game.tabWheel && game.phase === 'riding' && !game.onFoot) {
        const { group, up } = phoneNow.current
        setPhoneChoice({ group, up: !up })
      }
      tabOnBike = false
      game.tabWheel = false
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener('keydown', onTabDown)
    window.addEventListener('keyup', onTabUp)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('keydown', onTabDown)
      window.removeEventListener('keyup', onTabUp)
    }
  }, [])

  const begin = () => { setMapOpen(false); chooseBike('free'); setTick((t) => t + 1) }
  const beginShift = () => { setMapOpen(false); chooseBike('shift'); setTick((t) => t + 1) }
  const resume = () => { setMapOpen(false); bikeAudio.start(); keys.clear(); resumeShift() }
  const finishShift = () => { endShift(); keys.clear() }
  const goTo = (p) => { setGoOpen(false); setMapOpen(false); bikeAudio.start(); keys.clear(); travelTo({ ...placeSpot(p), name: p.name }) }

  const g = game
  const riding = g.phase === 'riding'
  const shift = g.mode === 'shift' ? g.shift : null
  const target = shift && currentTarget(shift)
  const active = shift && ['toPickup', 'loading', 'toDropoff', 'handover'].includes(shift.phase)
  const targetPoint = target && stopPoint(target)
  const targetDistance = target ? Math.hypot(targetPoint.x - g.pos.x, targetPoint.z - g.pos.z) : 0
  // a pickup at a shop you can walk into: park, get off and collect at the counter
  const walkIn = target?.inside && shift.phase === 'toPickup' && targetDistance < 45
    ? (g.onFoot ? (targetDistance > 1.5 ? 'Walk in to the counter' : null) : 'Park and get off: the order is at the counter') : null
  const bearing = target ? guideBearing(g.pos, target, g.heading) : 0
  const elapsed = active && shift.order.pickedAt != null ? shift.clock - shift.order.pickedAt + (shift.order.timePenalty || 0) : 0
  const rating = courierRating(shift ? shift.ratings : g.progress?.ratings || [])
  const scoreColor = (x) => x > 0.65 ? '#33e07a' : x > 0.3 ? '#f2c230' : '#ff5a4a'
  if (riding && phoneApp.current.mode !== g.mode) {
    phoneApp.current = { app: shift ? 'motoca' : 'music', mode: g.mode }
    rideStart.current = performance.now()
  }
  const phoneGroup = !shift ? 'free' : shift.phase === 'offers' ? 'offers' : shift.phase === 'result' ? 'result' : 'order'
  const phoneUp = phoneChoice && phoneChoice.group === phoneGroup ? phoneChoice.up : phoneGroup === 'offers'
  phoneNow.current = { group: phoneGroup, up: phoneUp }
  if (shift && shift.boardId !== buzz.current.board) {
    // a new board of orders came in (the sound is the shift event's): shake, and a banner on the screen
    const first = buzz.current.board < 0 || shift.boardId <= 1
    buzz.current = { board: shift.boardId, at: performance.now(), banner: { key: shift.boardId, text: first ? 'Você está online · pedidos chegando' : `${shift.offers.length} novos pedidos perto de você` } }
    phoneApp.current.app = 'motoca'
  }
  const sinceBuzz = performance.now() - buzz.current.at
  const spec = g.engineSpec || ENGINE
  const revs = Math.max(0, Math.min(1, (g.rpm - spec.idleRpm) / (spec.redlineRpm - spec.idleRpm)))

  return (
    <div className={`hud${touch ? ' touch-ui' : ''}`}>
      <div ref={flashRef} className="flash" />
      <WeaponHUD touch={touch} />
      <PoliceHUD touch={touch} />

      {g.phase === 'title' && (
        <div className="title">
          <div className="card">
            <div className="kicker">Rio de Janeiro · {timeOfDay === "night" ? "night" : "golden hour"}</div>
            <h1>GTA Brasil</h1>
            <p className="sub">Ride a delivery motorcycle through Rio's South Zone: the beachfront at Copacabana and Ipanema, the streets around the Lagoa, up to the foot of the favelas on the hills.</p>
            {g.summary ? <div className="shift-summary">
              <h2>Shift summary</h2>
              <p>{g.summary.deliveries} deliveries · {g.summary.failed} failed</p>
              <p>{formatMoney(g.summary.earnings)} earned · {g.summary.averageStars.toFixed(1)} ★ average</p>
              <p>Courier rating ★ {formatRating(g.summary.rating)} · {percent(payFactor(g.summary.rating))}</p>
              <p>Best delivery {formatMoney(g.summary.bestDelivery)}{g.summary.rushes > 0 && ` · ${g.summary.rushes} urgent on time`}</p>
              {g.summary.xp > 0 && <p className="summary-xp">+{g.summary.xp} XP · level {levelOf(g.progress.xp).level}</p>}
              <button className="primary" onClick={() => { g.summary = null }}>OK</button>
            </div> : <div className="buttons">
              {g.shift ? <>
                <button className="primary" onClick={resume}>Resume shift</button>
                <button onClick={finishShift}>End shift</button>
              </> : <>
                <button className="primary" onClick={beginShift}>Start shift <span>deliveries · earn R$</span></button>
                <button onClick={begin}>Free ride</button>
              </>}
              <button className="map-open" onClick={() => setMapOpen(true)}><MapIcon />Map</button>
              <button className="go-open" onClick={() => setGoOpen(true)} disabled={!!g.shift} title={g.shift ? 'End the shift to travel' : 'Jump to a place'}>Go to…</button>
            </div>}
            <div className="lifetime">★ {formatRating(rating)} · {formatMoney(g.progress?.earnings || 0)} total · {g.progress?.deliveries || 0} deliveries</div>
            {(() => {
              const lv = levelOf(g.progress.xp)
              const sport = g.progress.unlocked.bikes.includes('sport')
              return <div className="title-level">
                <div className="level-badge"><small>LV</small>{lv.level}</div>
                <div className="title-level-main">
                  <div className="level-track"><div className="level-fill" style={{ width: `${lv.frac * 100}%` }} /></div>
                  <span>{lv.into} / {lv.need} XP · {sport ? 'Sport bike unlocked' : `sport bike at level ${LEVEL.sportAt}`}</span>
                </div>
                <button className="achievements-toggle" onClick={() => setShowAchievements((v) => !v)} aria-expanded={showAchievements}>
                  <Trophy size={16} />{g.progress.achievements.length}/{ACHIEVEMENTS.length}
                </button>
              </div>
            })()}
            {showAchievements && <AchievementList earned={g.progress.achievements} />}
            <div className="quality radio-volume">
              <span className="qlabel">Radio</span>
              <input type="range" min="0" max="1" step="0.05" value={radio.volume} aria-label="Radio volume"
                onChange={(e) => { radio.setVolume(Number(e.target.value)); setTick((t) => t + 1) }} />
              <span className="qnote">{radio.volume === 0 ? 'off' : `${Math.round(radio.volume * 100)}%`}</span>
            </div>
            <div className="quality" role="group" aria-label="Time of day">
              <span className="qlabel">Time</span>
              {TIME_CHOICES.map((t) => (
                <button key={t} className={t === timeOfDay ? 'on' : ''} aria-pressed={t === timeOfDay} onClick={() => { chooseTime(t); setTick((n) => n + 1) }}>
                  {TIMES[t].label}
                </button>
              ))}
              {timeOfDay === 'night' && <span className="qnote">tips +50% on a shift</span>}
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
              <div><kbd>V</kbd> camera · <kbd>C</kbd> look back (hold) · <kbd>R</kbd> respawn · <kbd>N</kbd> night · <kbd>M</kbd> mute · <kbd>Esc</kbd> menu</div>
              <div><kbd>Q</kbd><kbd>E</kbd> radio station · <kbd>−</kbd><kbd>=</kbd> volume · <kbd>T</kbd> phone apps</div>
              <div><kbd>Tab</kbd> phone · <kbd>1</kbd><kbd>2</kbd><kbd>3</kbd> accept · <kbd>X</kbd> cancel · <kbd>Enter</kbd> continue</div>
              <div><kbd>F</kbd> get off when stopped / back on · on foot <kbd>W</kbd> walk, hold <kbd>Shift</kbd> to run</div>
            </div>}
          </div>
        </div>
      )}

      {g.phase === 'title' && goOpen && <div className="map-overlay" onPointerDown={(e) => { if (e.target === e.currentTarget) setGoOpen(false) }}>
        <div className="map-panel go-panel">
          <header>
            <b>Go to</b>
            <span>Jump there on the bike, in free ride</span>
            <button className="map-close" aria-label="Close" onClick={() => setGoOpen(false)}>✕</button>
          </header>
          <div className="go-groups">
            {PLACES.map((group) => <section key={group.group}>
              <h3>{group.group}</h3>
              <div className="go-list">{group.items.map((p) => <button key={p.name} onClick={() => goTo(p)}>{p.name}</button>)}</div>
            </section>)}
          </div>
        </div>
      </div>}
      {g.phase === 'title' && mapOpen && <div className="map-overlay" onPointerDown={(e) => { if (e.target === e.currentTarget) setMapOpen(false) }}>
        <div className="map-panel">
          <header>
            <MapIcon />
            <b>Mapa</b>
            <span>{g.landmark || 'Rio de Janeiro'}</span>
            <button className="map-close" aria-label="Close the map" onClick={() => setMapOpen(false)}>✕</button>
          </header>
          <MapView zoom={0.32} />
          <footer>
            <span className="map-key"><i className="you" />You</span>
            <span className="map-key"><i className="pick" />Pickup</span>
            <span className="map-key"><i className="drop" />Drop-off</span>
            <em>{touch ? 'Drag to move · pinch to zoom' : 'Drag to move · scroll to zoom · Esc to close'}</em>
          </footer>
        </div>
      </div>}

      {g.phase === 'select' && <BikeSelect touch={touch} onRide={rideNow} onBack={() => { g.phase = 'title'; setTick((t) => t + 1) }}
        onStep={(d) => { stepBike(d); setTick((t) => t + 1) }} />}

      {riding && (
        <>
          <LevelBar xp={g.progress.xp} />
          <Rewards />
          <div className="topleft">
            <div className="small">{shift ? `Turno · ${formatMoney(shift.earnings)} · ${shift.deliveries} entregas · ★ ${formatRating(rating)}` : 'Free ride'}{!touch && (g.onFoot ? ' · Shift run · F get on / steal a car · V camera · Esc for menu' : g.inCar ? ' · F get out · Space handbrake · V camera · C look back · Esc for menu' : ' · F get off · V camera · C look back · Esc for menu')}</div>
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
          {<Phone app={phoneApp.current.app} onApp={setApp} shift={shift} progress={g.progress}
            clock={shift ? shift.clock : (performance.now() - rideStart.current) / 1000} up={phoneUp} buzzing={sinceBuzz < 900} banner={sinceBuzz < 2600 ? buzz.current.banner : null}
            rating={rating} touch={touch} targetDistance={targetDistance} place={g.landmark}
            onToggle={() => setPhoneChoice({ group: phoneGroup, up: !phoneUp })} />}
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
              <Reaction result={shift.result} />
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
              {shift.result.award && (shift.result.award.xp > 0 || shift.result.award.bonus > 0) && <div className="result-xp">
                <b>+{shift.result.award.xp + shift.result.award.bonus} XP</b>
                {shift.result.award.achievements.map((a) => <div key={a.id} className="result-achievement"><Trophy size={16} />{a.title}<em>+{a.xp} XP</em></div>)}
                {shift.result.award.level > shift.result.award.levelBefore && <div className="result-level">Level {shift.result.award.level}!{shift.result.award.unlocks.includes('sport') && ' Sport bike unlocked'}</div>}
              </div>}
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
          <RadioDisplay touch={touch} onTurn={(d) => { bikeAudio.start(); radio.turn(d); setTick((t) => t + 1) }} />
          {touch && <>
            <div className="ride-toolbar">
              <button onClick={() => { resetTouchInput(); keys.clear(); g.phase = 'title' }}>Menu</button>
              <button onClick={() => { g.respawn = true }}>Respawn</button>
              <button onClick={cycleView}>Camera</button>
              <button aria-label={g.muted ? 'Unmute sound' : 'Mute sound'} aria-pressed={g.muted}
                onClick={() => { bikeAudio.start(); g.muted = !g.muted }}>{g.muted ? 'Unmute' : 'Mute'}</button>
            </div>
            <TouchControls onFoot={g.onFoot} />
          </>}
          <div key={landmark.key} className="landmark">{landmark.name}</div>
          {g.messageT > 0 && <div className="message">{g.message}</div>}
          {walkIn && !(g.onFoot && g.nearBike) && g.messageT <= 0 && <div className={g.onFoot ? 'foot-prompt walk-in' : 'foot-prompt walk-in over-gauges'}>
            {!g.onFoot && (touch ? 'Tap Get off · ' : <><kbd>F</kbd></>)}{walkIn}</div>}
          {g.onFoot && g.nearBike && !g.nearCar && g.messageT <= 0 && <div className="foot-prompt">{touch ? 'Tap Ride to get on' : <><kbd>F</kbd> Get on</>}</div>}
          {g.onFoot && g.nearCar && !g.entering && g.messageT <= 0 && <div className="foot-prompt">
            {touch ? 'Tap Ride: ' : <kbd>F</kbd>} {CAR_VERB[g.nearCar.kind === 'traffic' && g.nearCar.ref?.police ? 'police' : g.nearCar.kind]}
            {g.nearBike && !touch && <span className="also"> · on the bike: step closer to it</span>}</div>}
          {g.entering && g.entering.need > 0.4 && <div className="foot-prompt entering">
            <span>{g.entering.kind === 'parked' ? 'Breaking in…' : 'Pulling the driver out…'}</span>
            <div className="bar"><div style={{ width: `${Math.min(1, g.entering.t / g.entering.need) * 100}%` }} /></div></div>}
          {g.inCar && g.messageT <= 0 && Math.abs(g.speed) < 3 && <div className="foot-prompt over-gauges dim">{touch ? 'Tap Get off to get out' : <><kbd>F</kbd> Get out · <kbd>Space</kbd> handbrake</>}</div>}
          {g.onFoot && g.board && !g.nearBike && !g.riding && g.messageT <= 0 && <div className="foot-prompt board">
            {touch ? 'Tap Ride' : <kbd>F</kbd>} Take the {g.board.ride.short} to {g.board.end.to}</div>}
          {g.riding && <div className="ride-film">
            <div className="ride-bar top" /><div className="ride-bar bottom" />
            <div className="ride-title"><b>{g.riding.name}</b><span>to {g.riding.to}</span></div>
            <button className="ride-skip" onClick={() => { g.rideSkip = true }}>{touch ? 'Skip' : <><kbd>Enter</kbd> Skip</>}</button>
          </div>}
          {!g.onFoot && <div className="gauges">
            <div className="g"><label>Speed</label><b>{Math.round(Math.abs(g.speed) * 3.6)}</b><i>km/h</i></div>
            <div className="g"><label>Gear</label><b>{g.speed < -0.05 ? 'R' : g.gear}</b></div>
            <div className="g rev">
              <label>Revs</label>
              <div className="bar"><div style={{ width: `${revs * 100}%` }} className={revs > 0.85 ? 'on' : ''} /></div>
            </div>
            {g.inCar && g.carHealth != null && <div className="g rev car-health">
              <label>Car</label>
              <div className="bar"><div style={{ width: `${Math.max(0, g.carHealth) * 100}%` }} className={g.carHealth < 0.4 ? 'hurt' : ''} /></div>
            </div>}
          </div>}
        </>
      )}
    </div>
  )
}
