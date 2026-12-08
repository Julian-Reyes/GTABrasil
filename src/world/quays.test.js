import { test } from 'node:test'
import assert from 'node:assert/strict'
import { planQuays, DECK_Y } from './quays.js'
import { QUAY, bayDist, onQuayDeck } from './terrain.js'
import { terrainAt } from './terrainGrid.js'

const quays = planQuays()

test('the quays run unbroken from the Glória marina round the airport, Praça XV and Mauá, along the port', () => {
  assert.equal(quays.length, 1)
  assert.ok(quays[0].line.length > 20)
  // the wall stands QUAY.wall out from the shore all along (round the outside of the bends too)
  for (const [x, z] of quays[0].wall) {
    if (z < -3480) continue
    assert.ok(Math.abs(bayDist(x, z) - QUAY.wall) < 2.5, `wall at ${x.toFixed(0)}, ${z.toFixed(0)}: ${bayDist(x, z).toFixed(1)}`)
  }
})

test('the terrain under the deck never shows through it, nor above the water past the wall', () => {
  const [q] = quays
  for (let k = 0; k < q.line.length - 1; k++) {
    const [ax, az] = q.line[k], [bx, bz] = q.line[k + 1]
    const L = Math.hypot(bx - ax, bz - az), dx = (bx - ax) / L, dz = (bz - az) / L
    for (let s = 2; s < L - 2; s += 3) {
      for (let o = -30; o <= 40; o += 1.5) {
        const x = ax + dx * s + dz * o, z = az + dz * s - dx * o
        if (z < -3480 || x > 3480) continue
        const d = bayDist(x, z), h = terrainAt(x, z)
        // (at its back edge a hill may rise through it: São Bento's, by the water; the ground there is the higher)
        if (onQuayDeck(x, z) && d < QUAY.back - 8) assert.ok(h < DECK_Y, `terrain over the deck at ${x.toFixed(1)}, ${z.toFixed(1)}`)
        else if (d < QUAY.wall - 0.5 && d > -40) assert.ok(h < 0.2, `land past the wall at ${x.toFixed(1)}, ${z.toFixed(1)} (${h.toFixed(2)})`)
      }
    }
  }
})
