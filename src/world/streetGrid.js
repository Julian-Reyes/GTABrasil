// How wide each street of the city grid is, and so where every block's
// building line falls. Plain numbers on the grid lines alone (no buildings,
// no street plan), so buildings.js, streets.js, the props and the ground
// shader can all share them without importing each other.
//
// Sizes are the real South Zone's: side streets about 10 m kerb to kerb (two
// lanes and a parking strip), the main streets and avenues 13 m (Nossa
// Senhora de Copacabana, Barata Ribeiro, Visconde de Pirajá run three or
// four lanes), 3 m sidewalks of pedra portuguesa.
import { CITY } from './terrain.js'

export const SIDEWALK = 3
/** Half the asphalt's width, centre line to kerb: side streets and main streets / avenues. */
export const ROAD = { street: 5, avenue: 6.5 }
/** Width of the strip cars park in, along one kerb. */
export const PARKING = 2.4

/** Every fifth north–south line is a main street; every third east–west line an avenue. */
export const majorNS = (c) => c % 5 === 2
export const majorEW = (r) => r % 3 === 1

export const roadHalfNS = (c) => (majorNS(c) ? ROAD.avenue : ROAD.street)
export const roadHalfEW = (r) => (majorEW(r) ? ROAD.avenue : ROAD.street)

/** From a block's middle to its building line where a side street runs past (the most a block reaches). */
export const BUILD_HALF = CITY.cell / 2 - ROAD.street - SIDEWALK

/**
 * Block (c, r)'s building line on each side, in metres from its middle:
 * { w, e, n, s }. Narrower on a side that faces a main street or avenue.
 */
export function blockEdges(c, r) {
  const h = CITY.cell / 2 - SIDEWALK
  return { w: h - roadHalfNS(c), e: h - roadHalfNS(c + 1), n: h - roadHalfEW(r), s: h - roadHalfEW(r + 1) }
}

/** The same for the block whose middle is at (x, z). */
export function blockEdgesAt(x, z) {
  return blockEdges(Math.floor((x - CITY.x0) / CITY.cell), Math.floor((z - CITY.z0) / CITY.cell))
}
