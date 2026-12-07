// The roads round the city's edge (tested in edgeRoads.test.js), as plain data
// in the favelas' road format, so they share their ground, collision, drawing
// and the maps (favelaWorld.js). The city is a grid, but where it meets the
// hills Rio's streets curve: they leave the grid and wind along the foot of the
// hill behind the last houses (Rua Jardim Botânico, Rua Pacheco Leão), or
// climb into the forest to a lookout. Here:
//
//  - entries: every street that would carry on into the hillside, where the grid
//    stops (a junction's missing arm with no buildings either side of it);
//  - connectors: pairs of entries a few blocks apart along the edge, joined by a
//    gentle, curving road found by the grade-limited path search over the
//    fringe (off the city's blocks and streets, the favelas, the parks, the
//    beach and every building), each entry used once;
//  - climbs: a few roads up from the edge into the hills, ending at a lookout.
//
// Each road starts at the kerb of the street it leaves, and ends at another.
import { CITY, cityCols, cityRows, favelaAt, lagoaShoreDist, jockeyE, jardimDist, coastZ, mulberry32, landmarkGround } from '../terrain.js'
import { landmarks, nearLandmark } from '../landmarks/landmarks.js'
import { terrainAt } from '../terrainGrid.js'
import { Field, makeMask, searchPath, resample, smoothPath, lengths, relax } from './roadDesign.js'
import { Network, KINDS } from './favelaPlan.js'
import { cityReach } from '../cityEdge.js'

export const EDGE_AREA = 'Encosta'
const CELL = 6 // metres per cell of the path search
const LAUNCH = 12 // the search starts this far out along the street's line from its kerb
const PAIR = [90, 460] // metres apart, launch to launch, a connector's two entries
const CLIMB = { rise: 26, reach: 100, max: 6 }
const NAMES = ['Rua Pacheco da Encosta', 'Rua do Horto Velho', 'Estrada do Mirante Velho', 'Rua Lopes Quintas de Cima', 'Rua das Laranjeiras Altas',
  'Rua Marquês da Mata', 'Rua Barão da Serrinha', 'Rua do Jequitibá', 'Estrada do Sumaré Baixo', 'Rua Professor Saldanha da Encosta', 'Rua Visconde da Gávea Alta',
  'Rua das Paineiras', 'Rua Cosme Velho de Baixo', 'Rua do Bambuzal', 'Rua dos Macacos', 'Rua Mirante do Leme', 'Rua Alto Humaitá', 'Rua da Mata Atlântica',
  'Rua do Sabiá', 'Rua das Embaúbas', 'Rua do Tucano', 'Rua Ladeira dos Guararapes', 'Rua Ipê Amarelo', 'Rua Caminho do Céu']
const LOOKOUTS = ['Mirante do Quati', 'Mirante da Encosta', 'Mirante da Pedra Lisa', 'Mirante do Sabiá', 'Mirante da Mata', 'Mirante do Horto']

/** Where the grid stops at the hills: { x, z (the kerb), dir, junction, y }. */
export function edgeEntries(built, why, streets) {
  const W = cityCols + 1
  const v = (c, r) => r >= 0 && r < cityRows && c >= 0 && c <= cityCols && streets.vEdges[r * W + c]
  const h = (c, r) => c >= 0 && c < cityCols && r >= 0 && r <= cityRows && streets.hEdges[r * cityCols + c]
  const cell = (c, r) => (c >= 0 && r >= 0 && c < cityCols && r < cityRows ? r * cityCols + c : -1)
  // beside a missing arm: no buildings either side, and hillside on at least one (not the parks, the beach, a favela)
  const open = (a, b) => {
    const ok = (i) => i < 0 || (!built[i] && (why[i] === 4 || why[i] === 0))
    return ok(a) && ok(b) && ((a >= 0 && why[a] === 4) || (b >= 0 && why[b] === 4))
  }
  const out = []
  for (let r = 0; r <= cityRows; r++) {
    for (let c = 0; c <= cityCols; c++) {
      const up = v(c, r - 1), down = v(c, r), left = h(c - 1, r), right = h(c, r)
      if (!(up || down || left || right)) continue
      const x = CITY.x0 + c * CITY.cell, z = CITY.z0 + r * CITY.cell
      const crossNS = left || right ? streets.ew[r].half : 0 // the kerb of the street across the line's end
      const crossEW = up || down ? streets.ns[c].half : 0
      const add = (dx, dz, cross) => {
        const k = cross + 0.3
        const e = { x: x + dx * k, z: z + dz * k, dir: { x: dx, z: dz }, junction: { x, z }, arm: `${c},${r},${dz < 0 ? 0 : dx > 0 ? 1 : dz > 0 ? 2 : 3}` }
        e.y = terrainAt(e.x, e.z)
        out.push(e)
      }
      if (!up && open(cell(c - 1, r - 1), cell(c, r - 1))) add(0, -1, crossNS)
      if (!down && open(cell(c - 1, r), cell(c, r))) add(0, 1, crossNS)
      if (!left && open(cell(c - 1, r - 1), cell(c - 1, r))) add(-1, 0, crossEW)
      if (!right && open(cell(c, r - 1), cell(c, r))) add(1, 0, crossEW)
    }
  }
  return out
}

/**
 * The edge roads: { roads, pads, area }, the roads' ids following on from `existing` (the favelas' roads, whose
 * format they share: kind 'edge', area EDGE_AREA). `city(x, z, margin)` is favelaPlan's cityMask(); `buildings` every
 * building in the plan (the roads keep off them).
 */
export function planEdgeRoads({ built, why, streets, city, buildings, existing = [] }) {
  const box = { x0: CITY.x0 - 160, x1: CITY.x0 + cityCols * CITY.cell + 160, z0: CITY.z0 - 260, z1: CITY.z0 + cityRows * CITY.cell + 40 }
  const field = new Field(box, CELL, terrainAt)
  const net = new Network(field)
  net.roads = [...existing]
  for (const r of existing) field.mark(r.pts, r.half, r.id)
  // what the roads keep off: the buildings (and a few metres round them), rasterised once
  const blocked = new Uint8Array(field.cols * field.rows)
  for (const b of buildings) {
    const c = Math.cos(b.ry || 0), s = Math.sin(b.ry || 0)
    const hx = b.sx / 2 + 4, hz = b.sz / 2 + 4, R = Math.hypot(hx, hz)
    const i0 = Math.max(0, Math.floor((b.x - R - box.x0) / CELL)), i1 = Math.min(field.cols - 1, Math.ceil((b.x + R - box.x0) / CELL))
    const j0 = Math.max(0, Math.floor((b.z - R - box.z0) / CELL)), j1 = Math.min(field.rows - 1, Math.ceil((b.z + R - box.z0) / CELL))
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const dx = field.x(i) - b.x, dz = field.z(j) - b.z
      if (Math.abs(dx * c - dz * s) < hx && Math.abs(dx * s + dz * c) < hz) blocked[j * field.cols + i] = 1
    }
  }
  const mask = makeMask(field, (x, z) => {
    const i = Math.round((x - box.x0) / CELL), j = Math.round((z - box.z0) / CELL)
    if (blocked[j * field.cols + i]) return false
    if (city(x, z, 4.5) || nearLandmark(x, z, 4)) return false
    // the roads up to the landmarks' stations may cross their grounds, however far out
    if (landmarkGround(x, z)) return true
    if (coastZ(x) - z < 100) return false
    if (favelaAt(x, z, 30) || lagoaShoreDist(x, z) < 46 || jockeyE(x, z) < 1.2 || jardimDist(x, z) < 8) return false
    return cityReach(x, z) < 200 && field.heightAt(x, z) < 140
  })
  // the first metres lie on the terrain mesh (the city's cells aren't replaced by finer ground): it must be rideable as it is
  const gentle = (e) => {
    for (let d = 4; d <= LAUNCH + 8; d += 4) if (Math.abs(terrainAt(e.x + e.dir.x * d, e.z + e.dir.z * d) - e.y) > KINDS.edge.grade * 0.8 * d) return false
    return true
  }
  const blockedAt = (x, z) => { const a = field.at(x, z); return a < 0 || blocked[a] === 1 }
  const free = (p) => { const a = field.at(p.x, p.z); return a >= 0 && mask[a] }
  const all = edgeEntries(built, why, streets).map((e) => ({ ...e, launch: { x: e.x + e.dir.x * LAUNCH, z: e.z + e.dir.z * LAUNCH } }))
  const stats = { entries: all.length, free: all.filter((e) => free(e.launch)).length, tries: 0, paths: 0 }
  const entries = all.filter((e) => free(e.launch) && gentle(e))
  stats.gentle = entries.length
  const rnd = mulberry32(5353)
  const used = new Set()
  const arms = new Set() // the junctions' arms the roads leave along, for the street signs
  const spent = (e) => used.has(e) || net.roads.some((r) => r.area === EDGE_AREA && r.pts.some((p) => Math.hypot(p.x - e.x, p.z - e.z) < 45))
  let name = 0
  const lay = (e, f, path, roadName = null) => {
    const no = (why) => { stats[why] = (stats[why] || 0) + 1; return null }
    // relaxed into long curves: the lattice's zigzags averaged away, the first and last metres held straight out of the streets
    const pts = relax([{ x: e.x, z: e.z }, ...path, ...(f ? [{ x: f.x, z: f.z }] : [])], f ? LAUNCH : 0, LAUNCH)
    // the centreline as the road will have it
    const line = resample(smoothPath(pts, 3), 2), cum = lengths(line), L = cum.at(-1)
    // no hooks or loops: three quarters of a turn at most, all told (measured 10 m at a time, so wobbles don't count)
    let turn = 0
    for (let k = 5; k + 5 < line.length; k += 5) {
      const a = Math.atan2(line[k].z - line[k - 5].z, line[k].x - line[k - 5].x), b = Math.atan2(line[k + 5].z - line[k].z, line[k + 5].x - line[k].x)
      turn += Math.abs(Math.atan2(Math.sin(b - a), Math.cos(b - a)))
    }
    if (turn > Math.PI * 1.6) return no('hook')
    // and only in the city where it leaves and joins it (the rounding can cut a corner)
    if (line.some((p, i) => cum[i] > 20 && L - cum[i] > 20 && city(p.x, p.z, 0))) return no('city')
    // and clear of the houses
    if (line.some((p, i) => cum[i] > LAUNCH && L - cum[i] > LAUNCH && blockedAt(p.x, p.z))) return no('houses')
    const road = net.add('edge', roadName ?? NAMES[name % NAMES.length], pts, {
      from: { p: { x: e.x, z: e.z, y: e.y }, level: 3 },
      to: f ? { p: { x: f.x, z: f.z, y: f.y }, level: 3 } : null,
      area: EDGE_AREA, maxCut: 3.5, pinEnds: true,
    })
    if (!road) return no(net.failed || 'add')
    arms.add(e.arm)
    if (f) arms.add(f.arm)
    return road
  }


  // first the roads to the landmarks' stations (landmarks.js), from the nearest street end
  for (const route of landmarks().routes) {
    const e = entries.filter((x) => !used.has(x)).sort((a, b) => Math.hypot(a.x - route.near.x, a.z - route.near.z) - Math.hypot(b.x - route.near.x, b.z - route.near.z))[0]
    if (!e) continue
    const path = searchPath(field, e.launch, route.to, { maxGrade: 0.11, mask, startDir: e.dir, dirSlack: 1.05, turnCost: 0.9, maxNodes: 150000 })
    if (!path) { stats.noRoute = (stats.noRoute || 0) + 1; continue }
    const road = lay(e, null, path, route.name)
    if (!road) continue
    road.route = true
    const end = road.pts.at(-1)
    net.pad(end.x, end.y, end.z, 9)
    used.add(e)
  }
  // connectors along the edge
  for (const e of entries) {
    if (spent(e)) continue
    const partners = entries
      .filter((f) => f !== e && !spent(f))
      .map((f) => ({ f, d: Math.hypot(f.launch.x - e.launch.x, f.launch.z - e.launch.z) }))
      .filter(({ f, d }) => {
        if (d < PAIR[0] || d > PAIR[1]) return false
        // sideways along the edge, not straight out into the hill or back across the city
        const ux = (f.launch.x - e.launch.x) / d, uz = (f.launch.z - e.launch.z) / d
        return e.dir.x * ux + e.dir.z * uz < 0.75 && -(f.dir.x * ux + f.dir.z * uz) < 0.75
      })
      .sort((a, b) => a.d - b.d)
      .slice(0, 5)
    for (const { f, d } of partners) {
      const mid = { x: (e.launch.x + f.launch.x) / 2, z: (e.launch.z + f.launch.z) / 2 }
      stats.tries++
      const path = searchPath(field, e.launch, f.launch, { maxGrade: 0.115, mask, startDir: e.dir, endDir: { x: -f.dir.x, z: -f.dir.z }, dirSlack: 1.05, clear: 24, free: 12, turnCost: 0.9, near: { ...mid, r: d * 0.85 + 30 }, maxNodes: 40000 })
      if (!path) continue
      stats.paths++
      let len = 0
      for (let k = 1; k < path.length; k++) len += Math.hypot(path[k].x - path[k - 1].x, path[k].z - path[k - 1].z)
      if (len > d * 2) { stats.long = (stats.long || 0) + 1; continue }
      const road = lay(e, f, path)
      if (!road) continue
      used.add(e); used.add(f)
      name++
      break
    }
  }
  // climbs to lookouts, from entries with the hill rising behind them
  let climbs = 0
  for (const e of entries) {
    if (climbs >= CLIMB.max || spent(e)) continue
    // the hill rising somewhere ahead
    let ahead = -Infinity
    for (const a of [-0.6, -0.3, 0, 0.3, 0.6]) {
      const c = Math.cos(a), sn = Math.sin(a), dx = e.dir.x * c - e.dir.z * sn, dz = e.dir.x * sn + e.dir.z * c
      for (const d of [120, 200, 280]) ahead = Math.max(ahead, terrainAt(e.x + dx * d, e.z + dz * d))
    }
    if (ahead < e.y + CLIMB.rise + 15) continue
    stats.climbs = (stats.climbs || 0) + 1
    const goal = (c) => mask[c] && field.h[c] > e.y + CLIMB.rise && field.h[c] < e.y + CLIMB.rise + 25 &&
      cityReach(field.x(c % field.cols), field.z((c - (c % field.cols)) / field.cols)) > CLIMB.reach
    const path = searchPath(field, e.launch, e.launch, { maxGrade: 0.12, mask, startDir: e.dir, dirSlack: 1.05, clear: 30, free: 12, turnCost: 0.7, goal, near: { ...e.launch, r: 420 }, maxNodes: 60000 })
    if (!path) continue
    stats.climbPaths = (stats.climbPaths || 0) + 1
    const road = lay(e, null, path)
    if (!road) continue
    const top = road.pts.at(-1)
    net.pad(top.x, top.y, top.z, 8)
    road.lookout = LOOKOUTS[climbs % LOOKOUTS.length]
    used.add(e)
    climbs++
    name++
  }
  return { roads: net.roads.slice(existing.length), pads: net.pads, arms, stats }
}
