// The favelas' streets and ground, planned once by City.jsx from the city's
// blocks and streets; collide.js stands the rider on them, Terrain.jsx cuts
// the mesh away under them, favelaMeshes.js draws them, and the houses'
// doors become delivery addresses.
import { planFavelas, cityMask, onCoast } from './favelaPlan.js'
import { buildFavelaGround } from './favelaGround.js'
import { planFavelaHouses } from './favelaHouses.js'
import { planFavelaSpots } from './favelaSpots.js'
import { planFavelaLife } from './favelaLife.js'
import { planFavelaDetail, planGuardWalls } from './favelaDetail.js'
import { planEdgeRoads, EDGE_AREA } from './edgeRoads.js'
import { planSantaTeresaRoads, planSantaTeresa, setSantaTeresa, stArea, ST_AREA, GUIMARAES } from '../landmarks/santaTeresa.js'

let world = null
export const favelaWorld = () => world

/**
 * Plan the favelas' streets and ground (`built`: one entry per city block, `streets`: planStreets()), and the
 * roads round the city's edge (edgeRoads.js: `edge` = { why, buildings }), which share their ground and drawing.
 */
export function buildFavelaWorld(built, streets, edge = null, onFoot) {
  const favelas = planFavelas(built, streets)
  const city = cityMask(built, streets)
  const plan = { ...favelas, roads: [...favelas.roads], pads: [...favelas.pads], areas: [...favelas.areas] }
  let edgeArms = null, st = null
  if (edge) {
    // Santa Teresa's streets (landmarks/santaTeresa.js): one patch of finer ground along them all
    st = planSantaTeresaRoads({ built, why: edge.why, streets, city, existing: favelas.roads })
    plan.roads.push(...st.roads)
    plan.pads.push(...st.pads)
    if (st.roads.length) plan.areas.push({ name: ST_AREA, edge: true, x: GUIMARAES.x, z: GUIMARAES.z, r: 0 })
    // the edge roads keep off its hill
    const avoid = (x, z, m) => city(x, z, m) || stArea(x, z, 20)
    const e = planEdgeRoads({ built, why: edge.why, streets, city: avoid, buildings: edge.buildings, existing: plan.roads })
    // each its own patch of finer ground
    for (const r of e.roads) {
      r.area = `${EDGE_AREA} ${r.id}`
      plan.areas.push({ name: r.area, edge: true, x: r.pts[0].x, z: r.pts[0].z, r: 0 })
    }
    plan.roads.push(...e.roads)
    plan.pads.push(...e.pads)
    edgeArms = new Set([...e.arms, ...st.arms])
  }
  const ground = buildFavelaGround(plan, (x, z) => city(x, z, 1) || onCoast(x, z))
  // the houses, their doors and street life only along the favelas' own roads (whose ids come first)
  const houses = planFavelaHouses(favelas, ground)
  // Santa Teresa's houses, walls, trees and lamps along its streets, now the ground is there to stand them on
  if (st) setSantaTeresa({ roads: st.roads, pads: st.pads, ...planSantaTeresa(st.roads, st.pads, ground, city) })
  const spots = planFavelaSpots(favelas, houses.doors)
  const life = planFavelaLife(favelas, houses, ground)
  const guardWalls = planGuardWalls(plan.roads, ground)
  const detail = planFavelaDetail(favelas, ground, houses, life, guardWalls)
  ground.setStairs([...detail.stairs, ...detail.homes.flatMap(({ stair }) => stair ? [stair] : [])], onFoot)
  world = { plan, edgeArms, edgeRoads: plan.roads.slice(favelas.roads.length + (st ? st.roads.length : 0)), ground, houses, spots, life, guardWalls, detail }
  return world
}
