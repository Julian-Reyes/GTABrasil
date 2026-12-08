import { test } from 'node:test'
import assert from 'node:assert/strict'
import { port, MUSEUM, PEDRA_DO_SAL, roofAt } from './port.js'
import { MAUA, heightAt, onQuayDeck, CITY, cityCols } from '../terrain.js'
import { groundAt } from '../collide.js'
import { blockSites } from '../buildings.js'

test('Praça Mauá is level with the quays and rideable', () => {
  for (const [x, z] of [[2940, -2480], [2960, -2513], [2985, -2550]]) assert.ok(Math.abs(groundAt(x, z) - MAUA.y) < 0.05, `${x},${z}`)
})

test('the museum stands on the pier deck, its roof longer than its body and pointed at both ends', () => {
  for (const x of [MUSEUM.x0, (MUSEUM.x0 + MUSEUM.x1) / 2, MUSEUM.x1]) assert.ok(onQuayDeck(x, MUSEUM.z) || heightAt(x, MUSEUM.z) > 0, `${x}`)
  assert.ok(MUSEUM.roof.x0 < MUSEUM.x0 - 20 && MUSEUM.roof.x1 > MUSEUM.x1 + 40)
  assert.ok(roofAt(0).half < 0.5 && roofAt(1).half < 0.5 && roofAt(0.5).half > MUSEUM.half)
})

test('the steps up Pedra do Sal climb in rideable treads, never under the rock', () => {
  const { steps } = port()
  assert.ok(steps.length > 20)
  for (let i = 1; i < steps.length; i++) assert.ok(steps[i].y - steps[i - 1].y < 0.3 && steps[i].y >= steps[i - 1].y)
  assert.ok(steps.at(-1).y - steps[0].y > 8)
  for (const s of steps) assert.ok(s.x > PEDRA_DO_SAL.rock.x0 && s.x < PEDRA_DO_SAL.rock.x1)
})

test('no city block on the port landmarks, and a samba crowd at night', () => {
  const sites = blockSites()
  for (const [x, z] of [[2960, -2513], [2900, -2510], [2730, -2556]]) {
    const i = Math.floor((z - CITY.z0) / CITY.cell) * cityCols + Math.floor((x - CITY.x0) / CITY.cell)
    assert.ok(!sites.kind[i], `${x},${z}`)
  }
  const night = port().crowd.filter((c) => Math.hypot(c.x - PEDRA_DO_SAL.largo.x, c.z - PEDRA_DO_SAL.largo.z) < 14 && c.night > 0.5)
  assert.ok(night.length > 40)
})
