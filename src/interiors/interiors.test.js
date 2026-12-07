import test from 'node:test'
import assert from 'node:assert/strict'
import { planCity, planDetails, SHOPS, walkInKind } from '../world/buildings.js'
import { planInteriors, roomLayout, cutBuilding, roomToWorld, worldToRoom, ROOM, counterOf } from './interiorPlan.js'

const plan = planCity()
const details = planDetails(plan.buildings)
const rooms = planInteriors(details.storefronts, plan.buildings)
const R = 0.34 // the courier's radius

test('the walk-in shops: botecos, pizzerias, padarias and pharmacies, open and deep enough', () => {
  const kinds = {}
  for (const r of rooms) {
    kinds[r.kind] = (kinds[r.kind] || 0) + 1
    const s = details.storefronts[r.id]
    assert.equal(walkInKind(s.slot), r.kind)
    assert.ok(!s.closed && r.D >= ROOM.minDepth && r.W >= ROOM.minWidth)
    if (r.kind === 'pizzeria') assert.equal(SHOPS[s.slot][0], 'PIZZARIA')
  }
  for (const k of ['boteco', 'pizzeria', 'padaria', 'farmacia']) assert.ok(kinds[k] > 20, `${kinds[k]} ${k}s`)
})

test('room coordinates round-trip, and the room lies inside its building', () => {
  for (const r of rooms.slice(0, 400)) {
    const p = roomToWorld(r, 1.3, 0, 2.2)
    const q = worldToRoom(r, p.x, p.z)
    assert.ok(Math.abs(q.x - 1.3) < 1e-9 && Math.abs(q.d - 2.2) < 1e-9)
    const B = r.building, c = Math.cos(B.ry), s = Math.sin(B.ry)
    for (const [x, d] of [[-ROOM.wall, 0.3], [r.W + ROOM.wall, 0.3], [-ROOM.wall, r.D], [r.W + ROOM.wall, r.D]]) {
      const w = roomToWorld(r, x, 0, d)
      const dx = w.x - B.x, dz = w.z - B.z
      assert.ok(Math.abs(dx * c - dz * s) <= B.sx / 2 + 1e-6 && Math.abs(dx * s + dz * c) <= B.sz / 2 + 1e-6, `room ${r.id} pokes out of its building`)
    }
  }
})

const insideBox = (b, x, z, pad = 0) => {
  const c = Math.cos(b.ry), s = Math.sin(b.ry), dx = x - b.x, dz = z - b.z
  return Math.abs(dx * c - dz * s) < b.sx / 2 + pad && Math.abs(dx * s + dz * c) < b.sz / 2 + pad
}

test('the building is cut round the room: solid everywhere else, open inside', () => {
  for (const r of rooms.slice(0, 300)) {
    const pieces = cutBuilding(r)
    assert.ok(pieces.length >= 2 && pieces.length <= 4)
    for (let k = 0; k < 40; k++) {
      const x = -ROOM.wall + 0.05 + (k % 8) / 7 * (r.W + 2 * ROOM.wall - 0.1), d = 0.05 + Math.floor(k / 8) / 4 * (r.D - 0.1)
      const p = roomToWorld(r, x, 0, d)
      assert.ok(!pieces.some((b) => insideBox(b, p.x, p.z, -1e-6)), `room ${r.id}: a piece inside the room`)
    }
    // just beyond the side walls and the back wall it's solid
    for (const [x, d] of [[-ROOM.wall - 0.1, r.D / 2], [r.W + ROOM.wall + 0.1, r.D / 2], [r.W / 2, r.D + 0.1]]) {
      const p = roomToWorld(r, x, 0, d)
      if (!insideBox(r.building, p.x, p.z, -1e-6)) continue
      assert.ok(pieces.some((b) => insideBox(b, p.x, p.z, 1e-6)), `room ${r.id}: open behind the wall at ${x.toFixed(1)}, ${d.toFixed(1)}`)
    }
  }
})

// can the courier walk from the opening (the door, at a pharmacy) to the counter?
function reachable(room, L) {
  const S = 0.1, nx = Math.ceil((room.W + 2 * ROOM.wall) / S), nd = Math.ceil(room.D / S)
  const free = (i, j) => {
    const x = -ROOM.wall + (i + 0.5) * S, d = (j + 0.5) * S
    if (x < -ROOM.wall + R || x > room.W + ROOM.wall - R || d > room.D - R) return false
    if (d < R && (x < R || x > room.W - R)) return false // the jambs
    for (const b of L.solids) {
      const ex = Math.max(Math.abs(x - b.x) - b.sx / 2, 0), ed = Math.max(Math.abs(d - b.d) - b.sd / 2, 0)
      if (ex * ex + ed * ed < R * R) return false
    }
    return true
  }
  const seen = new Uint8Array(nx * nd), queue = []
  const door = L.glass ? L.glass.door : [0, room.W]
  for (let i = 0; i < nx; i++) {
    const x = -ROOM.wall + (i + 0.5) * S
    if (x > door[0] + R && x < door[1] - R && free(i, 0)) { seen[i] = 1; queue.push(i) }
  }
  const ti = Math.floor((L.point.x + ROOM.wall) / S), tj = Math.floor(L.point.d / S)
  while (queue.length) {
    const k = queue.shift(), i = k % nx, j = (k - i) / nx
    if (Math.abs(i - ti) <= 1 && Math.abs(j - tj) <= 1) return true
    for (const [a, b] of [[i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]]) {
      if (a < 0 || b < 0 || a >= nx || b >= nd || seen[b * nx + a] || !free(a, b)) continue
      seen[b * nx + a] = 1
      queue.push(b * nx + a)
    }
  }
  return false
}

test('every room can be walked into up to the counter, and nobody stands in the furniture', () => {
  for (const r of rooms) {
    const L = roomLayout(r)
    assert.deepEqual(L.counter, counterOf(r.kind, r.W, r.D))
    assert.ok(L.point.d < L.counter.d0 && L.point.x > 0 && L.point.x < L.counter.x1, `room ${r.id}`)
    assert.ok(reachable(r, L), `${r.kind} ${r.id} (${r.W.toFixed(1)} × ${r.D.toFixed(1)}): no way to the counter`)
    for (const p of L.people) {
      assert.ok(p.x > -ROOM.wall && p.x < r.W + ROOM.wall && p.d > 0 && p.d < r.D, `${r.kind} ${r.id}: someone outside the room`)
      for (const b of L.solids) {
        const inside = Math.abs(p.x - b.x) < b.sx / 2 - 0.05 && Math.abs(p.d - b.d) < b.sd / 2 - 0.05
        assert.ok(!inside, `${r.kind} ${r.id}: someone inside the furniture at ${p.x.toFixed(2)}, ${p.d.toFixed(2)}`)
      }
      assert.ok(Math.hypot(p.x - L.point.x, p.d - L.point.d) > 0.5 || p.staff, `${r.kind} ${r.id}: someone on the collection point`)
    }
    assert.ok(L.people.some((p) => p.staff), 'someone behind the counter')
  }
})

test('the same room on every load', () => {
  assert.deepEqual(roomLayout(rooms[5]), roomLayout(rooms[5]))
})
