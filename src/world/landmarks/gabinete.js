// The Real Gabinete Português de Leitura as plain data (tested in halls.test.js; own stream 1837): the Portuguese
// reading room on Rua Luís de Camões, and you can walk in. Its block (terrain.js CORE.gabinete) is all the Gabinete:
// the Neo-Manueline front of white lioz stone (pointed portals, tall traceried windows, the four navigators and poets
// in their niches, pinnacles, the cross of the Order of Christ), a vestibule, and the reading room behind it: three
// storeys of carved dark wood bookcases on every wall, two iron galleries running round, a coffered ceiling round the
// stained-glass lantern and the great chandelier hanging from it, long reading tables with green lamps down the
// middle, the librarian's desk and cases of old books by the door. A hall in collide.js: its floor the ground inside,
// its walls solids with the doors open. gabineteMeshes.js draws it, Halls.jsx its people.
import { CORE, mulberry32, CITY } from '../terrain.js'
import { terrainAt } from '../terrainGrid.js'
import { blockEdges } from '../streetGrid.js'
import { POSE, outfit, placeRnd } from '../../people/peoplePlan.js'

const B = CORE.gabinete
const c = Math.round((B.x0 - CITY.x0) / CITY.cell), r = Math.round((B.z0 - CITY.z0) / CITY.cell)
const E = blockEdges(c, r), MX = (B.x0 + B.x1) / 2, MZ = (B.z0 + B.z1) / 2

/**
 * The building: the block's building lines, its front (z0) on Luís de Camões. `wall` thick; the vestibule `vest`
 * deep with a wall and a pointed doorway (`inner`) into the room; the reading room's galleries at `levels`, its
 * ceiling at `H`, the lantern over the middle `lantern` (half sizes) rising `lift`; the front `top` high.
 */
export const GABINETE = {
  x0: MX - E.w, x1: MX + E.e, z0: MZ - E.n, z1: MZ + E.s,
  wall: 0.6, vest: 4.6, inner: 2.6, door: 3.0, levels: [4.4, 8.6], H: 12.8, gallery: 1.35,
  lantern: { hx: 6.2, hz: 4.6 }, lift: 3.4, top: 19.5,
}
const G = GABINETE
export const gabineteMid = () => (G.x0 + G.x1) / 2

let PLAN = null
export function gabinete() {
  if (!PLAN) PLAN = planGabinete()
  return PLAN
}

function highest(x0, x1, z0, z1) {
  let m = -Infinity
  for (let i = 0; i <= 6; i++) for (let j = 0; j <= 6; j++) m = Math.max(m, terrainAt(x0 + ((x1 - x0) * i) / 6, z0 + ((z1 - z0) * j) / 6))
  return m
}

export function planGabinete() {
  const rnd = mulberry32(1837)
  const floor = highest(G.x0, G.x1, G.z0, G.z1) + 0.06
  const xm = gabineteMid(), w = G.wall
  const ix0 = G.x0 + w, ix1 = G.x1 - w, iz0 = G.z0 + w, iz1 = G.z1 - w
  const rz0 = iz0 + G.vest + 0.4 // the reading room, behind the vestibule's wall
  const roof = floor + G.top
  const solids = [], people = [], items = { tables: [], chairs: [], lamps: [], cases: [] }
  const box = (x0, x1, z0, z1, top, kind = 'wall') => solids.push({ x: (x0 + x1) / 2, z: (z0 + z1) / 2, sx: x1 - x0, sz: z1 - z0, ry: 0, top, kind })

  // the walls: the front either side of the door, the vestibule's wall either side of its doorway, the rest
  box(G.x0, xm - G.door / 2, G.z0, G.z0 + w, roof)
  box(xm + G.door / 2, G.x1, G.z0, G.z0 + w, roof)
  box(G.x0, G.x0 + w, G.z0, G.z1, roof)
  box(G.x1 - w, G.x1, G.z0, G.z1, roof)
  box(G.x0, G.x1, G.z1 - w, G.z1, roof)
  box(ix0, xm - G.inner / 2, rz0 - 0.4, rz0, floor + G.H)
  box(xm + G.inner / 2, ix1, rz0 - 0.4, rz0, floor + G.H)
  // steps up from the sidewalk to the door
  const street = terrainAt(xm, G.z0 - 1.6)
  const rise = floor - street, steps = []
  if (rise > 0.08) {
    const n = Math.ceil(rise / 0.18)
    for (let i = 0; i < n; i++) {
      const y = street + (rise * (i + 1)) / n, z = G.z0 - (n - i) * 0.34 + 0.17
      steps.push({ x: xm, z, w: G.door + 2.4, run: 0.34, y })
      solids.push({ x: xm, z, sx: G.door + 2.4, sz: 0.34, ry: 0, top: y, kind: 'floor' })
    }
  }

  // ---- the reading room ----
  // three long tables down the middle, chairs either side, a green lamp at each place
  const tw = 1.2, tl = 9.5, tz0 = rz0 + 4.2
  for (const dx of [-5.2, 0, 5.2]) {
    const x = xm + dx
    items.tables.push({ x, z0: tz0, z1: tz0 + tl, w: tw })
    box(x - tw / 2, x + tw / 2, tz0, tz0 + tl, floor + 0.78, 'prop')
    for (let z = tz0 + 0.9; z < tz0 + tl - 0.5; z += 1.55) {
      for (const s of [-1, 1]) {
        const cx = x + s * (tw / 2 + 0.42), ry = s > 0 ? -Math.PI / 2 : Math.PI / 2
        items.chairs.push({ x: cx, z, ry })
        if (rnd() < 0.55) people.push({ x: cx - Math.sin(ry) * 0.06, y: floor, z, ry, pose: [POSE.sit, rnd() * 100, 1, 0], day: true, night: rnd() < 0.12 })
      }
      items.lamps.push({ x, z })
    }
  }
  // the librarian's desk by the doorway, cases of old books either side of it
  items.desk = { x0: xm + 3.2, x1: xm + 6.4, z0: rz0 + 0.9, z1: rz0 + 1.8 }
  box(items.desk.x0, items.desk.x1, items.desk.z0, items.desk.z1, floor + 0.9, 'prop')
  people.push({ x: (items.desk.x0 + items.desk.x1) / 2, y: floor, z: items.desk.z1 + 0.55, ry: Math.PI, pose: [POSE.sit, 4, 1, 0], staff: true })
  for (const x of [xm - 6.4, xm - 3.6]) {
    items.cases.push({ x0: x - 1.1, x1: x + 1.1, z0: rz0 + 1.0, z1: rz0 + 1.9 })
    box(x - 1.1, x + 1.1, rz0 + 1.0, rz0 + 1.9, floor + 1.2, 'prop')
  }
  // a few browsing the shelves, standing; a guard at the door
  for (let k = 0; k < 8; k++) {
    const side = k % 4
    const x = side === 0 ? ix0 + 0.7 : side === 1 ? ix1 - 0.7 : xm + (rnd() - 0.5) * 18
    const z = side < 2 ? rz0 + 3 + rnd() * (iz1 - rz0 - 6) : iz1 - 0.7
    const ry = side === 0 ? -Math.PI / 2 : side === 1 ? Math.PI / 2 : 0
    people.push({ x, y: floor, z, ry: ry + Math.PI, pose: [POSE.stand, rnd() * 100, 0.5, 0], day: rnd() < 0.8, night: false })
  }
  people.push({ x: xm - 1.9, y: floor, z: iz0 + 1.2, ry: 0.4, pose: [POSE.stand, 9, 0.4, 0], staff: true })
  for (const p of people) {
    p.look = outfit(placeRnd(p.x, p.z, 23), 'park')
    p.look.style[0] = 0.88 // long trousers and skirts
    if (p.staff) { p.look.shirt = 0x2b3442; p.look.pants = 0x1d1d1f; p.day = p.night = true }
  }

  const hall = { x: (ix0 + ix1) / 2, z: (iz0 + iz1) / 2, hx: (ix1 - ix0) / 2, hz: (iz1 - iz0) / 2, c: 1, s: 0, floor, ceiling: floor + G.H - 0.2, roof }
  return { floor, roof, hall, solids, people, items, steps, inner: { ix0, ix1, iz0, iz1, rz0 } }
}
