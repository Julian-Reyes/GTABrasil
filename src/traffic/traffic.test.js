import test from 'node:test'
import assert from 'node:assert/strict'
import { planCity } from '../world/buildings.js'
import { planStreets, CELL } from '../world/streets.js'
import { planCoast, coastPoint, N } from '../world/coast.js'
import { signalState, SIGNAL } from '../world/streetSigns.js'
import { cityCols, cityRows } from '../world/terrain.js'
import { buildTrafficNet, pointAt, ARM } from './trafficNet.js'
import { aterroAt } from '../world/terrain.js'
import { aterroSurface, CROSSINGS, CROSSING } from '../world/landmarks/flamengo.js'
import { Traffic } from './traffic.js'

const city = planCity()
const built = new Float32Array(cityCols * cityRows)
for (const { i, top } of city.blocks) built[i] = top
const cells = new Uint8Array(cityCols * cityRows)
for (const i of city.plazas) cells[i] = CELL.square
for (const i of city.forecourts) cells[i] = CELL.forecourt
const streets = planStreets(built, cells)
const coast = planCoast(streets)
const net = buildTrafficNet(streets, coast)
const P = {}

test('signals: the two groups take turns, never both green', () => {
  for (let t = 0; t < SIGNAL.period; t += 0.5) {
    const a = signalState(0, 0.3, t), b = signalState(1, 0.3, t)
    assert.ok(!(a === 'green' && b === 'green'), `both green at ${t}`)
    assert.ok(a === 'red' || b === 'red', `one is red at ${t}`)
  }
  assert.equal(signalState(0, 0, 1), 'green')
  assert.equal(signalState(0, 0, SIGNAL.green + 1), 'amber')
  assert.equal(signalState(0, 0, SIGNAL.green + SIGNAL.amber + 1), 'red')
  assert.equal(signalState(1, 0, 1), 'red')
})

test('the network has lanes on the streets and the avenue, and every lane goes somewhere', () => {
  assert.ok(net.lanes.length > 2000, `${net.lanes.length} lanes`)
  assert.ok(net.mouths.size > 10, `${net.mouths.size} cross streets reach the avenue`)
  const avenue = net.lanes.filter((e) => e.kind === 'avenue')
  assert.ok(avenue.length > 50, `${avenue.length} avenue lanes`)
  let dead = 0
  for (const e of net.lanes) {
    assert.ok(e.length > 3, `${e.key} has length`)
    if (!net.next(e).length) {
      dead++
      assert.notEqual(e.kind, 'avenue', `${e.key}: the avenue's traffic leaves it up a cross street, never off its end`)
    }
  }
  // traffic vanishes only at a rare one-way dead end at the edge of the city
  assert.ok(dead < net.lanes.length * 0.01, `${dead} dead-end lanes`)
})

test('nothing a vehicle can drive onto leads off the end of the avenue (the westbound lanes turn round)', () => {
  const seen = new Set(), stack = [...net.lanes]
  while (stack.length) {
    const e = stack.pop()
    if (seen.has(e)) continue
    seen.add(e)
    const next = net.next(e)
    if (e.key.startsWith('a')) assert.ok(next.length, `${e.key} is a dead end`)
    stack.push(...next)
  }
})

test('lanes run along their street, and one-way streets only carry traffic their way', () => {
  for (const e of net.lanes) {
    if (!e.key.startsWith('g:')) continue
    const [, c, r, k] = e.key.split(':').map(Number)
    const a = pointAt(e, 0, {}), b = pointAt(e, e.length, {})
    const dx = Math.sign(Math.round(b.x - a.x)), dz = Math.sign(Math.round(b.z - a.z))
    assert.deepEqual([dx, dz], ARM[k].map(Math.sign), e.key)
    if (k % 2) assert.equal(streets.ew[r].dir, ARM[k][0], `${e.key} runs with the one-way street`)
    void c
  }
})

test('southbound lanes run west of northbound ones (driving on the right)', () => {
  let checked = 0
  for (const e of net.lanes) {
    const [kind, c, r, k, i] = e.key.split(':')
    if (kind !== 'g' || k !== '2') continue
    const opposite = net.edge(`g:${c}:${+r + 1}:0:${i}`)
    if (!opposite) continue
    // facing +z the right is -x: southbound is the western side
    assert.ok(pointAt(e, 0, {}).x < pointAt(opposite, 0, {}).x, e.key)
    checked++
  }
  assert.ok(checked > 200)
})

test('signalled junctions put a stop on the lanes coming into them, in the group of their direction', () => {
  let stops = 0
  for (const e of net.lanes) {
    if (!e.key.startsWith('g:') || !e.stop || e.mouth != null) continue
    const k = +e.key.split(':')[3]
    assert.equal(e.stop.group, k % 2 === 0 ? 0 : 1)
    stops++
  }
  assert.ok(stops > 300, `${stops} lanes end at a traffic light`)
})

test('right turns leave from the right-hand lane, left turns from the left-hand one', () => {
  let turns = 0
  for (const e of net.lanes) {
    if (!e.key.startsWith('g:') || e.lanes < 2) continue
    // where the only way on is a turn, every lane takes it
    const straightOn = net.next(e).some((t) => { const a = pointAt(t, 0, {}), b = pointAt(t, t.length, {}); return a.hx * b.hx + a.hz * b.hz > 0.9 })
    if (!straightOn) continue
    for (const t of net.next(e)) {
      const a = pointAt(t, 0, {}), b = pointAt(t, t.length, {})
      const dot = a.hx * b.hx + a.hz * b.hz
      if (Math.abs(dot) > 0.5) continue
      // right of (hx, hz) is (-hz, hx): a right turn ends heading that way
      const right = -a.hz * b.hx + a.hx * b.hz > 0
      if (right) assert.equal(e.lane, 0, `${t.key} turns right from lane ${e.lane}`)
      else assert.equal(e.lane, e.lanes - 1, `${t.key} turns left from lane ${e.lane}`)
      turns++
    }
  }
  assert.ok(turns > 100)
})

test('the avenue joins the cross streets: down a cross street and right, into the westbound lanes', () => {
  const [c, mouth] = [...net.mouths][0]
  const down = net.edge(`g:${c}:${mouth.r}:2:0`)
  assert.ok(down, 'a lane down to the avenue')
  assert.ok(down.stop && down.stop.group === 1, 'with the cross street\'s light')
  const [merge] = net.next(down)
  assert.ok(merge, 'a turn onto the avenue')
  const onto = net.next(merge)[0]
  assert.equal(onto.kind, 'avenue')
  assert.equal(onto.avenue.dir, -1)
  const end = pointAt(onto, 0, {})
  // westbound: the heading runs toward -x, along the city side
  assert.ok(end.hx < -0.5)
})

test('traffic fills in round the player, drives, and stays on its lanes', () => {
  const player = { x: coastPoint(-600, N.end + 120).x, z: coastPoint(-600, N.end + 120).z }
  const traffic = new Traffic(net, { seed: 3 })
  traffic.step(1 / 60, player)
  assert.ok(traffic.vehicles.length > 60, `${traffic.vehicles.length} vehicles`)
  assert.ok(traffic.vehicles.some((v) => v.kind === 'bike') && traffic.vehicles.some((v) => v.kind === 'car'))
  const start = new Map(traffic.vehicles.map((v) => [v.id, [v.x, v.z]]))
  for (let i = 0; i < 60 * 20; i++) traffic.step(1 / 60, player)
  let moved = 0
  for (const v of traffic.vehicles) {
    const s = start.get(v.id)
    if (s && Math.hypot(v.x - s[0], v.z - s[1]) > 20) moved++
    assert.ok(Number.isFinite(v.x) && Number.isFinite(v.z) && Number.isFinite(v.speed))
    assert.ok(v.speed <= 14 * 1.6 + 0.01, `speed ${v.speed}`)
  }
  assert.ok(moved > traffic.vehicles.length * 0.4, `${moved} of ${traffic.vehicles.length} drove on`)
})

test('cars stop at a red light and go on green', () => {
  // a lane into a signalled junction, and a car on it as the light turns red
  const lane = net.lanes.find((e) => e.key.startsWith('g:') && e.stop && e.length > 18 && e.limit < 10)
  const traffic = new Traffic(net, { seed: 1, counts: { cars: 0, bikes: 0 } })
  const car = traffic.make(lane, 2, false)
  car.aggression = 1
  traffic.vehicles.push(car)
  // set the clock so the light is red for its group for a while
  const { group, offset } = lane.stop
  let t = 0
  while (signalState(group, offset, t) !== 'red' || signalState(group, offset, t - 0.1) === 'red') t += 0.05
  traffic.time = t
  const far = { x: lane.mid.x + 70, z: lane.mid.z + 70 } // near enough to keep the traffic, out of its way
  const stopAt = lane.length - car.hl - 0.4
  for (let i = 0; i < 60 * 12; i++) {
    traffic.step(1 / 60, far)
    if (car.route[0] !== lane) break
  }
  assert.equal(car.route[0], lane, 'still on its lane at the red')
  assert.ok(car.speed < 0.2, `stopped (${car.speed.toFixed(2)} m/s)`)
  assert.ok(Math.abs(car.s - stopAt) < 1.2, `at the line (${(stopAt - car.s).toFixed(2)} m short)`)
  for (let i = 0; i < 60 * 30 && car.route[0] === lane; i++) traffic.step(1 / 60, far)
  assert.notEqual(car.route[0], lane, 'went on when it turned green')
})

test('a car waits behind the player, and honks', () => {
  const lane = net.lanes.find((e) => e.key.startsWith('g:') && !e.stop && e.length > 18 && !e.avenue)
  const traffic = new Traffic(net, { seed: 1, counts: { cars: 0, bikes: 0 } })
  const car = traffic.make(lane, 2, false)
  traffic.vehicles.push(car)
  const p = pointAt(lane, 16, {})
  const player = { x: p.x, z: p.z }
  let honks = 0
  for (let i = 0; i < 60 * 8; i++) {
    traffic.step(1 / 60, player)
    honks += traffic.horns.length
  }
  assert.ok(Math.hypot(car.x - p.x, car.z - p.z) > car.hl + 0.5, 'never ran into the player')
  assert.ok(car.speed < 0.2, 'waiting')
  assert.ok(honks >= 1, 'honked')
})

test('a motorbike rides past a car stopped in its lane', () => {
  const lane = net.lanes.find((e) => e.key.startsWith('g:') && !e.stop && e.length > 18 && e.lanes === 2 && !e.avenue)
  const traffic = new Traffic(net, { seed: 2, counts: { cars: 0, bikes: 0 } })
  const car = traffic.make(lane, 14, false)
  car.speed = 0
  car.aggression = 0 // parked in the lane, going nowhere
  const bike = traffic.make(lane, 3, true)
  traffic.vehicles.push(car, bike)
  const far = { x: lane.mid.x + 70, z: lane.mid.z + 70 } // near enough to keep the traffic, out of its way
  let passed = false
  for (let i = 0; i < 60 * 10 && !passed; i++) {
    traffic.step(1 / 60, far)
    if (bike.route[0] !== lane || bike.s > car.s + 3) passed = true
  }
  assert.ok(passed, 'got past')
})

test('the Aterro: three lanes each way on the road, on the right, stopping at every crossing', () => {
  const at = net.lanes.filter((e) => e.kind === 'aterro')
  assert.ok(at.length >= 20, `${at.length} lanes`)
  const f = {}
  for (const e of at) {
    for (let s = 2; s <= e.length - 2; s += 10) {
      pointAt(e, s, P)
      assert.equal(aterroSurface(P.x, P.z), 'road', `${e.key} on the road at ${s.toFixed(0)}`)
      // going +t (from Botafogo) on the bay's side (s > 0), the other way on the city's
      aterroAt(P.x, P.z, 40, f)
      assert.ok(Math.sign(f.s) === e.aterro.d, `${e.key} keeps right`)
    }
  }
  for (const d of [1, -1]) {
    const wide = at.filter((e) => e.key.startsWith(`xw:${d}:`))
    assert.equal(new Set(wide.map((e) => e.lane)).size, 3)
    // every crossing stops every lane, just short of its zebra
    for (const c of CROSSINGS) {
      const stops = wide.filter((e) => e.stop && (pointAt(e, e.length, P), aterroAt(P.x, P.z, 40, f), Math.abs(f.t - (c - d * CROSSING.stop)) < 0.6))
      assert.equal(stops.length, 3, `crossing ${c}, way ${d}`)
    }
  }
})

test('the Aterro joins the grid at both ends, in and out', () => {
  for (const key of ['xn:1:0', 'xn:-1:1']) {
    const e = net.edge(key)
    assert.ok(e, key)
    // reached from a grid street
    assert.ok(net.lanes.some((g) => g.key.startsWith('g:') && net.next(g).some((t) => t.next[0] === e)), `${key} is reached from the streets`)
  }
  for (const key of ['xn:-1:0', 'xn:1:1']) {
    const e = net.edge(key)
    assert.ok(net.next(e).length > 0 && net.next(e).every((t) => t.next[0].key.startsWith('g:')), `${key} leaves into the streets`)
  }
  // all the way along: from the Botafogo end to the airport's
  let e = net.edge('xn:1:0'), n = 0
  while (e && !e.key.startsWith('g:') && n++ < 40) e = net.next(e)[0].kind === 'turn' ? net.next(e)[0].next[0] : net.next(e)[0]
  assert.ok(e && e.key.startsWith('g:'), 'drove the length of it into the streets')
})

test('traffic drives the Aterro, and doesn\'t wait for the player up on a footbridge', () => {
  const lane = net.lanes.find((e) => e.key.startsWith('xw:1:') && e.lane === 1 && !e.stop && e.length > 90)
  const traffic = new Traffic(net, { seed: 2, counts: { cars: 0, bikes: 0 } })
  const car = traffic.make(lane, 2, false)
  traffic.vehicles.push(car)
  const p = pointAt(lane, 60, {})
  const player = { x: p.x, z: p.z, y: 8 } // on a bridge over the lane
  for (let i = 0; i < 60 * 8; i++) traffic.step(1 / 60, player)
  assert.ok(car.s > 80 || car.route[0] !== lane, `drove on under the player (${car.s.toFixed(0)} m)`)
  assert.ok(car.speed > 10, `at speed (${car.speed.toFixed(1)} m/s)`)
})

test('a police car finds its way through the lanes to where it is going', () => {
  const traffic = new Traffic(net, { seed: 3, counts: { cars: 0, bikes: 0 } })
  const player = { x: 400, z: -300, heading: 0 }
  const v = traffic.addPolice(player, 150, 260, { siren: true, target: { x: 400, z: -300 } })
  assert.ok(v, 'a police car was put on a lane')
  traffic.routeTo(v, v.police.target)
  // drive it there along its route
  let nearest = Infinity
  for (let i = 0; i < 60 * 60; i++) {
    traffic.step(1 / 60, { x: 400, z: -300, y: 1000 }) // the player there, but up high, so nothing waits for them
    if (v.gone) break
    if (i % 150 === 0) traffic.routeTo(v, v.police.target)
    nearest = Math.min(nearest, Math.hypot(v.x - 400, v.z + 300))
  }
  assert.ok(nearest < 40, `got within ${nearest.toFixed(0)} m`)
})
