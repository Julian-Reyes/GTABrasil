import { test } from 'node:test'
import assert from 'node:assert/strict'
import { flamengo, aterroSurface, aterroToWorld, PRACINHAS } from './flamengo.js'
import { aterroLine, aterroAt, aterroReach, heightAt, bayDist, QUAY, CITY, cityCols, GLORIA_TOP, gloriaY } from '../terrain.js'
import { blockSites } from '../buildings.js'
import { terrainAt } from '../terrainGrid.js'

test('the Aterro\'s road runs on land, clear of every built block', () => {
  const A = aterroLine(), { kind } = blockSites()
  for (let i = 0; i < A.pts.length; i += 5) {
    const p = A.pts[i]
    assert.ok(heightAt(p.x, p.z) > 1.2, `the road is in the sea at t ${p.t.toFixed(0)}`)
    const c = Math.floor((p.x - CITY.x0) / CITY.cell), r = Math.floor((p.z - CITY.z0) / CITY.cell)
    assert.ok(!kind[r * cityCols + c], `a block is built on the road at t ${p.t.toFixed(0)}`)
    assert.ok(['road', 'median'].includes(aterroSurface(p.x, p.z)), `t ${p.t.toFixed(0)}`)
  }
})

test('the frame round trips: a point put down at (t, s) is found there again', () => {
  for (const [t, s] of [[300, -40], [900, 25], [1500, -60], [1934, 31]]) {
    const p = aterroToWorld(t, s), f = aterroAt(p.x, p.z)
    assert.ok(Math.abs(f.t - t) < 1 && Math.abs(f.s - s) < 1, `${t},${s} → ${f.t.toFixed(1)},${f.s.toFixed(1)}`)
  }
})

test('trees, lamp towers and benches stand on the lawns, off the road and the paths', () => {
  const P = flamengo()
  for (const list of [P.trees, P.towers, P.benches]) for (const o of list) {
    const f = aterroAt(o.x, o.z)
    assert.ok(Math.abs(f.s) > aterroReach(f.t).half + 1, `${o.x.toFixed(0)},${o.z.toFixed(0)} on the road`)
  }
  // (but the imperial palms down the MAM's forecourt)
  for (const o of [...P.trees, ...P.towers]) if (Math.hypot(o.x - P.mam.x, o.z - P.mam.z) > 60) assert.equal(aterroSurface(o.x, o.z), 'lawn')
  assert.ok(P.trees.length > 300 && P.towers.length >= 8)
})

test('the stair up to the Glória climbs in risers no taller than 0.2 m from the Aterro to the terrace', () => {
  const G = flamengo().gloria
  assert.ok(Math.abs(G.y - gloriaY()) < 1e-9)
  assert.ok(Math.abs(G.steps[0].y - G.y) <= 0.2 + 1e-9)
  for (let i = 1; i < G.steps.length; i++) assert.ok(G.steps[i - 1].y - G.steps[i].y <= 0.2 + 1e-9 && G.steps[i - 1].y >= G.steps[i].y)
  const last = G.steps.at(-1), gy = terrainAt(last.x1 + 0.5, GLORIA_TOP.z)
  assert.ok(Math.abs(last.y - gy) < 0.35, `the stair ends ${(last.y - gy).toFixed(2)} m off the ground`)
  // the hilltop is level for the church
  for (const [dx, dz] of [[0, 0], [8, 0], [-8, 4], [0, -9]]) assert.ok(Math.abs(heightAt(GLORIA_TOP.x + dx, GLORIA_TOP.z + dz) - G.y) < 0.05)
})

test('the Pracinhas\' platform is reached by steps under 0.21 m', () => {
  const P = flamengo().pracinhas
  let y = P.y
  for (const st of P.steps) { assert.ok(st.y - y < 0.21, `a ${(st.y - y).toFixed(2)} m riser`); y = st.y }
  assert.ok(Math.abs(y - (P.y + PRACINHAS.plinth)) < 1e-9)
})

test('the boats float: the cove\'s yachts in open water, the marina\'s off the quay\'s wall', () => {
  const P = flamengo()
  const cove = P.boats.filter((b) => b.cove), marina = P.boats.filter((b) => !b.cove)
  assert.ok(cove.length >= 40 && marina.length >= 40)
  for (const b of cove) assert.ok(heightAt(b.x, b.z) < -2.5)
  for (const b of marina) assert.ok(bayDist(b.x, b.z) < -QUAY.wall, `${b.x.toFixed(0)},${b.z.toFixed(0)}`)
})

test('a footbridge is ridden up its ramp, across the deck and down the other, with the road clear under it', async () => {
  const { addSolid, resetSolids, slideRider, surfaceAt } = await import('../collide.js')
  const { BRIDGE } = await import('./flamengo.js')
  const P = flamengo()
  resetSolids()
  for (const s of P.solids) addSolid(s.x, s.z, s.sx, s.sz, s.ry, s.top, s.kind, s)
  const br = P.bridges[0], em = (br.e0 + br.e1) / 2, ru = BRIDGE.w / 2
  const at = (u, s) => ({ x: br.x + br.tx * u - br.tz * s, z: br.z + br.tz * u + br.tx * s })
  // the road under the deck: head room for a bus
  const mid = at(0, br.half * 0.5)
  assert.ok(br.y - 0.6 - terrainAt(mid.x, mid.z) > 5.2, 'clear over the road')
  // the ramps meet the lawn at their feet, and the ground there is paved for them
  br.feet.forEach((gy, k) => {
    const f = at(-ru - BRIDGE.ramp - 2, (k ? 1 : -1) * em)
    assert.ok(Math.abs(gy - terrainAt(f.x, f.z)) < 0.4, 'the foot is at the ground')
    assert.equal(aterroSurface(f.x, f.z), 'path')
  })
  // ride: up the city side's ramp, onto its landing, across, onto the far landing
  const g = {}, out = { x: 0, z: 0 }
  let p = at(-ru - BRIDGE.ramp - 3, -em), y = terrainAt(p.x, p.z)
  const go = (tu, ts, steps) => {
    for (let i = 0; i < steps; i++) {
      const goal = at(tu, ts), dx = goal.x - p.x, dz = goal.z - p.z, d = Math.hypot(dx, dz)
      if (d < 0.3) break
      slideRider(p.x, y, p.z, (dx / d) * 0.15, (dz / d) * 0.15, out)
      p = { x: p.x + out.x, z: p.z + out.z }
      y = surfaceAt(p.x, p.z, y + 0.5, g)
    }
  }
  go(0, -em, 600)
  assert.ok(Math.abs(y - br.y) < 0.1, `up on the landing (${(br.y - y).toFixed(2)} m short)`)
  go(0, em, 600)
  const end = at(0, em)
  assert.ok(Math.hypot(p.x - end.x, p.z - end.z) < 0.5, 'across the deck to the far landing')
  assert.ok(Math.abs(y - br.y) < 0.1, 'still up on it')
  resetSolids()
})
