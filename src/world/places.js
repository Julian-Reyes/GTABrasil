// The places the pause screen's Go to panel jumps to (HUD.jsx), each a spot to stand and the way to face, so a
// landmark can be looked at without riding there. `at` is a fixed spot ([x, z]) or worked out when asked: a ride's
// lower station (`ride`), or the favela street nearest a point (`favela`). `face` is what to look at (`h` a fixed heading instead).
import { SPAWN } from '../game.js'
import { landmarks } from './landmarks/landmarks.js'
import { favelaWorld } from './favelas/favelaWorld.js'

export const PLACES = [
  { group: 'South Zone', items: [
    { name: 'Ipanema', spawn: true },
    { name: 'Copacabana', at: [500, -314], face: [900, -360] },
    { name: 'Forte de Copacabana', at: [-24, -13], face: [28, 90] },
    { name: 'Pedra do Arpoador', at: [-270, -22], face: [-150, 115] },
    { name: 'Lagoa', at: [-460, -450], face: [-460, -810] },
    { name: 'Jardim Botânico', at: [-870, -1041], face: [-1100, -1110] },
    { name: 'Jockey Club', at: [-955, -800], face: [-1150, -800] },
    { name: 'Cantagalo', favela: [-140, -430] },
    { name: 'Vidigal', favela: [-1580, -150] },
  ] },
  { group: 'Hills', items: [
    { name: 'Pão de Açúcar cable car', ride: 0 },
    { name: 'Corcovado train', ride: 1 },
    { name: 'Glória church', at: [2420, -1464], face: [2332, -1464] },
  ] },
  { group: 'Downtown', items: [
    { name: 'Museu do Amanhã', at: [2986, -2513], face: [3100, -2525] },
    { name: 'MAR · Praça Mauá', at: [2962, -2490], face: [2912, -2510] },
    { name: 'Pedra do Sal', at: [2715, -2556], face: [2760, -2551] },
    { name: 'Praça XV', at: [3010, -2062], face: [2932, -2056] },
    { name: 'Candelária', at: [3002, -2190], face: [2900, -2190] },
    { name: 'Confeitaria Colombo', at: [2703, -2123], h: Math.PI / 2 },
    { name: 'Real Gabinete', at: [2639, -2228], h: 0 },
    { name: 'Theatro Municipal', at: [2722, -1866], face: [2722, -1913] },
    { name: 'Arcos da Lapa', at: [2545, -1862], face: [2480, -1876] },
    { name: 'Catedral', at: [2468, -1898], face: [2492, -1933] },
    { name: 'Escadaria Selarón', at: [2448, -1795], face: [2420, -1795] },
    { name: 'Bonde de Santa Teresa', ride: 2 },
    { name: 'Largo dos Guimarães', at: [2008, -1806], face: [2060, -1795] },
    { name: 'Santa Teresa · Largo do Curvelo', at: [2297, -1816], face: [2290, -1840] },
  ] },
  { group: 'Flamengo · Botafogo', items: [
    { name: 'Praia de Botafogo', at: [1387, -827], h: 0.85 },
    { name: 'Aterro do Flamengo', at: [1985, -1150], h: 2.45 },
    { name: 'Aterro · footbridge', at: [1874.9, -1028.2], h: 2.38 }, // the foot of a ramp up over the road
    { name: 'Aterro · crossing by the MAM', at: [2604, -1522], h: 0.45 },
    { name: 'Marina da Glória', at: [2441, -1392], h: 1.28 },
    { name: 'Monumento aos Pracinhas', at: [2528, -1483], h: 0.74 },
    { name: 'MAM', at: [2668, -1541], h: 0.33 },
    { name: 'Santos Dumont terminal', at: [3071, -1644], h: -0.06 },
    { name: 'Santos Dumont apron', at: [3086, -1542], h: -2.3 },
  ] },
]

const facing = (x, z, [fx, fz]) => Math.atan2(fx - x, fz - z)

/** Where to put the bike for a place: { x, z, heading }. */
export function placeSpot(p) {
  if (p.spawn) return { x: SPAWN.x, z: SPAWN.z, heading: SPAWN.heading }
  if (p.ride != null) {
    // where the lower station lets you off, facing back in to board
    const e = landmarks().rides[p.ride].ends[0], back = p.back ?? 10
    const x = e.exit.x + Math.sin(e.exit.heading) * back, z = e.exit.z + Math.cos(e.exit.heading) * back
    return { x, z, heading: facing(x, z, [e.board.x, e.board.z]) }
  }
  if (p.favela) {
    // the nearest point of the favela's streets
    // the nearest point of the favela's streets, facing up the street
    let best = Infinity, road = null, at = 0
    for (const r of favelaWorld()?.plan.roads || []) r.pts.forEach((q, i) => {
      const d = (q.x - p.favela[0]) ** 2 + (q.z - p.favela[1]) ** 2
      if (d < best) { best = d; road = r; at = i }
    })
    if (!road) return { x: p.favela[0], z: p.favela[1], heading: 0 }
    const q = road.pts[at], a = road.pts[Math.max(0, at - 3)], b = road.pts[Math.min(road.pts.length - 1, at + 3)]
    const up = b.y >= a.y ? b : a
    return { x: q.x, z: q.z, heading: facing(q.x, q.z, [up.x, up.z]) }
  }
  const [x, z] = p.at
  return { x, z, heading: p.h ?? facing(x, z, p.face) }
}
