// The favelas' streets and ground, planned once by City.jsx from the city's
// blocks and streets; collide.js stands the rider on them, Terrain.jsx cuts
// the mesh away under them, favelaMeshes.js draws them, and the houses'
// doors become delivery addresses.
import { planFavelas, cityMask, onCoast } from './favelaPlan.js'
import { buildFavelaGround } from './favelaGround.js'
import { planFavelaHouses } from './favelaHouses.js'
import { planFavelaSpots } from './favelaSpots.js'
import { planFavelaLife } from './favelaLife.js'
import { planEdgeRoads, EDGE_AREA } from './edgeRoads.js'

let world = null
export const favelaWorld = () => world

/**
 * Plan the favelas' streets and ground (`built`: one entry per city block, `streets`: planStreets()), and the
 * roads round the city's edge (edgeRoads.js: `edge` = { why, buildings }), which share their ground and drawing.
 */
export function buildFavelaWorld(built, streets, edge = null) {
  const favelas = planFavelas(built, streets)
  const city = cityMask(built, streets)
  const plan = { ...favelas, roads: [...favelas.roads], pads: [...favelas.pads], areas: [...favelas.areas] }
  let edgeArms = null
  if (edge) {
    const e = planEdgeRoads({ built, why: edge.why, streets, city, buildings: edge.buildings, existing: favelas.roads })
    // each its own patch of finer ground
    for (const r of e.roads) {
      r.area = `${EDGE_AREA} ${r.id}`
      plan.areas.push({ name: r.area, edge: true, x: r.pts[0].x, z: r.pts[0].z, r: 0 })
    }
    plan.roads.push(...e.roads)
    plan.pads.push(...e.pads)
    edgeArms = e.arms
  }
  const ground = buildFavelaGround(plan, (x, z) => city(x, z, 1) || onCoast(x, z))
  // the houses, their doors and street life only along the favelas' own roads (whose ids come first)
  const houses = planFavelaHouses(favelas, ground)
  world = { plan, edgeArms, edgeRoads: plan.roads.slice(favelas.roads.length), ground, houses, spots: planFavelaSpots(favelas, houses.doors), life: planFavelaLife(favelas, houses, ground) }
  return world
}
