import test from 'node:test'
import assert from 'node:assert/strict'
import { planCity } from './buildings.js'
import { planStreets, CELL } from './streets.js'
import { planCoast, SPANS, N, LEVEL, coastPoint, coastAxes, toCoast, deckHeight, beachHeight, roadLevel, onSeafront, coastGround, hasStairs, treadHeight, STAIRS, STAIRS_FOOT } from './coast.js'
import { heightAt, cityCols, cityRows } from './terrain.js'
import { slideRider } from './collide.js'

const city = planCity()
const built = new Float32Array(cityCols * cityRows)
for (const { i, top } of city.blocks) built[i] = top
const cells = new Uint8Array(cityCols * cityRows)
for (const i of city.plazas) cells[i] = CELL.square
for (const i of city.forecourts) cells[i] = CELL.forecourt
const plan = planCoast(planStreets(built, cells))

const near = (list, t, r) => list.some((o) => Math.abs(o.t - t) < o.half + r)
const P = {}
const sandAt = (si, t, n) => {
  coastPoint(t, n, P)
  return beachHeight(si, t, n, P.x, P.z, plan)
}

test('the plan is the same on every load', () => {
  const again = planCoast(planStreets(built, cells))
  assert.deepEqual(again.props.kiosks, plan.props.kiosks)
  assert.deepEqual(again.spans, plan.spans)
  planCoast(planStreets(built, cells)) // leave a plan active for the collision tests
})

test('each band of the avenue stands at its own height, with kerbs between', () => {
  SPANS.forEach((span, si) => {
    for (let t = span.t0 + 5; t < span.t1 - 5; t += 7) {
      const y0 = roadLevel(si, t)
      const at = (n) => deckHeight(si, t, n, plan) - y0
      assert.ok(Math.abs(at(66) - LEVEL.calcadao) < 1e-9)
      assert.ok(Math.abs(at(71) - LEVEL.bike) < 1e-9)
      assert.ok(Math.abs(at(76) - 0) < 1e-9)
      assert.ok(Math.abs(at(92) - 0) < 1e-9)
      if (!near(plan.spans[si].gaps, t, 0)) assert.ok(Math.abs(at(84) - LEVEL.median) < 1e-9)
      if (!near(plan.spans[si].openings, t, 0)) assert.ok(Math.abs(at(99) - LEVEL.sidewalk) < 1e-9)
    }
  })
})

test('the calçadão stands clear above the sand, except at the ramps', () => {
  SPANS.forEach((span, si) => {
    const ramps = plan.spans[si].ramps
    for (let t = span.t0 + 12; t < span.t1 - 12; t += 3) {
      const drop = deckHeight(si, t, N.calcadao + 0.1, plan) - sandAt(si, t, N.calcadao - 0.05)
      if (near(ramps, t, 0.5)) continue
      assert.ok(drop > 0.4, `only ${drop.toFixed(2)} m at t=${t}`)
    }
    for (const r of ramps) {
      const drop = deckHeight(si, r.t, N.calcadao + 0.1, plan) - sandAt(si, r.t, N.calcadao - 0.05)
      assert.ok(Math.abs(drop) < 0.06, `ramp at t=${r.t.toFixed(0)} leaves a ${drop.toFixed(2)} m step`)
    }
  })
})

test('you can ride up from the sand by a ramp or up the steps, every riser low enough to ride over', () => {
  const out = {}
  const climb = (si, t) => {
    const A = coastAxes(t)
    let n = N.calcadao - 6
    let ok = true
    for (let k = 0; k < 40 && n < N.calcadao + 2; k++) {
      coastPoint(t, n, P)
      const y = coastGround(P.x, P.z, {})
      slideRider(P.x, y, P.z, A.nx * 0.25, A.nz * 0.25, out)
      const moved = toCoast(P.x + out.x, P.z + out.z).n - n
      if (moved < 0.2) {
        ok = false
        break
      }
      n += moved
    }
    return ok
  }
  for (let si = 0; si < SPANS.length; si++) {
    const r = plan.spans[si].ramps[1]
    assert.ok(climb(si, r.t), 'up the ramp')
    let t = r.t + 12
    while (near(plan.spans[si].noStairs, t, 1)) t += 3
    assert.ok(climb(si, t), `up the steps at t=${t.toFixed(0)}`)
    // and nowhere is a riser more than the bike can ride over
    for (let tt = SPANS[si].t0 + 2; tt < SPANS[si].t1 - 2; tt += 7) {
      if (!hasStairs(si, tt, plan)) continue
      let last = sandAt(si, tt, STAIRS_FOOT - 0.05)
      for (let j = 0; j < STAIRS.treads; j++) {
        const y = treadHeight(si, tt, j, plan)
        assert.ok(y - last < 0.3 && y > last, `riser ${j} at t=${tt.toFixed(0)}: ${(y - last).toFixed(2)} m`)
        last = y
      }
      assert.ok(deckHeight(si, tt, N.calcadao + 0.1, plan) - last < 0.3, 'the last riser')
    }
  }
})

test('every cross street that reaches the avenue opens onto it, level with the street', () => {
  let count = 0
  SPANS.forEach((span, si) => {
    for (const o of plan.spans[si].openings) {
      count++
      coastPoint(o.t, N.end, P)
      const street = heightAt(P.x, P.z)
      assert.ok(Math.abs(deckHeight(si, o.t, N.end - 0.01, plan) - street) < 0.12, 'the mouth meets the street')
    }
    assert.ok(plan.spans[si].gaps.length >= 3, 'somewhere to turn round')
  })
  assert.ok(count > 25, `only ${count} cross streets reach the seafront`)
})

test('no building stands on the beach or the avenue', () => {
  for (const b of city.buildings) {
    const g = b.groundBox
    const c = Math.cos(b.ry || 0), s = Math.sin(b.ry || 0)
    for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const lx = (dx * g.sx) / 2, lz = (dz * g.sz) / 2
      assert.ok(!onSeafront(g.x + lx * c + lz * s, g.z - lx * s + lz * c, -0.05), 'a building on the seafront')
    }
  }
})

test('the beach has its posts, kiosks and umbrellas, each in its place', () => {
  const p = plan.props
  assert.deepEqual(p.signs.map((s) => s.slot + 1).sort((a, b) => a - b), [1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12])
  for (const k of p.kiosks) {
    const q = toCoast(k.x, k.z)
    assert.ok(q.n > N.calcadao && q.n < N.bike, 'kiosks stand on the calçadão')
  }
  for (const u of p.umbrellas) assert.ok(toCoast(u.x, u.z).n < N.calcadao - 1, 'umbrellas stand on the sand')
  assert.ok(p.umbrellas.length > 300 && p.beachChairs.length > 400 && p.nets.length >= 6 && p.trees.length > 50 && p.lamps.length > 40)
})

test('the seafront row stands on the sidewalk, wall to wall, broken only by the cross streets', () => {
  const row = city.buildings.filter((b) => b.ry)
  assert.ok(row.length > 45, `only ${row.length} seafront buildings`)
  const corners = (b, pad) => {
    const c = Math.cos(b.ry), s = Math.sin(b.ry)
    return [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([dx, dz]) => {
      const lx = dx * (b.sx / 2 - pad), lz = dz * (b.sz / 2 - pad)
      return [b.x + lx * c + lz * s, b.z - lx * s + lz * c]
    })
  }
  const inside = (b, [x, z]) => {
    const c = Math.cos(b.ry), s = Math.sin(b.ry)
    const dx = x - b.x, dz = z - b.z
    return Math.abs(dx * c - dz * s) < b.sx / 2 && Math.abs(dx * s + dz * c) < b.sz / 2
  }
  for (const b of row) {
    // the front wall's middle is on the avenue's inland edge
    const fx = b.x + Math.sin(b.ry) * b.sz / 2, fz = b.z + Math.cos(b.ry) * b.sz / 2
    assert.ok(Math.abs(toCoast(fx, fz).n - N.end) < 0.1, 'fronts the sidewalk')
    for (const o of city.buildings) if (o !== b && Math.hypot(o.x - b.x, o.z - b.z) < 40) assert.ok(!corners(b, 0.3).some((p) => (o.ry ? inside(o, p) : Math.abs(p[0] - o.x) < o.sx / 2 && Math.abs(p[1] - o.z) < o.sz / 2)), 'two buildings overlap')
  }
})

test('traffic lights at every cross street on the avenue, and for the ocean lanes at every gap', () => {
  const sig = plan.signals
  const openings = plan.spans.reduce((a, s) => a + s.openings.length, 0)
  const gaps = plan.spans.reduce((a, s) => a + s.gaps.length, 0)
  assert.ok(openings > 10 && gaps > 4)
  // per opening: the city lanes' pole and median post, the cross street's pole; per gap, up to two more
  assert.ok(sig.lightPoles.length >= openings * 3 + gaps && sig.lightPoles.length <= openings * 3 + gaps * 2)
  assert.equal(sig.signs.length, openings, 'a sign of the moves allowed for every street coming down')
  const groups = new Set(sig.heads.map((h) => h.aSignal[0]))
  assert.deepEqual([...groups].sort(), [0, 1], 'the avenue and the cross streets take turns')
  for (const p of sig.lightPoles) assert.ok(plan.solids.some((s) => s.x === p.x && s.z === p.z), 'every post is solid')
})
