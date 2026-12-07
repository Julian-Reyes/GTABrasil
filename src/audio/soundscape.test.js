import test from 'node:test'
import assert from 'node:assert/strict'
import { planSoundscape, seaAt, greenAt, surfLevel, doppler, passLevel, pickVoices } from './soundscape.js'
import { coastZ, lagoaEdge } from '../world/terrain.js'

// a leafy patch inland in Copacabana: forty trees in one cell
const leafy = Array.from({ length: 40 }, (_, i) => ({ x: 600 + (i % 8) * 2, z: -700 + Math.floor(i / 8) * 2 }))
const map = planSoundscape({ trees: leafy })

test('the sea is close on the beach, toward the south, and far inland', () => {
  const beach = seaAt(map, 650, coastZ(650) - 30)
  assert.ok(beach.d < 60, `on the sand ${beach.d.toFixed(0)} m from the water`)
  assert.ok(beach.dz > 0.7, 'the water is to the south')
  const inland = seaAt(map, 600, -900)
  assert.ok(inland.d > 400, `inland ${inland.d.toFixed(0)} m`)
  assert.ok(surfLevel(beach.d) > 0.7 && surfLevel(inland.d) < 0.1)
})

test('the lagoon is calm: no surf on its shore', () => {
  const north = lagoaEdge(-Math.PI / 2, 15)
  const shore = seaAt(map, north.x, north.z)
  assert.ok(shore.d > 300, `${shore.d.toFixed(0)} m from the open sea`)
})

test('greener among trees', () => {
  assert.ok(greenAt(map, 607, -695) > 0.5)
  assert.ok(greenAt(map, 900, -400) < greenAt(map, 607, -695))
  for (const [x, z] of [[0, 0], [-2000, -1000], [2000, 500]]) {
    const g = greenAt(map, x, z)
    assert.ok(g >= 0 && g <= 1)
  }
})

test('surf: full on the sand, fading inland, none far off', () => {
  assert.equal(surfLevel(0), 1)
  let last = 1
  for (const d of [30, 60, 120, 250, 500]) {
    assert.ok(surfLevel(d) < last)
    last = surfLevel(d)
  }
  assert.equal(surfLevel(1000), 0)
  assert.equal(surfLevel(Infinity), 0)
})

test('Doppler: higher coming, lower going', () => {
  assert.equal(doppler(0), 1)
  assert.ok(doppler(15) > 1.05 && doppler(-15) < 0.95)
  assert.ok(Number.isFinite(doppler(1e6)) && doppler(1e6) > 1)
})

test('a vehicle is louder near and fast', () => {
  assert.ok(passLevel(5, 10) > passLevel(20, 10))
  assert.ok(passLevel(10, 15) > passLevel(10, 2))
  assert.ok(passLevel(80, 15) < 0.01)
})

test('the loudest vehicles get the voices, and keep them through a pass-by', () => {
  const heard = [{ id: 1, level: 0.5 }, { id: 2, level: 0.3 }, { id: 3, level: 0.2 }, { id: 4, level: 0.001 }]
  assert.deepEqual([...pickVoices(heard, new Set(), 2)].sort(), [1, 2])
  assert.deepEqual([...pickVoices(heard, new Set(), 9)].sort(), [1, 2, 3], 'not the inaudible one')
  // 3 had a voice and is only a little quieter than newcomer 2: it keeps it
  assert.deepEqual([...pickVoices(heard, new Set([1, 3]), 2)].sort(), [1, 3])
  // but not against one much louder
  const loud = [{ id: 1, level: 0.5 }, { id: 2, level: 0.45 }, { id: 3, level: 0.05 }]
  assert.deepEqual([...pickVoices(loud, new Set([1, 3]), 2)].sort(), [1, 2])
})
