// Delivery stops are derived from the existing storefront plan. This planner
// uses no random stream, so the city and its addresses stay stable.
import { SHOP_KIND, SHOPS, BUILDING_NAMES } from '../world/buildings.js'
import { CITY } from '../world/terrain.js'
import { streetNames } from '../world/streetSigns.js'
import { onSeafront } from '../world/coast.js'
import { roomLayout, roomToWorld } from '../interiors/interiorPlan.js'

export const ALLOWED_DISTRICTS = ['copacabana', 'ipanema', 'leblon', 'botafogo', 'flamengo', 'centro', 'lapa', 'saude']
export const CARGO_BY_NAME = Object.fromEntries([
  [['COMIDA A KILO', 'LANCHONETE DA TIA', 'PASTELARIA', 'PADARIA', 'CAFÉ DA ESQUINA', 'TAPIOCARIA', 'CHURRASQUINHO'], 'fragile'],
  [['SUCOS NATURAIS', 'BAR DO ZECA', 'BOTEQUIM', 'ÁGUA DE COCO'], 'drinks'],
  [['PIZZARIA'], 'pizza'],
  [['AÇAÍ', 'SORVETERIA'], 'frozen'],
  [['FARMÁCIA', 'DROGARIA'], 'parcel'],
  [['MERCADINHO', 'HORTIFRUTI', 'AÇOUGUE'], 'groceries'],
].flatMap(([names, cargo]) => names.map((name) => [name, cargo])))

const CELL = 32
const key = (x, z) => `${Math.floor(x / CELL)},${Math.floor(z / CELL)}`

function solidIndex(solids) {
  const grid = new Map()
  for (const box of solids) {
    const radius = Math.hypot(box.sx, box.sz) / 2 + 1
    const c0 = Math.floor((box.x - radius) / CELL), c1 = Math.floor((box.x + radius) / CELL)
    const r0 = Math.floor((box.z - radius) / CELL), r1 = Math.floor((box.z + radius) / CELL)
    for (let c = c0; c <= c1; c++) for (let r = r0; r <= r1; r++) {
      const k = `${c},${r}`
      if (!grid.has(k)) grid.set(k, [])
      grid.get(k).push(box)
    }
  }
  return grid
}

export function clearOfSolids(point, boxes, clearance = 1) {
  for (const b of boxes) {
    const dx = point.x - b.x, dz = point.z - b.z
    const c = Math.cos(b.ry || 0), s = Math.sin(b.ry || 0)
    const x = dx * c - dz * s, z = dx * s + dz * c
    const ox = Math.max(Math.abs(x) - b.sx / 2, 0)
    const oz = Math.max(Math.abs(z) - b.sz / 2, 0)
    if (ox * ox + oz * oz < clearance * clearance) return false
  }
  return true
}

function address(x, z, district, names) {
  if (onSeafront(x, z, 6)) {
    if (district === 'copacabana') return 'Av. Atlântica'
    if (district === 'leblon') return 'Av. Delfim Moreira'
    if (district === 'ipanema') return 'Av. Vieira Souto'
  }
  const c = Math.max(0, Math.min(names.ns.length - 1, Math.round((x - CITY.x0) / CITY.cell)))
  const r = Math.max(0, Math.min(names.ew.length - 1, Math.round((z - CITY.z0) / CITY.cell)))
  return Math.abs(x - CITY.x0 - c * CITY.cell) < Math.abs(z - CITY.z0 - r * CITY.cell) ? names.ns[c] : names.ew[r]
}

/** Build stable pickup and drop-off spots from planned storefronts. */
export function planSpots({ details, streets, districtAt, solids = [], interiors = [] }) {
  const pickups = [], dropoffs = []
  const rooms = new Map(interiors.map((r) => [r.id, r]))
  const names = streetNames(streets)
  const index = solidIndex(solids)
  const chosen = { pickup: new Map(), dropoff: new Map() }
  const nearChosen = (point, kind, radius) => {
    const c = Math.floor(point.x / CELL), r = Math.floor(point.z / CELL)
    for (let dc = -1; dc <= 1; dc++) for (let dr = -1; dr <= 1; dr++) {
      for (const p of chosen[kind].get(`${c + dc},${r + dr}`) || []) {
        if (Math.hypot(p.x - point.x, p.z - point.z) < radius) return true
      }
    }
    return false
  }
  for (let i = 0; i < details.storefronts.length; i++) {
    const s = details.storefronts[i]
    const pickupName = SHOPS[s.slot]?.[0]
    const pickup = !s.closed && CARGO_BY_NAME[pickupName]
    const dropoff = s.kind === SHOP_KIND.lobby && Number.isInteger(s.name)
    if (!pickup && !dropoff) continue
    const district = districtAt(s.x, s.z)
    if (!ALLOWED_DISTRICTS.includes(district)) continue
    const nx = Math.sin(s.ry), nz = Math.cos(s.ry)
    const base = { x: s.x + nx * ((s.kerb ?? 3.4) + 1.2), z: s.z + nz * ((s.kerb ?? 3.4) + 1.2) }
    let stop = null
    for (const shift of [0, -2, 2, -4, 4]) {
      const p = { x: base.x + nz * shift, z: base.z - nx * shift }
      if (!clearOfSolids(p, index.get(key(p.x, p.z)) || [])) continue
      if (nearChosen(p, pickup ? 'pickup' : 'dropoff', pickup ? 10 : 25)) continue
      stop = p
      break
    }
    if (!stop) continue
    const chosenList = chosen[pickup ? 'pickup' : 'dropoff']
    if (!chosenList.has(key(stop.x, stop.z))) chosenList.set(key(stop.x, stop.z), [])
    chosenList.get(key(stop.x, stop.z)).push(stop)
    const spot = {
      id: `${pickup ? 'p' : 'd'}:${i}`, kind: pickup ? 'pickup' : 'dropoff',
      name: pickup ? pickupName : BUILDING_NAMES[s.name],
      street: address(stop.x, stop.z, district, names), district,
      door: { x: s.x, z: s.z }, stop, facing: s.ry,
    }
    if (pickup) {
      spot.shopKind = s.kind
      spot.cargo = CARGO_BY_NAME[pickupName]
      // a shop you can walk into: the order is collected at its counter, on foot
      const room = rooms.get(i)
      if (room) {
        const { point } = roomLayout(room)
        spot.inside = roomToWorld(room, point.x, 0, point.d)
        spot.room = room.id
      }
      pickups.push(spot)
    }
    else dropoffs.push(spot)
  }
  return { pickups, dropoffs }
}
