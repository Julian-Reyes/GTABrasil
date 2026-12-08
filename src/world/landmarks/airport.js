// Santos Dumont as plain data (tested in airport.test.js; own stream 1936, the year it opened): the airport on its
// landfill in the runway's frame (u along the runway from its southern end, a in SANTOS_DUMONT; v across it, positive
// landward): runway 02/20 with its markings and lights, the parallel taxiway joined to the runway's ends by turning
// loops, the apron in front of the terminal (nose-in stands, five with jet bridges), the terminal along Av. Infante
// Dom Henrique, the control tower, two hangars, the fence along the landside, airliners at the stands (invented
// liveries), and one that lands, taxis round, holds and takes off again, over and over (planePose()).
// airportMeshes.js draws it; City.jsx registers its solids and people, Landmarks.jsx flies the plane.
import { SANTOS_DUMONT, bayDist, QUAY, QUAY_Y, mulberry32 } from '../terrain.js'
import { POSE } from '../../people/peoplePlan.js'

const A = SANTOS_DUMONT
const LEN = Math.hypot(A.bx - A.ax, A.bz - A.az)
const UX = (A.bx - A.ax) / LEN, UZ = (A.bz - A.az) / LEN
/** The runway's frame: origin at its southern end, U along it, V across it toward the city; y the landfill's level. */
export const AIR = { ax: A.ax, az: A.az, ux: UX, uz: UZ, vx: UZ, vz: -UX, len: LEN, y: QUAY_Y }

export function airToWorld(u, v) {
  return { x: AIR.ax + AIR.ux * u + AIR.vx * v, z: AIR.az + AIR.uz * u + AIR.vz * v }
}
export function worldToAir(x, z) {
  const dx = x - AIR.ax, dz = z - AIR.az
  return { u: dx * AIR.ux + dz * AIR.uz, v: dx * AIR.vx + dz * AIR.vz }
}
/** The world yaw (three's rotation.y, a model built facing +z) of a heading `a` in the frame (0 along +u, π/2 along +v). */
export function airYaw(a) {
  const fx = AIR.ux * Math.cos(a) + AIR.vx * Math.sin(a), fz = AIR.uz * Math.cos(a) + AIR.vz * Math.sin(a)
  return Math.atan2(fx, fz)
}

// ---- the layout ----
export const RUNWAY = { u0: -10, u1: 538, half: 21, shoulder: 26, keys: 15, blast: 26 }
/** The parallel taxiway, and the loops of radius `r` joining it to the runway's ends. */
export const TAXIWAY = { v: 34, half: 8, u0: 40, u1: 470, r: 17 }
export const APRONS = [
  { u0: 150, u1: 470, v0: 42, v1: 88 }, // the terminal's
  { u0: 12, u1: 132, v0: 42, v1: 62 }, // the hangars'
]
export const TERMINAL = { u0: 190, u1: 430, v0: 88, v1: 114, H: 11.8 }
/** The stands: u of each one's centre line, the nose at `nose` (v). Those with a jet bridge from the terminal: `bridge`. */
export const STANDS = { u: [175, 220, 265, 310, 355, 400], nose: 86, bridge: [false, true, true, true, true, true] }
export const TOWER = { u: 462, v: 100, H: 30 }
export const HANGARS = [{ u: 42, v: 79, L: 52, D: 30, H: 13 }, { u: 102, v: 79, L: 46, D: 30, H: 11 }]
export const FENCE = { v: 116, H: 2.6 }
/** An airliner, as the meshes build it: length, span, fuselage radius and the height of its axis. */
export const PLANE = { L: 34, span: 32, r: 1.95, axis: 3.4 }
export const LIVERIES = [0x1d4e89, 0xe0612a, 0x7a1f4b, 0x1f7a5a, 0xd9a400]

// ---- the flight ----
/** The cycle: in on a 3° glide from far over the bay, touch down, roll out, round the loop onto the taxiway, back down it,
 *  round the southern loop onto the runway, hold, take off and climb out to the north-east over the bay. */
export const FLIGHT = { far: 2600, td: 60, vTd: 68, vTaxi: 10, rot: 400, vRot: 72, glide: Math.tan((3 * Math.PI) / 180), climb: Math.tan((9 * Math.PI) / 180), out: 3800, hold: 9 }

function legs() {
  const F = FLIGHT, T = TAXIWAY
  const approach = F.far / F.vTd
  const decel = (F.vTd * F.vTd - F.vTaxi * F.vTaxi) / (2 * (T.u1 - F.td)), rollout = (F.vTd - F.vTaxi) / decel
  const loop = (Math.PI * T.r) / F.vTaxi, taxi = (T.u1 - T.u0) / F.vTaxi
  const accel = (F.vRot * F.vRot) / (2 * (F.rot - T.u0)), roll = F.vRot / accel
  const climb = F.out / F.vRot
  return { approach, rollout, loop, taxi, hold: F.hold, roll, climb, decel, accel }
}
export const LEGS = legs()
export const CYCLE = LEGS.approach + LEGS.rollout + 2 * LEGS.loop + LEGS.taxi + LEGS.hold + LEGS.roll + LEGS.climb

/**
 * The flying plane at time `time` (s): { u, v, y (its wheels above the landfill), a (heading in the frame), pitch,
 * roll, gear (1 down, 0 up), speed }.
 */
export function planePose(time, out = {}) {
  const F = FLIGHT, T = TAXIWAY, L = LEGS
  let t = ((time % CYCLE) + CYCLE) % CYCLE
  out.roll = 0
  out.gear = 1
  if (t < L.approach) {
    const u = F.td - F.far + F.vTd * t
    const flare = Math.max(0, 1 - (F.td - u) / 120) // the last 120 m: the nose comes up, the descent eases
    out.u = u; out.v = 0; out.a = 0; out.speed = F.vTd
    out.y = Math.max(0, (F.td - u) * F.glide * (1 - 0.35 * flare * flare))
    out.pitch = 0.04 + 0.06 * flare
    return out
  }
  t -= L.approach
  if (t < L.rollout) {
    out.u = F.td + F.vTd * t - 0.5 * L.decel * t * t; out.v = 0; out.a = 0; out.y = 0
    out.speed = F.vTd - L.decel * t
    out.pitch = Math.max(0, 0.1 - t * 0.12) * 0.6
    return out
  }
  t -= L.rollout
  if (t < L.loop) {
    // round the northern loop: centre (u1, r), from (u1, 0) heading +u to (u1, 2r) heading -u, turning left
    const th = (t / L.loop) * Math.PI
    out.u = T.u1 + Math.sin(th) * T.r; out.v = T.r - Math.cos(th) * T.r; out.a = th
    out.y = 0; out.pitch = 0; out.roll = 0; out.speed = F.vTaxi
    return out
  }
  t -= L.loop
  if (t < L.taxi) {
    out.u = T.u1 - F.vTaxi * t; out.v = T.v; out.a = Math.PI; out.y = 0; out.pitch = 0; out.speed = F.vTaxi
    return out
  }
  t -= L.taxi
  if (t < L.loop) {
    // round the southern loop: centre (u0, r), from (u0, 2r) heading -u back to (u0, 0) heading +u, turning left
    const th = (t / L.loop) * Math.PI
    out.u = T.u0 - Math.sin(th) * T.r; out.v = T.r + Math.cos(th) * T.r; out.a = Math.PI + th
    out.y = 0; out.pitch = 0; out.speed = F.vTaxi
    return out
  }
  t -= L.loop
  if (t < L.hold) {
    out.u = T.u0; out.v = 0; out.a = 0; out.y = 0; out.pitch = 0; out.speed = 0
    return out
  }
  t -= L.hold
  if (t < L.roll) {
    out.u = T.u0 + 0.5 * L.accel * t * t; out.v = 0; out.a = 0; out.y = 0; out.speed = L.accel * t
    out.pitch = Math.max(0, (t - (L.roll - 1.6)) / 1.6) * 0.15 // rotating
    return out
  }
  t -= L.roll
  out.u = F.rot + F.vRot * t; out.v = 0; out.a = 0; out.speed = F.vRot
  out.y = F.vRot * t * F.climb * Math.min(1, t / 4) // easing into the climb
  out.pitch = 0.15
  out.gear = Math.min(1, Math.max(0, 1 - (t - 3) / 3))
  return out
}

// ---- the plan ----
let PLAN = null
export function airport() {
  if (!PLAN) PLAN = planAirport()
  return PLAN
}

/** The fence along the landside, v = FENCE.v, from past the quay's wall at one end to past it at the other, the
 *  terminal standing in for it in the middle; and round the airport's southern end at 145 m from the runway's. */
export function fenceLine() {
  const pts = []
  const vAt = (u) => {
    if (u < 0) return Math.min(FENCE.v, Math.sqrt(Math.max(0, 145 * 145 - u * u)))
    return FENCE.v
  }
  const wet = (u) => {
    const p = airToWorld(u, vAt(u))
    return bayDist(p.x, p.z) < -QUAY.wall - 1.5
  }
  let u0 = 0
  while (u0 > -150 && !wet(u0)) u0 -= 2
  let u1 = RUNWAY.u1
  while (u1 < 700 && !wet(u1)) u1 += 2
  for (let u = u0; u <= u1; u += 2) pts.push([u, vAt(u)])
  return pts
}

export function planAirport() {
  const rnd = mulberry32(1936)
  const solids = [], crowd = [], masts = [], planes = []
  const box = (u, v, L, D, top, a = 0, kind = 'wall') => {
    const p = airToWorld(u, v)
    solids.push({ x: p.x, z: p.z, sx: L, sz: D, ry: airYaw(Math.PI / 2) + a, top: AIR.y + top, kind })
  }
  const ryU = airYaw(Math.PI / 2) // facing +v, so a box's local x runs along u

  // the terminal, the tower, the hangars
  box((TERMINAL.u0 + TERMINAL.u1) / 2, (TERMINAL.v0 + TERMINAL.v1) / 2, TERMINAL.u1 - TERMINAL.u0, TERMINAL.v1 - TERMINAL.v0, TERMINAL.H)
  { const p = airToWorld(TOWER.u, TOWER.v); solids.push({ x: p.x, z: p.z, sx: 5.2, sz: 5.2, ry: ryU, top: AIR.y + TOWER.H + 5, kind: 'wall' }) }
  for (const h of HANGARS) box(h.u, h.v, h.L, h.D, h.H)
  // the canopy's columns along the terminal's front
  for (let u = TERMINAL.u0 + 6; u < TERMINAL.u1; u += 12) box(u, TERMINAL.v1 + 4.6, 0.5, 0.5, 5.2)

  // the fence: strips between its posts, left out where the terminal stands
  const fence = fenceLine().filter(([u]) => u < TERMINAL.u0 - 0.5 || u > TERMINAL.u1 + 0.5)
  for (let i = 0; i + 1 < fence.length; i++) {
    const [ua, va] = fence[i], [ub, vb] = fence[i + 1]
    if (ub - ua > 2.5) continue // the terminal's gap
    const a = airToWorld(ua, va), b = airToWorld(ub, vb)
    solids.push({ x: (a.x + b.x) / 2, z: (a.z + b.z) / 2, sx: Math.hypot(b.x - a.x, b.z - a.z) + 0.2, sz: 0.3, ry: Math.atan2(-(b.z - a.z), b.x - a.x), top: AIR.y + FENCE.H, kind: 'wall' })
  }

  // airliners at the stands, nose in, each in an airline's colours
  STANDS.u.forEach((u, i) => {
    if (rnd() < 0.15) return
    const v = STANDS.nose - PLANE.L / 2, p = airToWorld(u, v)
    planes.push({ x: p.x, y: AIR.y, z: p.z, ry: airYaw(Math.PI / 2), c: LIVERIES[Math.floor(rnd() * LIVERIES.length)], stand: i })
    box(u, v, PLANE.r * 2, PLANE.L, PLANE.axis + PLANE.r)
  })

  // floodlight masts along the terminal's face, between the stands
  for (let k = 0; k <= STANDS.u.length; k++) {
    const u = k === 0 ? STANDS.u[0] - 22.5 : STANDS.u[k - 1] + 22.5
    if (u < TERMINAL.u0 - 30) continue
    const p = airToWorld(u, TERMINAL.v0 - 1.5)
    masts.push({ x: p.x, y: AIR.y, z: p.z })
  }

  // travellers at the terminal's doors, under the canopy, a queue of them at the taxi rank
  for (let k = 0; k < 26; k++) {
    const u = TERMINAL.u0 + 10 + rnd() * (TERMINAL.u1 - TERMINAL.u0 - 20), v = TERMINAL.v1 + 1.2 + rnd() * 3.5, p = airToWorld(u, v)
    crowd.push({ x: p.x, y: AIR.y, z: p.z, ry: rnd() * 6.28, pose: POSE.stand, setting: 'promenade', day: 0.7, night: 0.35, flags: 0 })
  }
  for (let k = 0; k < 9; k++) {
    const p = airToWorld(TERMINAL.u1 - 14 - k * 1.1, TERMINAL.v1 + 4)
    crowd.push({ x: p.x, y: AIR.y, z: p.z, ry: airYaw(0), pose: POSE.stand, setting: 'promenade', day: 0.8, night: 0.5, flags: 0 })
  }

  return { solids, crowd, masts, planes, fence: fenceLine() }
}
