// The courier's phone, bottom left: the delivery app ("motoca", invented)
// with the order board, the order on the go and the last result. It comes up
// on its own when there are orders to take, buzzes (shake, vibration, a
// banner) whenever a new board of orders comes in, and lies down out of the
// way, peeking, while an order is on the go. Tab (or tapping its top) raises
// and lowers it at any time. It reads the mutable shift on the HUD's tick.
import CargoIcon, { cargoIconKind } from './CargoIcon.jsx'
import { acceptOffer, cancelOrder } from '../delivery/delivery.js'
import { payFactor, formatRating } from '../delivery/rating.js'
import { formatMoney, rushBonus } from '../delivery/pay.js'
import { OFFER_REFRESH } from '../delivery/tuning.js'
import { saveShiftResult } from '../game.js'
import { Flame, CARGO_LABEL, clockText, distanceText, percent } from './deliveryText.jsx'

const STAGE = {
  toPickup: 'A caminho da coleta', loading: 'Coletando…', toDropoff: 'A caminho da entrega', handover: 'Entregando…',
}
/** Golden hour, slowly: a game minute every 30 s of the shift. */
const phoneTime = (clock) => {
  const m = 17 * 60 + 38 + Math.floor(clock / 30)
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
    <span>{r.offer.pickup.name} → {r.offer.dropoff.name}</span>
  </div>
}

/** One line for the phone lying down: what's going on. */
function peekLine(shift, targetDistance) {
  if (shift.order && STAGE[shift.phase]) {
    const t = shift.order.target === 'pickup' ? shift.order.offer.pickup : shift.order.offer.dropoff
    return `${shift.order.target === 'pickup' ? 'Coletar em' : 'Entregar em'} ${t.name} · ${distanceText(targetDistance)}`
  }
  if (shift.phase === 'offers') return `${shift.offers.length} pedidos disponíveis`
  if (shift.phase === 'result') return shift.result.ok ? `Entregue · + ${formatMoney(shift.result.total)}` : 'Pedido perdido'
  return ''
}

export default function Phone({ shift, up, buzzing, banner, rating, touch, targetDistance, onToggle }) {
  const factor = payFactor(rating)
  return <div className={`phone${up ? ' up' : ''}${buzzing ? ' buzz' : ''}`}>
    <div className="phone-screen">
      <button className="phone-top" onClick={onToggle} aria-label={up ? 'Lower the phone' : 'Raise the phone'}>
        <StatusBar clock={shift.clock} />
        <div className="phone-app">
          <span className="phone-logo"><i />motoca</span>
          <span className={`board-rating ${factor > 1 ? 'up' : factor < 1 ? 'down' : ''}`}>★ {formatRating(rating)} · {percent(factor)}</span>
        </div>
        {!up && <div className="phone-peek">{peekLine(shift, targetDistance)}<span>{touch ? '▲' : 'Tab ▲'}</span></div>}
      </button>
      {banner && <div key={banner.key} className="phone-banner"><i />{banner.text}</div>}
      <div className="phone-body">
        {shift.phase === 'offers' && <Offers shift={shift} touch={touch} />}
        {shift.order && STAGE[shift.phase] && <Order shift={shift} touch={touch} />}
        {shift.phase === 'result' && shift.result && <Result shift={shift} />}
      </div>
      {up && !touch && <div className="phone-foot">Tab ▼</div>}
    </div>
  </div>
}
