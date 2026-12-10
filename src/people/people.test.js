import test from 'node:test'
import assert from 'node:assert/strict'
import { planStaticPeople, planTableware, outfit, blockRoute, parkRoute, makeRoute, routeAt, placeRnd, POSE, FLAG, TOP, SHOES } from './peoplePlan.js'
import { personGeometry } from './peopleMeshes.js'
import { Crowd, CROWD, PANIC } from './crowd.js'
import { CIVILIAN_HEALTH } from '../combat/weapons.js'
import { mulberry32 } from '../world/terrain.js'

const flat = () => 0

test('the instanced figure has valid joint tags and fits the crowd triangle budget', () => {
  const geo = personGeometry()
  const { position, normal, aPart, aSurface, aShape } = geo.attributes
  const triangles = (geo.index?.count ?? position.count) / 3
  assert.ok(Number.isInteger(triangles) && triangles > 0 && triangles <= Math.floor(994 * 2.5), `${triangles} triangles`)
  for (const attribute of [position, normal, aPart, aSurface, aShape]) {
    assert.equal(attribute.count, position.count)
    assert.ok(attribute.array.every(Number.isFinite))
  }
  const tags = new Set()
  for (const tag of aPart.array) {
    const part = Math.floor(tag + 0.5)
    assert.ok(part >= 0 && part <= 11, `joint tag ${tag}`)
    tags.add(part)
  }
  assert.equal(tags.size, 12)
  for (let i = 0; i < triangles * 3; i += 3) {
    const a = geo.index?.getX(i) ?? i, b = geo.index?.getX(i + 1) ?? i + 1, c = geo.index?.getX(i + 2) ?? i + 2
    assert.ok(a < position.count && b < position.count && c < position.count)
    assert.equal(aPart.getX(a), aPart.getX(b))
    assert.equal(aPart.getX(a), aPart.getX(c))
  }
})

test('the same chair always has the same person, or nobody', () => {
  const chairs = [{ x: 10, y: 1, z: 20, ry: 0.5 }, { x: 11.2, y: 1, z: 20, ry: -0.5 }]
  const a = planStaticPeople({ chairs }), b = planStaticPeople({ chairs })
  assert.deepEqual(a, b)
  assert.equal(a.length, 2)
  for (const p of a) {
    assert.equal(p.pose[0], POSE.sit)
    assert.ok(p.pose[3] === 0 || p.pose[3] === FLAG.glass) // a glass, poured from the 600 on the table
    assert.equal(p.y, 1)
    assert.equal(p.ry, chairs[a.indexOf(p)].ry)
  }
})

test('a bar table has its 600 in a sleeve while anyone sits at it, and a glass at each place taken', () => {
  const tables = [{ x: 0, y: 2, z: 0 }, { x: 30, y: 0, z: 0 }]
  const chairs = []
  for (let k = 0; k < 4; k++) { const a = (k / 4) * Math.PI * 2; chairs.push({ x: Math.sin(a) * 0.62, y: 2, z: Math.cos(a) * 0.62, ry: a + Math.PI }) }
  chairs.push({ x: 30.62, y: 0, z: 0, ry: -Math.PI / 2 })
  const statics = planStaticPeople({ chairs })
  const ware = planTableware(tables, statics)
  assert.deepEqual(ware, planTableware(tables, statics))
  for (const time of ['day', 'night']) {
    for (const t of tables) {
      const near = statics.filter((p) => Math.hypot(p.x - t.x, p.z - t.z) < 0.85 && p[time])
      const on = ware.filter((w) => Math.hypot(w.x - t.x, w.z - t.z) < 0.4 && w[time])
      assert.equal(on.filter((w) => w.kind === 'glass').length, near.length, 'a glass for each one sitting there')
      const bottles = on.filter((w) => w.kind === 'bottle')
      assert.equal(bottles.length > 0, near.length > 0, 'a bottle only while someone is there')
      for (const w of on) assert.ok(Math.abs(w.y - (t.y + 0.74)) < 1e-9, 'on the table top')
    }
  }
})

test('bars fill up at night, the beach empties', () => {
  const grid = (n) => Array.from({ length: n }, (_, i) => ({ x: (i % 40) * 3.1, y: 0, z: Math.floor(i / 40) * 2.7, ry: 0 }))
  const share = (list, key) => list.filter((p) => p[key]).length / list.length
  const bars = planStaticPeople({ chairs: grid(800) })
  assert.ok(share(bars, 'night') > share(bars, 'day'))
  assert.ok(share(bars, 'day') > 0.35 && share(bars, 'day') < 0.55)
  assert.ok(bars.filter((p) => p.pose[3] === FLAG.glass).length / bars.length > 0.7, 'most at a bar have a beer')
  const beach = planStaticPeople({ beachChairs: grid(400), towels: grid(400).map((t) => ({ ...t, x: t.x + 500 })) })
  assert.ok(share(beach, 'day') > 0.5)
  assert.ok(share(beach, 'night') < 0.05)
})

test('benches seat two side by side, towels one lying down, nets four players facing the net', () => {
  const [l, r] = planStaticPeople({ benches: [{ x: 0, y: 0, z: 0, ry: 0 }] })
  assert.ok(Math.abs(Math.abs(l.x - r.x) - 0.9) < 1e-6 && Math.abs(l.z - r.z) < 1e-6)
  const [lying] = planStaticPeople({ towels: [{ x: 5, y: 0, z: 5, ry: Math.PI / 2 }] })
  assert.ok([POSE.lieBack, POSE.lieFront].includes(lying.pose[0]))
  assert.ok(Math.abs(lying.z - 5) < 1e-6 && Math.abs(Math.abs(lying.x - 5) - 0.86) < 1e-6, 'along the towel')
  const net = { x: 0, y: 0, z: 0, ry: 0 }
  const players = planStaticPeople({ nets: [net] })
  assert.equal(players.length, 4)
  for (const p of players) {
    assert.equal(p.pose[0], POSE.play)
    // facing the net (across its axis, local x): heading points back toward x = 0
    assert.ok(Math.sin(p.ry) * -p.x > 0)
    assert.equal(p.day, players[0].day, 'a game is all four or none')
  }
})

test('outfits suit the place', () => {
  const rnd = mulberry32(5)
  for (let i = 0; i < 200; i++) {
    const beach = outfit(rnd, 'beach')
    assert.equal(beach.style[3], SHOES.bare)
    assert.notEqual(beach.style[1], TOP.shirt)
    const jog = outfit(rnd, 'jog')
    assert.equal(jog.style[3], SHOES.white)
    const city = outfit(rnd, 'city')
    assert.equal(city.style[1], TOP.shirt)
    for (const o of [beach, jog, city]) {
      assert.ok(o.sy > 0.9 && o.sy < 1.1 && o.sx > 0.85 && o.sx < 1.15)
      for (const c of [o.shirt, o.pants, o.skin, o.hair]) assert.ok(Number.isInteger(c) && c >= 0 && c <= 0xffffff)
    }
  }
})

test('a route wraps and walks at the right heading', () => {
  const r = makeRoute([{ x: 0, y: 0, z: 0 }, { x: 10, y: 0, z: 0 }, { x: 10, y: 0, z: 10 }, { x: 0, y: 0, z: 10 }])
  assert.equal(r.len, 40)
  const p = routeAt(r, 15)
  assert.ok(Math.abs(p.x - 10) < 1e-9 && Math.abs(p.z - 5) < 1e-9)
  assert.ok(Math.abs(p.heading - 0) < 1e-9, 'heading +z')
  const q = routeAt(r, -5)
  assert.ok(Math.abs(q.x) < 1e-9 && Math.abs(q.z - 5) < 1e-9, 'negative distance wraps')
})

test('the walk round a block keeps to the sidewalk and steps round what stands on it', () => {
  const rect = { x0: -10, x1: 10, z0: -12, z1: 12 }
  // a newsstand on the north sidewalk, against the wall
  const blocked = (x, z) => Math.abs(x) < 1.5 && z < -12 && z > -13.6
  const route = blockRoute(rect, 0.9, { blocked, ground: flat, width: 3 })
  for (const p of route.pts) {
    const out = Math.max(rect.x0 - p.x, p.x - rect.x1, rect.z0 - p.z, p.z - rect.z1)
    assert.ok(out > 0.3 && out < 3.2, `on the sidewalk: ${out}`)
  }
  const past = route.pts.filter((p) => Math.abs(p.x) < 0.5 && p.z < 0)
  assert.ok(past.length && past.every((p) => p.z <= -13.6 + 1e-9), 'out round the newsstand')
  assert.ok(Math.abs(route.len - 2 * (20 + 24) - 8 * 0.9) < 6)
})

test('a walk through a square stays inside it', () => {
  const rnd = mulberry32(3)
  for (const type of [0, 1, 2]) {
    const r = parkRoute({ x: 100, z: 50, type }, rnd, flat)
    assert.ok(r.len > 40)
    for (const p of r.pts) assert.ok(Math.hypot(p.x - 100, p.z - 50) < 12)
  }
})

// a stub city: blocks are anchors on a 50 m grid, each one walker going round a 20 m square
function stubWorld() {
  return {
    anchorsNear(x, z, r) {
      const out = []
      for (let i = Math.floor((x - r) / 50); i <= Math.floor((x + r) / 50); i++) {
        for (let j = Math.floor((z - r) / 50); j <= Math.floor((z + r) / 50); j++) {
          const ax = i * 50, az = j * 50
          if ((ax - x) ** 2 + (az - z) ** 2 < r * r) out.push({ key: `${i},${j}`, x: ax, z: az })
        }
      }
      return out
    },
    spawn(a, rnd) {
      const route = makeRoute([[-10, -10], [10, -10], [10, 10], [-10, 10]].map(([x, z]) => ({ x: a.x + x, y: 0, z: a.z + z })))
      return [{ mode: 'route', route, s: rnd() * route.len, dir: 1, kind: POSE.walk, cruise: 1.2, stride: 1.45, look: {}, dog: rnd() < 0.5, coat: 0, dogSize: 1 }]
    },
    ground: flat,
  }
}

test('the crowd lives round the rider and follows them', () => {
  const crowd = new Crowd(stubWorld(), { seed: 2 })
  const rider = { x: 0, z: 0, vx: 0, vz: 0 }
  crowd.update(0.016, rider)
  assert.ok(crowd.walkers.length > 20 && crowd.walkers.length <= CROWD.max)
  for (const w of crowd.walkers) assert.ok(Math.hypot(w.x, w.z) < CROWD.spawn + 20)
  // ride 2 km east
  for (let k = 0; k < 400; k++) {
    rider.x += 5
    crowd.update(0.35, rider)
  }
  assert.ok(crowd.walkers.length > 20)
  for (const w of crowd.walkers) assert.ok(Math.hypot(w.x - rider.x, w.z) < CROWD.despawn + 1)
})

test('walkers walk at their pace, and dogs keep at heel', () => {
  const crowd = new Crowd(stubWorld(), { seed: 4 })
  const rider = { x: 0, z: 0, vx: 0, vz: 0 }
  crowd.update(0.016, rider)
  const w = crowd.walkers.find((v) => v.dog)
  const s0 = w.s
  for (let k = 0; k < 60; k++) crowd.update(1 / 60, rider)
  assert.ok(Math.abs(w.s - s0 - 1.2) < 0.05, 'a second at 1.2 m/s')
  assert.ok(w.moving)
  assert.ok(Math.hypot(w.dog.x - w.x, w.dog.z - w.z) < 1.5)
})

test('someone in the rider’s path stops and steps aside', () => {
  const crowd = new Crowd(stubWorld(), { seed: 6 })
  const rider = { x: 0, z: 0, vx: 0, vz: 0 }
  crowd.update(0.016, rider)
  const w = crowd.walkers[0]
  // the rider 6 m away, riding straight at them at 8 m/s
  const ax = w.x - 6, az = w.z
  for (let k = 0; k < 30; k++) crowd.update(1 / 60, { x: ax, z: az, vx: 8, vz: 0 })
  assert.ok(w.speed < 0.8, 'slowing to a stop')
  assert.ok(Math.hypot(w.offX, w.offZ) > 0.5, 'stepping out of the way')
  // and once the rider has gone, back to their line
  for (let k = 0; k < 600; k++) crowd.update(1 / 60, { x: ax, z: az + 100, vx: 0, vz: 0 })
  assert.ok(Math.hypot(w.offX, w.offZ) < 0.05)
  assert.ok(Math.abs(w.speed - w.cruise) < 1e-6)
})

test('gunfire: the people near it run away from it, the ones further off carry on', () => {
  const crowd = new Crowd(stubWorld(), { seed: 8 })
  const rider = { x: 0, z: 0, vx: 0, vz: 0 }
  crowd.update(0.016, rider)
  const near = crowd.walkers.filter((w) => Math.hypot(w.x, w.z) < 40)
  const far = crowd.walkers.filter((w) => Math.hypot(w.x, w.z) > 60)
  assert.ok(near.length > 0 && far.length > 0)
  const d0 = near.map((w) => Math.hypot(w.x, w.z))
  crowd.alarm(0, 0, 50)
  for (let k = 0; k < 180; k++) crowd.update(1 / 60, rider)
  near.forEach((w, i) => {
    assert.equal(w.mode, 'free')
    assert.ok(Math.hypot(w.x, w.z) > d0[i] + 6, 'three seconds running away')
    assert.ok(w.speed >= PANIC.speed[0] - 0.01)
  })
  for (const w of far) assert.notEqual(w.mode, 'free')
})

test('shot: hurt, they flinch and run; shot enough, they fall and stay down', () => {
  const crowd = new Crowd(stubWorld(), { seed: 9 })
  const rider = { x: 0, z: 0, vx: 0, vz: 0 }
  crowd.update(0.016, rider)
  const w = crowd.walkers[0]
  assert.equal(crowd.hurt(w, CIVILIAN_HEALTH / 3, { dx: 1, dz: 0 }), false)
  assert.ok(w.stagger > 0 && w.fleeing > 0)
  assert.equal(crowd.hurt(w, CIVILIAN_HEALTH, { dx: 1, dz: 0 }), true)
  const x = w.x, z = w.z
  for (let k = 0; k < 120; k++) crowd.update(1 / 60, rider)
  assert.ok(w.dead > 1.9)
  assert.equal(w.x, x)
  assert.equal(w.z, z)
  assert.ok(w.deadKind === POSE.lieBack || w.deadKind === POSE.lieFront)
  assert.equal(crowd.hurt(w, 100), false, 'already dead')
  crowd.alarm(w.x, w.z, 10)
  assert.equal(w.fleeing, 0, 'the dead stay down')
})

test('placeRnd is a stable hash of the place', () => {
  assert.equal(placeRnd(1.23, 4.56, 1)(), placeRnd(1.23, 4.56, 1)())
  assert.notEqual(placeRnd(1.23, 4.56, 1)(), placeRnd(1.23, 4.56, 2)())
})
