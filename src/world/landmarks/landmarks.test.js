import { test } from 'node:test'
import assert from 'node:assert/strict'
import { landmarks, cabinPose, trackAt, CABIN, TRAIN, TERRACE } from './landmarks.js'
import { Ride, boardingAt } from './rides.js'
import { terrainAt } from '../terrainGrid.js'
import { CORCOVADO } from '../terrain.js'

const lm = landmarks()

test('the cable car: cabins hang clear of the hill between the stations, on both lanes', () => {
  const b = lm.bondinho
  assert.equal(b.stations.length, 3)
  assert.equal(b.spans.length, 2)
  for (const span of b.spans) {
    for (const lane of [-1, 1]) {
      for (let u = 0.08; u <= 0.92; u += 0.02) {
        const c = cabinPose(span, lane, u)
        const bottom = c.y - CABIN.h / 2
        assert.ok(bottom > terrainAt(c.x, c.z) + 2, `span ${span.len.toFixed(0)} lane ${lane} u ${u.toFixed(2)}: ${(bottom - terrainAt(c.x, c.z)).toFixed(1)} m`)
      }
    }
  }
  // it climbs: Praia Vermelha, Morro da Urca, the summit
  const [base, urca, summit] = b.stations
  assert.ok(base.y < 10 && urca.y > 150 && summit.y > urca.y + 80)
})

test('the rack railway climbs within its grade from Cosme Velho to just under the terrace', () => {
  const t = lm.trem
  const p = {}
  for (let s = 0; s < t.length; s += 4) {
    trackAt(t, s, p)
    assert.ok(Math.abs(p.grade) <= TRAIN.grade + 0.03, `grade ${p.grade.toFixed(2)} at ${s}`)
  }
  const [low, high] = t.platforms
  assert.ok(low.y < 40, 'starts down in the valley')
  assert.ok(high.y > TERRACE.top - 40 && high.y < TERRACE.top, 'ends under the terrace')
  assert.ok(Math.hypot(t.track.at(-1).x - CORCOVADO.x, t.track.at(-1).z - CORCOVADO.z) < 120)
})

test('each ride end can be boarded where it says, and steps off onto solid ground', () => {
  for (const ride of lm.rides) {
    for (const end of ride.ends) {
      const got = boardingAt(lm, end.board.x, end.board.y, end.board.z)
      assert.ok(got && got.ride === ride && got.end === end, `${ride.id} ${end.at}`)
      // the exit stands on the ground or a floor, not under it
      assert.ok(end.exit.y >= terrainAt(end.exit.x, end.exit.z) - 0.6, `${ride.id} ${end.at} exit`)
    }
  }
  assert.equal(boardingAt(lm, 0, 0, 0), null)
})

test('a ride plays from one end to the other: smooth, done at its end, the camera never inside the hill', () => {
  for (const ride of lm.rides) {
    for (const from of ['base', 'top']) {
      const r = new Ride(ride, from)
      const prev = { ...r.pose }
      let steps = 0, fastest = 0
      while (!r.done && steps < 60 * 200) {
        r.step(1 / 60)
        const v = Math.hypot(r.pose.x - prev.x, r.pose.y - prev.y, r.pose.z - prev.z) * 60
        fastest = Math.max(fastest, v)
        Object.assign(prev, r.pose)
        const c = r.camera()
        assert.ok(c.y > terrainAt(c.x, c.z) + 1, `${ride.id} from ${from}: camera under the ground at ${r.t.toFixed(1)} s`)
        steps++
      }
      assert.ok(r.done, `${ride.id} from ${from} finishes`)
      assert.ok(fastest < (ride.id === 'trem' ? 80 : 60), `${ride.id} from ${from}: ${fastest.toFixed(1)} m/s`)
      assert.ok(r.T > 20 && r.T < 90)
      // and ends at the far station
      const far = ride.ends.find((e) => e.at !== from)
      assert.ok(Math.hypot(r.pose.x - far.board.x, r.pose.z - far.board.z) < 40, `${ride.id} from ${from} arrives`)
      const s = new Ride(ride, from)
      s.skip()
      assert.ok(s.done)
    }
  }
})
