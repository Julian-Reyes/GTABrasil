import { coastPoint, roadLevel } from '../coast.js'
import { cityReach } from '../cityEdge.js'
import { nearLandmark } from '../landmarks/landmarks.js'
import { FAVELAS, HALF, landmarkGround, mulberry32 } from '../terrain.js'
import { terrainAt } from '../terrainGrid.js'
import { matchTerrainEdge } from './terrainAppearance.js'

export const CROWN_RANGE = 2500
const SPACING = 6.65
const ANGLES = 1440
const TURN = 2 * Math.PI
const MARCH = 12
const CREST_BAND = 34

function cityView(t, n, lift) {
  const { x, z } = coastPoint(t, n)
  return [x, z, roadLevel(1, t) + lift]
}

// Waterfront, lagoon and street approaches to the hills, in world coordinates.
export const CROWN_VIEWS = [
  [-266, -16, 7], cityView(-700, 8, 2.4), [-1220, 16], [-1550, 30], [-2280, 25],
  cityView(60, 90, 3.4), cityView(180, 64, 2.4), cityView(305, 95, 2.2), cityView(425, 90, 3.4),
  [810, 92], [1050, -294], [1530, -820, 9], [1730, -420], [1985, -1150],
  [-460, -480, 6], [-858, -765], [-650, -1170], [-125, -885], [880, -880],
  [2030, -1640], [2530, -1880], [2890, -2410],
]

// Project the terrain onto each skyline. Store both the elevation angle
// (as rise/run) and the distance of the ridge that supplies it.
function terrainHorizon([x, z, y = Math.max(3, terrainAt(x, z) + 3)], cells) {
  const grade = new Float32Array(ANGLES)
  const crest = new Float32Array(ANGLES)
  for (let i = 0; i < ANGLES; i++) {
    const angle = i * TURN / ANGLES
    const dx = Math.cos(angle), dz = Math.sin(angle)
    let highest = 0, peak = 0
    for (let d = 24; d <= 4300; d += MARCH) {
      const sx = x + dx * d, sz = z + dz * d
      if (Math.abs(sx) >= HALF || Math.abs(sz) >= HALF) break
      const rise = (terrainAt(sx, sz) - y) / d
      if (rise <= highest) continue
      highest = rise
      peak = d
    }
    grade[i] = highest
    crest[i] = peak
    if (peak < 35 || peak > CROWN_RANGE) continue
    for (let d = peak - CREST_BAND; d <= peak + CREST_BAND; d += SPACING * 0.8) {
      const sx = Math.floor((x + dx * d) / SPACING)
      const sz = Math.floor((z + dz * d) / SPACING)
      cells.add(`${sx},${sz}`)
    }
  }
  return { x, z, y, grade, crest }
}

function reachesSkyline(horizons, x, y, z, rise) {
  for (const view of horizons) {
    const dx = x - view.x, dz = z - view.z
    const distance = Math.hypot(dx, dz)
    if (distance < 50 || distance > CROWN_RANGE) continue
    const a = Math.round(Math.atan2(dz, dx) * ANGLES / TURN + ANGLES) % ANGLES
    if (Math.abs(distance - view.crest[a]) > CREST_BAND + SPACING) continue
    const top = (y + rise - view.y) / distance
    if (top + 0.0015 > view.grade[a]) return true
  }
  return false
}

export function planHillCrowns(favelaGround) {
  const cells = new Set()
  const horizons = CROWN_VIEWS.map((view) => terrainHorizon(view, cells))
  const crowns = []
  const normal = new Float32Array(3), hill = new Float32Array(3), color = new Float32Array(3)
  const face = {}

  function forest(x, z) {
    const y = terrainAt(x, z, face)
    matchTerrainEdge(x, z, color, hill, normal, 0)
    const slope = Math.max(Math.hypot(normal[0], normal[2]) / normal[1],
      Math.hypot(face.nx, face.nz) / face.ny, hill[2])
    // Below this slope even the maximum procedural boundary variation stays forested.
    return y >= 17 && hill[0] > 0.74 && hill[1] > 0.51 && slope < 0.63
  }

  for (const cell of cells) {
    const [i, j] = cell.split(',').map(Number)
    // A new viewpoint or a ground exclusion must not reshuffle other cells.
    const random = mulberry32(88271 ^ Math.imul(i, 0x9e3779b1) ^ Math.imul(j, 0x85ebca77))
    const x = (i + 0.1 + random() * 0.8) * SPACING
    const z = (j + 0.1 + random() * 0.8) * SPACING
    if (Math.abs(x) > HALF - 40 || Math.abs(z) > HALF - 40) continue
    const y = terrainAt(x, z)
    if (y < 18 || cityReach(x, z) < 24) continue
    const size = random()
    const diameter = 5 + 13 * (size < 0.86 ? size ** 3.2 : size)
    const rise = diameter * (0.36 + 0.20 * random())
    const pad = diameter * 0.5
    if (!reachesSkyline(horizons, x, y, z, rise)) continue
    if (FAVELAS.some((f) => y > f.hMin - rise && y < f.hMax + rise &&
      Math.hypot(x - f.x, z - f.z) < f.r + pad)) continue
    if (landmarkGround(x, z) || nearLandmark(x, z, pad + 7)) continue
    if (favelaGround.clearance(x, z) < pad + 3 || Number.isFinite(favelaGround.patchAt(x, z))) continue

    const edge = pad * 0.76
    if (!forest(x - edge, z) || !forest(x + edge, z) ||
        !forest(x, z - edge) || !forest(x, z + edge) || !forest(x, z)) continue
    crowns.push({
      x, y: y - 0.45, z,
      sx: diameter, sy: rise, sz: diameter * (0.78 + random() * 0.22),
      ry: random() * TURN,
      normalAndSeed: [normal[0], normal[1], normal[2], random()],
      c: 0xffffff,
    })
  }
  return crowns
}
