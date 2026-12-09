import { pointAt } from '../traffic/trafficNet.js'

// Pursuit driving (tested in pursuit.test.js): a police car close to the
// player leaves the traffic's lanes and drives straight at them, anywhere on
// the roads (across junctions, the oncoming lanes, up the wrong way) but only
// the roads: `RoadMask` is every lane of the traffic network stamped onto a 2 m
// grid (built a 64 m chunk at a time, as cars get near), so the calçadão, the
// sand, the squares, the footbridges and the favelas' lanes are where the bike
// can go and the car can't. Every `LOOK` seconds it tries a fan of headings
// round the way to its aim (the player, led by their speed) and takes the one
// that's clearest and closest to it, slowing for the bend and for what's in
// front; it brakes and backs out when it's boxed in. Hitting something hard
// (a wall, a parked car, another car) wrecks it for a few seconds: one way
// to shake them off. Everything outside comes through `env`, so Node can test it.

export const PURSUIT = {
  top: 27, // m/s, flat out (about 97 km/h: a CG flat out, not a sport bike)
  accel: 5,
  brake: 9,
  steer: 0.5, // the most the front wheels turn (rad)
  wheelbase: 2.7,
  yawMax: 1.5, // rad/s at any speed
  look: 0.1, // seconds between looks ahead
  fan: [0, 0.3, -0.3, 0.6, -0.6, 0.95, -0.95, 1.35, -1.35], // headings tried, about the way to the aim
  sample: 2, // m between samples along each
  wreck: 11, // hitting something faster than this (m/s) wrecks the car …
  wreckTime: 3.2, // … for this long
  stuckTime: 1, // seconds boxed in before backing out
  reverse: 1.3, // seconds backing out
  turnabout: 1.7, // facing further than this from where it wants to go, slow: a tight three-point turn …
  turnYaw: 1.2, // … swinging round at this rate (rad/s), creeping forward or back
}

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a))

/** Where cars can drive: the traffic network's lanes, widened to their road, on a 2 m grid built as needed. */
export class RoadMask {
  constructor(net, { cell = 2, chunk = 64 } = {}) {
    this.net = net
    this.cell = cell
    this.chunk = chunk
    this.n = Math.round(chunk / cell)
    this.chunks = new Map()
    this.p = {}
  }

  drivable(x, z) {
    const { chunk, cell, n } = this
    const ci = Math.floor(x / chunk), cj = Math.floor(z / chunk)
    const key = (ci + 512) * 1024 + (cj + 512)
    let g = this.chunks.get(key)
    if (!g) this.chunks.set(key, (g = this.build(ci, cj)))
    const i = Math.min(n - 1, Math.floor((x - ci * chunk) / cell)), j = Math.min(n - 1, Math.floor((z - cj * chunk) / cell))
    return g[j * n + i] === 1
  }

  build(ci, cj) {
    const { chunk, cell, n, p } = this
    const g = new Uint8Array(n * n)
    const x0 = ci * chunk, z0 = cj * chunk
    const cx = x0 + chunk / 2, cz = z0 + chunk / 2
    // every lane near enough to reach in (lanes are up to ~110 m long: look wide, stamp only inside)
    const lanes = this.net.lanesNear(cx, cz, 0, chunk + 90)
    const stamp = (x, z, r) => {
      const i0 = Math.max(0, Math.floor((x - r - x0) / cell)), i1 = Math.min(n - 1, Math.floor((x + r - x0) / cell))
      const j0 = Math.max(0, Math.floor((z - r - z0) / cell)), j1 = Math.min(n - 1, Math.floor((z + r - z0) / cell))
      for (let j = j0; j <= j1; j++) {
        const zc = z0 + (j + 0.5) * cell
        for (let i = i0; i <= i1; i++) {
          const xc = x0 + (i + 0.5) * cell
          if ((xc - x) ** 2 + (zc - z) ** 2 <= r * r) g[j * n + i] = 1
        }
      }
    }
    for (const e of lanes) {
      const r = (e.laneW || 3) * 0.5 + 0.9
      // on past both ends by the junction's width, so the box between the stop lines is road too
      const reach = 11
      for (let s = -reach; s <= e.length + reach; s += 1.5) {
        const q = pointAt(e, s, p)
        let x = q.x, z = q.z
        if (s < 0) { x += q.hx * s; z += q.hz * s } else if (s > e.length) { x += q.hx * (s - e.length); z += q.hz * (s - e.length) }
        if (x < x0 - r - 2 || x > x0 + chunk + r + 2 || z < z0 - r - 2 || z > z0 + chunk + r + 2) continue
        stamp(x, z, r)
      }
    }
    return g
  }
}

/**
 * How far a car at (x, y, z) could go heading `h` before it leaves the road, meets a solid, or another vehicle
 * (`others`: [{ x, z, sin, cos, hl, hw }]), up to `max`.
 */
export function clearance(x, y, z, h, max, v, env, others) {
  const sx = Math.sin(h), cz = Math.cos(h)
  let top = y
  for (let d = PURSUIT.sample; d <= max; d += d < 12 ? PURSUIT.sample : PURSUIT.sample * 1.5) {
    const px = x + sx * (d + v.hl * 0.6), pz = z + cz * (d + v.hl * 0.6)
    if (!env.drivable(px, pz)) return d - PURSUIT.sample
    const t = env.solidTop(px, pz, top + 2.5)
    if (t > top + 0.5) return d - PURSUIT.sample
    top = Math.max(y - 1, t)
    for (const o of others) {
      const dx = px - o.x, dz = pz - o.z
      if (Math.abs(dx * o.sin + dz * o.cos) < o.hl + 0.6 && Math.abs(-dx * o.cos + dz * o.sin) < o.hw + v.hw * 0.8) return d - PURSUIT.sample
    }
  }
  return max
}

/**
 * One step of a free (pursuing) car toward `v.chase.aim` ({ x, z }). v: a traffic vehicle (x, y, z, heading,
 * speed, hl, hw). env: { drivable(x, z), solidTop(x, z, y), ground(x, z), others(v, r) → nearby vehicles }.
 * Returns 'wreck' the step it crashes, else null.
 */
export function freeDrive(v, dt, env) {
  const c = v.chase
  const P = PURSUIT
  if (c.wreck > 0) {
    // wrecked: sits there, steaming
    c.wreck -= dt
    v.speed = 0
    v.braking = true
    return null
  }
  const aim = c.aim
  const dx = aim.x - v.x, dz = aim.z - v.z
  const dist = Math.hypot(dx, dz)
  const toAim = Math.atan2(dx, dz)

  c.lookT -= dt
  if (c.lookT <= 0) {
    c.lookT = P.look
    const max = 15 + Math.abs(v.speed) * 2
    const others = env.others(v, max + 8)
    let best = -Infinity
    for (const off of P.fan) {
      const h = toAim + off
      const clear = clearance(v.x, v.y, v.z, h, max, v, env, others)
      // the clearest way that still goes toward the aim, not swinging the car about for nothing
      const score = Math.min(1, clear / Math.min(max, dist + 2)) * 1.3 + Math.cos(off) * 0.9 - Math.abs(wrap(h - v.heading)) * 0.15
      if (score > best) { best = score; c.want = h; c.clear = clear }
    }
    c.ahead = clearance(v.x, v.y, v.z, v.heading, max, v, env, others)
  }

  const err = wrap(c.want - v.heading)
  c.turning = c.reverseT <= 0 && Math.abs(err) > (c.turning ? 0.6 : P.turnabout) && Math.abs(v.speed) < 6
  // boxed in: back out, turning the other way
  if (c.reverseT > 0) {
    c.reverseT -= dt
    v.speed = Math.max(-4, v.speed - P.brake * dt)
  } else if (c.turning) {
    // facing the wrong way: swing round on the spot, a three-point turn sped up, creeping forward while there's room
    const creep = c.ahead > 3.5 ? 2.2 : -2.2
    v.speed += Math.max(-P.brake * dt, Math.min(P.accel * dt, creep - v.speed))
    v.braking = true
    c.stuck = 0
  } else {
    let want = P.top * Math.max(0.3, 1 - Math.abs(err) / 1.6)
    // room along the way it's turning into, and nothing right in front if it's going straight on
    want = Math.min(want, Math.sqrt(2 * P.brake * 0.75 * Math.max(0, c.clear - 3)))
    if (Math.abs(err) < 0.3) want = Math.min(want, Math.sqrt(2 * P.brake * Math.max(0, c.ahead - 2)))
    // close in on the aim, matching its speed rather than running it down (unless `ram`)
    if (!c.ram) want = Math.min(want, (c.aimSpeed || 0) + Math.max(0, dist - 7) * 0.9)
    v.braking = want < v.speed - 0.3
    v.speed = want > v.speed ? Math.min(want, v.speed + P.accel * dt) : Math.max(want, v.speed - P.brake * dt)
    c.stuck = v.speed < 0.8 && dist > 9 && (c.ahead < 3 || c.hitT > 0) ? c.stuck + dt : 0
    if (c.stuck > P.stuckTime) { c.stuck = 0; c.reverseT = P.reverse; c.revSide = err > 0 ? -1 : 1 }
  }

  // steering: a bicycle model, the wheels' lock limited (or the three-point turn's swing)
  const steerTo = c.reverseT > 0 ? c.revSide * P.steer : Math.max(-P.steer, Math.min(P.steer, err * 1.4))
  const yaw = c.turning ? Math.sign(err) * P.turnYaw : Math.max(-P.yawMax, Math.min(P.yawMax, (v.speed / P.wheelbase) * Math.tan(steerTo)))
  v.heading = wrap(v.heading + yaw * dt)

  // move, unless something's there: front corners and middle against the road's edge, the solids and the traffic
  const step = v.speed * dt
  const nx = v.x + Math.sin(v.heading) * step, nz = v.z + Math.cos(v.heading) * step
  const sgn = v.speed >= 0 ? 1 : -1
  const fx = Math.sin(v.heading) * v.hl * sgn, fz = Math.cos(v.heading) * v.hl * sgn
  const rx = -Math.cos(v.heading) * v.hw * 0.85, rz = Math.sin(v.heading) * v.hw * 0.85
  const others = env.others(v, v.hl * 2 + 4)
  const blockedAt = (px, pz) => {
    if (!env.drivable(px, pz)) return 'edge'
    if (env.solidTop(px, pz, v.y + 2.5) > v.y + 0.55) return 'solid'
    for (const o of others) {
      const ox = px - o.x, oz = pz - o.z
      if (Math.abs(ox * o.sin + oz * o.cos) < o.hl && Math.abs(-ox * o.cos + oz * o.sin) < o.hw) return 'car'
    }
    return null
  }
  const hit = blockedAt(nx + fx + rx, nz + fz + rz) || blockedAt(nx + fx - rx, nz + fz - rz) || blockedAt(nx + fx, nz + fz)
  if (hit) {
    const impact = Math.abs(v.speed)
    v.speed = 0
    c.lookT = 0
    c.hitT = (c.hitT || 0) + dt
    if (impact > P.wreck && hit !== 'edge') {
      c.wreck = P.wreckTime
      return 'wreck'
    }
    // the road's edge at speed is a kerb it mounts and stops at, a bump at worst
    return null
  }
  c.hitT = 0
  v.x = nx
  v.z = nz
  v.y = env.ground(v.x, v.z)
  v.pitch = 0
  return null
}

/** Put a free car back on the nearest lane of `net` going its way (within `reach` m), or false. */
export function rejoin(v, net, reach = 30) {
  const p = {}
  let best = null, bestD = Infinity, bestS = 0
  for (const e of net.lanesNear(v.x, v.z, 0, reach + 60)) {
    if (e.kind === 'turn') continue
    for (let s = 0; s <= e.length; s += 2) {
      pointAt(e, s, p)
      const d = Math.hypot(p.x - v.x, p.z - v.z)
      if (d > reach) continue
      // facing the lane's way matters: turning round costs more than a few metres
      const facing = Math.sin(v.heading) * p.hx + Math.cos(v.heading) * p.hz
      const cost = d + (1 - facing) * 12
      if (cost < bestD) { bestD = cost; best = e; bestS = s }
    }
  }
  if (!best) return false
  v.route = [best]
  v.s = bestS
  v.lat = v.latTarget = v.latVel = 0
  return true
}
