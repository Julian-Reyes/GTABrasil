// The ground's colour by height, slope and place, shared by the terrain mesh
// (Terrain.jsx) and the favelas' finer ground (favelaMeshes.js), so the two
// match where they meet. The ground shader draws the streets and the rest on top.
import * as THREE from 'three'
import { inland, onQuayShore, favelaAt, lagoaE, fbm, sstep, lagoaShoreDist, jardimDist } from './terrain.js'
import { cityEdge } from './cityEdge.js'

const C = (hex) => new THREE.Color(hex)
const SAND = C('#ecd6a2'), WET = C('#b9a47a'), SEABED = C('#6f7f6a')
const CITY = C('#9a9387'), DIRT = C('#9b5f3c')
const ROCK = C('#6f675f'), GRANITE = C('#a09486')
const FOREST1 = C('#2f5d2a'), FOREST2 = C('#4f7f36'), FOREST3 = C('#244a24')
const VERGE = C('#7a8a4c'), SCRUB = C('#5d7a38')
const tmp = new THREE.Color()

/** Writes the ground's colour at (x, z) into `col`; returns true where it is city ground (the shader's street mask). */
export function terrainColor(x, z, y, slope, col) {
  const d = inland(x, z)
  const n = fbm(x * 0.01, z * 0.01, 2)
  let city = false
  if (y < -1) {
    col.copy(WET).lerp(SEABED, Math.min(1, -y / 20))
  } else if (d < 75 && y < 5 && lagoaE(x, z) > 1.1 && !onQuayShore(x, z)) {
    col.copy(SAND).lerp(WET, y < 0 ? 0.6 : 0)
  } else if (slope > 1.2) {
    col.copy(GRANITE).lerp(ROCK, 0.5 + 0.5 * n)
  } else if (slope > 0.75) {
    col.copy(ROCK).lerp(FOREST3, 0.35 + 0.3 * n)
  } else if (favelaAt(x, z, 0, y) && y > 5) {
    col.copy(DIRT).lerp(FOREST2, 0.25 + 0.25 * n)
  } else if (y < 22 && d > 60) {
    col.copy(CITY).offsetHSL(0, 0, n * 0.04)
    // too steep to build on: the scrub and trees at a hill's foot
    col.lerp(tmp.copy(FOREST2).lerp(FOREST1, 0.5 + 0.5 * n), sstep(0.12, 0.3, slope))
    // past the city's last street (cityEdge.js, a line wandering across the grid): worn verge, then grass and
    // scrub, then the forest
    const edge = cityEdge(x, z)
    if (edge > 2) {
      tmp.copy(VERGE).lerp(SCRUB, sstep(8, 30, edge) * (0.6 + 0.4 * n))
      tmp.lerp(FOREST1, sstep(30, 110, edge) * 0.7)
      col.lerp(tmp, sstep(2, 16, edge))
    }
    city = true
    // parkland around the lagoon, thinning out into the city
    const park = 1 - sstep(70, 150, lagoaShoreDist(x, z))
    if (park > 0) col.lerp(tmp.copy(FOREST2).lerp(FOREST1, 0.5 + 0.5 * n), park * 0.85)
    // the botanical garden's lawns (the ground shader paints its paths)
    const jd = jardimDist(x, z)
    if (jd < 20) col.lerp(tmp.copy(FOREST2).lerp(FOREST1, 0.3 + 0.4 * n), 1 - sstep(0, 20, jd))
  } else {
    col.copy(FOREST1).lerp(FOREST2, 0.5 + 0.5 * n)
    col.lerp(tmp.copy(FOREST3), Math.min(0.6, y / 900))
  }
  return city
}
