import { cleanRatings } from './rating.js'
import { catchUpLevels } from './levels.js'

// Lifetime progress lives locally; the shape reserves unlocks for later work.
// ratings (the last deliveries' stars, rating.js) came later, so older saves get [] rather than a reset.
const KEY = 'groundrunner-progress'
// xp, achievements and stats (levels.js) came later still: older saves are caught up on load.
export const defaultProgress = () => ({ v: 1, earnings: 0, deliveries: 0, failed: 0, bestStars: 0, shifts: 0, ratings: [],
  xp: 0, achievements: [], stats: { byCargo: {}, favelas: [] },
  unlocked: { bikes: ['cg'], paints: ['red'] } })

export function loadProgress(storage = globalThis.localStorage) {
  try {
    const saved = JSON.parse(storage?.getItem(KEY))
    if (!saved || saved.v !== 1 || !Number.isFinite(saved.earnings) || !Number.isFinite(saved.deliveries) ||
      !Number.isFinite(saved.failed) || !Number.isFinite(saved.bestStars) || !Number.isFinite(saved.shifts) ||
      !Array.isArray(saved.unlocked?.bikes) || !Array.isArray(saved.unlocked?.paints)) return defaultProgress()
    saved.ratings = cleanRatings(saved.ratings)
    return catchUpLevels(saved)
  } catch {
    return defaultProgress()
  }
}

export function saveProgress(progress, storage = globalThis.localStorage) {
  try { storage?.setItem(KEY, JSON.stringify(progress)); return true } catch { return false }
}

/** Apply only totals earned since the last save, so every result saves once. */
export function syncProgress(progress, shift, checkpoint) {
  progress.earnings = Math.max(0, Math.round((progress.earnings + shift.earnings - checkpoint.earnings) * 100) / 100)
  progress.deliveries += shift.deliveries - checkpoint.deliveries
  progress.failed += shift.failed - checkpoint.failed
  if (Array.isArray(shift.ratings)) progress.ratings = cleanRatings(shift.ratings)
  if (shift.result?.ok) progress.bestStars = Math.max(progress.bestStars, shift.result.stars)
  checkpoint.earnings = shift.earnings
  checkpoint.deliveries = shift.deliveries
  checkpoint.failed = shift.failed
  return progress
}
