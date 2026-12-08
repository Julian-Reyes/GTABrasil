// Draws the historic core (historic.js): Praça XV's granite, the Paço Imperial, the Chafariz do Mestre Valentim,
// General Osório, the ferry station and a ferry at its berth, the Carmo churches, the Arco do Teles and the lane
// behind it, and Candelária on its island. Merged geometry by material, windows lit at night (build.js).
import * as THREE from 'three'
import { PRACA_XV, CANDELARIA } from '../terrain.js'
import { terrainAt } from '../terrainGrid.js'
import { skyEnvironment } from '../skyEnvironment.js'
import { makeInstanced } from '../instancing.js'
import { propMaterial, tableGeo, chairGeo } from '../propParts.js'
import { benchGeo, parkLampGeo } from '../parkMeshes.js'
import { deckMaterial } from '../quayMeshes.js'
import { builder, nightMaterial, sobrado, paving, hipRoof, WHITE, GLASS, WARM, STONE, TILE, IRON } from './build.js'
import { PACO, CHAFARIZ, OSORIO, BARCAS, FERRY, CARMO, TELES, CHURCH } from './historic.js'

const GRANITE = '#8f8a82', LIOZ = '#ece6d8', BRONZE = '#4a4a38', ZINC = '#7d8790'

/** Windows down a wall: along x (face at z, facing sign) or along z (face at x). */
function windowRow(glass, matte, { along, at, facing, from, to, step, y0, h, w = 1.2, lit = 0.4, frame = STONE, arched = false }) {
  for (let a = from; a <= to + 1e-6; a += step) {
    const on = Math.abs(Math.sin(a * 12.9898 + y0 * 78.233)) % 1 < lit
    const [x, z] = along === 'x' ? [a, at + facing * 0.06] : [at + facing * 0.06, a]
    const sx = along === 'x' ? w : 0.12, sz = along === 'x' ? 0.12 : w
    glass.box(x, z, sx, sz, y0, y0 + h, 0, GLASS, on ? WARM : null)
    const [fx, fz] = along === 'x' ? [a, at + facing * 0.1] : [at + facing * 0.1, a]
    matte.box(fx, fz, along === 'x' ? w + 0.5 : 0.14, along === 'x' ? 0.14 : w + 0.5, y0 - 0.2, y0, 0, frame)
    matte.box(fx, fz, along === 'x' ? w + 0.5 : 0.14, along === 'x' ? 0.14 : w + 0.5, y0 + h, y0 + h + (arched ? 0.55 : 0.3), 0, frame)
    for (const s of [-1, 1]) {
      const [jx, jz] = along === 'x' ? [a + s * (w / 2 + 0.12), at + facing * 0.1] : [at + facing * 0.1, a + s * (w / 2 + 0.12)]
      matte.box(jx, jz, along === 'x' ? 0.24 : 0.14, along === 'x' ? 0.14 : 0.24, y0, y0 + h, 0, frame)
    }
  }
}

/** A tower top: a bell stage with openings, a cornice, and a cupola (onion or spire) with a finial. */
function towerTop(matte, glass, x, z, half, y, { stage = 6, kind = 'cupola', body = LIOZ, roof = '#5d6a70' }) {
  matte.box(x, z, half * 2, half * 2, y, y + stage, 0, body)
  for (const [dx, dz, sx, sz] of [[0, half + 0.05, 1.3, 0.12], [0, -half - 0.05, 1.3, 0.12], [half + 0.05, 0, 0.12, 1.3], [-half - 0.05, 0, 0.12, 1.3]]) glass.box(x + dx, z + dz, sx, sz, y + 1.2, y + stage - 1.2, 0, '#1d1d1d')
  matte.box(x, z, half * 2 + 0.6, half * 2 + 0.6, y + stage, y + stage + 0.5, 0, STONE)
  const top = y + stage + 0.5
  if (kind === 'spire') matte.add(new THREE.ConeGeometry(half * 1.05, half * 3.4, 8).translate(x, top + half * 1.7, z), roof)
  else {
    matte.add(new THREE.CylinderGeometry(half * 0.8, half * 0.9, 1.2, 8).translate(x, top + 0.6, z), body)
    matte.add(new THREE.SphereGeometry(half * 0.95, 10, 7, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 1.35, 1).translate(x, top + 1.2, z), roof)
    matte.add(new THREE.CylinderGeometry(0.35, 0.45, 1.4, 8).translate(x, top + 1.2 + half * 1.28 + 0.7, z), body)
  }
  const tip = kind === 'spire' ? top + half * 3.4 : top + 1.2 + half * 1.28 + 1.4
  matte.add(new THREE.CylinderGeometry(0.06, 0.06, 1.6, 4).translate(x, tip + 0.8, z), IRON)
  matte.box(x, z, 0.9, 0.06, tip + 1.15, tip + 1.25, 0, IRON)
}

function ferry(matte, glass) {
  const F = FERRY, c = Math.cos(F.ry), s = Math.sin(F.ry)
  const at = (dx, dz) => [F.x + c * dx + s * dz, F.z - s * dx + c * dz]
  const put = (b, g, dx, dy, dz, color, light) => { const [x, z] = at(dx, dz); b.add(g.clone().rotateY(F.ry).translate(x, dy, z), color, light) }
  // two hulls, a deck across them, two decks of cabin, the wheelhouse
  for (const side of [-1, 1]) {
    put(matte, new THREE.BoxGeometry(F.L, 2.2, 2.6), 0, 0.6, side * (F.W / 2 - 1.3), WHITE)
    put(matte, new THREE.BoxGeometry(F.L + 0.2, 0.35, 0.1), 0, 0.1, side * (F.W / 2 + 0.02), '#1f4f8f')
  }
  put(matte, new THREE.BoxGeometry(F.L + 2, 0.6, F.W), 0, 2.0, 0, WHITE)
  put(matte, new THREE.BoxGeometry(F.L - 6, 2.6, F.W - 1), -1, 3.6, 0, '#f2f2ef')
  put(glass, new THREE.BoxGeometry(F.L - 7, 1.2, F.W - 0.8), -1, 3.9, 0, '#26394a', WARM)
  put(matte, new THREE.BoxGeometry(F.L - 16, 2.4, F.W - 2), -3, 6.1, 0, '#f2f2ef')
  put(glass, new THREE.BoxGeometry(F.L - 17, 1.1, F.W - 1.8), -3, 6.4, 0, '#26394a', WARM)
  put(matte, new THREE.BoxGeometry(F.L - 15, 0.3, F.W - 1.6), -3, 7.45, 0, '#1f4f8f')
  put(matte, new THREE.BoxGeometry(5, 2, 4.5), 6, 8.6, 0, '#f2f2ef')
  put(glass, new THREE.BoxGeometry(5.2, 0.9, 4.7), 6, 8.9, 0, '#1b2733', '#cfe4ff')
  put(matte, new THREE.BoxGeometry(0.2, 3, 0.2), 4, 11, 0, '#9aa3a8')
}

export function historicMeshes(P) {
  const matte = builder(), glass = builder(), plaza = builder(), water = builder()
  const Y = P.Y

  // ---- paving: Praça XV (granite slabs, the deck's), Candelária's island, the lane's cobbles ----
  paving(plaza, PRACA_XV.x0, PRACA_XV.x1, PRACA_XV.z0, PRACA_XV.z1, Y + 0.012, '#d0c8ba')
  paving(plaza, CANDELARIA.x0, CANDELARIA.x1, CANDELARIA.z0, CANDELARIA.z1, P.cY + 0.012, '#d6cfc2')
  {
    const [l0, l1] = TELES.lane, t = [], z0 = TELES.back, z1 = TELES.front - TELES.row, n = 8
    for (let i = 0; i < n; i++) {
      const za = z0 + ((z1 - z0) * i) / n, zb = z0 + ((z1 - z0) * (i + 1)) / n
      const a = [l0, terrainAt(l0, za) + 0.06, za], b = [l1, terrainAt(l1, za) + 0.06, za], c = [l1, terrainAt(l1, zb) + 0.06, zb], d = [l0, terrainAt(l0, zb) + 0.06, zb]
      t.push(...a, ...d, ...c, ...a, ...c, ...b)
    }
    // and on under the arch to the square
    const zA = TELES.front - TELES.row, zB = TELES.front + 0.5
    t.push(l0, Y + 0.02, zA, l0, Y + 0.02, zB, l1, Y + 0.02, zB, l0, Y + 0.02, zA, l1, Y + 0.02, zB, l1, Y + 0.02, zA)
    matte.tris(t, '#8e8679')
  }
  // a dark granite ring round Osório, a pale path to the water
  plaza.add(new THREE.RingGeometry(4, 10.5, 28).rotateX(-Math.PI / 2).translate(OSORIO.x, Y + 0.02, OSORIO.z), '#a59d90')

  // ---- the Paço Imperial: two storeys of white walls framed in granite round a court, tile hip roofs ----
  {
    const { x0, x1, z0, z1, H, court } = PACO, y0 = Y
    const wings = [[x0, x1, z0, z0 + court], [x0, x1, z1 - court, z1], [x0, x0 + court, z0 + court, z1 - court], [x1 - court, x1, z0 + court, z1 - court]]
    for (const [a0, a1, b0, b1] of wings) {
      matte.box((a0 + a1) / 2, (b0 + b1) / 2, a1 - a0, b1 - b0, y0 - 1, y0 + H, 0, '#f3efe6')
      hipRoof(matte, a0, a1, b0, b1, y0 + H, 3.2, TILE, 0.6)
    }
    // the court's floor
    paving(plaza, x0 + court, x1 - court, z0 + court, z1 - court, y0 + 0.02, '#cfc6b6')
    // granite: the plinth, a band between storeys, the cornice, pilasters at the corners and down the long fronts
    for (const [hy0, hy1, grow] of [[y0 - 1, y0 + 0.8, 0.14], [y0 + 5.2, y0 + 5.6, 0.2], [y0 + H - 0.6, y0 + H, 0.5]]) {
      matte.box((x0 + x1) / 2, (z0 + z1) / 2, x1 - x0 + grow, z1 - z0 + grow, hy0, hy1, 0, GRANITE)
    }
    for (let z = z0; z <= z1 + 1e-6; z += (z1 - z0) / 8) for (const [x, f] of [[x1, 1], [x0, -1]]) matte.box(x + f * 0.12, z, 0.3, 0.7, y0, y0 + H, 0, GRANITE)
    for (const z of [z0, z1]) for (let x = x0; x <= x1 + 1e-6; x += (x1 - x0) / 3) matte.box(x, z + (z === z0 ? -0.12 : 0.12), 0.7, 0.3, y0, y0 + H, 0, GRANITE)
    // windows: tall doors below, windows with iron balconies above, along the square's front and both ends
    windowRow(glass, matte, { along: 'z', at: x1, facing: 1, from: z0 + 3.5, to: z1 - 3.5, step: 3.6, y0: y0 + 0.9, h: 3.2, w: 1.4, frame: GRANITE })
    windowRow(glass, matte, { along: 'z', at: x1, facing: 1, from: z0 + 3.5, to: z1 - 3.5, step: 3.6, y0: y0 + 6.4, h: 3.0, w: 1.3, frame: GRANITE, lit: 0.5 })
    for (let z = z0 + 3.5; z <= z1 - 3.4; z += 3.6) { matte.box(x1 + 0.45, z, 0.7, 1.9, y0 + 6.25, y0 + 6.4, 0, GRANITE); matte.box(x1 + 0.8, z, 0.05, 1.8, y0 + 6.4, y0 + 7.4, 0, IRON) }
    for (const [z, f] of [[z0, -1], [z1, 1]]) {
      windowRow(glass, matte, { along: 'x', at: z, facing: f, from: x0 + 3, to: x1 - 3, step: 3.5, y0: y0 + 0.9, h: 3.0, w: 1.3, frame: GRANITE })
      windowRow(glass, matte, { along: 'x', at: z, facing: f, from: x0 + 3, to: x1 - 3, step: 3.5, y0: y0 + 6.4, h: 2.9, w: 1.25, frame: GRANITE })
    }
    windowRow(glass, matte, { along: 'z', at: x0, facing: -1, from: z0 + 3.5, to: z1 - 3.5, step: 3.6, y0: y0 + 6.4, h: 3.0, w: 1.3, frame: GRANITE })
    // the portal on the square: a granite frame and a raised attic over it
    const zc = (z0 + z1) / 2
    matte.box(x1 + 0.3, zc, 0.6, 5.2, y0, y0 + 5.8, 0, GRANITE)
    glass.box(x1 + 0.62, zc, 0.12, 3, y0, y0 + 4.6, 0, '#3b2a1c')
    matte.box(x1 - 4, zc, 8, 12, y0 + H, y0 + H + 2.6, 0, '#f3efe6')
    matte.box(x1 - 4, zc, 8.5, 12.5, y0 + H + 2.2, y0 + H + 2.6, 0, GRANITE)
    hipRoof(matte, x1 - 8, x1, zc - 6, zc + 6, y0 + H + 2.6, 2.4, TILE, 0.4)
  }

  // ---- the Chafariz do Mestre Valentim: a granite fountain house with a stepped spire ----
  {
    const { x, z, half, H, spire } = CHAFARIZ, y0 = Y
    matte.box(x, z, half * 2 + 1.4, half * 2 + 1.4, y0, y0 + 0.5, 0, GRANITE)
    matte.box(x, z, half * 2, half * 2, y0 + 0.5, y0 + H, 0, '#a8a197')
    for (const [dx, dz, sx, sz] of [[0, half + 0.05, 1.7, 0.12], [0, -half - 0.05, 1.7, 0.12], [half + 0.05, 0, 0.12, 1.7], [-half - 0.05, 0, 0.12, 1.7]]) glass.box(x + dx, z + dz, sx, sz, y0 + 0.9, y0 + 4.2, 0, '#2b2b28')
    for (const [dx, dz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) matte.box(x + dx * (half - 0.3), z + dz * (half - 0.3), 0.9, 0.9, y0 + 0.5, y0 + H, 0, GRANITE)
    matte.box(x, z, half * 2 + 0.7, half * 2 + 0.7, y0 + H - 0.5, y0 + H, 0, GRANITE)
    matte.box(x, z, half * 1.3, half * 1.3, y0 + H, y0 + H + 1.4, 0, '#a8a197')
    matte.add(new THREE.ConeGeometry(half * 0.75, spire, 4).rotateY(Math.PI / 4).translate(x, y0 + H + 1.4 + spire / 2, z), GRANITE)
    matte.add(new THREE.SphereGeometry(0.45, 8, 6).translate(x, y0 + H + 1.4 + spire + 0.3, z), '#a8a197')
    water.add(new THREE.BoxGeometry(2.4, 0.5, 1.2).translate(x + half + 0.9, y0 + 0.25, z), '#3a7f9a')
  }

  // ---- General Osório on his horse ----
  {
    const { x, z, plinth } = OSORIO, y0 = Y
    matte.box(x, z, 5.4, 3.4, y0, y0 + 0.6, 0, GRANITE)
    matte.box(x, z, 4.4, 2.6, y0 + 0.6, y0 + plinth, 0, '#6f6a62')
    matte.box(x, z, 4.8, 3, y0 + plinth - 0.4, y0 + plinth, 0, GRANITE)
    const b = y0 + plinth
    matte.box(x, z, 2.6, 0.9, b + 1.2, b + 2.1, 0, BRONZE) // body
    for (const [dx, dz] of [[1, 0.3], [1, -0.3], [-1, 0.3], [-1, -0.3]]) matte.box(x + dx, z + dz, 0.22, 0.22, b, b + 1.3, 0, BRONZE)
    matte.add(new THREE.BoxGeometry(0.5, 1.4, 0.45).rotateZ(-0.6).translate(x + 1.45, b + 2.5, z), BRONZE) // neck
    matte.add(new THREE.BoxGeometry(0.9, 0.38, 0.36).rotateZ(-0.35).translate(x + 1.95, b + 3.05, z), BRONZE) // head
    matte.add(new THREE.BoxGeometry(0.8, 0.18, 0.18).rotateZ(0.9).translate(x - 1.5, b + 1.6, z), BRONZE) // tail
    matte.box(x + 0.1, z, 0.55, 0.6, b + 2.1, b + 3.1, 0, BRONZE) // rider
    matte.add(new THREE.SphereGeometry(0.22, 8, 6).translate(x + 0.15, b + 3.35, z), BRONZE)
    matte.add(new THREE.CylinderGeometry(0.06, 0.06, 1.4, 4).rotateZ(-1.1).translate(x + 0.75, b + 3.0, z - 0.35), BRONZE) // sword raised
  }

  // ---- the ferry station: cream walls, arched windows, a clock over the doors, a zinc roof ----
  {
    const { x0, x1, z0, z1, H } = BARCAS, y0 = P.bY, xc = (x0 + x1) / 2
    matte.box(xc, (z0 + z1) / 2, x1 - x0, z1 - z0, y0 - 0.5, y0 + H - 3, 0, '#efe2c4')
    matte.box(xc, (z0 + z1) / 2, x1 - x0 + 0.5, z1 - z0 + 0.5, y0 + H - 3.5, y0 + H - 3, 0, WHITE)
    hipRoof(matte, x0, x1, z0, z1, y0 + H - 3, 3.4, ZINC, 0.6)
    matte.box(xc, z0 + 3, 9, 6, y0 + H - 3, y0 + H + 1.5, 0, '#efe2c4') // the front's raised middle
    matte.box(xc, z0 + 3, 9.6, 6.6, y0 + H + 1.1, y0 + H + 1.5, 0, WHITE)
    matte.add(new THREE.CylinderGeometry(1.1, 1.1, 0.2, 20).rotateX(Math.PI / 2).translate(xc, y0 + H - 0.5, z0 - 0.02), WHITE, '#fff6dc') // the clock
    matte.add(new THREE.BoxGeometry(0.08, 0.8, 0.05).translate(xc, y0 + H - 0.2, z0 - 0.14), IRON)
    matte.add(new THREE.BoxGeometry(0.6, 0.08, 0.05).translate(xc + 0.25, y0 + H - 0.5, z0 - 0.14), IRON)
    for (let x = x0 + 2.5; x <= x1 - 2.4; x += 3.2) {
      const door = Math.abs(x - xc) < 4
      glass.box(x, z0 - 0.06, door ? 2.4 : 1.6, 0.12, y0 + (door ? 0 : 1.2), y0 + (door ? 4.2 : 5.6), 0, GLASS, WARM)
      matte.add(new THREE.CylinderGeometry(door ? 1.2 : 0.8, door ? 1.2 : 0.8, 0.14, 12, 1, false, 0, Math.PI).rotateX(Math.PI / 2).rotateZ(Math.PI / 2).rotateY(Math.PI / 2).translate(x, y0 + (door ? 4.2 : 5.6), z0 - 0.1), STONE)
    }
    for (const xf of [x0, x1]) for (let z = z0 + 3; z <= z1 - 2.5; z += 3.4) glass.box(xf + (xf === x0 ? -0.06 : 0.06), z, 0.12, 1.5, y0 + 1.4, y0 + 5.6, 0, GLASS, WARM)
    // the gangway out to the ferry, covered
    const gx0 = x1, gx1 = FERRY.x - 4, gz = FERRY.z
    matte.box((gx0 + gx1) / 2, gz, gx1 - gx0, 3.6, y0 + 0.2, y0 + 0.5, 0, '#8d8f8f')
    matte.box((gx0 + gx1) / 2, gz, gx1 - gx0, 4.2, y0 + 3.3, y0 + 3.5, 0, ZINC)
    for (let x = gx0 + 2; x < gx1; x += 4) for (const s of [-1, 1]) matte.box(x, gz + s * 1.9, 0.15, 0.15, y0 + 0.5, y0 + 3.3, 0, IRON)
  }
  ferry(matte, glass)

  // ---- the Carmo churches across Primeiro de Março: the Antiga Sé with its tower, the Ordem Terceira with two ----
  {
    const { se, ordem } = CARMO, y0 = P.sY
    for (const c of [se, ordem]) {
      matte.box((c.x0 + c.x1) / 2, (c.z0 + c.z1) / 2, c.x1 - c.x0, c.z1 - c.z0, y0 - 1, y0 + c.H, 0, LIOZ)
      matte.box(c.x1 + 0.12, (c.z0 + c.z1) / 2, 0.3, c.z1 - c.z0 + 0.3, y0 - 1, y0 + 1.2, 0, GRANITE)
      matte.box(c.x1 + 0.2, (c.z0 + c.z1) / 2, 0.45, c.z1 - c.z0 + 0.5, y0 + c.H - 0.7, y0 + c.H, 0, GRANITE)
      hipRoof(matte, c.x0, c.x1 - 1.5, c.z0, c.z1, y0 + c.H, 4, '#9a5a3a', 0.3)
      // the front: a portal, a window over it, a curved gable
      const zc = (c.z0 + c.z1) / 2
      matte.box(c.x1 + 0.35, zc, 0.5, 4.2, y0, y0 + 6.2, 0, GRANITE)
      glass.box(c.x1 + 0.62, zc, 0.12, 2.6, y0, y0 + 5, 0, '#3b2a1c')
      windowRow(glass, matte, { along: 'z', at: c.x1, facing: 1, from: zc, to: zc, step: 1, y0: y0 + 8.5, h: 3.2, w: 1.8, frame: GRANITE, arched: true, lit: 0.9 })
      for (const s of [-1, 1]) windowRow(glass, matte, { along: 'z', at: c.x1, facing: 1, from: zc + s * 5, to: zc + s * 5, step: 1, y0: y0 + 8.8, h: 2.4, w: 1.1, frame: GRANITE, lit: 0.9 })
      const g = []
      const gw = (c.z1 - c.z0) / 2 - 1.6, gy = y0 + c.H, gx = c.x1 + 0.02
      for (let k = 0; k < 10; k++) {
        const t0 = (k / 10) * Math.PI, t1 = ((k + 1) / 10) * Math.PI
        const p = (t) => [gx, gy + Math.sin(t) * 4.2 * (0.7 + 0.3 * Math.sin(t)), zc + Math.cos(t) * gw]
        g.push(gx, gy, zc, ...p(t1), ...p(t0))
      }
      matte.tris(g, LIOZ)
      matte.add(new THREE.CylinderGeometry(0.05, 0.05, 1.6, 4).translate(gx - 0.2, gy + 4.6, zc), IRON)
      matte.box(gx - 0.2, zc, 0.06, 0.9, gy + 4.95, gy + 5.05, 0, IRON)
      for (const s of [-1, 1]) matte.box(c.x1 + 0.15, zc + s * ((c.z1 - c.z0) / 2 - 0.4), 0.4, 0.8, y0, y0 + c.H, 0, GRANITE)
    }
    // the Sé's tall tower at its north corner
    const t = se.tower
    matte.box(se.x1 - t.half, t.z, t.half * 2, t.half * 2, y0 - 1, y0 + t.H - 8, 0, LIOZ)
    windowRow(glass, matte, { along: 'z', at: se.x1, facing: 1, from: t.z, to: t.z, step: 1, y0: y0 + 20, h: 2.4, w: 1, frame: GRANITE })
    towerTop(matte, glass, se.x1 - t.half, t.z, t.half, y0 + t.H - 8, { stage: 6, kind: 'spire', roof: '#6d7b80' })
    // the Ordem Terceira's two towers either side of its front
    for (const tz of ordem.towers) {
      matte.box(ordem.x1 - ordem.half, tz, ordem.half * 2, ordem.half * 2, y0 - 1, y0 + ordem.tH - 6, 0, LIOZ)
      towerTop(matte, glass, ordem.x1 - ordem.half, tz, ordem.half, y0 + ordem.tH - 6, { stage: 5, kind: 'cupola', roof: '#59656b' })
    }
  }

  // ---- the Arco do Teles' row, the lane's houses ----
  for (const h of P.houses) sobrado(matte, glass, h)

  // ---- Candelária ----
  {
    const C = CHURCH, y0 = P.cY, L = C.x1 - C.x0
    // the nave and transept: lioz walls, pilasters, a tall window in every bay, a balustrade along the top
    matte.box((C.x0 + C.x1) / 2, C.z, L, C.nave * 2, y0 - 1, y0 + C.H, 0, LIOZ)
    matte.box((C.transept.x0 + C.transept.x1) / 2, C.z, C.transept.x1 - C.transept.x0, C.transept.half * 2, y0 - 1, y0 + C.H, 0, LIOZ)
    for (const [hy0, hy1, grow] of [[y0 - 1, y0 + 1.4, 0.3], [y0 + C.H - 1, y0 + C.H, 0.7]]) {
      matte.box((C.x0 + C.x1) / 2, C.z, L + grow, C.nave * 2 + grow, hy0, hy1, 0, '#d9d1c1')
      matte.box((C.transept.x0 + C.transept.x1) / 2, C.z, C.transept.x1 - C.transept.x0 + grow, C.transept.half * 2 + grow, hy0, hy1, 0, '#d9d1c1')
    }
    for (const [z, f] of [[C.z - C.nave, -1], [C.z + C.nave, 1]]) {
      for (const [a0, a1] of [[C.x0 + 3, C.transept.x0 - 2], [C.transept.x1 + 2, C.towers.x - C.towers.half - 3]]) {
        windowRow(glass, matte, { along: 'x', at: z, facing: f, from: a0, to: a1, step: 4.6, y0: y0 + 9, h: 6.5, w: 1.8, frame: '#d9d1c1', arched: true, lit: 0.8 })
        for (let x = a0 - 2.3; x <= a1 + 2.4; x += 4.6) matte.box(x, z + f * 0.15, 0.8, 0.3, y0, y0 + C.H - 1, 0, '#d9d1c1')
      }
    }
    for (const [z, f] of [[C.z - C.transept.half, -1], [C.z + C.transept.half, 1]]) windowRow(glass, matte, { along: 'x', at: z, facing: f, from: C.transept.x0 + 3.5, to: C.transept.x1 - 3.5, step: 7, y0: y0 + 8, h: 8, w: 2.4, frame: '#d9d1c1', arched: true, lit: 0.9 })
    // pitched roofs, the apse's half dome to the west
    const roof = (a0, a1, b0, b1, along) => {
      const t = [], ry = y0 + C.H, top = ry + (along ? (b1 - b0) : (a1 - a0)) * 0.3
      if (along) { const zm = (b0 + b1) / 2; t.push(a0, ry, b0, a0, top, zm, a1, top, zm, a0, ry, b0, a1, top, zm, a1, ry, b0, a0, ry, b1, a1, ry, b1, a1, top, zm, a0, ry, b1, a1, top, zm, a0, top, zm, a0, ry, b1, a0, top, zm, a0, ry, b0, a1, ry, b0, a1, top, zm, a1, ry, b1) }
      else { const xm = (a0 + a1) / 2; t.push(a0, ry, b0, xm, top, b0, xm, top, b1, a0, ry, b0, xm, top, b1, a0, ry, b1, a1, ry, b1, xm, top, b1, xm, top, b0, a1, ry, b1, xm, top, b0, a1, ry, b0, a1, ry, b0, xm, top, b0, a0, ry, b0, a0, ry, b1, xm, top, b1, a1, ry, b1) }
      matte.tris(t, '#8d949a')
    }
    roof(C.x0, C.x1, C.z - C.nave, C.z + C.nave, true)
    roof(C.transept.x0, C.transept.x1, C.z - C.transept.half, C.z + C.transept.half, false)
    matte.add(new THREE.CylinderGeometry(C.nave, C.nave, C.H + 1, 16, 1, false, Math.PI, Math.PI).translate(C.x0, y0 - 1 + (C.H + 1) / 2, C.z), LIOZ)
    matte.add(new THREE.SphereGeometry(C.nave, 16, 6, Math.PI, Math.PI, 0, Math.PI / 2).translate(C.x0, y0 + C.H, C.z), '#8d949a')
    // the dome over the crossing: a drum of windows between columns, the dome, a lantern
    const D = C.dome, drum0 = y0 + C.H + 2
    matte.add(new THREE.CylinderGeometry(D.r + 1.2, D.r + 1.2, 2.2, 24).translate(D.x, y0 + C.H + 1.1, C.z), '#d9d1c1')
    matte.add(new THREE.CylinderGeometry(D.r, D.r, D.drum, 24).translate(D.x, drum0 + D.drum / 2, C.z), LIOZ)
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2, b = a + Math.PI / 12
      glass.add(new THREE.BoxGeometry(0.14, D.drum * 0.55, 1.5).rotateY(-b).translate(D.x + Math.cos(b) * (D.r + 0.05), drum0 + D.drum * 0.48, C.z + Math.sin(b) * (D.r + 0.05)), GLASS, WARM)
      matte.add(new THREE.CylinderGeometry(0.4, 0.45, D.drum, 8).translate(D.x + Math.cos(a) * (D.r + 0.35), drum0 + D.drum / 2, C.z + Math.sin(a) * (D.r + 0.35)), '#d9d1c1')
    }
    matte.add(new THREE.CylinderGeometry(D.r + 0.8, D.r + 0.8, 0.6, 24).translate(D.x, drum0 + D.drum + 0.3, C.z), '#d9d1c1')
    const domeY = drum0 + D.drum + 0.6, domeH = D.top - 6 - (domeY - y0)
    matte.add(new THREE.SphereGeometry(D.r, 24, 10, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, domeH / D.r, 1).translate(D.x, domeY, C.z), '#c4ccd0')
    matte.add(new THREE.CylinderGeometry(1.4, 1.6, 3.4, 8).translate(D.x, y0 + D.top - 6 + 1.7, C.z), LIOZ)
    matte.add(new THREE.SphereGeometry(1.5, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2).translate(D.x, y0 + D.top - 2.6, C.z), '#c4ccd0')
    matte.add(new THREE.CylinderGeometry(0.07, 0.07, 2.6, 4).translate(D.x, y0 + D.top - 0.4, C.z), IRON)
    matte.box(D.x, C.z, 0.06, 1.2, y0 + D.top, y0 + D.top + 0.12, 0, IRON)
    // the front: the two towers, three portals, the window over them, a pediment with a cross
    const T = C.towers, fx = T.x + T.half
    for (const s of [-1, 1]) {
      const tz = C.z + s * T.dz
      matte.box(T.x, tz, T.half * 2, T.half * 2, y0 - 1, y0 + T.H - 9, 0, LIOZ)
      for (const [hy0, hy1] of [[y0 - 1, y0 + 1.4], [y0 + C.H - 1, y0 + C.H], [y0 + T.H - 9.6, y0 + T.H - 9]]) matte.box(T.x, tz, T.half * 2 + 0.5, T.half * 2 + 0.5, hy0, hy1, 0, '#d9d1c1')
      windowRow(glass, matte, { along: 'z', at: fx, facing: 1, from: tz, to: tz, step: 1, y0: y0 + 8, h: 4, w: 1.4, frame: '#d9d1c1', arched: true })
      windowRow(glass, matte, { along: 'z', at: fx, facing: 1, from: tz, to: tz, step: 1, y0: y0 + 22, h: 3.4, w: 1.3, frame: '#d9d1c1', arched: true })
      towerTop(matte, glass, T.x, tz, T.half, y0 + T.H - 9, { stage: 6.5, kind: 'cupola', body: LIOZ, roof: '#9aa4aa' })
    }
    const mid = C.z, fw = (T.dz - T.half) * 2
    matte.box(T.x, mid, T.half * 2, fw, y0 - 1, y0 + C.H + 2, 0, LIOZ)
    for (const dz of [-3.4, 0, 3.4]) {
      matte.box(fx + 0.3, mid + dz, 0.6, 2.8, y0, y0 + (dz === 0 ? 6.6 : 5.6), 0, '#d9d1c1')
      glass.box(fx + 0.62, mid + dz, 0.12, 1.8, y0, y0 + (dz === 0 ? 5.6 : 4.8), 0, '#3b2a1c')
    }
    windowRow(glass, matte, { along: 'z', at: fx, facing: 1, from: mid, to: mid, step: 1, y0: y0 + 10, h: 5, w: 2.4, frame: '#d9d1c1', arched: true, lit: 0.9 })
    const pd = [], py = y0 + C.H + 2, pz = fw / 2
    pd.push(fx + 0.02, py, mid - pz, fx + 0.02, py, mid + pz, fx + 0.02, py + 4.2, mid)
    matte.tris(pd, LIOZ)
    matte.box(fx + 0.1, mid, 0.3, fw + 0.4, py - 0.5, py, 0, '#d9d1c1')
    matte.add(new THREE.CylinderGeometry(0.08, 0.08, 2, 4).translate(fx - 0.2, py + 5.2, mid), IRON)
    matte.box(fx - 0.2, mid, 0.08, 1.1, py + 5.6, py + 5.75, 0, IRON)
  }

  const env = skyEnvironment()
  const objects = [
    plaza.mesh(deckMaterial(), { cast: false }),
    matte.mesh(nightMaterial({ side: THREE.DoubleSide })),
    glass.mesh(nightMaterial({ roughness: 0.18, metalness: 0.45, envMap: env, envMapIntensity: 0.9 }), { cast: false }),
    water.mesh(nightMaterial({ roughness: 0.05, metalness: 0.7, envMap: env, envMapIntensity: 1.2 }), { cast: false }),
  ]
  const props = propMaterial()
  const one = (list, c) => list.map((it) => ({ ...it, sx: 1, sy: 1, sz: 1, c }))
  objects.push(
    makeInstanced(benchGeo(), props, one(P.benches, 0x6e5034), { cast: false }),
    makeInstanced(parkLampGeo(), props, one(P.lamps, 0x23352a), { cast: false }),
    makeInstanced(tableGeo(), props, one(P.tables, 0xc8261f), { cast: false }),
    makeInstanced(chairGeo(), props, one(P.chairs, 0xc8261f), { cast: false }),
  )
  return objects
}
