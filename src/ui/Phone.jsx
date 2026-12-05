// The courier's phone, bottom left, with four apps on its dock (invented
// names): motoca, the delivery app (the order board, the order on the go and
// the last result; offline outside a shift), Mapa (the city map, MapView.jsx,
// following you, with the order or the board's offers on it), Sintonia, the
// music app (what's on, on / off and skip, the volume, and every live station
// to pick from), and Perfil (level, totals and achievements). It comes
// up on its own when there are orders to take, buzzes (shake, vibration, a
// banner) and opens motoca whenever a new board of orders comes in, and lies
// down out of the way, peeking, otherwise. Tab (or tapping its top) raises
// and lowers it, T changes app. It reads the mutable game on the HUD's tick.
import { radio } from '../radio/radio.js'
import { levelOf, ACHIEVEMENTS } from '../delivery/levels.js'
import { AchievementList, Trophy, Reaction } from './deliveryText.jsx'
import CargoIcon, { cargoIconKind } from './CargoIcon.jsx'
import { acceptOffer, cancelOrder } from '../delivery/delivery.js'
import { payFactor, formatRating } from '../delivery/rating.js'
import { formatMoney, rushBonus } from '../delivery/pay.js'
import { OFFER_REFRESH } from '../delivery/tuning.js'
import { saveShiftResult } from '../game.js'
import { timeOfDay } from '../world/env.js'
import { Flame, CARGO_LABEL, clockText, distanceText, percent } from './deliveryText.jsx'
import MapView from './MapView.jsx'

const STAGE = {
  toPickup: 'A caminho da coleta', loading: 'Coletando…', toDropoff: 'A caminho da entrega', handover: 'Entregando…',
}
/** Golden hour (or night), slowly: a game minute every 30 s of the shift. */
const phoneTime = (clock) => {
  const m = (timeOfDay === 'night' ? 22 * 60 + 14 : 17 * 60 + 38) + Math.floor(clock / 30)
  return `${Math.floor(m / 60) % 24}:${String(m % 60).padStart(2, '0')}`
}

function StatusBar({ clock }) {
  return <div className="phone-status">
    <span>{phoneTime(clock)}</span>
    <span className="phone-icons" aria-hidden="true">
      <i className="bars"><b /><b /><b /><b /></i>
      <i className="net">4G</i>
      <i className="battery"><b /></i>
    </span>
  </div>
}

function Offers({ shift, touch }) {
  return <>
    <div className="phone-title">Pedidos perto de você</div>
    {shift.offers.some((o) => (o.tips ?? 1) > 1) && <div className="night-tag">☾ Turno da noite · gorjetas +{Math.round(100 * (Math.max(...shift.offers.map((o) => o.tips ?? 1)) - 1))}%</div>}
    <div className="phone-list">
      {shift.offers.map((offer, i) => <button key={offer.id} className={`offer${offer.rush ? ' rush' : ''}`} onClick={() => acceptOffer(shift, i)}>
        <span className="offer-head"><span className="offer-icon"><CargoIcon kind={cargoIconKind(offer)} size={26} /></span><b>{!touch && `[${i + 1}] `}{offer.pickup.name}</b><span className={`cargo-chip ${offer.cargo}`}>{CARGO_LABEL[offer.cargo]}</span></span>
        <span>→ {offer.dropoff.name} · {offer.dropoff.street}{offer.dropoff.favela && ` · ${offer.dropoff.favela}`}</span>
        <span>{distanceText(offer.route)} · até {formatMoney(offer.estPay)}</span>
        {offer.rush && <span className="rush-tag"><Flame size={13} />Urgente · {clockText(offer.par)} para entregar · bônus {formatMoney(rushBonus(offer.route) * (offer.factor ?? 1))}</span>}
      </button>)}
    </div>
    <div className="refresh"><div style={{ width: `${Math.max(0, 100 * (1 - shift.offersAge / OFFER_REFRESH))}%` }} /></div>
    <div className="phone-hint">{touch ? 'Toque num pedido para aceitar' : '1 2 3 aceitar · novos pedidos em breve'}</div>
  </>
}

function Order({ shift, touch }) {
  const { offer, target } = shift.order
  const picked = target === 'dropoff'
  return <>
    <div className={`phone-stage ${picked ? 'drop' : 'pick'}`}>{offer.rush && <Flame size={13} />}{STAGE[shift.phase]}</div>
    <div className="phone-route">
      <div className={picked ? 'done' : 'now'}>
        <i />
        <span><b>{offer.pickup.name}</b><small>{offer.pickup.street}</small></span>
        <span className={`cargo-chip ${offer.cargo}`}>{CARGO_LABEL[offer.cargo]}</span>
      </div>
      <div className={picked ? 'now' : ''}>
        <i />
        <span><b>{offer.dropoff.name}</b><small>{offer.dropoff.street}{offer.dropoff.favela && ` · ${offer.dropoff.favela}`}</small></span>
      </div>
    </div>
    <dl className="phone-facts">
      <dt>Trajeto</dt><dd>{distanceText(offer.route)}</dd>
      <dt>{offer.rush ? 'Prazo após coleta' : 'Tempo previsto'}</dt><dd>{clockText(offer.par)}</dd>
      <dt>Ganho estimado</dt><dd>{formatMoney(offer.estPay)}</dd>
      {offer.rush && <><dt>Bônus urgente</dt><dd className="bonus">{formatMoney(rushBonus(offer.route) * (offer.factor ?? 1))}</dd></>}
    </dl>
    <button className="phone-cancel" onClick={() => { if (cancelOrder(shift)) saveShiftResult() }}>Cancelar pedido{!touch && ' · X'}</button>
  </>
}

function Result({ shift }) {
  const r = shift.result
  return <div className="phone-result">
    <b>{r.ok ? 'Entregue!' : 'Pedido perdido'}</b>
    <div className="stars">{'★'.repeat(r.stars)}{'☆'.repeat(5 - r.stars)}</div>
    <strong>+ {formatMoney(r.total)}</strong>
    <Reaction result={r} small />
    <span>{r.offer.pickup.name} → {r.offer.dropoff.name}</span>
  </div>
}

/** One line for the delivery app lying down: what's going on. */
function peekLine(shift, targetDistance) {
  if (!shift) return 'Offline · start a shift to get orders'
  if (shift.order && STAGE[shift.phase]) {
    const t = shift.order.target === 'pickup' ? shift.order.offer.pickup : shift.order.offer.dropoff
    return `${shift.order.target === 'pickup' ? 'Coletar em' : 'Entregar em'} ${t.name} · ${distanceText(targetDistance)}`
  }
  if (shift.phase === 'offers') return `${shift.offers.length} pedidos disponíveis`
  if (shift.phase === 'result') return shift.result.ok ? `Entregue · + ${formatMoney(shift.result.total)}` : 'Pedido perdido'
  return ''
}

function Offline() {
  return <div className="phone-offline">
    <span className="phone-logo big"><i />motoca</span>
    <b>Você está offline</b>
    <span>Free ride: no orders. Start a shift from the menu (Esc) to go online and take deliveries.</span>
  </div>
}

// ---- Sintonia, the music app ------------------------------------------

const blurAfter = (fn) => (e) => { fn(e); e.currentTarget.blur() } // so Space and the arrow keys go back to riding

function NowPlaying({ info }) {
  const playing = radio.audible && info.status === 'Ao vivo'
  return <div className={`music-now ${info.type}${playing ? ' playing' : ''}`} style={{ '--radio': info.colour || '#8a5cff' }}>
    <div className="music-art">
      {info.type === 'live' ? <b>{info.freq}</b> : <b className="off">{info.type === 'off' ? 'OFF' : 'FM'}</b>}
      <span className="radio-eq" aria-hidden="true"><i /><i /><i /><i /></span>
    </div>
    <div className="music-text">
      {info.type !== 'off' && <><b>{info.name}</b><span>{info.genre}</span><small>{info.status === 'Ao vivo' ? '● Ao vivo' : info.status || 'Sintonizando…'}</small></>}
      {info.type === 'off' && <><b>Rádio desligado</b><span>Pick a station below</span></>}
    </div>
  </div>
}

function StationRow({ st, on, onPick }) {
  return <button className={`music-station${on ? ' on' : ''}`} style={{ '--radio': st.colour }} onClick={blurAfter(onPick)}>
    <span className="st-freq">{st.freq}</span>
    <span className="st-name"><b>{st.name}</b><small>{st.label}</small></span>
    {on && <span className={`radio-eq${radio.audible ? ' go' : ''}`} aria-hidden="true"><i /><i /><i /><i /></span>}
  </button>
}

function Music({ touch }) {
  const info = radio.info()
  const current = radio.current.id
  const live = radio.live
  return <>
    <NowPlaying info={info} />
    <div className="music-controls">
      <button aria-label="Previous station" onClick={blurAfter(() => radio.turn(-1))}>⏮</button>
      <button className={`music-power${info.type === 'off' ? '' : ' on'}`} aria-label={info.type === 'off' ? 'Radio on' : 'Radio off'} onClick={blurAfter(() => radio.toggle())}>
        {info.type === 'off' ? '▶' : '■'}
      </button>
      <button aria-label="Next station" onClick={blurAfter(() => radio.turn(1))}>⏭</button>
    </div>
    <label className="music-volume">
      <span aria-hidden="true">🔈</span>
      <input type="range" min="0" max="1" step="0.05" value={radio.volume} aria-label="Music volume"
        onChange={(e) => radio.setVolume(Number(e.target.value))} onPointerUp={(e) => e.currentTarget.blur()} onKeyUp={(e) => e.currentTarget.blur()} />
      <span className="music-vol-num">{Math.round(radio.volume * 100)}</span>
    </label>
    <div className="phone-list music-list">
      <div className="phone-title">Rádios ao vivo · Brasil</div>
      {Array.isArray(live)
        ? live.map((st) => <StationRow key={st.uuid} st={st} on={`live:${st.uuid}` === current} onPick={() => radio.tuneTo(`live:${st.uuid}`)} />)
        : <button className="music-find" disabled={live !== 'error'} onClick={blurAfter(() => { radio.live = null; radio.lookUp() })}>
          {live === 'error' ? 'Sem conexão · tentar de novo' : 'Procurando rádios…'}
        </button>}
    </div>
    {!touch && <div className="phone-hint">Q E estação · − = volume</div>}
  </>
}

// ---- Perfil ---------------------------------------------------------------

function Profile({ progress, rating }) {
  const { level, into, need, frac } = levelOf(progress.xp)
  return <>
    <div className="profile-card">
      <span className="level-badge big"><small>LV</small>{level}</span>
      <div>
        <b>Level {level}</b>
        <div className="profile-xp"><div style={{ width: `${frac * 100}%` }} /></div>
        <span>{into} / {need} XP</span>
      </div>
    </div>
    <dl className="phone-facts">
      <dt>Entregas</dt><dd>{progress.deliveries}</dd>
      <dt>Ganhos</dt><dd>{formatMoney(progress.earnings)}</dd>
      <dt>Avaliação</dt><dd>★ {formatRating(rating)}</dd>
      <dt>Conquistas</dt><dd><Trophy size={13} /> {progress.achievements.length}/{ACHIEVEMENTS.length}</dd>
    </dl>
    <div className="phone-list"><AchievementList earned={progress.achievements} /></div>
  </>
}

// ---- the phone ------------------------------------------------------------

export const APPS = ['motoca', 'map', 'music', 'profile']
const APP_NAME = { motoca: 'motoca', map: 'Mapa', music: 'Sintonia', profile: 'Perfil' }

/** The map app's line lying down, and its header: where you are, or how far to go. */
function mapLine(shift, targetDistance, place) {
  if (shift?.order && STAGE[shift.phase]) return `${shift.order.target === 'pickup' ? 'Coleta' : 'Entrega'} a ${distanceText(targetDistance)}`
  return place || 'Rio de Janeiro'
}

function AppIcon({ app }) {
  return <span className={`app-icon ${app}`} aria-hidden="true">
    {app === 'motoca' && <i />}
    {app === 'music' && <svg viewBox="0 0 24 24"><path d="M9 17.5V5.5l10-2v12" fill="none" stroke="#fff" strokeWidth="2.2" strokeLinejoin="round" /><circle cx="6.5" cy="17.5" r="2.7" fill="#fff" /><circle cx="16.5" cy="15.5" r="2.7" fill="#fff" /></svg>}
    {app === 'profile' && <Trophy size={17} />}
    {app === 'map' && <svg viewBox="0 0 24 24"><path d="M3.5 6.5l5.5-2.5 6 2.5 5.5-2.5v13.5l-5.5 2.5-6-2.5-5.5 2.5z M9 4v13.5 M15 6.5V20" fill="none" stroke="#fff" strokeWidth="2" strokeLinejoin="round" /></svg>}
  </span>
}

export default function Phone({ app, onApp, shift, clock, progress, up, buzzing, banner, rating, touch, targetDistance, place, onToggle }) {
  const factor = payFactor(rating)
  const info = app === 'music' ? radio.info() : null
  const peek = app === 'motoca' ? peekLine(shift, targetDistance)
    : app === 'music' ? (info.type === 'off' ? 'Rádio desligado' : `♪ ${info.freq ? `${info.freq} · ` : ''}${info.name}`)
    : app === 'map' ? `⌖ ${mapLine(shift, targetDistance, place)}`
    : `Level ${levelOf(progress.xp).level} · ${progress.achievements.length}/${ACHIEVEMENTS.length} conquistas`
  return <div className={`phone app-${app}${up ? ' up' : ''}${buzzing ? ' buzz' : ''}`}>
    <div className="phone-screen">
      <button className="phone-top" onClick={onToggle} aria-label={up ? 'Lower the phone' : 'Raise the phone'}>
        <StatusBar clock={clock} />
        <div className="phone-app">
          {app === 'motoca' && <><span className="phone-logo"><i />motoca</span>
            {shift ? <span className={`board-rating ${factor > 1 ? 'up' : factor < 1 ? 'down' : ''}`}>★ {formatRating(rating)} · {percent(factor)}</span> : <span className="board-rating">offline</span>}</>}
          {app === 'music' && <><span className="phone-logo"><AppIcon app="music" />sintonia</span><span className="board-rating">{info.type === 'live' ? `${info.freq} FM` : info.type === 'off' ? 'off' : 'ao vivo'}</span></>}
          {app === 'map' && <><span className="phone-logo"><AppIcon app="map" />mapa</span><span className="board-rating">{mapLine(shift, targetDistance, place)}</span></>}
          {app === 'profile' && <><span className="phone-logo"><AppIcon app="profile" />perfil</span><span className="board-rating">LV {levelOf(progress.xp).level}</span></>}
        </div>
        {!up && <div className="phone-peek">{peek}<span>{touch ? '▲' : 'Tab ▲'}</span></div>}
      </button>
      {banner && <div key={banner.key} className="phone-banner"><i />{banner.text}</div>}
      <div className={`phone-body${app === 'map' ? ' map-body' : ''}`}>
        {app === 'motoca' && !shift && <Offline />}
        {app === 'motoca' && shift?.phase === 'offers' && <Offers shift={shift} touch={touch} />}
        {app === 'motoca' && shift?.order && STAGE[shift.phase] && <Order shift={shift} touch={touch} />}
        {app === 'motoca' && shift?.phase === 'result' && shift.result && <Result shift={shift} />}
        {app === 'map' && <MapView zoom={0.45} compact />}
        {app === 'music' && <Music touch={touch} />}
        {app === 'profile' && <Profile progress={progress} rating={rating} />}
      </div>
      {up && <nav className="phone-dock">
        {APPS.map((a) => <button key={a} className={a === app ? 'on' : ''} onClick={blurAfter(() => onApp(a))}>
          <AppIcon app={a} /><span>{APP_NAME[a]}</span>
        </button>)}
        {!touch && <em>T · Tab ▼</em>}
      </nav>}
    </div>
  </div>
}
