import test from 'node:test'
import assert from 'node:assert/strict'
import { planClouds, cloudShift, CLOUDS } from './clouds.js'

const plan = planClouds()

test('the same sky on every load', () => {
  assert.deepEqual(planClouds(), plan)
})

test('cumulus: flat bases at the condensation level, heaped up above them', () => {
  for (const [i, c] of plan.clouds.slice(0, CLOUDS.count).entries()) {
    assert.ok(c.base >= CLOUDS.base[0] && c.base <= CLOUDS.base[1])
    const mine = plan.puffs.filter((p) => p.cloud === i)
    assert.ok(mine.length >= 8, `cloud ${i} has ${mine.length} puffs`)
    for (const p of mine) {
      assert.ok(p.y - p.r * 0.55 >= c.base - 1e-6, 'no puff hangs below the base')
      assert.ok(p.y <= c.top + 1e-6)
      assert.ok(Math.abs(Math.hypot(p.nx, p.ny, p.nz) - 1) < 1e-6)
    }
    // bigger puffs low down, smaller toward the top
    const low = mine.filter((p) => p.y - c.base < (c.top - c.base) * 0.3), high = mine.filter((p) => p.y - c.base > (c.top - c.base) * 0.6)
    if (low.length > 3 && high.length > 3) {
      const mean = (l) => l.reduce((s, p) => s + p.r, 0) / l.length
      assert.ok(mean(low) > mean(high), `cloud ${i}`)
    }
  }
})

test('a wisp round Corcovado, below the summit', () => {
  const k = plan.clouds.length - 1
  const wisp = plan.puffs.filter((p) => p.cloud === k)
  assert.ok(wisp.length > 8)
  for (const p of wisp) {
    assert.ok(Math.hypot(p.x - 340, p.z + 1480) > 120, 'round the peak, not on it')
    assert.ok(p.thin > 0)
  }
})

test('drifting east, always within half the field of the camera', () => {
  for (const camX of [-3000, 0, 2500]) {
    for (const t of [0, 100, 5000, 1e5]) {
      const x = plan.clouds[3].x + cloudShift(plan.clouds[3].x, t, camX)
      assert.ok(Math.abs(x - camX) <= CLOUDS.wrap / 2 + 1e-6)
    }
  }
  const a = cloudShift(0, 10, 0), b = cloudShift(0, 20, 0)
  assert.ok(b > a, 'eastward')
})
