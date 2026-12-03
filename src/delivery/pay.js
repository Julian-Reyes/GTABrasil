// BRL earnings and ratings for one order. Distances are route estimates in metres.
import { CARGO } from './tuning.js'

const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x))
const round2 = (x) => Math.round((x + Number.EPSILON) * 100) / 100
export const parTime = (distance, cargo) => (distance / 8.5 + 25) * CARGO[cargo].par
export const basePay = (distance) => Math.max(7, 5 + 2.4 * distance / 1000)
export const approachPay = (distance) => 0.8 * distance / 1000
export const timeScore = (time, par) => time <= par ? 1 : clamp(1 - (time - par) / par, 0, 1)
export const stars = (condition, score) => condition <= 0 ? 1 : clamp(1 + Math.round(4 * (0.6 * condition + 0.4 * score)), 1, 5)
export const formatMoney = (amount) => amount.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })

/** factor is the courier rating's pay multiplier (rating.js), fixed when the order is offered. */
export function computePay({ distance, approach = 0, condition = 1, time = 0, par = Infinity, deductions = 0, factor = 1 }) {
  const base = basePay(distance) * factor
  const approachAmount = approachPay(approach) * factor
  const score = timeScore(time, par)
  const tip = 8 * condition ** 2 * score
  return { base: round2(base), approach: round2(approachAmount), tip: round2(tip), total: condition <= 0 ? 0 : round2(Math.max(0, base + approachAmount + tip - deductions)), stars: stars(condition, score), timeScore: score, factor }
}
