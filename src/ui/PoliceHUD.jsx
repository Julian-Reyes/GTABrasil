import { useEffect, useRef, useState } from 'react'
import { game } from '../game.js'
import { HEALTH } from '../combat/health.js'

// The police's side of the HUD (src/police/): the wanted stars under the
// minimap (flashing while they search, pulsing as one is added), the health
// bar above them, a red flash at the screen's edges when a bullet finds you,
// and the WASTED / BUSTED card over a greyed world. Written every frame
// through refs; only the card is React state.

const BANNER = { spotted: 'Spotted!', lost: 'Out of sight: leave the circle or hide', cleared: 'You lost the police', wreck: 'Police car wrecked' }
const STAR = 'M12 2 L14.9 8.6 L22 9.3 L16.6 14 L18.2 21 L12 17.3 L5.8 21 L7.4 14 L2 9.3 L9.1 8.6 Z'

export default function PoliceHUD({ touch }) {
  const stars = useRef()
  const bar = useRef()
  const fill = useRef()
  const hurt = useRef()
  const arrow = useRef()
  const banner = useRef()
  const line = useRef()
  const [down, setDown] = useState(null)

  useEffect(() => {
    let raf
    let shown = null
    const loop = () => {
      raf = requestAnimationFrame(loop)
      const riding = game.phase === 'riding'
      const W = game.wanted, H = game.health
      const el = stars.current
      if (el) {
        const level = riding && W ? W.level : 0
        el.style.display = level > 0 ? 'flex' : 'none'
        if (level > 0) {
          const t = performance.now() / 1000
          const kids = el.children
          for (let i = 0; i < kids.length; i++) kids[i].classList.toggle('on', i < level)
          // searching: the stars blink; a new star: a pulse
          el.style.opacity = W.searching ? (Math.floor(t * 2.6) % 2 ? 0.35 : 1) : 1
          el.style.transform = W.changed < 0.6 ? `scale(${1 + 0.25 * (1 - W.changed / 0.6)})` : ''
        }
      }
      if (bar.current && H) {
        bar.current.style.display = riding ? 'block' : 'none'
        const k = H.value / HEALTH.max
        fill.current.style.width = `${k * 100}%`
        fill.current.style.background = k > 0.5 ? '#5fd36a' : k > 0.25 ? '#f0b83a' : '#e84a3a'
      }
      if (hurt.current && H) {
        const since = (performance.now() - H.hitAt) / 1000
        hurt.current.style.opacity = riding ? Math.max(since < 0.5 ? 0.85 * (1 - since / 0.5) : 0, H.value < 25 ? 0.25 + 0.15 * Math.sin(performance.now() / 160) : 0) : 0
      }
      // which way the last hit came from, round the middle of the screen (fading)
      if (arrow.current && H) {
        const since = (performance.now() - H.hitAt) / 1000
        const show = riding && since < 1.6 && game.camYaw != null
        arrow.current.style.opacity = show ? Math.min(1, 2.2 * (1 - since / 1.6)) : 0
        if (show) {
          const yaw = Math.atan2(H.fromX - game.pos.x, H.fromZ - game.pos.z)
          // a heading turning toward +x turns left on screen: clockwise is the other way
          const deg = (-(yaw - game.camYaw) * 180) / Math.PI
          arrow.current.style.transform = `translate(-50%, -50%) rotate(${deg}deg)`
        }
      }
      // spotted / lost them / got away: a banner for a moment
      const A = game.policeAlert
      if (banner.current) {
        const since = A ? (performance.now() - A.at) / 1000 : 99
        const text = A && BANNER[A.kind]
        const show = riding && text && since < 2.6
        banner.current.style.opacity = show ? Math.min(1, 3 * (2.6 - since)) : 0
        if (show && banner.current.dataset.kind !== A.kind + A.at) {
          banner.current.dataset.kind = A.kind + A.at
          banner.current.textContent = text
          banner.current.className = `police-banner ${A.kind}`
        }
      }
      // what the police are saying, as a subtitle
      const L = game.policeLine
      if (line.current) {
        const since = L ? (performance.now() - L.at) / 1000 : 99
        const show = riding && since < 3.2
        line.current.style.opacity = show ? Math.min(1, 3 * (3.2 - since)) : 0
        if (show && line.current.dataset.at !== String(L.at)) {
          line.current.dataset.at = String(L.at)
          line.current.innerHTML = ''
          const b = document.createElement('b')
          b.textContent = (L.radio ? '📻 ' : '') + L.pt
          const i = document.createElement('i')
          i.textContent = L.en
          line.current.append(b, i)
        }
      }
      const d = riding ? game.down?.kind ?? null : null
      if (d !== shown) { shown = d; setDown(d) }
    }
    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [])

  return <>
    <div ref={hurt} className="hurt-flash" />
    <div ref={arrow} className="hit-arrow"><i /></div>
    <div ref={banner} className="police-banner" />
    <div ref={line} className={`police-line${touch ? ' touch' : ''}`} />
    <div ref={bar} className={`health${touch ? ' touch' : ''}`}><i ref={fill} /></div>
    <div ref={stars} className={`wanted${touch ? ' touch' : ''}`}>
      {[0, 1, 2, 3, 4].map((i) => <svg key={i} viewBox="0 0 24 24" width="22" height="22"><path d={STAR} /></svg>)}
    </div>
    {down && <div className={`down-card ${down}`}>
      <strong>{down === 'wasted' ? 'WASTED' : 'BUSTED'}</strong>
      <small>{down === 'wasted' ? 'Back from the hospital in a moment' : 'Your spare ammunition was taken'}</small>
    </div>}
  </>
}
