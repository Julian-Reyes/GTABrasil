import { placeSpot } from '../world/places.js'

// Where you come back after it all goes wrong: wasted, out of a hospital; busted, out of a police station
// (a delegacia). Spots the Go to list already knows are good to put the bike on; names invented by area.
export const HOSPITALS = [
  { name: 'Hospital · Ipanema', spawn: true },
  { name: 'Hospital · Copacabana', at: [500, -314], face: [900, -360] },
  { name: 'Hospital · Botafogo', at: [1387, -827], h: 0.85 },
  { name: 'Hospital · Centro', at: [3002, -2190], face: [2900, -2190] },
  { name: 'Hospital · Lagoa', at: [-460, -450], face: [-460, -810] },
]
export const DELEGACIAS = [
  { name: 'Delegacia · Copacabana', at: [500, -314], face: [900, -360] },
  { name: 'Delegacia · Lagoa', at: [-460, -450], face: [-460, -810] },
  { name: 'Delegacia · Glória', at: [2420, -1464], face: [2332, -1464] },
  { name: 'Delegacia · Centro', at: [3010, -2062], face: [2932, -2056] },
  { name: 'Delegacia · Ipanema', spawn: true },
]

/** The nearest of `list` to (x, z), as a travel spot { x, z, heading, name }. */
export function nearestStation(list, x, z) {
  let best = null, bestD = Infinity
  for (const p of list) {
    const s = placeSpot(p)
    const d = (s.x - x) ** 2 + (s.z - z) ** 2
    if (d < bestD) { bestD = d; best = { ...s, name: p.name } }
  }
  return best
}
