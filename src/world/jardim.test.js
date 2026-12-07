import { test } from 'node:test'
import assert from 'node:assert/strict'
import { planJardim, jardimGround, pathDist, lakeDist, GARDEN } from './jardim.js'
import { JARDIM, jardimDist, jardimLocal, jardimToWorld, LAGOA, lagoaE, lagoaR, lagoaShoreDist, jockeyE, heightAt } from './terrain.js'

test('the lagoon: a smooth, star-shaped outline close to the traced shore', () => {
  for (let k = 0; k < 360; k++) assert.ok(lagoaR((k / 360) * Math.PI * 2) > 150, 'radius stays well clear of the centre')
  // the western shore runs nearly straight north–south (the rowing course)
  const xs = [-600, -700, -800, -900].map((z) => { let x = LAGOA.x; while (lagoaE(x - 1, z) < 1) x -= 1; return x })
  assert.ok(Math.max(...xs) - Math.min(...xs) < 90, `western shore x ${xs}`)
  // wider east–west across the south than at the top: a rounded-off triangle, not an ellipse
  const width = (z) => { let a = LAGOA.x, b = LAGOA.x; while (lagoaE(a - 1, z) < 1) a--; while (lagoaE(b + 1, z) < 1) b++; return b - a }
  assert.ok(width(-560) > width(-1080) * 1.3, `south ${width(-560)} vs north ${width(-1080)}`)
  // the shore distance agrees with the metric's outline
  assert.ok(Math.abs(lagoaShoreDist(-62, -800)) < 15)
})

test('the botanical garden sits west of the lagoon, behind the Jockey Club, on gentle ground', () => {
  assert.ok(JARDIM.x < LAGOA.x - 400 && JARDIM.z < LAGOA.z)
  for (const [u, v] of [[-JARDIM.hu, -JARDIM.hv], [JARDIM.hu, JARDIM.hv], [0, 0]]) {
    const p = jardimToWorld(u * 0.95, v * 0.95)
    assert.ok(lagoaE(p.x, p.z) > 1.5 && jockeyE(p.x, p.z) > 1.2, 'clear of the lagoon and the racetrack')
    const back = jardimLocal(p.x, p.z)
    assert.ok(Math.abs(back.u - u * 0.95) < 1e-6 && Math.abs(back.v - v * 0.95) < 1e-6)
  }
  const c = jardimToWorld(0, 0)
  assert.ok(Math.abs(heightAt(c.x + 5, c.z) - heightAt(c.x - 5, c.z)) < 0.5, 'levelled')
})

test('the garden plan: palms down the avenue, trees off the paths, the lake and glass house inside', () => {
  const plan = planJardim()
  assert.ok(plan.palms.length > 50, `${plan.palms.length} palms`)
  assert.ok(plan.trees.length > 80, `${plan.trees.length} trees`)
  for (const t of plan.trees) {
    const { u, v } = jardimLocal(t.x, t.z)
    assert.ok(pathDist(u, v) > 3 && lakeDist(u, v) > 0 && jardimDist(t.x, t.z) < 0)
  }
  for (const p of plan.palms) assert.equal(jardimGround(p.x, p.z), 'lawn', 'palms stand in the verge, not on the path')
  assert.equal(jardimGround(plan.lake.x, plan.lake.z), 'lake')
  assert.ok(plan.lake.pads.length > 10)
  // the gate is open: nothing solid across the way in
  const gate = jardimToWorld(-JARDIM.hu, 0)
  for (const s of plan.solids) assert.ok(Math.hypot(s.x - gate.x, s.z - gate.z) > GARDEN.gate.half - 0.1 || s.sx < 1.3, 'gate clear')
  assert.equal(jardimGround(gate.x, gate.z), 'path')
})
