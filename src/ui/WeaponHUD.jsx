import { useEffect, useRef, useState } from 'react'
import { game } from '../game.js'
import { mouse } from '../combat/mouse.js'
import { WEAPONS, WHEEL } from '../combat/weapons.js'

// The gunplay's HUD (src/combat/): the crosshair (opening with the gun's
// spread, red over a person), the hit marker (red X on a kill), the ammunition
// under the minimap, and the weapon wheel: hold Tab on foot, move the mouse
// toward a slot (or point at it), let go of Tab to take that weapon. The world
// slows while the wheel is open. The crosshair and marker are moved every
// frame through refs; the rest re-renders with the HUD's tick.

const WHEEL_SLOW = 0.3
const PICK_PX = 22 // how far the mouse moves before a slot is picked
const R_OUT = 190, R_IN = 92 // the wheel's ring, px

/** Silhouettes, in a 100 × 40 box, facing right. */
const ICONS = {
  pistol: 'M22 12 L80 12 L82 14 L82 20 L50 20 L47 24 L44 24 L41 21 L38 21 L36 36 L24 36 L26 21 L22 20 Z',
  smg: 'M10 14 L18 14 L18 12 L74 12 L74 15 L88 15 L88 19 L74 19 L74 22 L56 22 L54 36 L47 36 L48 22 L40 22 L38 32 L31 32 L33 22 L26 22 L22 26 L10 26 L12 20 L10 20 Z',
  rifle: 'M4 15 L18 13 L22 15 L32 15 L32 10 L46 10 L46 13 L80 13 L80 15 L96 15 L96 18 L80 18 L80 21 L56 21 L52 35 L45 34 L48 21 L42 21 L40 30 L34 30 L36 21 L22 21 L18 26 L4 26 Z',
  unarmed: 'M36 14 Q36 9 41 9 L47 9 Q49 7 52 8 Q55 6 58 8 Q61 7 63 10 Q67 10 67 15 L67 26 Q67 34 58 35 L46 35 Q38 35 36 28 Z',
}

function Icon({ id, width = 100 }) {
  const d = ICONS[id]
  if (!d) return null
  return <svg className="weapon-icon" viewBox="0 0 100 40" width={width} height={width * 0.4}><path d={d} /></svg>
}

function Stat({ label, value }) {
  return <div className="wheel-stat"><span>{label}</span><i><b style={{ width: `${Math.round(value * 100)}%` }} /></i></div>
}

/** Which slot the mouse points at, from its summed movement (or null near the middle). */
function slotFrom(x, y) {
  if (Math.hypot(x, y) < PICK_PX) return null
  const a = Math.atan2(x, -y) // 0 at the top, clockwise
  return ((Math.round(a / ((Math.PI * 2) / WHEEL.length)) % WHEEL.length) + WHEEL.length) % WHEEL.length
}

export default function WeaponHUD({ touch }) {
  const cross = useRef()
  const marker = useRef()
  const [wheel, setWheel] = useState(null) // { hover } while open
  const wheelRef = useRef(null)
  const setWheelState = (w) => { wheelRef.current = w; setWheel(w) }

  // hold Tab to open the wheel, let go to choose
  useEffect(() => {
    const open = () => {
      if (game.phase !== 'riding' || !game.onFoot || wheelRef.current) return
      mouse.wheelOpen = true
      mouse.wx = mouse.wy = 0
      game.timeScale = WHEEL_SLOW
      const i = WHEEL.findIndex((s) => s.weapon === (game.arsenal?.current || 'unarmed'))
      setWheelState({ hover: i >= 0 ? i : null })
    }
    const close = (choose) => {
      const w = wheelRef.current
      if (!w) return
      mouse.wheelOpen = false
      game.timeScale = 1
      const slot = w.hover != null ? WHEEL[w.hover] : null
      if (choose && slot?.weapon && game.arsenal?.owns(slot.weapon)) game.selectWeapon = slot.weapon
      setWheelState(null)
    }
    const down = (e) => {
      if (e.code !== 'Tab' || !game.onFoot || game.phase !== 'riding') return
      e.preventDefault()
      if (!e.repeat) open()
    }
    const up = (e) => { if (e.code === 'Tab') close(true) }
    const blur = () => close(false)
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    window.addEventListener('blur', blur)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
      window.removeEventListener('blur', blur)
      mouse.wheelOpen = false
      game.timeScale = 1
    }
  }, [])

  // every frame: the crosshair, the hit marker, and the wheel following the mouse
  useEffect(() => {
    let raf
    const loop = () => {
      const c = game.combat, a = game.arsenal
      const el = cross.current
      if (el) {
        const show = game.phase === 'riding' && game.onFoot && c?.active && a?.weapon && !wheelRef.current
        const up = show && a.up(c.aiming)
        el.style.opacity = show ? (up ? 1 : 0.5) : 0
        el.classList.toggle('dot', !up)
        el.classList.toggle('on-person', game.crosshairOn === 'person')
        if (up) {
          // the gap opens with the spread: the cone's half-angle as pixels on the screen
          const fov = ((game.fov || 50) * Math.PI) / 180
          const px = (Math.tan(a.spread(c.aiming, c.moveFrac)) / Math.tan(fov / 2)) * (window.innerHeight / 2)
          el.style.setProperty('--gap', `${Math.min(60, 3 + px)}px`)
        }
      }
      const m = marker.current
      if (m) {
        const h = game.hitMarker
        const t = h ? (performance.now() - h.at) / 1000 : 9
        m.style.opacity = t < 0.28 ? 1 - t / 0.28 : 0
        m.classList.toggle('kill', !!h?.kill)
        m.style.setProperty('--grow', `${(h?.kill ? 1.25 : 1) + t * 1.5}`)
      }
      const w = wheelRef.current
      if (w && mouse.locked) {
        // keep the summed movement short, so turning back toward another slot is quick
        const l = Math.hypot(mouse.wx, mouse.wy)
        if (l > 90) { mouse.wx *= 90 / l; mouse.wy *= 90 / l }
        const hover = slotFrom(mouse.wx, mouse.wy)
        if (hover != null && hover !== w.hover) setWheelState({ hover })
      }
      raf = requestAnimationFrame(loop)
    }
    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [])

  const a = game.arsenal
  const riding = game.phase === 'riding'
  const weapon = a?.weapon
  const ammo = weapon && a.ammo[weapon.id]
  const hint = riding && game.onFoot && !touch && !game.combat?.active

  return <>
    <div ref={cross} className="crosshair"><i /><i /><i /><i /><b /></div>
    <div ref={marker} className="hit-marker"><i /><i /><i /><i /></div>
    {riding && game.onFoot && weapon && <div className={`ammo${a.reloading ? ' reloading' : ''}`}>
      <Icon id={weapon.id} width={92} />
      <div className="ammo-count"><b>{ammo.mag}</b><span>/ {ammo.reserve}</span></div>
      {a.reloading && <div className="ammo-reload"><i style={{ width: `${a.reloadProgress * 100}%` }} /></div>}
    </div>}
    {hint && <div className="combat-hint">Click to aim with the mouse · <b>Tab</b> weapons</div>}
    {wheel && <div className="weapon-wheel">
      <svg viewBox={`${-R_OUT - 10} ${-R_OUT - 10} ${2 * R_OUT + 20} ${2 * R_OUT + 20}`} width={2 * R_OUT + 20} height={2 * R_OUT + 20}>
        <circle className="wheel-hub" r={R_IN - 8} />
        {WHEEL.map((slot, i) => {
          const n = WHEEL.length, span = (Math.PI * 2) / n, gap = 0.012
          const a0 = (i - 0.5) * span + gap, a1 = (i + 0.5) * span - gap
          const p = (r, ang) => `${(Math.sin(ang) * r).toFixed(1)} ${(-Math.cos(ang) * r).toFixed(1)}`
          const d = `M${p(R_IN, a0)} L${p(R_OUT, a0)} A${R_OUT} ${R_OUT} 0 0 1 ${p(R_OUT, a1)} L${p(R_IN, a1)} A${R_IN} ${R_IN} 0 0 0 ${p(R_IN, a0)} Z`
          const owned = slot.weapon && (slot.weapon === 'unarmed' || a?.owns(slot.weapon))
          const current = slot.weapon && (a?.current || 'unarmed') === slot.weapon
          const mid = i * span, r = (R_IN + R_OUT) / 2
          const cx = Math.sin(mid) * r, cy = -Math.cos(mid) * r
          return <g key={slot.slot} className={`wheel-slot${owned ? '' : ' empty'}${wheel.hover === i ? ' hover' : ''}${current ? ' current' : ''}`}
            onMouseEnter={() => setWheelState({ hover: i })}>
            <path className="slot-bg" d={d} />
            {owned && ICONS[slot.weapon] && <g transform={`translate(${cx - 32} ${cy - 13}) scale(0.64)`}><path className="slot-icon" d={ICONS[slot.weapon]} /></g>}
            {!owned && <text x={cx} y={cy + 4} textAnchor="middle">{slot.label}</text>}
          </g>
        })}
      </svg>
      {(() => {
        const slot = wheel.hover != null ? WHEEL[wheel.hover] : null
        const w = slot?.weapon && WEAPONS[slot.weapon]
        const am = w && a?.ammo[w.id]
        return <div className="wheel-centre">
          <small>{slot ? slot.label : 'Weapons'}</small>
          <strong>{w ? w.name : slot?.weapon === 'unarmed' ? 'Unarmed' : slot ? 'Empty' : ''}</strong>
          {am && <em>{am.mag} / {am.reserve}</em>}
          {w && <div className="wheel-stats">
            <Stat label="Damage" value={w.stats.damage} />
            <Stat label="Fire rate" value={w.stats.rate} />
            <Stat label="Accuracy" value={w.stats.accuracy} />
            <Stat label="Range" value={w.stats.range} />
          </div>}
        </div>
      })()}
    </div>}
  </>
}
