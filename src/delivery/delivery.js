// A shift is plain mutable data; the rider advances it at exactly 60 Hz.
import { mulberry32 } from '../world/terrain.js'
import { RATING, RUSH, CARGO, NIGHT_SHIFT, RING_RADIUS, INSIDE_RADIUS, STOP_SPEED, HOLD_TIME, OFFER_REFRESH, RESULT_TIME, CANCEL_PENALTY, RESPAWN_PENALTY, RESPAWN_TIME } from './tuning.js'
import { makeOffers } from './orders.js'
import { freshCargo, stepCargo } from './cargo.js'
import { computePay } from './pay.js'
import { cleanRatings, courierRating, payFactor, addRating } from './rating.js'

/** ratings: the courier's recent stars (progress.ratings); the shift keeps its own copy and adds to it. */
export function createShift(seed, ratings = []) {
  return { seed: seed >>> 0, phase: 'offers', offers: [], offersAge: 0, order: null, result: null, ratings: cleanRatings(ratings),
    earnings: 0, deliveries: 0, failed: 0, starsSum: 0, bestDelivery: 0, rushes: 0,
    hold: 0, clock: 0, counter: 0, boardId: 0, resultAge: 0, message: '', eventId: 0, eventKind: '' }
}

function announce(shift, message, kind = '') {
  shift.message = message
  shift.eventKind = kind
  shift.eventId++
}

function refresh(shift, pos, world) {
  const exclude = shift.offers.map((o) => o.id)
  const seed = (shift.seed + shift.counter++) >>> 0
  const factor = payFactor(courierRating(shift.ratings))
  const tips = shift.night ? NIGHT_SHIFT.tips : 1
  shift.offers = makeOffers(world, pos, mulberry32(seed), 3, exclude, factor, tips)
  // A tiny synthetic world can have no alternatives when the board refreshes.
  if (!shift.offers.length) shift.offers = makeOffers(world, pos, mulberry32(seed), 3, [], factor, tips)
  shift.offersAge = 0
  // a new board: the phone buzzes
  if (shift.offers.length) { shift.boardId = (shift.boardId || 0) + 1; announce(shift, '', 'offers') }
}

export function acceptOffer(shift, index) {
  if (shift.phase !== 'offers' || !shift.offers[index]) return false
  const offer = shift.offers[index]
  shift.order = { offer, cargo: freshCargo(), startedAt: shift.clock, pickedAt: null, target: 'pickup', deductions: [], warned: false, expired: false }
  shift.offers = []
  shift.phase = 'toPickup'
  shift.hold = 0
  if (offer.rush) announce(shift, 'Pedido urgente! O prazo começa na coleta', 'rush')
  return true
}

export function cancelOrder(shift) {
  if (!['toPickup', 'loading', 'toDropoff', 'handover'].includes(shift.phase)) return false
  shift.earnings = Math.max(0, Math.round((shift.earnings - CANCEL_PENALTY) * 100) / 100)
  shift.failed++
  addRating(shift.ratings, RATING.failed)
  shift.order = null
  shift.phase = 'offers'
  shift.offers = []
  shift.hold = 0
  announce(shift, 'Pedido cancelado · cliente deu ★1', 'fail')
  return true
}

export function penalizeRespawn(shift) {
  if (!shift?.order) return false
  shift.order.deductions.push({ what: 'Guincho', amount: RESPAWN_PENALTY })
  shift.order.timePenalty = (shift.order.timePenalty || 0) + RESPAWN_TIME
  announce(shift, 'Guincho: −R$ 1,00')
  return true
}

export function dismissResult(shift) {
  if (shift.phase !== 'result') return false
  shift.phase = 'offers'
  shift.result = null
  shift.order = null
  shift.offers = []
  shift.resultAge = 0
  return true
}

export function currentTarget(shift) {
  if (!shift?.order) return null
  return shift.order.target === 'pickup' ? shift.order.offer.pickup : shift.order.offer.dropoff
}

/** Seconds left on the clock since pickup (negative once late), or null before pickup. */
export function timeLeft(shift) {
  const order = shift?.order
  if (!order || order.pickedAt == null) return null
  return order.offer.par - (shift.clock - order.pickedAt + (order.timePenalty || 0))
}

function finish(shift, ok) {
  const order = shift.order
  const time = order.pickedAt == null ? 0 : shift.clock - order.pickedAt + (order.timePenalty || 0)
  const condition = ok ? order.cargo.condition : 0
  const deductions = order.deductions.reduce((sum, d) => sum + d.amount, 0)
  const pay = computePay({ distance: order.offer.route, approach: order.offer.routeToPickup, condition, time, par: order.offer.par, deductions, factor: order.offer.factor ?? 1, rush: !!order.offer.rush, tips: order.offer.tips ?? 1 })
  const ratingBefore = courierRating(shift.ratings)
  addRating(shift.ratings, ok ? pay.stars : RATING.failed)
  shift.result = { offer: order.offer, ok, time, par: order.offer.par, condition, ...pay, events: [...order.cargo.events], deductions,
    ratingBefore, rating: courierRating(shift.ratings) }
  shift.phase = 'result'
  shift.resultAge = 0
  shift.hold = 0
  if (ok) {
    shift.earnings = Math.round((shift.earnings + pay.total) * 100) / 100
    shift.deliveries++
    shift.starsSum += pay.stars
    shift.bestDelivery = Math.max(shift.bestDelivery, pay.total)
    if (pay.bonus > 0) shift.rushes++
    announce(shift, 'Entregue!', 'delivery')
  } else {
    shift.failed++
    announce(shift, 'Pedido perdido', 'fail')
  }
}

/** Where a stop is collected or handed over: at the counter inside a shop you can walk into, else the kerb. */
export const stopPoint = (spot) => spot.inside || spot.stop
const atStop = (pos, spot, speed) => {
  const p = stopPoint(spot)
  return Math.hypot(pos.x - p.x, pos.z - p.z) < (spot.inside ? INSIDE_RADIUS : RING_RADIUS) && Math.abs(speed) < STOP_SPEED
}

export function stepShift(shift, { dt, pos, sample }, world) {
  shift.clock += dt
  if (shift.phase === 'offers') {
    if (!shift.offers.length && world) refresh(shift, pos, world)
    else if ((shift.offersAge += dt) > OFFER_REFRESH && world) refresh(shift, pos, world)
    return
  }
  if (shift.phase === 'result') {
    shift.resultAge += dt
    if (shift.resultAge >= RESULT_TIME) dismissResult(shift)
    return
  }
  const order = shift.order
  if (!order) return
  const target = currentTarget(shift)
  const stopped = atStop(pos, target, sample.speed)
  if (order.target === 'dropoff') {
    const previousEvents = order.cargo.events.length
    stepCargo(order.cargo, sample, CARGO[order.offer.cargo], { par: order.offer.par })
    if (order.cargo.events.length > previousEvents && order.cargo.events.at(-1).amount >= 0.1) announce(shift, '', 'hit')
    if (order.cargo.condition <= 0) { finish(shift, false); return }
    if (order.offer.rush) {
      const left = timeLeft(shift)
      if (!order.warned && left <= RUSH.warn) { order.warned = true; if (left > 0) announce(shift, `Faltam ${RUSH.warn} s!`, 'rush') }
      if (!order.expired && left < 0) { order.expired = true; announce(shift, 'Bônus urgente perdido', 'late') }
    }
  }
  if (shift.phase === 'toPickup' || shift.phase === 'toDropoff') {
    if (stopped) { shift.phase = order.target === 'pickup' ? 'loading' : 'handover'; shift.hold = 0 }
  } else if (shift.phase === 'loading' || shift.phase === 'handover') {
    if (!stopped) { shift.phase = order.target === 'pickup' ? 'toPickup' : 'toDropoff'; shift.hold = 0; return }
    shift.hold += dt
    if (shift.hold >= HOLD_TIME) {
      if (order.target === 'pickup') {
        order.target = 'dropoff'
        order.pickedAt = shift.clock
        order.cargo = freshCargo()
        shift.phase = 'toDropoff'
        shift.hold = 0
        announce(shift, order.offer.rush ? 'Pedido coletado! Corre!' : 'Pedido coletado!', 'pickup')
      } else finish(shift, true)
    }
  }
}

export function summarizeShift(shift) {
  return { earnings: shift.earnings, deliveries: shift.deliveries, failed: shift.failed,
    averageStars: shift.deliveries ? shift.starsSum / shift.deliveries : 0, bestDelivery: shift.bestDelivery,
    rating: courierRating(shift.ratings), rushes: shift.rushes || 0 }
}
