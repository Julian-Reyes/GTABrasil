// Base colour and surface coverage for the terrain and the favelas' finer ground.
// The ground shaders still own the streets, shore, and park paths.
import * as THREE from 'three'
import { bayDist, bayShore, coastZ, SHORE, PRAIA_VERMELHA, favelaAt, lagoaE, fbm, sstep, lagoaShoreDist, jardimDist } from './terrain.js'
import { cityEdge } from './cityEdge.js'

const C = (hex) => new THREE.Color(hex)
const SAND = C('#ecd6a2'), WET = C('#b9a47a'), SEABED = C('#6f7f6a')
const CITY = C('#9a9387'), DIRT = C('#9b5f3c')
const FOREST1 = C('#284b29'), FOREST2 = C('#3e6332'), FOREST3 = C('#224126')
const VERGE = C('#7a8a4c'), SCRUB = C('#60763d')
const tmp = new THREE.Color()

function summitRock(x, z, y) {
  // The smooth tops of these inselbergs can be bare even where the slope is gentle.
  if (x > 1860 && x < 2260 && z > -230 && z < 90) return 1.35 * sstep(55, 155, y) // Pão de Açúcar
  if (x < -1500 && x > -2080 && z > -375 && z < 10) {
    return 1.18 * sstep(x < -1790 ? 385 : 330, x < -1790 ? 480 : 405, y) // Dois Irmãos
  }
  if (x < -2550 && x > -3350 && z > -1190 && z < -370) return 1.15 * sstep(710, 815, y) // Pedra da Gávea
  if (x > 200 && x < 500 && z > -1620 && z < -1350) return 1.15 * sstep(540, 685, y) // Corcovado
  return 0
}

/**
 * Writes the base colour and the beach, hill, canopy and summit rock masks.
 * Returns the original street eligibility mask for the terrain shader.
 */
export function terrainColor(x, z, y, slope, col, surface) {
  const atlantic = coastZ(x) - z, bay = bayDist(x, z)
  const d = Math.min(atlantic, bay)
  const sandCandidate = d < 75 && y < 5 && lagoaE(x, z) > 1.1
  const shore = sandCandidate && bay < atlantic ? bayShore(x, z) : null
  const legacySand = sandCandidate && !(shore === SHORE.quay && bay > -60)
  const favela = y > 5 && favelaAt(x, z, 0, y)
  const city = y >= -1 && !legacySand && slope <= 0.75 && !favela && y < 22 && d > 60
  surface.beach = surface.hill = surface.canopy = surface.summit = 0
  if (y < -1) {
    col.copy(WET).lerp(SEABED, Math.min(1, -y / 20))
    return city
  }

  const n = fbm(x * 0.01, z * 0.01, 2)
  const mixGreen = 0.5 + 0.5 * n
  const arpoador = 1 - sstep(57, 104, Math.hypot(x + 150, z - 115))
  const foreshore = sstep(-1, 4, y)
  const rising = Math.max(sstep(4, 36, y), sstep(0.09, 0.42, slope))
  let hill = 1, canopy = 0
  if (favela) {
    col.copy(DIRT).lerp(FOREST2, 0.25 + 0.25 * n)
    // Scattered vegetation between houses, denser above or below their band.
    const houses = sstep(favela.hMin - 4, favela.hMin + 6, y) * (1 - sstep(favela.hMax - 8, favela.hMax + 10, y))
    canopy = mixGreen * 0.34 * houses + (1 - houses) * 0.87
    col.lerp(tmp.copy(FOREST1).lerp(FOREST2, mixGreen), 1 - houses)
  } else if (city) {
    const edge = cityEdge(x, z)
    col.copy(CITY).offsetHSL(0, 0, n * 0.04)
    col.lerp(tmp.copy(FOREST2).lerp(FOREST1, mixGreen), sstep(0.12, 0.3, slope))
    // Keep the existing city edge's verge, scrub, forest and park transitions.
    const fringe = sstep(2, 16, edge)
    if (fringe > 0) {
      tmp.copy(VERGE).lerp(SCRUB, sstep(8, 30, edge) * (0.6 + 0.4 * n))
      tmp.lerp(FOREST1, sstep(30, 110, edge) * 0.7)
      col.lerp(tmp, fringe)
    }
    hill = Math.max(fringe, sstep(0.12, 0.3, slope))
    canopy = Math.max(sstep(30, 110, edge) * 0.86, sstep(0.15, 0.43, slope) * 0.7)
    const park = 1 - sstep(70, 150, lagoaShoreDist(x, z))
    if (park > 0) col.lerp(tmp.copy(FOREST2).lerp(FOREST1, mixGreen), park * 0.85)
    const jd = jardimDist(x, z)
    if (jd < 20) col.lerp(tmp.copy(FOREST2).lerp(FOREST1, 0.3 + 0.4 * n), 1 - sstep(0, 20, jd))
  } else {
    canopy = Math.max(rising, 0.40 * arpoador)
    col.copy(SCRUB).lerp(tmp.copy(FOREST1).lerp(FOREST2, mixGreen), canopy)
    col.lerp(FOREST3, Math.min(0.5, Math.max(0, y) / 1200))
  }

  if (legacySand) {
    // The Atlantic height field traces both beaches and headlands with one curve.
    // Its beach strip ends at the rocky points and where the green slopes rise.
    const atlanticBeach = (x > -1750 && x < 1230) || (x > -3130 && x < -2330) ||
      (z > 64 && Math.abs(x - PRAIA_VERMELHA.bx) < PRAIA_VERMELHA.r + 8)
    const sandyShore = shore === null ? atlanticBeach : shore === SHORE.beach
    if (sandyShore) {
      surface.beach = (1 - arpoador) * (1 - sstep(0.09, 0.24, slope)) *
        (1 - sstep(2.75, 5, y)) * (1 - sstep(45, 75, d))
      col.lerp(tmp.copy(SAND).lerp(WET, 0.6 * (1 - sstep(-1, 0.5, y))), surface.beach)
    }
  }
  surface.hill = hill * foreshore * (1 - surface.beach)
  surface.canopy = canopy * surface.hill
  surface.summit = summitRock(x, z, y)
  return city
}
