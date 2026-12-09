// Potholes, planned as plain data from the street plan and the favelas'
// roads: in the traffic lanes (never the parking strip or a junction), most
// on the side streets, fewer on the main streets and avenues, more up the
// favelas' lanes and ladeiras; none on the seafront, which the city keeps
// up. Riding over one jolts the bike and the cargo (rider.js, cargo.js);
// potholeMeshes.js draws them. Own random stream, so nothing else moves.
import { mulberry32, CITY, cityCols, cityRows } from './terrain.js'
import { PARKING } from './streetGrid.js'
import { CROSSWALK } from './streets.js'

/** Metres of street per pothole, on average. */
export const SPACING = { street: 55, avenue: 150, favela: { avenue: 160, main: 60, steep: 50, ladeira: 38, lane: 34, edge: 90, bairro: 50 } }
const R = [0.34, 0.7] // radius range, metres

/**
 * `streets`: planStreets(); `roads`: the favelas' roads (favelaPlan.js);
 * `skip(x, z)`: true where none should go (the seafront). → [{ x, z, r, ry, seed, road }]
 * (y and the tilt are filled in by whoever knows the ground: City.jsx).
 */
export function planPotholes(streets, roads = [], skip = () => false) {
  const rnd = mulberry32(7331)
  const out = []
  const add = (x, z, ry, road) => {
    const r = R[0] + (R[1] - R[0]) * rnd() ** 1.6
    const seed = rnd()
    if (!skip(x, z)) out.push({ x, z, r, ry, seed, road })
  }
  const W = cityCols + 1
  // one stretch of street: along a grid line from junction a to junction b
  const stretch = (st, crossA, crossB, place) => {
    const clearA = crossA + CROSSWALK.to + 1.5, clearB = crossB + CROSSWALK.to + 1.5
    const len = CITY.cell - clearA - clearB
    if (len <= 2) return
    const n = Math.floor(len / (st.major ? SPACING.avenue : SPACING.street) + rnd())
    // the lanes: between the parking strip and the far kerb, clear of the paint at their edges
    const lo = -st.half + (st.park < 0 ? PARKING : 0) + 0.6, hi = st.half - (st.park > 0 ? PARKING : 0) - 0.6
    for (let k = 0; k < n; k++) place(clearA + rnd() * len, lo + rnd() * (hi - lo))
  }
  for (let r = 0; r < cityRows; r++) {
    for (let c = 0; c < W; c++) {
      if (!streets.vEdges[r * W + c]) continue
      const x = CITY.x0 + c * CITY.cell, z0 = CITY.z0 + r * CITY.cell
      stretch(streets.ns[c], streets.ew[r].half, streets.ew[r + 1].half, (along, lat) => add(x + lat, z0 + along, 0, 'street'))
    }
  }
  for (let r = 0; r <= cityRows; r++) {
    for (let c = 0; c < cityCols; c++) {
      if (!streets.hEdges[r * cityCols + c]) continue
      const z = CITY.z0 + r * CITY.cell, x0 = CITY.x0 + c * CITY.cell
      stretch(streets.ew[r], streets.ns[c].half, streets.ns[c + 1].half, (along, lat) => add(x0 + along, z + lat, Math.PI / 2, 'street'))
    }
  }
  // up the favelas: along each road, anywhere across it but its very edges
  for (const road of roads) {
    const spacing = SPACING.favela[road.kind] || 50
    const total = road.cum[road.cum.length - 1]
    const n = Math.floor(total / spacing + rnd())
    for (let k = 0; k < n; k++) {
      const s = 4 + rnd() * Math.max(0, total - 8)
      let i = 0
      while (i < road.pts.length - 2 && road.cum[i + 1] < s) i++
      const a = road.pts[i], b = road.pts[i + 1]
      const t = Math.min(1, Math.max(0, (s - road.cum[i]) / Math.max(1e-6, road.cum[i + 1] - road.cum[i])))
      const dx = b.x - a.x, dz = b.z - a.z, len = Math.hypot(dx, dz) || 1
      const lat = (rnd() * 2 - 1) * Math.max(0, road.half - 0.7)
      add(a.x + dx * t - (dz / len) * lat, a.z + dz * t + (dx / len) * lat, Math.atan2(dx, dz), road.kind)
    }
  }
  return out
}
