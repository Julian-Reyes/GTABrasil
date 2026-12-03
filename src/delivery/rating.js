// The courier's app rating: the average of the last deliveries' stars, carried
// from shift to shift. It scales what the next orders pay (base and approach,
// not the tip, which each delivery earns on its own).
import { RATING } from './tuning.js'

const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x))

/** Keep only valid star counts, newest last, at most the window. */
export const cleanRatings = (list) => Array.isArray(list)
  ? list.filter((s) => Number.isInteger(s) && s >= 1 && s <= 5).slice(-RATING.window) : []

/** New couriers start cushioned: until there are RATING.prior ratings, the gap is filled with 5s. */
export function courierRating(ratings) {
  const list = ratings.slice(-RATING.window)
  const padding = Math.max(0, RATING.prior - list.length)
  return (list.reduce((sum, s) => sum + s, 0) + 5 * padding) / (list.length + padding)
}

/** Pay multiplier for the rating: RATING.par pays as listed, 5.0 pays the most, low ratings pay less. */
export const payFactor = (rating) => clamp(1 + RATING.slope * (rating - RATING.par), RATING.min, RATING.max)

export function addRating(ratings, stars) {
  ratings.push(stars)
  if (ratings.length > RATING.window) ratings.splice(0, ratings.length - RATING.window)
  return ratings
}

export const formatRating = (rating) => rating.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
