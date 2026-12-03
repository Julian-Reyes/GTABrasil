// A shift is plain mutable data; the rider advances it at exactly 60 Hz.
import { mulberry32 } from '../world/terrain.js'
import { CARGO, RING_RADIUS, STOP_SPEED, HOLD_TIME, OFFER_REFRESH, RESULT_TIME, CANCEL_PENALTY, RESPAWN_PENALTY, RESPAWN_TIME } from './tuning.js'
import { makeOffers } from './orders.js'
import { freshCargo, stepCargo } from './cargo.js'
import { computePay } from './pay.js'

export function createShift(seed) {
  return { seed: seed >>> 0, phase: 'offers', offers: [], offersAge: 0, order: null, result: null,
    earnings: 0, deliveries: 0, failed: 0, starsSum: 0, bestDelivery: 0,
    hold: 0, clock: 0, counter: 0, resultAge: 0, message: '', eventId: 0, eventKind: '' }
}

function announce(shift, message, kind = '') {
  shift.message = message
  shift.eventKind = kind
  shift.eventId++
}

function refresh(shift, pos, world) {
  const exclude = shift.offers.map((o) => o.id)
  const seed = (shift.seed + shift.counter++) >>> 0
  shift.offers = makeOffers(world, pos, mulberry32(seed), 3, exclude)
  // A tiny synthetic world can have no alternatives when the board refreshes.
  if (!shift.offers.length) shift.offers = makeOffers(world, pos, mulberry32(seed), 3)
  shift.offersAge = 0
}

export function acceptOffer(shift, index) {
  if (shift.phase !== 'offers' || !shift.offers[index]) return false
  const offer = shift.offers[index]
  shift.order = { offer, cargo: freshCargo(), startedAt: shift.clock, pickedAt: null, target: 'pickup', deductions: [] }
  shift.offers = []
  shift.phase = 'toPickup'
  shift.hold = 0
  return true
}

export function cancelOrder(shift) {
  if (!['toPickup', 'loading', 'toDropoff', 'handover'].includes(shift.phase)) return false
  shift.earnings = Math.max(0, Math.round((shift.earnings - CANCEL_PENALTY) * 100) / 100)
  shift.failed++
  shift.order = null
  shift.phase = 'offers'
  shift.offers = []
  shift.hold = 0
  announce(shift, 'Pedido cancelado', 'fail')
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

function finish(shift, ok) {
  const order = shift.order
  const time = order.pickedAt == null ? 0 : shift.clock - order.pickedAt + (order.timePenalty || 0)
  const condition = ok ? order.cargo.condition : 0
  const deductions = order.deductions.reduce((sum, d) => sum + d.amount, 0)
  const pay = computePay({ distance: order.offer.route, approach: order.offer.routeToPickup, condition, time, par: order.offer.par, deductions })
  shift.result = { offer: order.offer, ok, time, par: order.offer.par, condition, ...pay, events: [...order.cargo.events], deductions }
  shift.phase = 'result'
  shift.resultAge = 0
  shift.hold = 0
  if (ok) {
    shift.earnings = Math.round((shift.earnings + pay.total) * 100) / 100
    shift.deliveries++
    shift.starsSum += pay.stars
    shift.bestDelivery = Math.max(shift.bestDelivery, pay.total)
    announce(shift, 'Entregue!', 'delivery')
  } else {
    shift.failed++
    announce(shift, 'Pedido perdido', 'fail')
  }
}

const atStop = (pos, spot, speed) => Math.hypot(pos.x - spot.stop.x, pos.z - spot.stop.z) < RING_RADIUS && Math.abs(speed) < STOP_SPEED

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
        announce(shift, 'Pedido coletado!', 'pickup')
      } else finish(shift, true)
    }
  }
}

export function summarizeShift(shift) {
  return { earnings: shift.earnings, deliveries: shift.deliveries, failed: shift.failed,
    averageStars: shift.deliveries ? shift.starsSum / shift.deliveries : 0, bestDelivery: shift.bestDelivery }
}
