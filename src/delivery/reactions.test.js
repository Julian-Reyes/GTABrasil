import { test } from 'node:test'
import assert from 'node:assert/strict'
import { customerReaction } from './reactions.js'

const result = (o) => ({ ok: true, time: 60, par: 100, condition: 1, stars: 5, events: [], rush: false, offer: { id: 'p:1:d:2', cargo: 'pizza', dropoff: {} }, ...o })

test('a lost order gets an angry customer', () => {
  const r = customerReaction(result({ ok: false, condition: 0, stars: 1 }))
  assert.equal(r.mood, 'angry')
  assert.ok(r.pt && r.en && r.name)
})

test('a ruined order is blamed on its worst knock, in words for the cargo', () => {
  const r = customerReaction(result({ condition: 0.4, stars: 2, events: [{ what: 'Hard landing', amount: 0.1 }, { what: 'Hard lean', amount: 0.5 }] }))
  assert.equal(r.mood, 'upset')
  assert.match(r.en, /calzone|topping/)
  const melted = customerReaction(result({ condition: 0.2, stars: 1, offer: { id: 'x', cargo: 'frozen', dropoff: {} }, events: [{ what: 'Melting', amount: 0.8 }] }))
  assert.equal(melted.mood, 'angry')
  assert.match(melted.en, /soup|liquid/)
})

test('perfect and quick is loved; late but intact is shrugged at; a late rush order disappoints', () => {
  assert.equal(customerReaction(result()).mood, 'love')
  assert.equal(customerReaction(result({ time: 130, stars: 3, condition: 0.95 })).mood, 'meh')
  const rush = customerReaction(result({ rush: true, time: 130, condition: 0.95, stars: 3 }))
  assert.match(rush.en, /urgent/)
  assert.match(customerReaction(result({ rush: true })).en, /time|urgent/i)
})

test('the same result always gets the same line', () => {
  const a = customerReaction(result({ time: 77.3 })), b = customerReaction(result({ time: 77.3 }))
  assert.deepEqual(a, b)
})
