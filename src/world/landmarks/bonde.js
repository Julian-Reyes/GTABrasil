// The Santa Teresa tram (tested in lapa.test.js): the yellow bonde from the Carioca station at the Arcos' east end,
// across the Arcos on their deck, and up the hill to the Largo do Curvelo, laid by the road tools' path search over
// the slope (`TRAM.grade`). A ride like the Corcovado train's (rides.js plays it): boarded at the station's door on
// the esplanade, left at the stop on the largo. landmarks.js puts it with the other rides; lapaMeshes.js draws the
// track, the station and the stop; Landmarks.jsx moves the car.
import { LARGO_ARCOS, LARGO_CURVELO, LAPA_SITES, curveloY, squareY } from '../terrain.js'
import { terrainAt } from '../terrainGrid.js'
import { Field, makeMask, searchPath, resample, smoothPath, lengths, fitProfile, relax } from '../favelas/roadDesign.js'
import { ARCOS, CARIOCA, deckY, arcosWest } from './lapa.js'

/** The open car: `car` long, `w` wide, its floor `floor` over the rail; its track climbs at most `grade`. */
export const TRAM = { car: 8.6, w: 2.3, h: 3.3, floor: 0.75, grade: 0.12 }

const ground = (x, z) => terrainAt(x, z)
const unit = (x, z) => { const l = Math.hypot(x, z) || 1; return { x: x / l, z: z / l } }

export function planBonde() {
  const top = deckY() + 0.15 // the rail on the deck
  const x0 = arcosWest()
  // the level run: out of the station along the deck to where the Arcos meet the hill
  const level = []
  for (let x = CARIOCA.x1 - 1; x >= x0; x -= 2) level.push({ x, z: ARCOS.z })
  // up the hill: the path search from the deck's end to the Largo do Curvelo
  const box = { x0: 2170, x1: x0 + 6, z0: -1965, z1: -1735 }
  const field = new Field(box, 5, ground)
  const stairs = LAPA_SITES[0]
  const mask = makeMask(field, (x, z) => !(x > stairs[0] - 4 && x < stairs[1] && z > stairs[2] - 4 && z < stairs[3] + 4))
  const L = LARGO_CURVELO
  const start = { x: x0 - 3, z: ARCOS.z }
  const goalY = curveloY()
  const goal = (c) => {
    const i = c % field.cols, x = field.x(i), z = field.z((c - i) / field.cols)
    return Math.hypot(x - L.x, z - L.z) < L.r - 3 && Math.abs(field.h[c] - goalY) < 1.5
  }
  // (searched gentler than the track may climb: smoothing a winding line shortens it)
  const path = searchPath(field, start, { x: L.x, z: L.z }, { maxGrade: TRAM.grade * 0.8, mask, startDir: { x: -1, z: 0 }, dirSlack: 1.3, turnCost: 3, maxTurn: 2, turnGrade: 3, maxNodes: 600000, goal })
  if (!path) throw new Error('no way up to Santa Teresa')
  // on into the largo's middle for the stop (or a few metres straight on, if the search ended there)
  const last = path.at(-1), prev = path.at(-3)
  const endDir = unit(last.x - prev.x, last.z - prev.z)
  const end = Math.hypot(L.x - last.x, L.z - last.z) > 4 ? { x: L.x, z: L.z } : { x: last.x + endDir.x * 5, z: last.z + endDir.z * 5 }
  const hill = relax([{ x: x0, z: ARCOS.z }, ...path, end], 12, 10, 30)
  const hillLine = resample(smoothPath(hill, 3), 2)
  const ys = fitProfile(hillLine, ground, TRAM.grade, top, goalY + 0.15, { start: 4, end: 12 })
  // (the fit follows the ground, which rises hard off the deck; held to the grade from both ends after it)
  const hd = lengths(hillLine)
  for (let i = 1; i < ys.length; i++) { const st = (hd[i] - hd[i - 1]) * TRAM.grade; ys[i] = Math.min(ys[i - 1] + st, Math.max(ys[i - 1] - st, ys[i])) }
  ys[ys.length - 1] = goalY + 0.15
  for (let i = ys.length - 2; i > 0; i--) { const st = (hd[i + 1] - hd[i]) * TRAM.grade; ys[i] = Math.min(ys[i + 1] + st, Math.max(ys[i + 1] - st, ys[i])) }
  const track = [...level.map((p) => ({ ...p, y: top })), ...hillLine.slice(1).map((p, i) => ({ x: p.x, y: ys[i + 1], z: p.z }))]
  const cum = lengths(track)
  const length = cum.at(-1)
  const solids = []
  // the stop on the largo: a shelter beside the track's end, on the downhill side
  const a = track.at(-1), b = track[track.length - 6]
  const f = unit(a.x - b.x, a.z - b.z), lat = { x: -f.z, z: f.x }
  const side = ground(a.x + lat.x * 5, a.z + lat.z * 5) < ground(a.x - lat.x * 5, a.z - lat.z * 5) ? 1 : -1
  const mid = { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 }
  const stop = { x: mid.x + lat.x * side * 3.6, z: mid.z + lat.z * side * 3.6, y: goalY + 0.03, ry: Math.atan2(-f.z, f.x), f, lat: { x: lat.x * side, z: lat.z * side } }
  solids.push({ x: stop.x + stop.lat.x * 1.1, z: stop.z + stop.lat.z * 1.1, sx: 6, sz: 0.3, ry: stop.ry, top: stop.y + 2.6, kind: 'wall' }) // its back wall
  // boarding: at the Carioca station's door on the esplanade; on the largo, at the stop
  const ey = squareY(LARGO_ARCOS)
  const boardBase = { x: (CARIOCA.x0 + CARIOCA.x1) / 2, z: CARIOCA.z1 + 1.4, y: ey }
  const exitBase = { x: boardBase.x, z: boardBase.z + 1.6, y: ey, heading: 0 }
  const boardTop = { x: stop.x - stop.lat.x * 0.6, z: stop.z - stop.lat.z * 0.6, y: stop.y }
  // stepping off ahead of the car, onto the largo, facing on along the line (the camera behind, beside the car)
  const exitTop = { x: stop.x - stop.lat.x * 0.6 + f.x * 6, z: stop.z - stop.lat.z * 0.6 + f.z * 6, y: stop.y, heading: Math.atan2(f.x, f.z) }
  return {
    id: 'bonde', name: 'Bonde de Santa Teresa', short: 'tram', track, cum, length, level: level.length, stop, solids, rails: [], viewers: [], steps: [],
    ends: [
      { at: 'base', name: 'Carioca', board: boardBase, exit: exitBase, to: 'Santa Teresa' },
      { at: 'top', name: 'Largo do Curvelo', board: boardTop, exit: exitTop, to: 'Carioca' },
    ],
  }
}
