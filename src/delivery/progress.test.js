import test from 'node:test'
import assert from 'node:assert/strict'
import { defaultProgress, loadProgress, saveProgress, syncProgress } from './progress.js'

test('corrupt or old data falls back and valid data round-trips', () => {
  let value = '{bad'
  const storage = { getItem: () => value, setItem: (_key, saved) => { value = saved } }
  assert.deepEqual(loadProgress(storage), defaultProgress())
  const progress = defaultProgress()
  progress.earnings = 12.4
  assert.ok(saveProgress(progress, storage))
  assert.deepEqual(loadProgress(storage), progress)
  value = '{"v": 2}'
  assert.deepEqual(loadProgress(storage), defaultProgress())
})

test('shift results count once, including cancellation penalties', () => {
  const progress = defaultProgress()
  const checkpoint = { earnings: 0, deliveries: 0, failed: 0 }
  const shift = { earnings: 15, deliveries: 1, failed: 0, result: { ok: true, stars: 5 } }
  syncProgress(progress, shift, checkpoint)
  syncProgress(progress, shift, checkpoint)
  assert.equal(progress.earnings, 15)
  assert.equal(progress.deliveries, 1)
  assert.equal(progress.bestStars, 5)
  shift.earnings = 13
  shift.failed = 1
  shift.result = null
  syncProgress(progress, shift, checkpoint)
  assert.equal(progress.earnings, 13)
  assert.equal(progress.failed, 1)
})

test('saves from before ratings load with none, and shifts carry ratings over', () => {
  const old = { v: 1, earnings: 5, deliveries: 1, failed: 0, bestStars: 4, shifts: 1, unlocked: { bikes: ['cg'], paints: ['red'] } }
  const storage = { getItem: () => JSON.stringify(old), setItem: () => {} }
  const progress = loadProgress(storage)
  assert.equal(progress.earnings, 5)
  assert.deepEqual(progress.ratings, [])
  syncProgress(progress, { earnings: 5, deliveries: 1, failed: 0, ratings: [4, 5], result: null }, { earnings: 5, deliveries: 1, failed: 0 })
  assert.deepEqual(progress.ratings, [4, 5])
})
