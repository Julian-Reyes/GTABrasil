import test from 'node:test'
import assert from 'node:assert/strict'
import { planCity } from './buildings.js'
import { planStreets, CELL } from './streets.js'
import { planStreetSigns, streetNames, movementSign, SIGN, plaqueIndex } from './streetSigns.js'
import { CITY, cityCols, cityRows } from './terrain.js'

const plan = planCity()
const built = new Float32Array(cityCols * cityRows)
for (const { i, top } of plan.blocks) built[i] = top
const cells = new Uint8Array(cityCols * cityRows)
for (const i of plan.plazas) cells[i] = CELL.square
for (const i of plan.forecourts) cells[i] = CELL.forecourt
const streets = planStreets(built, cells)
const signs = planStreetSigns(streets)
const junctionOf = (x, z) => [Math.round((x - CITY.x0) / CITY.cell), Math.round((z - CITY.z0) / CITY.cell)]

test('every street has its own name, and every plaque one of them', () => {
  const names = streetNames(streets)
  const all = [...names.ns, ...names.ew]
  assert.equal(new Set(all).size, all.length, 'no two streets share a name')
  assert.ok(all.length <= 255, 'they fit on the plaque atlas')
  for (const p of signs.plaques) assert.ok(p.aTile >= 0 && p.aTile < all.length)
  assert.ok(names.ns.every((n, c) => n.startsWith(streets.ns[c].major ? 'Av.' : 'R.')))
})

test('traffic lights stand at the junctions of main streets and avenues, two heads per approach, both groups', () => {
  assert.ok(signs.lightPoles.length > 300, `${signs.lightPoles.length} signal poles`)
  assert.equal(signs.heads.length, signs.lightPoles.length * 2)
  assert.equal(signs.arms.length, signs.lightPoles.length)
  for (const p of signs.lightPoles) {
    const [c, r] = junctionOf(p.x, p.z)
    assert.ok(streets.ns[c].major || streets.ew[r].major, 'a signal off the main streets')
  }
  const groups = new Set(signs.heads.map((h) => h.aSignal[0]))
  assert.deepEqual([...groups].sort(), [0, 1])
})

test('the round signs show exactly the moves the one-way streets allow', () => {
  assert.equal(movementSign(true, true, true), null)
  assert.equal(movementSign(true, true, false), SIGN.straightLeft)
  assert.equal(movementSign(false, true, true), SIGN.leftRight)
  assert.equal(movementSign(false, false, false), null)
  // driving north toward an east-west street that runs west: straight on or left, never right
  let checked = 0
  for (const s of signs.signs) {
    if (s.aTile === SIGN.noEntry) continue
    const heading = [-Math.sin(s.ry), -Math.cos(s.ry)] // signs face the oncoming driver
    if (Math.abs(heading[1] + 1) > 1e-6) continue // northbound only
    const [, r] = junctionOf(s.x, s.z - 6)
    const west = streets.ew[r].dir < 0
    if (s.aTile === SIGN.straightLeft) assert.ok(west, 'left allowed only onto a westbound street')
    if (s.aTile === SIGN.straightRight) assert.ok(!west, 'right allowed only onto an eastbound street')
    checked++
  }
  assert.ok(checked > 100, `${checked} northbound signs checked`)
})

test('one-way plates point the way the street runs; no entry signs face the junction from the wrong end', () => {
  const plates = signs.plates.filter((p) => p.aTile === SIGN.oneWay)
  assert.ok(plates.length > 1000)
  for (const p of plates) {
    // the arrow points along the plate's +x, turned by ry
    const ax = Math.cos(p.ry)
    const [, r] = junctionOf(p.x, p.z)
    assert.ok(Math.abs(ax) > 0.99, 'east-west streets are the one-way ones')
    assert.equal(Math.sign(ax), streets.ew[r].dir, 'the arrow points the way the traffic goes')
  }
  const noEntry = signs.signs.filter((s) => s.aTile === SIGN.noEntry)
  assert.ok(noEntry.length > 500, `${noEntry.length} no entry signs`)
  for (const s of noEntry) {
    // it faces back toward the junction it stands beside, against the street's flow
    const fx = Math.sin(s.ry)
    const [, r] = junctionOf(s.x, s.z)
    assert.equal(Math.sign(fx), streets.ew[r].dir, 'traffic heading out the wrong way meets its face')
  }
})

test('every junction corner names both its streets', () => {
  assert.equal(signs.plaques.length, signs.plates.length)
  assert.equal(signs.plaques.length, (signs.signPoles.length + signs.lightPoles.length - signs.signs.filter((s) => s.aTile === SIGN.noEntry).length) * 2)
  const p = signs.plaques[0]
  const [c, r] = junctionOf(p.x, p.z)
  assert.ok([plaqueIndex('ns', c, streets), plaqueIndex('ew', r, streets)].includes(p.aTile))
})
