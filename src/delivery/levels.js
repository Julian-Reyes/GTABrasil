// The courier's level: experience (XP) from every delivery, more for a good
// one, and a bonus for each achievement the first time it is earned. Each level
// takes more XP than the one before; level 5 unlocks the sport bike. Plain data
// on the saved progress (progress.js), awarded once per result by game.js.

/** XP from level n to n + 1 is first + (n − 1) × step; the sport bike comes at `sportAt`. */
export const LEVEL = { first: 250, step: 200, sportAt: 5 }
/** What a delivery earns: a base, per star, per km of route, and for an urgent one on time. */
export const XP = { base: 40, star: 15, perKm: 25, rush: 25 }

export const xpToNext = (level) => LEVEL.first + (level - 1) * LEVEL.step

/** The level for an XP total, the XP into it and needed for the next, and the fraction done. */
export function levelOf(xp) {
  let level = 1, rest = Math.max(0, Math.floor(xp || 0))
  while (rest >= xpToNext(level)) { rest -= xpToNext(level); level++ }
  const need = xpToNext(level)
  return { level, into: rest, need, frac: rest / need }
}

/** XP for one delivery result; a lost order earns none. */
export function deliveryXp(result) {
  if (!result?.ok) return 0
  return Math.round(XP.base + XP.star * result.stars + XP.perKm * (result.offer.route / 1000) + (result.bonus > 0 ? XP.rush : 0))
}

const cargoCount = (p, kind) => p.stats.byCargo[kind] || 0
/**
 * Earned once each, for a bonus. `test(progress, result, shift)` runs after
 * the delivery is counted; result and shift are null when an old save catches
 * up, so the ones about a single delivery can't fire then.
 */
export const ACHIEVEMENTS = [
  { id: 'first', title: 'First delivery', text: 'Deliver your first order', xp: 150, test: (p) => p.deliveries >= 1 },
  { id: 'fiveStars', title: 'Five stars', text: 'A five-star delivery', xp: 100, test: (p, r) => !!r?.ok && r.stars === 5 },
  { id: 'gentle', title: 'Gentle hands', text: 'Deliver with the cargo in perfect condition', xp: 100, test: (p, r) => !!r?.ok && r.condition >= 0.995 },
  { id: 'rush', title: 'Against the clock', text: 'An urgent order on time', xp: 150, test: (p, r) => !!r?.ok && r.bonus > 0 },
  { id: 'hill', title: 'Up the hill', text: 'Deliver up a favela', xp: 150, test: (p, r) => !!r?.ok && !!r.offer.dropoff.favela },
  { id: 'longHaul', title: 'Long haul', text: 'A delivery over 1.5 km', xp: 120, test: (p, r) => !!r?.ok && r.offer.route >= 1500 },
  { id: 'pizza', title: 'Pizza pro', text: 'Deliver 5 pizzas', xp: 150, test: (p) => cargoCount(p, 'pizza') >= 5 },
  { id: 'fullShift', title: 'Full shift', text: '5 deliveries in one shift', xp: 200, test: (p, r, shift) => (shift?.deliveries || 0) >= 5 },
  { id: 'ten', title: 'Regular', text: 'Deliver 10 orders', xp: 250, test: (p) => p.deliveries >= 10 },
  { id: 'earner', title: 'R$ 100 earned', text: 'Earn R$ 100 in all', xp: 200, test: (p) => p.earnings >= 100 },
  { id: 'bothHills', title: 'Both hills', text: 'Deliver up Vidigal and Cantagalo', xp: 250, test: (p) => (p.stats.favelas || []).length >= 2 },
  { id: 'fifty', title: 'Veteran', text: 'Deliver 50 orders', xp: 500, test: (p) => p.deliveries >= 50 },
]
export const achievementById = (id) => ACHIEVEMENTS.find((a) => a.id === id)

/** Fill in the fields this module keeps, for saves made before it. */
export function ensureLevels(p) {
  if (!Number.isFinite(p.xp)) p.xp = 0
  if (!Array.isArray(p.achievements)) p.achievements = []
  p.achievements = p.achievements.filter((id) => achievementById(id))
  if (!p.stats || typeof p.stats !== 'object') p.stats = {}
  if (!p.stats.byCargo || typeof p.stats.byCargo !== 'object') p.stats.byCargo = {}
  if (!Array.isArray(p.stats.favelas)) p.stats.favelas = []
  return p
}

function unlockFor(p) {
  const unlocks = []
  if (levelOf(p.xp).level >= LEVEL.sportAt && !p.unlocked.bikes.includes('sport')) {
    p.unlocked.bikes.push('sport')
    unlocks.push('sport')
  }
  return unlocks
}

/**
 * Count a finished order (`result` from the shift, after syncProgress() has
 * added it to the totals) toward the courier's level. Returns what it earned:
 * { xp, bonus, achievements, levelBefore, level, unlocks }.
 */
export function awardResult(p, result, shift = null) {
  ensureLevels(p)
  const levelBefore = levelOf(p.xp).level
  if (result?.ok) {
    const kind = result.offer.cargo
    p.stats.byCargo[kind] = (p.stats.byCargo[kind] || 0) + 1
    const favela = result.offer.dropoff.favela
    if (favela && !p.stats.favelas.includes(favela)) p.stats.favelas.push(favela)
  }
  const xp = deliveryXp(result)
  const earned = ACHIEVEMENTS.filter((a) => !p.achievements.includes(a.id) && a.test(p, result, shift))
  for (const a of earned) p.achievements.push(a.id)
  const bonus = earned.reduce((sum, a) => sum + a.xp, 0)
  p.xp += xp + bonus
  return { xp, bonus, achievements: earned.map(({ id, title, text, xp: x }) => ({ id, title, text, xp: x })), levelBefore, level: levelOf(p.xp).level, unlocks: unlockFor(p) }
}

/**
 * A save from before levels: XP for the deliveries already made (an average
 * delivery's worth each) and the achievements its totals already show.
 */
export function catchUpLevels(p) {
  const fresh = !Number.isFinite(p.xp)
  ensureLevels(p)
  if (fresh) p.xp = p.deliveries * (XP.base + 3 * XP.star + XP.perKm)
  for (const a of ACHIEVEMENTS) {
    if (p.achievements.includes(a.id) || !a.test(p, null, null)) continue
    p.achievements.push(a.id)
    p.xp += a.xp
  }
  unlockFor(p)
  return p
}
