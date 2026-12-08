import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fort, FORTRESS } from './fort.js'
import { FORT, fortDist } from '../terrain.js'
import { terrainAt } from '../terrainGrid.js'
import { groundAt } from '../collide.js'

const F = fort()
const inBox = (s, x, z) => {
  const dx = x - s.x, dz = z - s.z, c = Math.cos(s.ry), sn = Math.sin(s.ry)
  return Math.abs(dx * c - dz * sn) <= s.sx / 2 && Math.abs(dx * sn + dz * c) <= s.sz / 2
}

test('the fort stands on its own level ground, out over the sea, entered level from the square', () => {
  const tip = F.at(100, 0)
  assert.ok(fortDist(tip.x, tip.z) < 0, 'the tip is in the grounds')
  assert.equal(groundAt(tip.x, tip.z), FORT.y)
  // through the gate: the square outside is level with the grounds (no more than a kerb's step)
  const out = F.at(-2.5, 0), inside = F.at(1.5, 0)
  assert.ok(Math.abs(terrainAt(out.x, out.z) - FORT.y) < 0.3, `square ${terrainAt(out.x, out.z).toFixed(2)}`)
  assert.equal(groundAt(inside.x, inside.z), FORT.y)
  // the terrain under the grounds stays under them
  for (let u = 4; u < 104; u += 6) for (let v = -18; v <= 22; v += 5) {
    const p = F.at(u, v)
    if (fortDist(p.x, p.z) < 0) assert.ok(terrainAt(p.x, p.z) < FORT.y - 0.1, `terrain pokes through at ${u}, ${v}`)
  }
})

test('everything stands inside the walls (the gate pillars and the rocks aside)', () => {
  for (const s of F.solids) assert.ok(fortDist(s.x, s.z) < 1.2, `${s.kind} at ${s.x.toFixed(1)}, ${s.z.toFixed(1)}`)
  for (const r of F.rocks) assert.ok(fortDist(r.x, r.z) > 0, 'rocks outside')
  assert.ok(F.palms.length >= 10 && F.cannons.length >= 4 && F.tables.length >= 6)
})

test('the steps climb the fortress a kerb at a time, clear of everything, onto its roof', () => {
  const fr = F.fortress
  assert.ok(fr.steps.length > 10)
  let prev = FORT.y
  for (const s of fr.steps) {
    assert.ok(s.y - prev <= 0.3 + 1e-9, 'each step under a kerb')
    prev = s.y
    for (const o of F.solids) {
      if (o.kind === 'floor') continue
      assert.ok(!(inBox(o, s.x, s.z) && o.top > s.y + 0.35), `a ${o.kind} on the steps`)
    }
  }
  assert.ok(Math.abs(prev - fr.top) < 1e-6, 'the last step is the roof')
  // the roof is an octagon, not a star: just past a face, nothing to stand on
  const C = F.at(FORTRESS.u, FORTRESS.v), d = FORTRESS.R * Math.cos(Math.PI / 8) + 1.5
  for (let k = 0; k < 8; k++) {
    const a = (k * Math.PI) / 4
    const p = F.at(FORTRESS.u + d * Math.cos(a), FORTRESS.v + d * Math.sin(a))
    assert.ok(!F.solids.some((o) => o.kind === 'floor' && o.top === fr.top && inBox(o, p.x, p.z)), `face ${k}`)
  }
  assert.ok(F.solids.some((o) => o.kind === 'floor' && inBox(o, C.x, C.z)))
})
