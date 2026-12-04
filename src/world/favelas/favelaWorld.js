// The favelas' streets and ground, planned once by City.jsx from the city's
// blocks and streets; collide.js stands the rider on them, Terrain.jsx cuts
// the mesh away under them, favelaMeshes.js draws them, and the houses'
// doors become delivery addresses.
import { planFavelas, cityMask, onCoast } from './favelaPlan.js'
import { buildFavelaGround } from './favelaGround.js'
import { planFavelaHouses } from './favelaHouses.js'
import { planFavelaSpots } from './favelaSpots.js'
import { planFavelaLife } from './favelaLife.js'

let world = null
export const favelaWorld = () => world

/** Plan the favelas' streets and ground (`built`: one entry per city block, `streets`: planStreets()). */
export function buildFavelaWorld(built, streets) {
  const plan = planFavelas(built, streets)
  const city = cityMask(built, streets)
  const ground = buildFavelaGround(plan, (x, z) => city(x, z, 1) || onCoast(x, z))
  const houses = planFavelaHouses(plan, ground)
  world = { plan, ground, houses, spots: planFavelaSpots(plan, houses.doors), life: planFavelaLife(plan, houses, ground) }
  return world
}
