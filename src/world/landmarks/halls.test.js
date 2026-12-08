import { test } from 'node:test'
import assert from 'node:assert/strict'
import { colombo, COLOMBO, colomboMid } from './colombo.js'
import { gabinete, GABINETE, gabineteMid } from './gabinete.js'
import { addHall, addSolid, resetSolids, surfaceAt, slideRider, inRoom } from '../collide.js'

// The courier walks in off the street: through the doors, onto the floor, up to the counter or the tables.
function walk(from, to, plan) {
  resetSolids()
  addHall(plan.hall)
  for (const s of plan.solids) addSolid(s.x, s.z, s.sx, s.sz, s.ry, s.top, s.kind === 'wall' ? 'building' : 'prop')
  const p = { x: from[0], z: from[1] }
  const steps = 400, dx = (to[0] - from[0]) / steps, dz = (to[1] - from[1]) / steps
  const out = { x: 0, z: 0 }, s = { y: 0 }
  let y = surfaceAt(p.x, p.z, 50, s)
  for (let i = 0; i < steps; i++) {
    slideRider(p.x, y, p.z, dx, dz, out)
    p.x += out.x; p.z += out.z
    y = surfaceAt(p.x, p.z, y + 0.45, s)
  }
  return p
}

test('the Colombo: walk in off Gonçalves Dias, the floor is the salon\'s and it is a room', () => {
  const P = colombo(), zm = colomboMid()
  const end = walk([COLOMBO.x0 - 3, zm], [COLOMBO.x0 + 8, zm], P)
  assert.ok(Math.abs(end.x - (COLOMBO.x0 + 8)) < 0.3, `stopped at ${end.x}`)
  assert.ok(inRoom(end.x, end.z))
  // the walls hold elsewhere along the front
  const blocked = walk([COLOMBO.x0 - 3, zm - 6], [COLOMBO.x0 + 4, zm - 6], P)
  assert.ok(blocked.x < COLOMBO.x0, `walked through at ${blocked.x}`)
  resetSolids()
})

test('the Colombo has its counter, tables, mirrors\' room and staff', () => {
  const P = colombo()
  assert.ok(P.items.tables.length >= 15 && P.items.counters.length >= 1)
  assert.ok(P.people.filter((p) => p.staff).length >= 4)
  assert.ok(P.hall.ceiling - P.floor > 10)
  for (const p of P.people) assert.ok(p.x > COLOMBO.x0 && p.x < COLOMBO.x1 && p.z > COLOMBO.z0 && p.z < COLOMBO.z1)
})

test('the Real Gabinete: up the steps and in through the portal and the vestibule to the reading tables', () => {
  const P = gabinete(), xm = gabineteMid()
  const end = walk([xm, GABINETE.z0 - 3], [xm, P.inner.rz0 + 3], P)
  assert.ok(Math.abs(end.z - (P.inner.rz0 + 3)) < 0.3, `stopped at ${end.z}`)
  assert.ok(inRoom(end.x, end.z))
  for (let i = 1; i < P.steps.length; i++) assert.ok(P.steps[i].y - P.steps[i - 1].y < 0.25)
  resetSolids()
})
