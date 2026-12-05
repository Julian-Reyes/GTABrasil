// Bits the HUD and the phone share: the rush flame, cargo names, clock and distance text,
// the trophy and the list of achievements.
import { ACHIEVEMENTS } from '../delivery/levels.js'
import { customerReaction } from '../delivery/reactions.js'

/** The rush orders' flame. */
export function Flame({ size = 14 }) {
  return <svg className="flame" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
    <path d="M12 1.5c.6 4-3.2 5.6-4.9 9-1.9 3.8-.4 9.7 4.9 11.9 5.4-1 8.2-5.6 7-10.7-.6-2.6-2.2-4.1-3.2-5.6-.2 2.2-1 3.4-2.2 4-.3-3.6-.5-6.2-1.6-8.6z" fill="#ff7a1a" />
    <path d="M12.2 10.5c-.9 2.3-3.4 3.6-3 6.9.3 2.3 1.6 3.9 3 4.5 2.3-.5 3.8-2.6 3.4-5-.3-1.6-1.3-2.4-2-3.4-.3 1.1-.7 1.6-1.3 1.9-.1-1.7.3-3.3-.1-4.9z" fill="#ffd23a" />
  </svg>
}

export const CARGO_LABEL = { fragile: 'Marmita', drinks: 'Bebidas', pizza: 'Pizza', frozen: 'Açaí', parcel: 'Remédios', groceries: 'Compras' }
export const clockText = (seconds) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`
export const distanceText = (metres) => metres < 1000 ? `${Math.round(metres)} m` : `${(metres / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} km`
export const percent = (factor) => factor === 1 ? 'standard pay' : `pay ${factor > 1 ? '+' : '−'}${Math.round(Math.abs(factor - 1) * 100)}%`

/** The achievements' trophy. */
const FACE = { love: '😍', happy: '🙂', meh: '😐', upset: '😕', angry: '😠' }

/** The customer's message on the results card: a face, the line, its English, who said it. `small` on the phone. */
export function Reaction({ result, small = false }) {
  const r = customerReaction(result)
  return <div className={`reaction ${r.mood}${small ? ' small' : ''}`}>
    <span className="reaction-face" aria-hidden="true">{FACE[r.mood]}</span>
    <div className="reaction-bubble">
      <q>{r.pt}</q>
      {!small && <em>{r.en}</em>}
      <span>— {r.name}</span>
    </div>
  </div>
}

export function Trophy({ size = 18 }) {
  return <svg className="trophy" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
    <path d="M7 3h10v3h3.2c0 3.4-1.7 5.6-4.4 6.1A5.2 5.2 0 0 1 13 15v2.2h3.2V21H7.8v-3.8H11V15a5.2 5.2 0 0 1-2.8-2.9C5.5 11.6 3.8 9.4 3.8 6H7V3Zm-1.2 4.8c.3 1.4 1 2.3 1.6 2.6-.2-.8-.4-1.7-.4-2.6H5.8Zm11 0c0 .9-.2 1.8-.4 2.6.6-.3 1.3-1.2 1.6-2.6h-1.2Z" fill="#f7c600" />
    <path d="M9 4.6h1.6v6.2c-.9-.6-1.6-2.4-1.6-4.2v-2Z" fill="#fff3b0" opacity=".8" />
  </svg>
}

/** Every achievement, the earned ones lit. */
export function AchievementList({ earned }) {
  return <div className="achievement-list">
    {ACHIEVEMENTS.map((a) => <div key={a.id} className={earned.includes(a.id) ? 'got' : ''}>
      <Trophy size={20} /><span><b>{a.title}</b><small>{a.text}</small></span><em>+{a.xp} XP</em>
    </div>)}
  </div>
}
