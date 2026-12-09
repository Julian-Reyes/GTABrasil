import test from 'node:test'
import assert from 'node:assert/strict'
import { Wanted, SEARCH, levelFor, LEVELS } from './wanted.js'

const run = (w, seconds, seen, x, z) => {
  let out = null
  for (let t = 0; t < seconds; t += 0.1) out = w.update(0.1, seen, x, z) || out
  return out
}

test('crimes raise the stars by heat, with a floor per crime', () => {
  const w = new Wanted()
  assert.equal(w.level, 0)
  w.crime('shot', 0, 0)
  assert.equal(w.level, 1)
  w.crime('kill', 0, 0)
  assert.equal(w.level, 2, 'a killing is two stars at once')
  const cop = new Wanted()
  cop.crime('hitCop', 0, 0)
  assert.equal(cop.level, 3, 'shooting a police officer is three')
  for (let i = 0; i < 20; i++) cop.crime('killCop', 0, 0)
  assert.equal(cop.level, 5, 'never more than five')
  assert.equal(levelFor(LEVELS[2]), 3)
})

test('seen, the stars hold; out of sight they search, then give up once you are outside the circle', () => {
  const w = new Wanted()
  w.crime('kill', 0, 0)
  assert.equal(run(w, 30, true, 10, 0), null)
  assert.equal(w.level, 2)
  assert.equal(w.searching, false)
  // hidden but still inside the search circle: they keep looking, a good while longer than outside it
  run(w, SEARCH.lose + 0.5, false, 20, 0)
  assert.equal(w.searching, true)
  assert.equal(run(w, SEARCH.evade[2] * 2, false, 20, 0), null)
  assert.equal(w.level, 2)
  assert.ok(w.radius > SEARCH.radius[2], 'the circle grows as they search')
  // outside it long enough: cleared
  const far = w.lastX + SEARCH.radius[2] * 2
  assert.equal(run(w, SEARCH.evade[2] * (1 - 2 * SEARCH.inside) + 1, false, far, 0), 'cleared')
  assert.equal(w.level, 0)
})

test('hiding close by gets you away too, only slower', () => {
  const w = new Wanted()
  w.crime('shot', 0, 0)
  assert.equal(run(w, SEARCH.lose + SEARCH.evade[1] / SEARCH.inside + 1, false, 5, 0), 'cleared')
})

test('they look the way you were going', () => {
  const w = new Wanted()
  w.crime('kill', 0, 0)
  for (let i = 0; i < 30; i++) w.update(0.1, true, 0, i * 1.2) // heading south (+z) at 12 m/s
  run(w, SEARCH.lose + 2, false, 0, 36)
  let rnd = 0.3
  const r = () => (rnd = (rnd * 9301 + 49297) % 233280 / 233280)
  const g = w.guess(0, r)
  assert.ok(g.z > w.lastZ + 5, `unit 0 looks ahead: ${g.z.toFixed(0)} vs ${w.lastZ}`)
})

test('a crime while searching brings them back to where it happened', () => {
  const w = new Wanted()
  w.crime('shot', 0, 0)
  run(w, 5, false, 200, 0)
  assert.equal(w.searching, true)
  w.crime('shot', 200, 0)
  assert.equal(w.searching, false)
  assert.equal(w.lastX, 200)
})

test('hiding inside the circle does not count while the police are right there', () => {
  const w = new Wanted()
  w.crime('shot', 0, 0)
  let out = null
  for (let t = 0; t < 120; t += 0.1) out = w.update(0.1, false, 5, 0, true) || out
  assert.equal(out, null)
  assert.equal(w.level, 1)
})
