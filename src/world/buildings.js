// The city's buildings as plain data: where each one stands, how tall it is,
// its style and the bits that stick out of it (balconies, awnings, signs, AC
// units, rooftop machine rooms and water tanks). No three.js here, so it can
// be tested in Node; buildingMeshes.js turns the plan into instanced meshes.
//
// Every city block is lined with buildings wall to wall, the way Rio's South
// Zone is built: the rows along the block's north and south sides own the
// corners, the east and west rows fill in between, and what is left in the
// middle is a light well. The construction (rows, storey heights, the four
// street styles and their parts) follows delivery-game's buildings.ts; what
// goes where follows the real neighbourhoods:
//  - Copacabana: an almost unbroken wall of 9-13 storey 1940s-70s apartment
//    buildings, nearly all with shops underneath, concrete marquises over the
//    sidewalk and window AC units everywhere. Taller, whiter, balconied blocks
//    face the beach along Avenida Atlântica.
//  - Ipanema and Leblon: 7-12 storeys, glass balconies, lobbies behind iron
//    fences, penthouses (coberturas) set back on the roof.
//  - Lagoa: taller towers with balconies round the lagoon.
//  - Botafogo / Humaitá and Gávea / Jardim Botânico: towers mixed with older
//    two-storey shops and tile-roofed houses.
//  - Next to the favelas: unfinished brick and concrete, blue water tanks.
import { heightAt, coastZ, inland, cityAllowed, rowKey, rioAt, runwayDist, SANTOS_DUMONT, landmarkBlock, favelaAt, lagoaE, lagoaShoreDist, jockeyE, jardimDist, slopeAt, mulberry32, CITY, cityCols, cityRows } from './terrain.js'
import { onSeafront, toCoast, spanAt, coastPoint, coastAxes, SPANS, N } from './coast.js'
import { SIDEWALK, BUILD_HALF, blockEdges, roadHalfNS } from './streetGrid.js'

export const GROUND_FLOOR = 3.4
export const UPPER_FLOOR = 3.0
export const PARAPET = 0.45
/** Streets and their sidewalks take each block's edges (streetGrid.js); buildings fill the rest. */
export { SIDEWALK, BUILD_HALF }

export const STYLE = { apartment: 0, shop: 1, house: 2, raw: 3, penthouse: 4 }
export const GROUND = { lobby: 0, shops: 1, house: 2, raw: 3 }
/** Faces of an axis-aligned building, as bits of its street mask. */
export const FACES = [
  { bit: 1, nx: 1, nz: 0 },
  { bit: 2, nx: -1, nz: 0 },
  { bit: 4, nx: 0, nz: 1 },
  { bit: 8, nx: 0, nz: -1 },
]
const faceBit = (nx, nz) => (nx > 0.5 ? 1 : nx < -0.5 ? 2 : nz > 0.5 ? 4 : 8)

/** How far ground floors with shops or a lobby are set back under the floors above. */
export const GROUND_INSET = 0.4
/** Height of a shop's opening; the fascia with its sign runs above it. */
export const SHOP_OPENING = 2.75

/** Shop kinds: what a shopfront and the room behind it look like (buildingMeshes.js). */
export const SHOP_KIND = { bar: 0, bakery: 1, pharmacy: 2, grocer: 3, store: 4, fashion: 5, salon: 6, lobby: 7, garage: 8 }
/**
 * The shop names on the sign atlas, in slot order, and the kind of shop each
 * is, so a PADARIA really is a bakery. Invented, generic names; none is a
 * real business, so keep it that way when adding more.
 */
export const SHOPS = [
  ['BAR DO ZECA', 'bar'], ['PADARIA', 'bakery'], ['AÇAÍ', 'bakery'], ['LANCHONETE DA TIA', 'bakery'],
  ['MERCADINHO', 'grocer'], ['FARMÁCIA', 'pharmacy'], ['CAFÉ DA ESQUINA', 'bakery'], ['SALÃO DA LU', 'salon'],
  ['SUCOS NATURAIS', 'bakery'], ['PASTELARIA', 'bakery'], ['AÇOUGUE', 'grocer'], ['MOTO PEÇAS', 'store'],
  ['CHAVEIRO', 'store'], ['PAPELARIA', 'store'], ['HORTIFRUTI', 'grocer'], ['COMIDA A KILO', 'bakery'],
  ['PIZZARIA', 'bar'], ['SORVETERIA', 'bakery'], ['LAVANDERIA', 'salon'], ['BARBEARIA', 'salon'],
  ['CONSERTO DE CELULAR', 'store'], ['ÓTICA', 'store'], ['PET SHOP', 'store'], ['BOTEQUIM', 'bar'],
  ['TAPIOCARIA', 'bakery'], ['CALÇADOS', 'fashion'], ['FLORICULTURA', 'grocer'], ['MODA PRAIA', 'fashion'],
  ['CHURRASQUINHO', 'bar'], ['ÁGUA DE COCO', 'bar'], ['LIVRARIA', 'store'], ['DROGARIA', 'pharmacy'],
]
/** The sign slot of the pizzerias: a bar on the street (tables outside), but its own room inside. */
export const PIZZA_SLOT = SHOPS.findIndex(([name]) => name === 'PIZZARIA')
/**
 * Shops you can walk into (src/interiors/): the botecos, pizzerias, padarias and lanchonetes, and pharmacies.
 * Their rooms reach deeper into the building (`WALK_IN_DEPTH`) than the others' (`ROOM_DEPTH`).
 */
export const walkInKind = (slot) => {
  if (slot === PIZZA_SLOT) return 'pizzeria'
  const kind = SHOPS[slot]?.[1]
  return kind === 'bar' ? 'boteco' : kind === 'bakery' ? 'padaria' : kind === 'pharmacy' ? 'farmacia' : null
}
export const ROOM_DEPTH = 4
export const WALK_IN_DEPTH = 7
/** Number of shop signs in the sign atlas (buildingMeshes.js paints them). */
export const SIGN_COUNT = SHOPS.length
/**
 * Building names for the metal letters over apartment entrances, the way
 * Copacabana's buildings each carry one. Invented and generic, like the shop
 * names. The last slot of the name atlas is the GARAGEM sign.
 */
export const BUILDING_NAMES = [
  'EDIFÍCIO ATLÂNTICO', 'EDIFÍCIO SOLAR DO MAR', 'EDIFÍCIO GUANABARA', 'EDIFÍCIO MARAJOARA',
  'EDIFÍCIO ITAPUÃ', 'EDIFÍCIO JANAÍNA', 'EDIFÍCIO TAMOIO', 'EDIFÍCIO PRAIA AZUL',
  'EDIFÍCIO SÃO JORGE', 'EDIFÍCIO VILA RICA', 'EDIFÍCIO IPÊ AMARELO', 'EDIFÍCIO ESTRELA DO MAR',
  'EDIFÍCIO PORTO BELO', 'EDIFÍCIO MARIA LUÍSA', 'EDIFÍCIO BELA VISTA', 'EDIFÍCIO ARAGUAIA',
  'EDIFÍCIO CORAL', 'EDIFÍCIO IRACEMA', 'EDIFÍCIO SOL NASCENTE', 'EDIFÍCIO MIRANTE',
  'EDIFÍCIO CAIÇARA', 'EDIFÍCIO ÂNCORA', 'ED. VENTO SUL', 'ED. JACARANDÁ',
  'ED. CONCHA AZUL', 'ED. PALMEIRAS', 'ED. ONDA BRANCA', 'ED. PEDRA DO SOL',
  'ED. RECANTO', 'ED. MAR AZUL', 'ED. GAIVOTA',
]
export const GARAGE_SLOT = BUILDING_NAMES.length
export const NAME_COUNT = BUILDING_NAMES.length + 1

/** Ground-floor wall finishes: paint, polished granite, beige stone, white tile. */
export const CLADDING = { paint: 0, granite: 1, stone: 2, tile: 3 }

// Base wall colours from delivery-game and Rio's pale apartment palette.
// Keep the original tile roll for the base colour. facadeAt picks the applied finish separately.
const PAINT = [0xf2c14e, 0xe9785b, 0x4fa3a5, 0x7fb7e6, 0xf4e9d4, 0xe8a0b0, 0x8fc97a, 0xd9603b, 0xf3f0e8, 0x5b7fb5, 0xc9b28a, 0xa67cc0, 0xf6d98a, 0x6fbf9a]
const APARTMENT_PAINT = [0xf3f0e8, 0xe9e2d0, 0xd8e6e8, 0xf1dcc4, 0xcfd8dc, 0xf0e6b8, 0xe8d9c4, 0xdcd6cc, 0xf4ece0]
const PASTILHA = [0x9cc3d5, 0xa9cfb4, 0xdccaa5, 0xb8c4cc, 0xe0d6c2, 0xc7d9d0]
const ACCENT = [0x2f7f86, 0xc0563d, 0x355c9a, 0xd9a03b, 0x4c8a5a, 0x7a4f8f]
const BRICK = [0xa9623f, 0xb86f4a, 0x9c5a3a, 0xb0683f]
export const SHUTTER = [0x9aa0a6, 0x3f6fb0, 0x3d8b63, 0x8c5a3c, 0xcfd2d4, 0xb8442e, 0x6d7a80]
const SHOP_FRAME = [0xb8bcc0, 0x2b2b2b, 0xc9cdd0, 0x3a3f45]
const AWNING = [0xd62828, 0x1f8a4c, 0x1d6fb8, 0xf7c600, 0xef7b22, 0x2b2b2b]
const GLASS_RAIL = [0x8fbdb6, 0x9fb8c4, 0x7fa8b0]
const TRIM_WHITE = 0xf7f4ec
const CONCRETE = 0x9a968e
const MARQUISE = 0xd6d0c4
const WATER_TANK = 0x2b6fd6
const AC_UNIT = 0xdedbd2
const DARK = 0x2b2b2b
const ROOF_TILE = 0xb4532a
const PLANTER = 0x3d7d33
const LOBBY_FRAME = [0x6b4a2f, 0x1c1c1c, 0xb8bcc0]
const LETTERS = [0xc9a646, 0xc9a646, 0xb8902f, 0x161616, 0x161616, 0xc0c4c8] // mostly brass and black: they read against pale and dark walls alike
const FENCE = [0x161616, 0xe8e8e8, 0x1f3d2b]
const BUSH = [0x2f6b2c, 0x3d7d33, 0x4c8a3a, 0x2a5f2f]
const PLANTER_BOX = [0x8a857c, 0x5a5550, 0xb0a898]

/**
 * What each neighbourhood builds. `mix` is the chance of each street style,
 * `floors` the apartment storeys (including the ground floor), and the rest
 * are chances per apartment building.
 */
const DISTRICTS = {
  copacabana: { mix: { apartment: 0.86, shop: 0.14 }, floors: [9, 13], spread: 2, shops: 0.85, marquise: 0.55, balcony: 0.35, glass: 0.15, ac: 0.3, tile: 0.3, penthouse: 0.15, fence: 0.15, tall: 0 },
  ipanema: { mix: { apartment: 0.8, shop: 0.15, house: 0.05 }, floors: [7, 12], spread: 3, shops: 0.45, marquise: 0.15, balcony: 0.75, glass: 0.6, ac: 0.1, tile: 0.15, penthouse: 0.5, fence: 0.6, tall: 0.05 },
  leblon: { mix: { apartment: 0.78, shop: 0.16, house: 0.06 }, floors: [6, 11], spread: 3, shops: 0.5, marquise: 0.15, balcony: 0.75, glass: 0.6, ac: 0.1, tile: 0.15, penthouse: 0.5, fence: 0.6, tall: 0.05 },
  lagoa: { mix: { apartment: 1 }, floors: [10, 17], spread: 4, shops: 0.1, marquise: 0, balcony: 0.9, glass: 0.7, ac: 0.05, tile: 0.2, penthouse: 0.55, fence: 0.7, tall: 0.1 },
  botafogo: { mix: { apartment: 0.55, shop: 0.25, house: 0.2 }, floors: [6, 14], spread: 4, shops: 0.6, marquise: 0.3, balcony: 0.5, glass: 0.4, ac: 0.2, tile: 0.2, penthouse: 0.25, fence: 0.35, tall: 0.1 },
  gavea: { mix: { apartment: 0.45, shop: 0.2, house: 0.35 }, floors: [4, 10], spread: 3, shops: 0.4, marquise: 0.1, balcony: 0.6, glass: 0.5, ac: 0.15, tile: 0.1, penthouse: 0.3, fence: 0.5, tall: 0.05 },
  // Flamengo: a wall of 1930s–60s apartment buildings, Art Deco among them, facing the Aterro
  flamengo: { mix: { apartment: 0.86, shop: 0.14 }, floors: [8, 14], spread: 3, shops: 0.55, marquise: 0.35, balcony: 0.4, glass: 0.2, ac: 0.3, tile: 0.25, penthouse: 0.2, fence: 0.4, tall: 0.1 },
  // the centre: office towers over shops, older five- to ten-storey blocks between them
  centro: { mix: { apartment: 0.72, shop: 0.28 }, floors: [7, 22], spread: 9, shops: 0.92, marquise: 0.45, balcony: 0.05, glass: 0.1, ac: 0.45, tile: 0.1, penthouse: 0.05, fence: 0.05, tall: 0.35 },
  // Lapa and Glória: two- and three-storey sobrados with bars and shops underneath, the odd apartment block
  lapa: { mix: { shop: 0.5, house: 0.3, apartment: 0.2 }, floors: [3, 8], spread: 3, shops: 0.75, marquise: 0.1, balcony: 0.35, glass: 0, ac: 0.25, tile: 0.05, penthouse: 0, fence: 0.1, tall: 0 },
  // Saúde and Gamboa: the old port's low colonial houses
  saude: { mix: { house: 0.5, shop: 0.38, raw: 0.12 }, floors: [2, 4], spread: 1, shops: 0.5, marquise: 0, balcony: 0.2, glass: 0, ac: 0.15, tile: 0, penthouse: 0, fence: 0.1, tall: 0 },
  hillside: { mix: { raw: 0.45, shop: 0.25, house: 0.2, apartment: 0.1 }, floors: [3, 5], spread: 1, shops: 0.5, marquise: 0, balcony: 0.2, glass: 0, ac: 0.15, tile: 0, penthouse: 0, fence: 0.2, tall: 0 },
}
/** The row facing the sea on Avenida Atlântica, Vieira Souto and Delfim Moreira. */
const SEAFRONT = { floors: [10, 15], shops: 0.3, marquise: 0.2, balcony: 0.85, glass: 0.5, ac: 0.08, penthouse: 0.35, fence: 0.4 }

/** Which neighbourhood a point is in, for the buildings' look. */
export function districtAt(x, z) {
  if (favelaAt(x, z, 55)) return 'hillside' // just the streets climbing into a favela
  if (lagoaE(x, z) < 2.3) return 'lagoa'
  if (z < -620 && x > 1250) return downtownDistrict(x, z)
  if (z < -620) return x > -150 ? 'botafogo' : 'gavea'
  if (x > -60) return 'copacabana'
  if (x > -950) return 'ipanema'
  return 'leblon'
}

// North-east along the bay, the nearest of these real places says which neighbourhood a block is in
const DOWNTOWN = [
  ['botafogo', -22.9445, -43.1830], ['botafogo', -22.9500, -43.1880], ['botafogo', -22.9380, -43.1900],
  ['flamengo', -22.9340, -43.1745], ['flamengo', -22.9280, -43.1760], ['flamengo', -22.9230, -43.1790],
  ['lapa', -22.9135, -43.1800], ['lapa', -22.9180, -43.1770], ['lapa', -22.9200, -43.1820],
  ['centro', -22.9090, -43.1760], ['centro', -22.9040, -43.1770], ['centro', -22.9010, -43.1800], ['centro', -22.9060, -43.1830], ['centro', -22.9000, -43.1760],
  ['saude', -22.8975, -43.1850], ['saude', -22.8960, -43.1920], ['saude', -22.8990, -43.1960],
  ['botafogo', -22.9100, -43.1980], ['botafogo', -22.9040, -43.1960], // Cidade Nova, Catumbi, Estácio: mixed, like Botafogo
].map(([d, lat, lon]) => ({ d, ...rioAt(lat, lon) }))
function downtownDistrict(x, z) {
  let best = 'botafogo', bd = Infinity
  for (const p of DOWNTOWN) {
    const d = (x - p.x) ** 2 + (z - p.z) ** 2
    if (d < bd) { bd = d; best = p.d }
  }
  return best
}

const WIDTH = {
  apartment: [8.5, 5.5],
  shop: [5.5, 3.5],
  house: [6, 3],
  raw: [5, 3],
}

function pickStyle(mix, r) {
  let acc = 0
  for (const k in mix) {
    acc += mix[k]
    if (r < acc) return k
  }
  return 'apartment'
}

const pick = (rnd, arr) => arr[Math.floor(rnd() * arr.length)]
const between = (rnd, [a, b]) => a + Math.floor(rnd() * (b - a + 1))

/** Metres inland from the shoreline a block's middle must be to be a square: past the avenue and the first two rows of blocks. */
const SQUARE_INLAND = 220

/** Why a block of the city grid isn't built on (blockSites().why). */
export const WHY = { built: 0, sea: 1, park: 2, favela: 3, hill: 4, seafront: 5 }
let SITES = null
/**
 * Which blocks of the city grid are built on: { kind: Uint8Array (1 built), why: Uint8Array (WHY) }, worked out once
 * from the terrain alone, so the ground's colours (terrainColor.js, before City plans anything) can follow the city.
 * Each block is taken where the ground is low and gentle enough, clear of the beach, the lagoon's park, the
 * Jockey Club, the botanical garden and the favelas. Then, so the city reads as one place and not a grid with
 * holes: a hole a block wide in the middle of the city is built on where the ground is only a little steeper or
 * higher (as Rio builds), and a lone block, or one that only touches the rest at a corner, out on the hillside is
 * left to the forest.
 */
export function blockSites() {
  if (SITES) return SITES
  const n = cityCols * cityRows
  const kind = new Uint8Array(n), why = new Uint8Array(n), soft = new Uint8Array(n)
  for (let r = 0; r < cityRows; r++) {
    for (let c = 0; c < cityCols; c++) {
      const i = r * cityCols + c
      const x = CITY.x0 + (c + 0.5) * CITY.cell
      const z = CITY.z0 + (r + 0.5) * CITY.cell
      const d = inland(x, z)
      why[i] = d < 88 ? WHY.sea
        : !cityAllowed(x, z) ? WHY.hill
        : runwayDist(x, z) < SANTOS_DUMONT.reach || landmarkBlock(x, z) || lagoaShoreDist(x, z) < 62 || jockeyE(x, z) < 1.5 || jardimDist(x, z) < 40 ? WHY.park
        : favelaAt(x, z, 40) ? WHY.favela : WHY.built
      if (why[i] !== WHY.built) continue
      const h = heightAt(x, z), slope = slopeAt(x, z)
      if (h < 0.5) { why[i] = WHY.sea; continue }
      if (onSeafrontBlock(x, z, blockEdges(c, r))) { why[i] = WHY.seafront; continue } // the beach and avenue come first
      if (h > 16 || slope > 0.12) {
        why[i] = WHY.hill
        soft[i] = h <= 24 && slope <= 0.2 ? 1 : 0
        continue
      }
      kind[i] = 1
    }
  }
  const at = (c, r) => (c >= 0 && r >= 0 && c < cityCols && r < cityRows ? kind[r * cityCols + c] : 0)
  const n4 = (c, r) => at(c - 1, r) + at(c + 1, r) + at(c, r - 1) + at(c, r + 1)
  const n8 = (c, r) => n4(c, r) + at(c - 1, r - 1) + at(c + 1, r - 1) + at(c - 1, r + 1) + at(c + 1, r + 1)
  // fill the holes
  for (let pass = 0; pass < 2; pass++) {
    const add = []
    for (let r = 0; r < cityRows; r++) {
      for (let c = 0; c < cityCols; c++) {
        const i = r * cityCols + c
        if (kind[i] || !soft[i]) continue
        const across = (at(c - 1, r) && at(c + 1, r)) || (at(c, r - 1) && at(c, r + 1))
        if (n4(c, r) >= 3 || (across && n8(c, r) >= 5)) add.push(i)
      }
    }
    for (const i of add) { kind[i] = 1; why[i] = WHY.built }
  }
  // and prune the strays
  for (let pass = 0; pass < 2; pass++) {
    const drop = []
    for (let r = 0; r < cityRows; r++) {
      for (let c = 0; c < cityCols; c++) {
        const i = r * cityCols + c
        if (!kind[i]) continue
        const k = n4(c, r)
        if ((k === 0 || (k === 1 && n8(c, r) <= 2)) && hillBeside(c, r) && !byTheSea(c, r)) drop.push(i)
      }
    }
    for (const i of drop) { kind[i] = 0; why[i] = WHY.hill }
  }
  // (the odd block between the beach and the rocks, at Arpoador or Posto 6, stays)
  function byTheSea(c, r) {
    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        const cc = c + dc, rr = r + dr
        if (cc < 0 || rr < 0 || cc >= cityCols || rr >= cityRows) continue
        const w = why[rr * cityCols + cc]
        if (w === WHY.sea || w === WHY.seafront) return true
      }
    }
    return false
  }
  function hillBeside(c, r) {
    for (const [dc, dr] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
      const cc = c + dc, rr = r + dr
      if (cc >= 0 && rr >= 0 && cc < cityCols && rr < cityRows && why[rr * cityCols + cc] === WHY.hill) return true
    }
    return false
  }
  SITES = { kind, why }
  return SITES
}

/**
 * Plan every building in the city. Deterministic: block (r, c) always draws
 * from the same random stream, so the city is identical on every load.
 * Returns { buildings, blocks: [{ i, top }], plazas: [i], forecourts: [i] }
 * where `i` indexes the city grid arrays in terrain.js. Forecourts are the
 * empty blocks between the last buildings and the seafront avenue, paved over.
 */
export function planCity() {
  const buildings = []
  const blocks = []
  const plazas = []
  const { kind: built, why } = blockSites()
  const taken = new Set()
  // first which blocks are built on and which are leafy squares; then the buildings
  const sites = new Map()
  for (let r = 0; r < cityRows; r++) {
    for (let c = 0; c < cityCols; c++) {
      const i = r * cityCols + c
      if (!built[i]) continue
      const x = CITY.x0 + (c + 0.5) * CITY.cell
      const z = CITY.z0 + (r + 0.5) * CITY.cell
      const d = inland(x, z)
      const edges = blockEdges(c, r)
      const rnd = mulberry32(rowKey(r) * 7919 + c * 104729 + 17) // one stream per block (its row in the old grid: rowKey)
      // which sides face the hills (a row there is the city's fringe: lower, houses, the odd empty lot)
      const hill = (cc, rr) => cc >= 0 && rr >= 0 && cc < cityCols && rr < cityRows && why[rr * cityCols + cc] === WHY.hill
      taken.add(i)
      sites.set(i, { x, z, d, edges, rnd, square: rnd() < 0.12, hill: { n: hill(c, r - 1), s: hill(c, r + 1), w: hill(c - 1, r), e: hill(c + 1, r) } })
    }
  }
  // The blocks behind the beach are all buildings, as in Rio: a square that
  // falls there moves up its column to the first block far enough inland.
  for (const [i, site] of sites) {
    if (!site.square || site.d >= SQUARE_INLAND) continue
    site.square = false
    for (let j = i - cityCols; j >= 0; j -= cityCols) {
      const s = sites.get(j)
      if (s && s.d >= SQUARE_INLAND && !s.square) {
        s.square = true
        break
      }
    }
  }
  for (const [i, { x, z, d, edges, rnd, square, hill }] of sites) {
    if (square) {
      plazas.push(i)
      continue
    }
    const start = buildings.length
    planBlock(buildings, rnd, x, z, edges, d < 175, hill)
    let top = 0
    for (let k = start; k < buildings.length; k++) top = Math.max(top, buildings[k].floorY + buildings[k].height)
    blocks.push({ i, top })
  }
  const forecourts = []
  const q = {}
  for (let r = 0; r < cityRows; r++) {
    for (let c = 0; c < cityCols; c++) {
      const i = r * cityCols + c
      if (taken.has(i)) continue
      toCoast(CITY.x0 + (c + 0.5) * CITY.cell, CITY.z0 + (r + 0.5) * CITY.cell, q)
      if (!q.ok || q.n < N.end - 70 || q.n > N.end + 50 || spanAt(q.t) < 0) continue
      forecourts.push(i)
    }
  }
  planSpill(buildings, built, why, plazas)
  const kind = new Uint8Array(cityCols * cityRows) // 1 built, 2 square, 3 forecourt
  for (const { i } of blocks) kind[i] = 1
  for (const i of plazas) kind[i] = 2
  for (const i of forecourts) kind[i] = 3
  bringFrontsToAvenue(buildings, kind)
  planSeafrontRow(buildings, kind)
  return { buildings, blocks, plazas, forecourts }
}

// ---- the seafront row ------------------------------------------------------------------
// Avenida Atlântica, Vieira Souto and Delfim Moreira are lined with one
// unbroken wall of tall apartment buildings, fronts on the sidewalk, broken
// only where a cross street comes down to the beach. The city grid is square
// to the axes and the bay curves, so this row follows the shore instead:
// each building is turned to face the sea (`ry`) and reaches back as far as
// the grid blocks behind it allow.

const ROW_DEPTH = [9, 26]
const BACK_LANE = 3.5 // left between the row's back walls and the blocks behind, for their sidewalk life
/** Half a cross street, its sidewalks included. */
const streetClear = (c) => roadHalfNS(c) + SIDEWALK

/** z of the avenue's inland edge (its city sidewalk's outer line) where it crosses x, or null off the seafront. */
function avenueEdgeZ(x) {
  const q = {}
  let z = coastZ(x) - N.end
  for (let i = 0; i < 6; i++) {
    toCoast(x, z, q)
    z -= (N.end - q.n) * 1.1
  }
  toCoast(x, z, q)
  return !q.ok || spanAt(q.t) < 0 || Math.abs(q.n - N.end) > 0.05 ? null : z
}

/**
 * Where a block already stands within a few metres of the avenue (too close
 * for a seafront building to fit in front), bring its sea-facing buildings
 * forward until their fronts meet the avenue's sidewalk.
 */
function bringFrontsToAvenue(buildings, kind) {
  for (const b of buildings) {
    if (b.nz !== 1 || b.ry) continue
    const front = b.z + b.sz / 2
    const c = Math.floor((b.x - CITY.x0) / CITY.cell), r = Math.floor((front + 6 - CITY.z0) / CITY.cell)
    if (kind[r * cityCols + c] !== 3) continue // a street runs in front: leave it
    const edges = [b.x - b.sx / 2 + 0.01, b.x + b.sx / 2 - 0.01].map(avenueEdgeZ)
    if (edges.some((z) => z === null)) continue
    const gap = Math.min(...edges) - front - 0.05
    if (gap <= 0.05 || gap >= ROW_DEPTH[0] + BACK_LANE) continue
    b.sz += gap
    b.z += gap / 2
    b.groundBox = { ...b.groundBox, sz: b.groundBox.sz + gap, z: b.groundBox.z + gap / 2 }
    b.baseY = Math.min(b.baseY, heightAt(b.x - b.sx / 2, front + gap) - 0.6, heightAt(b.x + b.sx / 2, front + gap) - 0.6)
    b.walk = N.end - N.sidewalk
    b.toAvenue = true
  }
}

function planSeafrontRow(out, kind) {
  const at = (c, r) => (c < 0 || r < 0 || c >= cityCols || r >= cityRows ? 0 : kind[r * cityCols + c])
  const cellOf = (x, z) => [Math.floor((x - CITY.x0) / CITY.cell), Math.floor((z - CITY.z0) / CITY.cell)]
  const q = {}, P = {}, A = {}

  // the cross streets that come down to the avenue: up from the avenue
  // through the forecourts until a block with buildings stands beside the line
  const streets = []
  for (let c = 0; c <= cityCols; c++) {
    const x = CITY.x0 + c * CITY.cell
    let z = coastZ(x) - N.end
    for (let i = 0; i < 6; i++) {
      toCoast(x, z, q)
      z -= (N.end - q.n) * 1.1
    }
    for (let r = cellOf(x, z)[1]; r >= 0; r--) {
      const a = at(c - 1, r), b = at(c, r)
      if (a === 1 || b === 1) {
        streets.push({ x, clear: streetClear(c) })
        break
      }
      if (a !== 3 && b !== 3) break
    }
  }
  // how far south of the grid a point must stay: a lane's width clear of the
  // sea-facing buildings behind it, and off any square
  const fronts = out.filter((b) => b.nz === 1 && !b.ry && avenueEdgeZ(b.x) !== null)
  const clearOfGrid = (x, z) => {
    for (const b of fronts) {
      if (Math.abs(x - b.x) < b.sx / 2 + 0.5 && z < b.z + b.sz / 2 + BACK_LANE && z > b.z - b.sz / 2 - 30) return false
    }
    let [c, r] = cellOf(x, z)
    while (at(c, r) === 3) r--
    return at(c, r) === 1 || z >= CITY.z0 + (r + 1) * CITY.cell
  }

  SPANS.forEach((span, si) => {
    const rnd = mulberry32(5003 + si * 977)
    const row = []
    coastPoint(span.t1 - 1, N.end, q)
    const endX = q.x
    let t = span.t0 + 1
    while (t < span.t1 - 1) {
      const wanted = WIDTH.apartment[0] + rnd() * WIDTH.apartment[1]
      let placed = null
      for (let d = ROW_DEPTH[1]; d >= ROW_DEPTH[0] && !placed; d -= 1) placed = fitRow(t, wanted, d)
      if (!placed) {
        t += 1
        continue
      }
      const { tm, width, depth } = placed
      coastAxes(tm, A)
      coastPoint(tm, N.end, P)
      const fx = P.x, fz = P.z
      const cx = fx + (A.nx * depth) / 2, cz = fz + (A.nz * depth) / 2
      const ry = Math.atan2(-A.nx, -A.nz) // local +z (the front) faces the sea
      let lowest = Infinity
      for (const s of [-1, 1]) for (const n of [0, depth]) lowest = Math.min(lowest, heightAt(fx + A.tx * s * width / 2 + A.nx * n, fz + A.tz * s * width / 2 + A.nz * n))
      const floorY = heightAt(fx, fz)
      const prof = DISTRICTS[districtAt(cx, cz)] || DISTRICTS.copacabana
      const block = { prof, blockFloors: between(rnd, prof.floors), seafront: true }
      const b = makeBuilding(rnd, block, 'apartment', { x: 0, z: 0, sx: width, sz: depth, nx: 0, nz: 1, mask: faceBit(0, 1), floorY, baseY: Math.min(lowest, floorY) - 0.6 })
      b.walk = N.end - N.sidewalk // the sidewalk out to the kerb is the avenue's
      b.ry = ry
      b.x = cx
      b.z = cz
      b.front = [fx + A.tx * width / 2, fz + A.tz * width / 2] // its front's east corner, to tell if the next one is flush
      row.push(b)
      toCoast(b.front[0], b.front[1], q)
      t = q.t
    }

    /**
     * Fit a building of about `wanted` metres frontage and `depth` deep,
     * starting at t: trimmed short of the next cross street, moved along past
     * the last one, and kept clear of the blocks behind. Null if it can't fit.
     */
    function fitRow(t0, wanted, depth) {
      let t = t0, width = wanted
      for (let tries = 0; tries < 4; tries++) {
        coastPoint(t, N.end, P)
        coastAxes(t, A)
        const room = (endX - P.x) / A.tx
        if (room < 6) return null
        if (room - width < WIDTH.apartment[0]) width = room
        const tm = t + (width / 2) * A.tx
        coastAxes(tm, A)
        coastPoint(tm, N.end, P)
        const corners = [-1, 1].flatMap((s) => [0, depth].map((n) => [P.x + A.tx * s * width / 2 + A.nx * n, P.z + A.tz * s * width / 2 + A.nz * n]))
        const xs = corners.map((p) => p[0])
        const x0 = Math.min(...xs), x1 = Math.max(...xs)
        const west = P.x - A.tx * width / 2 // the front's west corner
        const hit = streets.find((st) => x1 > st.x - st.clear && x0 < st.x + st.clear)
        if (hit === undefined) {
          if (!corners.every(([x, z]) => clearOfGrid(x, z))) return null
          return { tm, width, depth }
        }
        if (west < hit.x) {
          // the street is ahead: stop short of it, or give up if that leaves too little
          width -= (x1 - (hit.x - hit.clear)) / A.tx + 0.05
          if (width < 6) return null
        } else {
          // the street is behind (its corner leans back over it): start further along
          t += (hit.x + hit.clear - x0) / A.tx + 0.05
        }
      }
      return null
    }
    // ends of a run (next to a cross street or the end of the avenue) show their side walls
    // a side wall faces a street where the next building is a street's width
    // away (a narrow gap, where a fit failed, stays a blank party wall)
    const gapBefore = row.map((b, i) => (i > 0 ? Math.hypot(row[i - 1].front[0] - frontWest(b)[0], row[i - 1].front[1] - frontWest(b)[1]) : Infinity))
    row.forEach((b, i) => {
      const startGap = gapBefore[i] > 8
      const endGap = i === row.length - 1 || gapBefore[i + 1] > 8
      const local = { ...b, x: 0, z: 0 }
      if (startGap) local.mask |= faceBit(-1, 0)
      if (endGap) local.mask |= faceBit(1, 0)
      if (startGap || endGap) Object.assign(b, relocal(local, b))
      placeRotated(b)
      out.push(b)
    })
  })
}

/** The west corner of a seafront building's front wall. */
function frontWest(b) {
  return [b.front[0] - Math.cos(b.ry) * b.sx, b.front[1] + Math.sin(b.ry) * b.sx]
}

/** Recompute the parts of a building that depend on its street faces, keeping everything else. */
function relocal(local, b) {
  const groundBox = { x: 0, z: 0, sx: local.sx, sz: local.sz }
  if (local.inset) {
    for (const f of FACES) {
      if (!(local.mask & f.bit)) continue
      if (f.nx) { groundBox.sx -= GROUND_INSET; groundBox.x -= f.nx * GROUND_INSET / 2 }
      else { groundBox.sz -= GROUND_INSET; groundBox.z -= f.nz * GROUND_INSET / 2 }
    }
  }
  return { mask: local.mask, groundBox }
}

/** Turn a seafront building's local footprint (built about the origin) into the world. */
function placeRotated(b) {
  const g = b.groundBox
  b.localGround = { ...g }
  const c = Math.cos(b.ry), s = Math.sin(b.ry)
  b.groundBox = { x: b.x + g.x * c + g.z * s, z: b.z - g.x * s + g.z * c, sx: g.sx, sz: g.sz }
  delete b.front
}

/** Whether any of a block's build area falls on the seafront (with half a metre to spare). */
function onSeafrontBlock(cx, cz, { w, e, n, s }) {
  for (const x of [cx - w, (cx - w + cx + e) / 2, cx + e]) for (const z of [cz - n, (cz - n + cz + s) / 2, cz + s]) if (onSeafront(x, z, 0.5)) return true
  return false
}

/** Line block (cx, cz) with buildings out to its building lines `edges` ({ w, e, n, s }, metres from its middle). */
/**
 * Where the city meets the hills it doesn't stop at a grid line: across the last street, on hillside still
 * gentle enough, a broken row of houses and small shops faces back at the city, set into the slope, with gaps
 * where the forest comes down to the sidewalk (as in Gávea, Jardim Botânico, Humaitá). Each such block has its
 * own stream, so nothing else moves.
 */
const SPILL = { mix: { house: 0.55, raw: 0.15, shop: 0.3 }, floors: [2, 4], spread: 1, shops: 0.4, marquise: 0, balcony: 0.2, glass: 0, ac: 0.15, tile: 0.3, penthouse: 0, fence: 0.3, tall: 0,
  height: 30, slope: 0.3, gap: 0.35 }
function planSpill(out, built, why, plazas) {
  const squares = new Set(plazas)
  const city = (c, r) => c >= 0 && r >= 0 && c < cityCols && r < cityRows && built[r * cityCols + c] && !squares.has(r * cityCols + c)
  for (let r = 0; r < cityRows; r++) {
    for (let c = 0; c < cityCols; c++) {
      if (why[r * cityCols + c] !== WHY.hill) continue
      const sides = { n: city(c, r - 1), s: city(c, r + 1), w: city(c - 1, r), e: city(c + 1, r) }
      if (!sides.n && !sides.s && !sides.w && !sides.e) continue
      const cx = CITY.x0 + (c + 0.5) * CITY.cell, cz = CITY.z0 + (r + 0.5) * CITY.cell
      if (heightAt(cx, cz) > SPILL.height || slopeAt(cx, cz) > SPILL.slope) continue
      const rnd = mulberry32(rowKey(r) * 7919 + c * 104729 + 9001)
      const { w, e, n, s } = blockEdges(c, r)
      const block = { prof: SPILL, blockFloors: 3, seafront: false, spill: true }
      // a stretch of each side facing the city, never the whole of it
      const part = (len) => {
        const take = len * (0.45 + rnd() * 0.55)
        return [rnd() * (len - take), take]
      }
      const depth = [7, 10]
      if (sides.s) { const [o, l] = part(w + e); row(out, rnd, block, cx - w + o, cz + s, 1, 0, l, 0, 1, depth, false) }
      if (sides.n) { const [o, l] = part(w + e); row(out, rnd, block, cx - w + o, cz - n, 1, 0, l, 0, -1, depth, false) }
      // the east and west rows keep clear of the corners the others may take
      const sl = n + s - 22
      if (sl > 6) {
        if (sides.w) { const [o, l] = part(sl); row(out, rnd, block, cx - w, cz - n + 11 + o, 0, 1, l, -1, 0, depth, false) }
        if (sides.e) { const [o, l] = part(sl); row(out, rnd, block, cx + e, cz - n + 11 + o, 0, 1, l, 1, 0, depth, false) }
      }
    }
  }
}

/** The city's last row at the foot of a hill: lower, more houses and small shops, the odd lot left empty. */
const FRINGE = { mix: { house: 0.4, shop: 0.3, apartment: 0.3 }, gap: 0.2, floors: 0.5 }

function planBlock(out, rnd, cx, cz, edges, beachfront, hill = {}) {
  const district = districtAt(cx, cz)
  const prof = DISTRICTS[district]
  const seafront = beachfront && (district === 'copacabana' || district === 'ipanema' || district === 'leblon')
  const blockFloors = between(rnd, prof.floors) + (rnd() < prof.tall ? 6 : 0)
  const block = { prof, blockFloors, seafront: false }
  const { w, e, n, s } = edges
  const across = w + e, deep = n + s

  let dS = 9 + rnd() * 3
  let dN = 9 + rnd() * 3
  if (seafront) dS = 12
  let sideL = deep - dS - dN
  if (sideL < 6) {
    dS = s
    dN = n
    sideL = 0
  }
  const fringe = { prof: { ...prof, mix: FRINGE.mix }, blockFloors: Math.max(3, Math.round(blockFloors * FRINGE.floors)), seafront: false, fringe: true }
  const by = (side, b) => (hill[side] ? fringe : b)
  // south row (faces the sea side), north row; both own their corners
  row(out, rnd, by('s', { ...block, seafront }), cx - w, cz + s, 1, 0, across, 0, 1, [dS, dS], true)
  row(out, rnd, by('n', block), cx - w, cz - n, 1, 0, across, 0, -1, [dN, dN], true)
  if (sideL > 0) {
    const most = Math.min(across / 2, 11)
    row(out, rnd, by('w', block), cx - w, cz - n + dN, 0, 1, sideL, -1, 0, [7, most], false)
    row(out, rnd, by('e', block), cx + e, cz - n + dN, 0, 1, sideL, 1, 0, [7, most], false)
  }
}

/**
 * Fill a stretch of build line with buildings, wall to wall. (x0, z0) is the
 * start of the line, (ax, az) the unit direction along it, (nx, nz) the way
 * the fronts face (towards the street). The last building takes whatever is
 * left rather than leaving a sliver.
 */
function row(out, rnd, block, x0, z0, ax, az, length, nx, nz, depthRange, corners) {
  const { prof, seafront } = block
  let s = 0
  while (s < length - 0.01) {
    const style = seafront ? 'apartment' : pickStyle(prof.mix, rnd())
    const [minW, extra] = WIDTH[style]
    let width = minW + rnd() * extra
    if (length - s - width < minW) width = length - s
    const depth = depthRange[0] + rnd() * (depthRange[1] - depthRange[0])
    const along = s + width / 2
    const fx = x0 + ax * along, fz = z0 + az * along // middle of the front wall
    const bx = fx - nx * depth / 2, bz = fz - nz * depth / 2
    const sx = ax ? width : depth
    const sz = ax ? depth : width

    let mask = faceBit(nx, nz)
    const first = s < 0.01, last = s + width > length - 0.01
    if (corners && first) mask |= faceBit(-ax, -az)
    if (corners && last) mask |= faceBit(ax, az)
    if (block.fringe && !first && !last && rnd() < FRINGE.gap) { s += width; continue } // an empty lot
    if (block.spill && rnd() < SPILL.gap) { s += width; continue } // the forest down to the sidewalk

    let lowest = Infinity
    for (const [ox, oz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) lowest = Math.min(lowest, heightAt(bx + ox * sx / 2, bz + oz * sz / 2))
    const floorY = heightAt(fx, fz)

    out.push(makeBuilding(rnd, block, style, {
      x: bx, z: bz, sx, sz, nx, nz, mask,
      floorY, baseY: Math.min(lowest, floorY) - 0.6,
    }))
    if (block.fringe) out[out.length - 1].edge = 'fringe' // the city's last row at a hill's foot
    else if (block.spill) out[out.length - 1].edge = 'spill' // over the last street, on the hillside
    s += width
  }
}

function makeBuilding(rnd, block, style, b) {
  const { prof, seafront, blockFloors } = block
  const p = seafront ? { ...prof, ...SEAFRONT } : prof
  let floors
  if (style === 'apartment') {
    floors = seafront ? between(rnd, SEAFRONT.floors) : blockFloors + Math.round((rnd() - 0.5) * prof.spread)
    floors = Math.max(3, floors)
  } else if (style === 'shop') floors = 2 + Math.floor(rnd() * 3)
  else if (style === 'house') floors = 1 + Math.floor(rnd() * 2)
  else floors = 1 + Math.floor(rnd() * 3) + (prof === DISTRICTS.hillside ? 1 : 0)

  const apartment = style === 'apartment'
  const ground = apartment ? (rnd() < p.shops ? GROUND.shops : GROUND.lobby) : GROUND[style === 'shop' ? 'shops' : style]
  const tile = apartment && rnd() < prof.tile
  const wall = style === 'raw' ? pick(rnd, BRICK) : apartment ? pick(rnd, tile ? PASTILHA : APARTMENT_PAINT) : pick(rnd, PAINT)
  let accent
  if (apartment) accent = rnd() < 0.5 ? wall : pick(rnd, ACCENT)
  else if (style === 'shop') accent = rnd() < 0.7 ? TRIM_WHITE : pick(rnd, ACCENT)
  else accent = pick(rnd, ACCENT)

  const frontW = b.nx ? b.sz : b.sx
  const frontD = b.nx ? b.sx : b.sz
  // shops and lobbies sit back under the floors above, on every street side
  const inset = (apartment || style === 'shop') && (ground === GROUND.shops || ground === GROUND.lobby)
  const c = rnd()
  const cladding = !inset ? CLADDING.paint
    : ground === GROUND.lobby ? (c < 0.5 ? CLADDING.granite : c < 0.8 ? CLADDING.stone : CLADDING.paint)
    : c < 0.35 ? CLADDING.granite : c < 0.55 ? CLADDING.stone : c < 0.75 ? CLADDING.tile : CLADDING.paint
  const groundBox = { x: b.x, z: b.z, sx: b.sx, sz: b.sz }
  if (inset) {
    for (const f of FACES) {
      if (!(b.mask & f.bit)) continue
      if (f.nx) { groundBox.sx -= GROUND_INSET; groundBox.x -= f.nx * GROUND_INSET / 2 }
      else { groundBox.sz -= GROUND_INSET; groundBox.z -= f.nz * GROUND_INSET / 2 }
    }
  }
  const penthouse = apartment && floors >= 6 && frontW >= 8 && frontD >= 9 && rnd() < p.penthouse
  const bodyFloors = penthouse ? floors - 1 : floors
  const height = GROUND_FLOOR + (bodyFloors - 1) * UPPER_FLOOR + (style === 'house' ? 0 : PARAPET)

  return {
    ...b,
    style,
    styleId: STYLE[style],
    ground,
    inset,
    cladding,
    groundBox,
    floors: bodyFloors,
    height,
    wall,
    accent,
    tile,
    balcony: apartment && rnd() < p.balcony,
    rail: rnd() < p.glass ? pick(rnd, GLASS_RAIL) : rnd() < 0.5 ? TRIM_WHITE : wall,
    marquise: apartment && ground === GROUND.shops && rnd() < p.marquise,
    fence: ground === GROUND.lobby && rnd() < p.fence,
    shutters: rnd() < 0.5, // shop and house windows: some with painted wooden shutters
    ac: apartment ? p.ac : style === 'raw' ? 0.08 : 0.18,
    penthouse,
    seed: Math.floor(rnd() * 2147483000) + 1,
  }
}

// ---- the parts that stick out ------------------------------------------------

/** Front wall frame of face `f` of building `b`: middle of the wall, its width, the direction along it. */
function faceFrame(b, f) {
  const half = f.nx ? b.sx / 2 : b.sz / 2
  return { cx: b.x + f.nx * half, cz: b.z + f.nz * half, width: f.nx ? b.sz : b.sx, tx: f.nx ? 0 : 1, tz: f.nx ? 1 : 0 }
}

/** A box against a wall: `along` the wall from its middle, `out` from it (box centre), base at y. */
function faceBox(fr, f, along, out, y, len, h, depth, c) {
  return {
    x: fr.cx + fr.tx * along + f.nx * out, y, z: fr.cz + fr.tz * along + f.nz * out,
    sx: f.nx ? depth : len, sy: h, sz: f.nx ? len : depth, c,
  }
}

/** Upper-floor window bays across a wall, matching the facade shader. */
export function windowBays(style, width) {
  return Math.max(1, Math.floor(width / (style === 'apartment' ? 2.5 : 2.7)))
}
/** Ground-floor shop bays across a wall, matching the facade shader: { n, bayWidth }. */
export function shopBays(width) {
  const n = Math.max(1, Math.floor((width - 0.8) / 3.6))
  return { n, bayWidth: (width - 0.8) / n }
}

export const SHOP_SURROUND = { aluminium: 0, steel: 1, tile: 2 }

const positionKey = (x, z) => Math.imul(Math.round(x * 100), 0x9e3779b1) ^ Math.imul(Math.round(z * 100), 0x85ebca77)
function finishHash(key, salt) {
  let h = Math.imul(key ^ salt, 0x45d9f3b)
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

/** Street finishes from the final bay position. The storefront and interior plan keep their own seeds. */
export function shopfrontAt({ x, z, slot, closed }) {
  const key = positionKey(x, z)
  const hash = (salt) => finishHash(key, salt)
  const finish = hash(21)
  return {
    surround: finish < 0.42 ? SHOP_SURROUND.aluminium : finish < 0.76 ? SHOP_SURROUND.steel : SHOP_SURROUND.tile,
    perforated: closed && hash(22) < 0.32,
    // Keep the entrances to the real rooms clear. The sign determines which kinds can open a room.
    grille: !closed && !walkInKind(slot) && hash(23) < 0.52 ? (hash(24) < 0.5 ? -1 : 1) : 0,
    seed: hash(25),
  }
}

export const PASTILHA_FINISH = [0x629eb9, 0x76a68d, 0xd0bb91, 0xca8d7c, 0xe0ddd0, 0x98b6bf]
// Chances of tiles, a service screen, brises and curved balconies, in that order.
const FACADE_CHANCES = {
  copacabana: [0.58, 0.33, 0.09, 0.30],
  ipanema: [0.37, 0.24, 0.14, 0.13],
  leblon: [0.34, 0.23, 0.29, 0.17],
  botafogo: [0.41, 0.35, 0.32, 0.12],
  flamengo: [0.38, 0.30, 0.34, 0.16],
  lagoa: [0.26, 0.20, 0.13, 0.09],
}
const OTHER_FACADES = [0.18, 0.16, 0.06, 0.04]

/** Architectural finishes from the final lot and its seed, independent of all planning streams. */
export function facadeAt(b) {
  const finish = { tiles: 0, palette: 0, screen: 0, brise: 0, wood: false, curved: false }
  if (b.style !== 'apartment') return finish

  const key = positionKey(b.x, b.z) ^ b.seed
  const hash = (salt) => finishHash(key, salt)
  const district = districtAt(b.x, b.z)
  const [tiles, screen, brise, curved] = FACADE_CHANCES[district] || OTHER_FACADES
  const copaSeafront = district === 'copacabana' && (b.ry || b.toAvenue)
  const main = faceBit(b.nx, b.nz)
  const back = faceBit(-b.nx, -b.nz)
  const width = (f) => f.nx ? b.sz : b.sx
  const sides = FACES.filter((f) => (b.mask & f.bit) && f.bit !== main && f.bit !== back && width(f) >= 5)

  if (hash(1) < tiles + (copaSeafront ? 0.16 : 0)) {
    finish.tiles = 1 + Math.floor(3 * hash(2)) // full face, spandrels, or pilasters
    finish.palette = Math.floor(PASTILHA_FINISH.length * hash(3))
  }
  if (hash(4) < screen) {
    const side = sides[Math.floor(hash(5) * sides.length)]
    const face = side && hash(6) < 0.72 ? side.bit : back
    if (width(FACES.find((f) => f.bit === face)) >= 4.7) finish.screen = hash(7) < 0.33 ? -face : face
  }
  if (hash(8) < brise) {
    const face = b.balcony ? sides.find((f) => f.bit !== Math.abs(finish.screen))?.bit : main
    if (face) finish.brise = hash(9) < 0.52 ? face : -face
  }
  finish.wood = hash(10) < (district === 'copacabana' || district === 'botafogo' ? 0.32 : 0.18)
  finish.curved = b.balcony && (b.nx ? b.sz : b.sx) >= 5 &&
    hash(11) < curved + (copaSeafront ? 0.15 : 0)
  return finish
}

const detailLists = () => ({
  slabs: [], rails: [], curves: [], fixtures: [], tanks: [], awnings: [], signs: [], storefronts: [],
  names: [], fences: [], bushes: [], solids: [], roofs: [], penthouses: [],
})

/**
 * Everything that sticks out of the buildings, as instance lists for
 * buildingMeshes.js. Each item is { x, y, z, sx, sy, sz, ry?, c } like City.jsx's
 * makeInstanced(); signs also carry `slot`, awnings `stripes`, and storefronts
 * `kind` (SHOP_KIND), `closed`, `depth` (of the room behind) and `seed`; names
 * (building names, GARAGEM) carry `slot`, fences `gate`. `solids` are what the
 * rider collides with besides the buildings: fences and planters.
 */
export function planDetails(buildings) {
  const out = detailLists()
  for (let bi = 0; bi < buildings.length; bi++) {
    const b = buildings[bi]
    const facade = facadeAt(b)
    const first = out.storefronts.length
    if (!b.ry) detailBuilding(out, b, facade)
    else detailTurned(out, b, facade)
    // which building each storefront is in (the interiors cut their room out of its solid)
    for (let k = first; k < out.storefronts.length; k++) out.storefronts[k].building = bi
  }
  return out
}

// a building turned to face the sea: detail it square about the origin, then turn everything with it
function detailTurned(out, b, facade) {
  const local = detailLists()
  detailBuilding(local, { ...b, x: 0, z: 0, groundBox: b.localGround }, facade)
  const c = Math.cos(b.ry), s = Math.sin(b.ry)
  for (const key in local) {
    for (const it of local[key]) {
      const x = it.x, z = it.z
      out[key].push({ ...it, x: b.x + x * c + z * s, z: b.z - x * s + z * c, ry: (it.ry || 0) + b.ry })
    }
  }
}

/**
 * An apartment building's way in, Rio style: a glazed lobby (the storefront
 * shader draws the room behind it: marble, the doorman's desk, the lifts), a
 * concrete canopy with the building's name in metal letters above it, often
 * a garage at one end, and often an iron fence with a gate and planters.
 */
function entrance(out, rnd, b, main) {
  const gf = faceFrame({ ...b, ...b.groundBox }, main)
  const GW = gf.width
  const ry = Math.atan2(main.nx, main.nz)
  const depth = (main.nx ? b.groundBox.sx : b.groundBox.sz) - 1
  const garage = GW >= 10.5 && rnd() < 0.7
  const side = rnd() < 0.5 ? -1 : 1
  const GARAGE_W = 3.2
  let a = -GW / 2 + 0.35, z = GW / 2 - 0.35
  if (garage) {
    if (side < 0) a += GARAGE_W + 0.5
    else z -= GARAGE_W + 0.5
  }
  const lobbyW = z - a
  const mid = (a + z) / 2
  const at = (along, outward, y) => faceBox(gf, main, along, outward, y, 0, 0, 0, 0)

  // the lobby's glass front, and the canopy and name over the door
  const lobby = at(mid, 0.012, b.floorY + 1.45)
  const lobbyEntry = { x: lobby.x, y: lobby.y, z: lobby.z, sx: lobbyW, sy: 2.9, sz: 1, ry, c: pick(rnd, LOBBY_FRAME), kind: SHOP_KIND.lobby, closed: false, depth: Math.min(5, depth), seed: rnd(), slot: -1 }
  out.storefronts.push(lobbyEntry)
  const canopyW = Math.min(lobbyW, 3.6) + 0.4
  out.slabs.push(faceBox(gf, main, mid, 0.65, b.floorY + 2.95, canopyW, 0.15, 1.3, MARQUISE))
  // the name stands in metal letters along the canopy's front edge, where it
  // shows from the street (on the wall above, the canopy would hide it)
  const nameW = Math.min(canopyW - 0.3, 3.1)
  const name = at(mid, 1.27, b.floorY + 3.1 + nameW / 24)
  const letters = pick(rnd, LETTERS)
  const nameSlot = Math.floor(rnd() * BUILDING_NAMES.length)
  out.names.push({ x: name.x, y: name.y, z: name.z, sx: nameW, sy: nameW / 12, sz: 1, ry, c: letters, slot: nameSlot })
  lobbyEntry.name = nameSlot
  lobbyEntry.kerb = (b.walk ?? SIDEWALK) + (b.inset ? GROUND_INSET : 0)

  if (garage) {
    const g = side * (GW / 2 - 0.35 - GARAGE_W / 2)
    const front = at(g, 0.012, b.floorY + 1.2)
    out.storefronts.push({ x: front.x, y: front.y, z: front.z, sx: GARAGE_W, sy: 2.4, sz: 1, ry, c: pick(rnd, FENCE), kind: SHOP_KIND.garage, closed: false, depth: Math.min(6, depth), seed: rnd(), slot: -1 })
    const sign = at(g, 0.02, b.floorY + 2.62)
    out.names.push({ x: sign.x, y: sign.y, z: sign.z, sx: 2.4, sy: 0.2, sz: 1, ry, c: 0xf7c600, slot: GARAGE_SLOT })
  }

  // planters either side of the door, with shrubs
  const fence = b.fence
  if (fence || rnd() < 0.6) {
    const box = pick(rnd, PLANTER_BOX)
    for (const end of [a + 0.75, z - 0.75]) {
      const p = faceBox(gf, main, end, 0.3, b.floorY, 1.1, 0.55, 0.5, box)
      out.fixtures.push(p)
      out.solids.push({ x: p.x, z: p.z, sx: p.sx, sz: p.sz, top: b.floorY + 0.55 })
      for (let k = 0; k < 2; k++) {
        const r = 0.3 + rnd() * 0.2
        const q = faceBox(gf, main, end + (k - 0.5) * 0.5, 0.3, b.floorY + 0.55 + r * 0.6, 0, 0, 0, 0)
        out.bushes.push({ x: q.x, y: q.y, z: q.z, sx: r, sy: r * 1.2, sz: r, ry: rnd() * 6, c: pick(rnd, BUSH) })
      }
    }
  }
  // the iron fence: a front with a gate in the middle, and short returns to the wall
  if (fence) {
    const OUT = 1.0
    const colour = pick(rnd, FENCE)
    const front = at(mid, OUT, b.floorY + 1.0)
    out.fences.push({ x: front.x, y: front.y, z: front.z, sx: lobbyW, sy: 2.0, sz: 1, ry, c: colour, gate: 1 })
    const line = faceBox(gf, main, mid, OUT, 0, lobbyW, 0, 0.1, 0)
    out.solids.push({ x: line.x, z: line.z, sx: line.sx, sz: line.sz, top: b.floorY + 2 })
    for (const end of [a, z]) {
      const ret = at(end, OUT / 2, b.floorY + 1.0)
      out.fences.push({ x: ret.x, y: ret.y, z: ret.z, sx: OUT, sy: 2.0, sz: 1, ry: ry + Math.PI / 2, c: colour, gate: 0 })
      const l = faceBox(gf, main, end, OUT / 2, 0, 0.1, 0, OUT, 0)
      out.solids.push({ x: l.x, z: l.z, sx: l.sx, sz: l.sz, top: b.floorY + 2 })
    }
  }
}

function detailBuilding(out, b, facade) {
  const rnd = mulberry32(b.seed)
  const roofY = b.floorY + b.height
  const main = FACES.find((f) => f.bit === faceBit(b.nx, b.nz))
  const floorY = (f) => b.floorY + GROUND_FLOOR + (f - 1) * UPPER_FLOOR // f = 1 is the first floor up

  for (const f of FACES) {
    if (!(b.mask & f.bit)) continue
    const fr = faceFrame(b, f)
    const W = fr.width
    const isMain = f === main

    // balconies all the way up the main front: a slab and a parapet or rail
    if (b.balcony && isMain) {
      const span = W - 1.6
      for (let k = 1; k < b.floors; k++) {
        const y = floorY(k)
        if (facade.curved) {
          const colour = facade.tiles === 1 ? PASTILHA_FINISH[facade.palette] : b.wall
          out.curves.push({ x: fr.cx, y, z: fr.cz, sx: span, sy: 1, sz: 1.1, ry: Math.atan2(f.nx, f.nz), c: colour })
        } else {
          out.slabs.push(faceBox(fr, f, 0, 0.55, y, span, 0.14, 1.1, TRIM_WHITE))
          out.rails.push(faceBox(fr, f, 0, 1.075, y + 0.14, span, 0.9, 0.05, b.rail))
        }
        if (rnd() < b.ac * 0.8) out.fixtures.push(faceBox(fr, f, span / 2 - 0.6, 0.35, y + 1.2, 0.75, 0.45, 0.4, AC_UNIT))
      }
    } else if (b.style !== 'raw' || rnd() < 0.5) {
      // window AC units, the sound of a Copacabana summer
      const bays = windowBays(b.style, W)
      for (let k = 1; k < b.floors; k++) {
        for (let j = 0; j < bays; j++) {
          if (rnd() >= b.ac) continue
          const along = (j + 0.5) * W / bays - W / 2
          out.fixtures.push(faceBox(fr, f, along, 0.22, floorY(k) + 0.5, 0.72, 0.45, 0.42, AC_UNIT))
        }
      }
    }

    // shops: a storefront in every bay (buildingMeshes.js draws the glass,
    // the room behind it or the shutter), a sign over most, and an awning or
    // one long marquise. All of it hangs on the set-back ground-floor wall.
    if (b.ground === GROUND.shops && (isMain || rnd() < 0.5)) {
      const gf = faceFrame({ ...b, ...b.groundBox }, f)
      const GW = gf.width
      const { n, bayWidth } = shopBays(GW)
      const ry = Math.atan2(f.nx, f.nz)
      const deep = (f.nx ? b.groundBox.sx : b.groundBox.sz) - 1
      if (b.marquise && isMain) out.slabs.push(faceBox(gf, f, 0, 0.9, b.floorY + 3.0, GW, 0.22, 1.8, MARQUISE))
      const awnings = !b.marquise && rnd() < 0.55
      const awningColour = AWNING[Math.floor(rnd() * AWNING.length)]
      const stripes = rnd() < 0.6 ? 1 : 0
      const frame = pick(rnd, SHOP_FRAME)
      for (let j = 0; j < n; j++) {
        const along = -GW / 2 + 0.4 + bayWidth * (j + 0.5)
        const slot = Math.floor(rnd() * SIGN_COUNT)
        const kind = SHOP_KIND[SHOPS[slot][1]]
        const closed = rnd() < 0.2
        const front = faceBox(gf, f, along, 0.012, b.floorY + SHOP_OPENING / 2, 0, 0, 0, 0)
        out.storefronts.push({
          x: front.x, y: front.y, z: front.z, sx: bayWidth - 0.5, sy: SHOP_OPENING, sz: 1, ry,
          c: closed ? pick(rnd, SHUTTER) : kind === SHOP_KIND.bar || kind === SHOP_KIND.grocer ? pick(rnd, SHUTTER) : frame,
          kind, closed, depth: Math.min(walkInKind(slot) && !closed ? WALK_IN_DEPTH : ROOM_DEPTH, deep), seed: rnd(), slot,
          kerb: (b.walk ?? SIDEWALK) + (b.inset ? GROUND_INSET : 0), // from the storefront out to the kerb
        })
        if (awnings) {
          out.awnings.push({ ...faceBox(gf, f, along, 0, b.floorY + 2.3, bayWidth - 0.3, 0.5, 1.45, awningColour), ry, sx: bayWidth - 0.3, sz: 1.45, stripes })
        }
        if (rnd() < (closed ? 0.5 : 0.92)) {
          const k = Math.min(1, (bayWidth - 0.4) / 2.4)
          const onMarquise = b.marquise && isMain
          // on the fascia above the awning (2.8-3.4 m), or standing on the marquise's front edge
          const p = faceBox(gf, f, along, onMarquise ? 1.72 : 0.09, b.floorY + (onMarquise ? 3.22 + 0.3 * k : 3.1), 0, 0, 0, 0xffffff)
          out.signs.push({ x: p.x, y: p.y, z: p.z, sx: 2.4 * k, sy: 0.6 * k, sz: 1, ry, c: 0xffffff, slot })
        }
      }
    }
  }

  if (b.ground === GROUND.lobby) entrance(out, rnd, b, main)

  // roofs
  const inner = { x: b.x - b.nx * 1.5, z: b.z - b.nz * 1.5 } // keep rooftop kit back from the street
  const spot = (sizeX, sizeZ) => ({
    x: inner.x + (rnd() - 0.5) * Math.max(0, b.sx - sizeX - 4),
    z: inner.z + (rnd() - 0.5) * Math.max(0, b.sz - sizeZ - 4),
  })
  const tank = () => {
    const p = spot(1.4, 1.4)
    out.fixtures.push({ x: p.x, y: roofY, z: p.z, sx: 1.3, sy: 0.4, sz: 1.3, c: CONCRETE })
    out.tanks.push({ x: p.x, y: roofY + 0.4, z: p.z, sx: 1.36, sy: 1.1, sz: 1.36, c: WATER_TANK })
  }
  if (b.style === 'apartment') {
    if (b.penthouse) {
      // the cobertura: top floor set back from the street behind a terrace
      const fr = faceFrame(b, main)
      const W = fr.width - 2
      const D = (main.nx ? b.sx : b.sz) - 3.7
      const p = faceBox(fr, main, 0, -(2.2 + D / 2), roofY - PARAPET, W, UPPER_FLOOR + PARAPET, D, b.wall)
      out.penthouses.push({ ...p, building: b })
      for (const side of [-1, 1]) if (rnd() < 0.7) out.fixtures.push(faceBox(fr, main, side * (W / 2 - 0.6), -0.6, roofY - PARAPET, 0.9, 0.8, 0.9, PLANTER))
    }
    const big = b.floors >= 12
    const mx = big ? 4.5 : 3.2, mz = big ? 4 : 3.2
    const p = spot(mx, mz)
    const top = b.penthouse ? roofY + UPPER_FLOOR : roofY
    out.fixtures.push({ x: p.x, y: top, z: p.z, sx: mx, sy: big ? 3.2 : 2.6, sz: mz, c: b.wall }) // lift machine room
    if (big || rnd() < 0.5) {
      const q = spot(3, 3)
      out.fixtures.push({ x: q.x, y: top, z: q.z, sx: 3, sy: 2, sz: 3, c: CONCRETE }) // water reservoir
    }
    if (rnd() < 0.3) out.fixtures.push({ x: p.x + mx / 3, y: top + (big ? 3.2 : 2.6), z: p.z, sx: 0.1, sy: 3.5, sz: 0.1, c: DARK })
    for (let k = rnd() < 0.5 ? 1 : 2; k > 0; k--) {
      const q = spot(1, 1)
      out.fixtures.push({ x: q.x, y: top, z: q.z, sx: 0.9, sy: 0.7, sz: 0.6, c: AC_UNIT })
    }
  } else if (b.style === 'shop') {
    if (rnd() < 0.5) tank()
    if (rnd() < 0.4) {
      const q = spot(1, 1)
      out.fixtures.push({ x: q.x, y: roofY, z: q.z, sx: 0.9, sy: 0.7, sz: 0.6, c: AC_UNIT })
    }
  } else if (b.style === 'raw') {
    if (rnd() < 0.85) tank()
    if (rnd() < 0.6) {
      for (const [ox, oz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
        out.fixtures.push({ x: b.x + ox * (b.sx / 2 - 0.25), y: roofY, z: b.z + oz * (b.sz / 2 - 0.25), sx: 0.07, sy: 1, sz: 0.07, c: 0x7a4a2a })
      }
    }
    if (rnd() < 0.3) {
      const q = spot(b.sx * 0.55, b.sz * 0.5)
      out.fixtures.push({ x: q.x, y: roofY, z: q.z, sx: b.sx * 0.55, sy: 2.8, sz: b.sz * 0.5, c: pick(rnd, BRICK) })
    }
  } else if (b.style === 'house') {
    // clay tile roof, its ridge along the street
    const alongX = main.nz !== 0
    out.roofs.push({
      x: b.x, y: roofY, z: b.z,
      sx: (alongX ? b.sx : b.sz) + 0.3, sy: 1.6, sz: (alongX ? b.sz : b.sx) + 0.8,
      ry: alongX ? 0 : Math.PI / 2, c: ROOF_TILE,
    })
  }
}
