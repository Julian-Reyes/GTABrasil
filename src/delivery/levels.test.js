import test from 'node:test'
import assert from 'node:assert/strict'
import { LEVEL, levelOf, xpToNext, deliveryXp, awardResult, catchUpLevels, ACHIEVEMENTS } from './levels.js'
import { defaultProgress, loadProgress } from './progress.js'

const result = (o = {}) => ({ ok: true, stars: 4, condition: 0.9, bonus: 0, ...o, offer: { route: 1000, cargo: 'drinks', dropoff: {}, ...(o.offer || {}) } })

test('each level takes more XP than the last, and the sport bike comes at level 5', () => {
  for (let n = 1; n < 10; n++) assert.ok(xpToNext(n + 1) > xpToNext(n))
  assert.equal(levelOf(0).level, 1)
  assert.equal(levelOf(xpToNext(1) - 1).level, 1)
  assert.equal(levelOf(xpToNext(1)).level, 2)
  const toFive = [1, 2, 3, 4].reduce((s, n) => s + xpToNext(n), 0)
  assert.equal(levelOf(toFive).level, LEVEL.sportAt)
  const mid = levelOf(toFive + 100)
  assert.equal(mid.into, 100)
  assert.ok(mid.frac > 0 && mid.frac < 1)
})

test('a better, longer delivery earns more XP; a lost one none', () => {
  assert.ok(deliveryXp(result({ stars: 5 })) > deliveryXp(result({ stars: 2 })))
  assert.ok(deliveryXp(result({ offer: { route: 1800 } })) > deliveryXp(result()))
  assert.ok(deliveryXp(result({ bonus: 3 })) > deliveryXp(result()))
  assert.equal(deliveryXp({ ok: false, stars: 1, offer: { route: 900 } }), 0)
})

test('the first delivery earns its achievement once, with bonus XP over a regular delivery', () => {
  const p = defaultProgress()
  p.deliveries = 1
  const first = awardResult(p, result(), { deliveries: 1 })
  assert.deepEqual(first.achievements.map((a) => a.id), ['first'])
  assert.ok(first.bonus > first.xp, 'the achievement is worth more than the delivery')
  assert.equal(p.xp, first.xp + first.bonus)
  p.deliveries = 2
  const second = awardResult(p, result(), { deliveries: 2 })
  assert.equal(second.achievements.length, 0)
  assert.equal(second.bonus, 0)
})

test('reaching level 5 unlocks the sport bike, once', () => {
  const p = defaultProgress()
  p.xp = [1, 2, 3, 4].reduce((s, n) => s + xpToNext(n), 0) - 10
  p.deliveries = 30
  p.achievements = ACHIEVEMENTS.map((a) => a.id)
  const award = awardResult(p, result(), { deliveries: 1 })
  assert.equal(award.levelBefore, 4)
  assert.equal(award.level, 5)
  assert.deepEqual(award.unlocks, ['sport'])
  assert.ok(p.unlocked.bikes.includes('sport'))
  assert.deepEqual(awardResult(p, result(), { deliveries: 2 }).unlocks, [])
})

test('achievements for cargo, favelas and shifts count up across deliveries', () => {
  const p = defaultProgress()
  for (let k = 1; k <= 5; k++) { p.deliveries = k; awardResult(p, result({ offer: { cargo: 'pizza' } }), { deliveries: k }) }
  assert.ok(p.achievements.includes('pizza') && p.achievements.includes('fullShift'))
  awardResult(p, result({ offer: { dropoff: { favela: 'Vidigal' } } }), { deliveries: 6 })
  assert.ok(p.achievements.includes('hill') && !p.achievements.includes('bothHills'))
  awardResult(p, result({ offer: { dropoff: { favela: 'Cantagalo' } } }), { deliveries: 7 })
  assert.ok(p.achievements.includes('bothHills'))
})

test('a save from before levels gets XP for its deliveries and the achievements it already earned', () => {
  const old = { v: 1, earnings: 11.75, deliveries: 1, failed: 0, bestStars: 5, shifts: 1, ratings: [5], unlocked: { bikes: ['cg'], paints: ['red'] } }
  const p = loadProgress({ getItem: () => JSON.stringify(old), setItem: () => {} })
  assert.deepEqual(p.achievements, ['first'])
  assert.ok(p.xp > 150)
  assert.equal(p.earnings, 11.75)
  // and catching up again changes nothing
  const xp = p.xp
  catchUpLevels(p)
  assert.equal(p.xp, xp)
})
