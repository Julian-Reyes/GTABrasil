// The streets as plain data: what kind of street runs along every line of the
// city grid, where the zebra crossings are, and how each neighbourhood paves
// its sidewalks. Terrain.jsx paints all of it in the ground shader.
//
// Grid lines: north–south line c runs along x = CITY.x0 + c * CITY.cell,
// east–west line r along z = CITY.z0 + r * CITY.cell. A junction (c, r) is
// where they cross; its four arms are N (-z), E (+x), S (+z), W (-x).
import { mulberry32, CITY, cityCols, cityRows, rowKey, CORE_THROUGH } from './terrain.js'
import { districtAt } from './buildings.js'
import { ROAD, PARKING, majorNS, majorEW, roadHalfNS, roadHalfEW } from './streetGrid.js'

/** Half a side street's asphalt, from the centre line to the kerb (main streets and avenues: ROAD.avenue). */
export const ROAD_HALF = ROAD.street
export { PARKING }
/** Kerb radius at street corners. */
export const KERB_RADIUS = 2.5
/**
 * Zebra crossings and stop lines, in metres along a street past the kerb of
 * the street it crosses: the zebra from `from` to `to`, the stop line at `stop`.
 */
export const CROSSWALK = { from: 1.4, to: 4.4, stop: 5.2 }

// Rio's sidewalks are mostly pedra portuguesa, small hand-laid black and white
// stones. Copacabana borders its with geometric bands, Ipanema and Leblon lay
// black diamonds; Lagoa, Gávea and the hills have gone over to concrete.
export const PAVING = { pedra: 0, copacabana: 1, ipanema: 2, concrete: 3 }
const DISTRICT_PAVING = { copacabana: 1, ipanema: 2, leblon: 2, botafogo: 0, flamengo: 0, centro: 0, lapa: 0, saude: 3, lagoa: 3, gavea: 3, hillside: 3 }
export const pavingAt = (x, z) => DISTRICT_PAVING[districtAt(x, z)] ?? PAVING.pedra

const CROSSWALK_CHANCE = 0.3 // at a junction of two side streets
// The roll for each arm of each junction: the grid before it grew drew them in order from one stream, and its
// junctions keep those draws; the new ones hash theirs.
const LEGACY = { W: 79, H: 35 }
let legacyRolls = null
function zebraRoll(c, r, k) {
  const lr = rowKey(r)
  if (lr >= 0 && lr < LEGACY.H && c < LEGACY.W) {
    if (!legacyRolls) {
      legacyRolls = new Float32Array(LEGACY.W * LEGACY.H * 4)
      const rnd = mulberry32(4242)
      for (let i = 0; i < legacyRolls.length; i++) legacyRolls[i] = rnd()
    }
    return legacyRolls[(lr * LEGACY.W + c) * 4 + k]
  }
  const s = Math.sin(c * 91.7 + r * 311.3 + k * 17.1) * 43758.5453
  return s - Math.floor(s)
}

/** Block kinds in the `cells` array (cityPlaza): a leafy square, or paving between the last buildings and the seafront. */
export const CELL = { square: 1, forecourt: 2 }

/**
 * `built` has one entry per block (cityTop, say); non-zero means buildings
 * stand there. `cells` (cityPlaza) marks squares and seafront forecourts.
 * Streets run along every block edge with buildings on either side, except
 * between the seafront buildings and their forecourt (the avenue is their
 * street); the north–south streets carry on across the forecourts down to it.
 */
export function planStreets(built, cells = null) {
  const isBuilt = (c, r) => c >= 0 && r >= 0 && c < cityCols && r < cityRows && built[r * cityCols + c] > 0
  const isFore = (c, r) => !!cells && c >= 0 && r >= 0 && c < cityCols && r < cityRows && cells[r * cityCols + c] === CELL.forecourt

  const W = cityCols + 1, H = cityRows + 1
  // vEdges[r * W + c]: a street along north–south line c, through row r.
  // hEdges[r * cityCols + c]: a street along east–west line r, through column c.
  const vEdges = new Uint8Array(W * cityRows)
  const hEdges = new Uint8Array(cityCols * H)
  for (let r = 0; r < cityRows; r++) {
    for (let c = 0; c < W; c++) {
      const above = r > 0 && vEdges[(r - 1) * W + c]
      vEdges[r * W + c] = isBuilt(c - 1, r) || isBuilt(c, r) || (above && (isFore(c - 1, r) || isFore(c, r))) ? 1 : 0
    }
  }
  // the lines kept through the landmarks' cells (Rio Branco past Cinelândia)
  for (const t of CORE_THROUGH) {
    const c = Math.round((t.x - CITY.x0) / CITY.cell)
    for (let r = Math.round((t.z0 - CITY.z0) / CITY.cell); r < Math.round((t.z1 - CITY.z0) / CITY.cell); r++) vEdges[r * W + c] = 1
  }
  for (let r = 0; r < H; r++) {
    for (let c = 0; c < cityCols; c++) {
      hEdges[r * cityCols + c] = (isBuilt(c, r - 1) || isBuilt(c, r)) && !isFore(c, r - 1) && !isFore(c, r) ? 1 : 0
    }
  }
  const v = (c, r) => r >= 0 && r < cityRows && vEdges[r * W + c] === 1
  const h = (c, r) => c >= 0 && c < cityCols && hEdges[r * cityCols + c] === 1

  // Every street: `half` its asphalt's half width; `park` the side cars park
  // on (+1 the east / south kerb, -1 the west / north, 0 nowhere), a strip
  // PARKING wide; `lanes` per direction in what is left.
  // North–south streets run down to the beach and carry traffic both ways,
  // one lane each way past the parked cars; every fifth is a main street,
  // two lanes each way and no parking.
  const ns = Array.from({ length: W }, (_, c) => {
    const major = majorNS(c)
    return { major, oneWay: false, dir: 0, half: roadHalfNS(c), park: major ? 0 : c % 2 ? -1 : 1, lanes: major ? 2 : 1 }
  })
  // East–west streets run along the coast, one-way in alternate directions like
  // Copacabana's pairs (Barata Ribeiro one way, Nossa Senhora the other), cars
  // parked down one kerb; every third is an avenue, three lanes wide.
  const ew = Array.from({ length: H }, (_, r) => {
    const major = majorEW(r)
    return { major, oneWay: true, dir: r % 2 ? 1 : -1, half: roadHalfEW(r), park: r % 2 ? -1 : 1, lanes: major ? 3 : 2 }
  })

  // per junction, for its N, E, S, W arms: 0 no street, 1 a street, 2 a street with a zebra crossing
  const arms = new Uint8Array(W * H * 4)
  for (let r = 0; r < H; r++) {
    for (let c = 0; c < W; c++) {
      const has = [v(c, r - 1), h(c, r), v(c, r), h(c - 1, r)]
      const count = has.filter(Boolean).length
      const major = ns[c].major || ew[r].major
      for (let k = 0; k < 4; k++) {
        if (has[k]) arms[(r * W + c) * 4 + k] = count >= 3 && (major || zebraRoll(c, r, k) < CROSSWALK_CHANCE) ? 2 : 1
      }
    }
  }
  return { ns, ew, arms, vEdges, hEdges, width: W, height: H }
}
