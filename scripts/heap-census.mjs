// Rio-Revamp.md P0b: how much of the JS heap each planning step keeps alive. Runs the
// same plain-data planning City.jsx does at load, in Node, and prints the retained heap
// after each step (after a full GC), with the number of plain objects it holds. The game's
// full garbage collections take about 1 ms per MB of live heap on the P0 MacBook, so this
// is where hitches come from. Run: node --expose-gc scripts/heap-census.mjs
import { addSolid, addHall, groundAt } from '../src/world/collide.js'
import { planCity, planDetails, BUILD_HALF, blockSites } from '../src/world/buildings.js'
import { cityTop, cityFoot, cityPlaza } from '../src/world/terrain.js'
import { planStreets, CELL } from '../src/world/streets.js'
import { planCoast } from '../src/world/coast.js'
import { buildFavelaWorld } from '../src/world/favelas/favelaWorld.js'
import { planStreetProps } from '../src/world/streetProps.js'
import { landmarks } from '../src/world/landmarks/landmarks.js'
import { fort } from '../src/world/landmarks/fort.js'
import { port } from '../src/world/landmarks/port.js'
import { historic } from '../src/world/landmarks/historic.js'
import { colombo } from '../src/world/landmarks/colombo.js'
import { gabinete } from '../src/world/landmarks/gabinete.js'
import { lapa } from '../src/world/landmarks/lapa.js'
import { cinelandia } from '../src/world/landmarks/cinelandia.js'
import { flamengo } from '../src/world/landmarks/flamengo.js'
import { airport } from '../src/world/landmarks/airport.js'
import { planInteriors } from '../src/interiors/interiorPlan.js'
import { buildTrafficNet } from '../src/traffic/trafficNet.js'
import { terrainGrid } from '../src/world/terrainGrid.js'

if (!global.gc) throw new Error('run with node --expose-gc')
const keep = []
let before = 0
const heap = () => { global.gc(); global.gc(); return process.memoryUsage().heapUsed / 1e6 }
// rough count of the plain objects and arrays reachable from x (not typed arrays' contents)
function census(x) {
  const seen = new Set()
  const stack = [x]
  while (stack.length) {
    const o = stack.pop()
    if (o === null || typeof o !== 'object' || seen.has(o) || ArrayBuffer.isView(o)) continue
    seen.add(o)
    if (o instanceof Map) { for (const [k, v] of o) { stack.push(k, v) } continue }
    if (o instanceof Set) { for (const v of o) stack.push(v); continue }
    for (const k in o) stack.push(o[k])
  }
  return seen.size
}
function step(name, fn) {
  const t0 = performance.now()
  const out = fn()
  keep.push(out)
  const now = heap()
  const n = out && typeof out === 'object' ? census(out) : 0
  console.log(`${name.padEnd(28)} +${(now - before).toFixed(1).padStart(6)} MB  ${String(n).padStart(9)} objects  ${(performance.now() - t0).toFixed(0).padStart(6)} ms`)
  before = now
  return out
}

before = heap()
console.log(`${'baseline (modules)'.padEnd(28)} ${before.toFixed(1).padStart(7)} MB`)
step('terrainGrid', () => terrainGrid())
const plan = step('planCity', () => {
  const plan = planCity()
  for (const i of plan.plazas) cityPlaza[i] = CELL.square
  for (const i of plan.forecourts) cityPlaza[i] = CELL.forecourt
  for (const { i, top } of plan.blocks) { cityTop[i] = top; cityFoot[i] = BUILD_HALF * 2 }
  return plan
})
step('building solids', () => { for (const b of plan.buildings) addSolid(b.groundBox.x, b.groundBox.z, b.groundBox.sx, b.groundBox.sz, b.ry || 0, b.floorY + b.height, 'building') })
const details = step('planDetails', () => planDetails(plan.buildings))
const streets = step('planStreets', () => planStreets(cityTop, cityPlaza))
const coast = step('planCoast', () => planCoast(streets))
const favelas = step('buildFavelaWorld', () => buildFavelaWorld(cityTop, streets, { why: blockSites().why, buildings: plan.buildings }))
const props = step('planStreetProps', () => planStreetProps(plan, details, streets, favelas.edgeArms))
step('prop solids', () => { for (const s of props.solids) addSolid(s.x, s.z, s.sx, s.sz, s.ry, s.top, 'prop') })
step('landmarks (rides)', () => landmarks())
step('fort, port, historic', () => [fort(), port(), historic()])
step('colombo, gabinete', () => { for (const h of [colombo(), gabinete()]) addHall(h.hall); return [colombo(), gabinete()] })
step('lapa, cinelandia', () => [lapa(), cinelandia()])
step('flamengo, airport', () => [flamengo(), airport()])
step('planInteriors', () => planInteriors(details.storefronts, plan.buildings, (x, z) => groundAt(x, z)))
step('buildTrafficNet', () => buildTrafficNet(streets, coast))
console.log(`${'total'.padEnd(28)} ${heap().toFixed(1).padStart(7)} MB`)
