// The streets as plain data: what kind of street runs along every line of the
// city grid, where the zebra crossings are, and how each neighbourhood paves
// its sidewalks. Terrain.jsx paints all of it in the ground shader.
//
// Grid lines: north–south line c runs along x = CITY.x0 + c * CITY.cell,
// east–west line r along z = CITY.z0 + r * CITY.cell. A junction (c, r) is
// where they cross; its four arms are N (-z), E (+x), S (+z), W (-x).
import { mulberry32, CITY, cityCols, cityRows } from './terrain.js'
import { districtAt, BUILD_HALF, SIDEWALK } from './buildings.js'

/** Half the width of the asphalt, from the centre line to the kerb. */
export const ROAD_HALF = CITY.cell / 2 - BUILD_HALF - SIDEWALK
/** Kerb radius at street corners. */
export const KERB_RADIUS = 2.5
/** Zebra crossings and stop lines, in metres from the junction's centre. */
export const CROSSWALK = { from: 5, to: 8, stop: 8.8 }

// Rio's sidewalks are mostly pedra portuguesa, small hand-laid black and white
// stones. Copacabana borders its with geometric bands, Ipanema and Leblon lay
// black diamonds; Lagoa, Gávea and the hills have gone over to concrete.
export const PAVING = { pedra: 0, copacabana: 1, ipanema: 2, concrete: 3 }
const DISTRICT_PAVING = { copacabana: 1, ipanema: 2, leblon: 2, botafogo: 0, lagoa: 3, gavea: 3, hillside: 3 }
export const pavingAt = (x, z) => DISTRICT_PAVING[districtAt(x, z)] ?? PAVING.pedra

const CROSSWALK_CHANCE = 0.3 // at a junction of two side streets

/**
 * `built` has one entry per block (cityTop, say); non-zero means buildings
 * stand there. Streets run along every block edge with buildings on either side.
 */
export function planStreets(built) {
  const isBuilt = (c, r) => c >= 0 && r >= 0 && c < cityCols && r < cityRows && built[r * cityCols + c] > 0
  // north–south streets run down to the beach and carry traffic both ways;
  // every fifth is a main street
  const ns = Array.from({ length: cityCols + 1 }, (_, c) => ({ major: c % 5 === 2, oneWay: false, dir: 0 }))
  // east–west streets run along the coast, one-way in alternate directions like
  // Copacabana's pairs (Barata Ribeiro one way, Nossa Senhora the other); every
  // third is an avenue
  const ew = Array.from({ length: cityRows + 1 }, (_, r) => ({ major: r % 3 === 1, oneWay: true, dir: r % 2 ? 1 : -1 }))

  const W = cityCols + 1, H = cityRows + 1
  // per junction, for its N, E, S, W arms: 0 no street, 1 a street, 2 a street with a zebra crossing
  const arms = new Uint8Array(W * H * 4)
  const rnd = mulberry32(4242)
  for (let r = 0; r < H; r++) {
    for (let c = 0; c < W; c++) {
      const has = junctionArms(isBuilt, c, r)
      const count = has.filter(Boolean).length
      const major = ns[c].major || ew[r].major
      for (let k = 0; k < 4; k++) {
        const roll = rnd() // always drawn, so one junction never shifts another
        if (has[k]) arms[(r * W + c) * 4 + k] = count >= 3 && (major || roll < CROSSWALK_CHANCE) ? 2 : 1
      }
    }
  }
  return { ns, ew, arms, width: W, height: H }
}

/** Which of a junction's arms (N, E, S, W) have a street: those with a built block on either side. */
export function junctionArms(isBuilt, c, r) {
  const nw = isBuilt(c - 1, r - 1), ne = isBuilt(c, r - 1), sw = isBuilt(c - 1, r), se = isBuilt(c, r)
  return [nw || ne, ne || se, sw || se, nw || sw]
}
