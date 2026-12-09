import test from 'node:test'
import assert from 'node:assert/strict'
import { Arsenal, RELOAD_STAGES, usable } from './arsenal.js'
import { WEAPONS, WHEEL, CYCLE } from './weapons.js'

const STEP = 1 / 60
const run = (a, seconds, input) => {
  let shots = 0
  for (let i = 0; i < Math.round(seconds / STEP); i++) shots += a.step(STEP, input)
  return shots
}
const drawn = (id) => {
  const a = new Arsenal()
  a.select(id)
  run(a, 1, { trigger: false, aiming: true })
  a.events.length = 0
  return a
}

test('every gun is on the wheel and in the cycle, with sane numbers', () => {
  for (const id of Object.keys(WEAPONS)) {
    const w = WEAPONS[id]
    assert.ok(WHEEL.some((s) => s.weapon === id), `${id} on the wheel`)
    assert.ok(CYCLE.includes(id), `${id} in the cycle`)
    assert.ok(w.mag > 0 && w.reserve >= w.mag && w.rate > 0 && w.reload > 0 && w.range > 50)
    assert.ok(w.spread.aim < w.spread.hip, `${id} is tighter aimed than from the hip`)
  }
  assert.equal(WHEEL.length, 8)
})

test('unarmed fires nothing', () => {
  const a = new Arsenal()
  assert.equal(run(a, 1, { trigger: true, aiming: true }), 0)
})

test('a new gun has to be drawn before it fires', () => {
  const a = new Arsenal()
  a.select('rifle')
  assert.equal(a.step(STEP, { trigger: true, aiming: true }), 0)
  const shots = run(a, WEAPONS.rifle.draw + 0.05, { trigger: true, aiming: true })
  assert.ok(shots <= 1, 'at most one shot as the draw ends')
})

test('the pistol fires once per pull, the automatics at their rate while held', () => {
  const p = drawn('pistol')
  assert.equal(run(p, 1, { trigger: true, aiming: true }), 1, 'held: one shot')
  run(p, 0.2, { trigger: false, aiming: true })
  let pulls = 0
  for (let i = 0; i < 5; i++) {
    pulls += run(p, 0.1, { trigger: true, aiming: true })
    run(p, 0.1, { trigger: false, aiming: true })
  }
  assert.equal(pulls, 5, 'five pulls, five shots')

  for (const id of ['smg', 'rifle']) {
    const a = drawn(id)
    const w = WEAPONS[id]
    const shots = run(a, 1, { trigger: true, aiming: true })
    assert.ok(Math.abs(shots - Math.min(w.rate, w.mag)) <= 1, `${id}: ${shots} shots in a second`)
  }
})

test('emptying the magazine reloads by itself, and the reload takes from the reserve', () => {
  const a = drawn('smg')
  const w = WEAPONS.smg
  run(a, w.mag / w.rate + 0.2, { trigger: true, aiming: true })
  assert.equal(a.ammo.smg.mag, 0)
  assert.ok(a.reloading, 'reloading')
  a.events.length = 0
  const kinds = []
  for (let i = 0; i < Math.ceil(w.reload / STEP) + 2 && a.reloading; i++) {
    a.step(STEP, { trigger: true, aiming: true })
    kinds.push(...a.events.splice(0).map((e) => e.type))
  }
  assert.ok(!kinds.includes('shot'), 'no shots while reloading')
  for (const stage of Object.keys(RELOAD_STAGES)) assert.ok(kinds.includes(stage), `${stage} heard`)
  assert.equal(a.ammo.smg.mag, w.mag)
  assert.equal(a.ammo.smg.reserve, w.reserve - w.mag)
})

test('out of ammunition: a dry click, no reload', () => {
  const a = drawn('pistol')
  a.ammo.pistol = { mag: 0, reserve: 0 }
  a.step(STEP, { trigger: true, aiming: true })
  assert.deepEqual(a.events.map((e) => e.type), ['dry'])
  assert.ok(!a.reloading)
  a.refill()
  assert.equal(a.ammo.pistol.mag, WEAPONS.pistol.mag)
})

test('switching guns drops a reload; R does nothing with a full magazine', () => {
  const a = drawn('rifle')
  assert.equal(a.reload(), false, 'full already')
  run(a, 0.35, { trigger: true, aiming: true })
  assert.ok(a.reload())
  a.select('pistol')
  assert.ok(!a.reloading)
  assert.ok(a.ammo.rifle.mag < WEAPONS.rifle.mag, 'the rifle keeps its part-empty magazine')
})

test('the spread blooms while firing, is wider from the hip and on the move, and closes again', () => {
  const a = drawn('rifle')
  const still = a.spread(true, 0)
  assert.ok(a.spread(false, 0) > still)
  assert.ok(a.spread(true, 1) > still)
  run(a, 0.5, { trigger: true, aiming: true })
  const bloomed = a.spread(true, 0)
  assert.ok(bloomed > still)
  assert.ok(bloomed <= still + WEAPONS.rifle.spread.maxBloom + 1e-9)
  run(a, 1, { trigger: false, aiming: true })
  assert.ok(a.spread(true, 0) < bloomed)
})

test('the mouse wheel cycles through what is carried', () => {
  const a = new Arsenal(['pistol', 'rifle'])
  a.cycle(1)
  assert.equal(a.current, 'pistol')
  a.cycle(1)
  assert.equal(a.current, 'rifle')
  a.cycle(1)
  assert.equal(a.current, 'unarmed')
  a.cycle(-1)
  assert.equal(a.current, 'rifle')
  assert.equal(a.select('smg'), false, 'not carried')
})

test('holster puts the gun away at once, silently, mid-reload', () => {
  const a = new Arsenal()
  a.select('rifle')
  a.step(1, { trigger: false, aiming: false })
  a.ammo.rifle.mag = 5
  a.reload()
  a.events.length = 0
  a.holster()
  assert.equal(a.current, 'unarmed')
  assert.equal(a.weapon, null)
  assert.equal(a.reloading, false)
  assert.equal(a.events.length, 0)
  assert.equal(a.ammo.rifle.mag, 5) // the half-empty magazine is still half empty
})

test('on the bike the wheel steps through the one-handed guns only', () => {
  const a = new Arsenal()
  assert.equal(usable('rifle', true), false)
  assert.equal(usable('smg', true), true)
  a.cycle(1, true); assert.equal(a.current, 'pistol')
  a.cycle(1, true); assert.equal(a.current, 'smg')
  a.cycle(1, true); assert.equal(a.current, 'unarmed')
  a.cycle(-1, true); assert.equal(a.current, 'smg')
})
