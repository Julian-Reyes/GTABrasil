import test from 'node:test'
import assert from 'node:assert/strict'
import { coastPoint, roadLevel } from '../coast.js'
import { HALF } from '../terrain.js'
import { terrainAt } from '../terrainGrid.js'
import { CROWN_RANGE, planHillCrowns } from './hillCrownPlan.js'

const openGround = { clearance: () => Infinity, patchAt: () => NaN }
const crowns = planHillCrowns(openGround)

function coastalEye(t, n, lift) {
  const { x, z } = coastPoint(t, n)
  return [x, roadLevel(1, t) + lift, z]
}

function visibleCrests([x, y, z], [targetX, targetZ]) {
  const aim = Math.atan2(targetZ - z, targetX - x)
  return crowns.filter((crown) => {
    const dx = crown.x - x, dz = crown.z - z
    const range = Math.hypot(dx, dz)
    if (range < 50 || range > CROWN_RANGE || Math.cos(Math.atan2(dz, dx) - aim) < 0.88) return false
    const top = crown.y + crown.sy
    // Check the background ridge as well as terrain between the eye and crown.
    for (let d = 8; d < 4300; d += 8) {
      const t = d / range
      const sx = x + dx * t, sz = z + dz * t
      if (Math.abs(sx) >= HALF || Math.abs(sz) >= HALF) break
      if (terrainAt(sx, sz) > y + (top - y) * t) return false
    }
    return true
  })
}

test('denser city skylines have a mix of grounded crowns and tall emergents', () => {
  assert.ok(crowns.length > 8000 && crowns.length < 9000, `${crowns.length} crowns before patch exclusions`)
  assert.equal(new Set(crowns.map(({ x, z }) => `${x},${z}`)).size, crowns.length)
  for (const { x, y, z, sy } of crowns) {
    const ground = terrainAt(x, z)
    assert.equal(y, ground - 0.45)
    assert.ok(y + sy > ground)
  }
  for (const [eye, target, minimum] of [
    [[-460, 6, -480], [340, -1480], 120],
    [coastalEye(-700, 8, 2.4), [-1800, -260], 250],
    [coastalEye(180, 64, 2.4), [300, -480], 240],
    [[1530, 9, -820], [2060, -70], 15],
  ]) {
    const skyline = visibleCrests(eye, target)
    assert.ok(skyline.length >= minimum, `${skyline.length} visible crests toward ${target}`)
    assert.ok(skyline.some(({ sy }) => sy < 3) && skyline.some(({ sy }) => sy >= 7))
  }
})

test('road clearance and ground patches remove crowns without moving their neighbors', () => {
  const road = crowns[0]
  const patch = crowns.find(({ x, z }) => Math.hypot(x - road.x, z - road.z) > 120)
  const clearance = (x, z) => Math.hypot(x - road.x, z - road.z)
  const patchAt = (x, z) => Math.hypot(x - patch.x, z - patch.z) < 32 ? 10 : NaN
  const expected = crowns.filter(({ x, z, sx }) => clearance(x, z) >= sx * 0.5 + 3 &&
    !Number.isFinite(patchAt(x, z)))
  assert.ok(expected.length < crowns.length - 2)
  assert.deepEqual(planHillCrowns({ clearance, patchAt }), expected)
})
