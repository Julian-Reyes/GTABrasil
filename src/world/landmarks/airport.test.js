import { test } from 'node:test'
import assert from 'node:assert/strict'
import { airport, planePose, CYCLE, airToWorld, worldToAir, AIR, TAXIWAY, STANDS, PLANE, TERMINAL, RUNWAY } from './airport.js'
import { heightAt, bayDist, aterroAt, aterroReach, QUAY, QUAY_Y } from '../terrain.js'

test('the frame round trips', () => {
  for (const [u, v] of [[0, 0], [300, 80], [-60, 110], [520, -30]]) {
    const p = airToWorld(u, v), q = worldToAir(p.x, p.z)
    assert.ok(Math.abs(q.u - u) < 1e-6 && Math.abs(q.v - v) < 1e-6)
  }
})

test('the landfill is level with its quays under the runway, taxiway and apron', () => {
  for (const [u, v] of [[0, 0], [260, 0], [520, 10], [300, TAXIWAY.v], [300, 70], [200, 100]]) {
    const p = airToWorld(u, v)
    assert.ok(Math.abs(heightAt(p.x, p.z) - QUAY_Y) < 1e-6, `${u},${v}`)
  }
})

test('the flying plane moves smoothly round its whole cycle, and its gear only goes up in the air', () => {
  // (but where the cycle starts again: from kilometres out over the bay, climbing, back to the start of the approach)
  let prev = { ...planePose(0.001) }
  for (let t = 0.02; t < CYCLE - 0.02; t += 0.02) {
    const q = planePose(t), step = Math.hypot(q.u - prev.u, q.v - prev.v, q.y - prev.y)
    assert.ok(step < 0.02 * 80, `a ${step.toFixed(2)} m jump at ${t.toFixed(2)} s`)
    assert.ok(q.gear >= 0 && q.gear <= 1)
    if (q.gear < 1) assert.ok(q.y > 10)
    if (q.y === 0) assert.ok(q.u >= RUNWAY.u0 - TAXIWAY.r && q.u <= RUNWAY.u1, `on the ground off the runway at u ${q.u.toFixed(0)}`)
    prev = { ...q }
  }
})

test('the plane clears the land by 30 m and the water by 10 m wherever it flies beyond the landfill', () => {
  for (let t = 0; t < CYCLE; t += 0.25) {
    const q = planePose(t)
    if (q.u > -150 && q.u < 650) continue
    const p = airToWorld(q.u, q.v), h = heightAt(p.x, p.z), above = AIR.y + q.y - Math.max(0, h)
    assert.ok(above > (h > 0.6 ? 30 : 10), `${above.toFixed(1)} m at u ${q.u.toFixed(0)}`)
  }
})

test('the airliners at the stands are clear of the wings of one taxiing past', () => {
  assert.ok(STANDS.nose - PLANE.L > TAXIWAY.v + PLANE.span / 2)
  assert.ok(STANDS.nose < TERMINAL.v0)
  for (let i = 1; i < STANDS.u.length; i++) assert.ok(STANDS.u[i] - STANDS.u[i - 1] > PLANE.span + 6)
})

test('the fence runs from past the quay\'s wall to past it again, and nothing of the airport\'s is on the Aterro\'s road', () => {
  const P = airport(), F = P.fence
  for (const [u, v] of [F[0], F.at(-1)]) { const p = airToWorld(u, v); assert.ok(bayDist(p.x, p.z) < -QUAY.wall) }
  for (const [u, v] of F) {
    const p = airToWorld(u, v), a = aterroAt(p.x, p.z, 60)
    if (a) assert.ok(Math.abs(a.s) > aterroReach(Math.max(0, a.t)).half + 1, `the fence crosses the road at u ${u}`)
  }
  for (const s of P.solids) {
    const a = aterroAt(s.x, s.z, 60)
    if (a) assert.ok(Math.abs(a.s) > aterroReach(Math.max(0, a.t)).half + Math.min(s.sx, s.sz) / 2, `a solid on the road at ${s.x.toFixed(0)},${s.z.toFixed(0)}`)
  }
  assert.ok(P.planes.length >= 4)
})
