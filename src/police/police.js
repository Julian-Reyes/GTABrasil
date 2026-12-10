import { Wanted } from './wanted.js'
import { outfit, POSE, TOP, SHOES } from '../people/peoplePlan.js'
import { rayHit, groundAt, solidTopAt, rayDistance } from '../world/collide.js'
import { findPath } from './navigate.js'
import { RoadMask, freeDrive, rejoin } from './pursuit.js'
import { NIGHT } from '../world/env.js'
import { castShot, damage } from '../combat/ballistics.js'
import { mulberry32 } from '../world/terrain.js'

// The police (GTA part 2): the wanted level (wanted.js) and the officers and
// cars it sends. Cars are vehicles in the traffic (traffic.js, `police` set:
// white sedans with a light bar, siren on, through reds, each turn chosen
// toward where they're going); each carries two officers. Close to the player
// (or to where the player was last seen, while they search) a car pulls up
// and its officers get out: free walkers in the crowd (crowd.js, `cop` set, in
// navy) whose steering is brain() here. With one star they run up to arrest
// (busted: close by and the player all but stopped, a moment); with two or
// more they stop where they can see the player and shoot (a pistol, an SMG's
// bursts at four stars and up; the chance of a hit falls with distance and
// speed, the misses really land somewhere, and can hit anyone). Left far
// behind, the officers run back to the car and it gives chase again. When the
// player has got away (wanted.js clears), the officers walk back and the cars
// switch off their sirens and drive off into the traffic.
//
// It runs once a frame from Bike.jsx (update()), after the fixed steps;
// the walkers' steering runs inside the crowd's own frame update.

export const POLICE = {
  cars: [0, 1, 2, 3, 4, 6], // police cars after you, by stars
  spawn: [80, 170], // how far from the player a new car starts (m, along lanes)
  spawnGap: 1.6, // seconds between new cars
  crew: 2,
  maxOfficers: 12,
  dismount: 30, // pull up and get out within this of the player (seen), or of where they're searching
  regroup: 70, // the player this far from the car (and the officers far behind): back in and after them
  stuck: 4, // seconds stopped within `stuckNear` of the player before getting out anyway
  stuckNear: 90,
  passing: 8, // got within `stuckNear` and now this much further off than the closest: the lanes go no nearer, get out
  // what they can see: a cone ahead (half-angle, range), shorter at night; once they've seen you they keep
  // their eyes on you (`track` s, any direction) until a wall gets between you; and they hear you close by
  sight: { car: 70, carCone: 0.85, foot: 55, footCone: 1.05, track: 1.4, night: 0.65, room: 8, disguise: 0.3 },
  hear: { walk: 2.5, run: 8, bike: 8, bikePerSpeed: 0.75, bikeMax: 22 },
  look: 0.2, // seconds between sight checks
  chase: 75, // a car closer than this that can see the player leaves its lanes and drives straight at them
  release: 170, // … and goes back to its lanes beyond this (or once they've lost the player)
  stopped: 2.8, // on the bike, the crew gets out only once the player has been stopped this long
  ramStars: 3, // from this many stars they try to knock the bike over
  ram: 7, // m/s: a car this fast touching the bike knocks the rider off
  blocked: 1.6, // seconds a chasing car sits blocked near the player (off the road) before the crew gets out
  shout: 35, // an officer who sees the player within this shouts
  near: 35, // hiding: the stars don't wind down while any of them is this close

  run: 4.5, // m/s, an officer running
  walk: 1.6,
  range: [0, 0, 38, 44, 50, 56], // officers open fire within this, by stars (not at one)
  fireGap: [0, 0, 1.25, 1.0, 0.8, 0.7], // seconds between shots (or bursts)
  burst: [0, 0, 1, 1, 3, 3], // shots a time
  burstGap: 0.09,
  damage: [6, 10], // to the player, per hit
  civilianDamage: 30, // to anyone else a miss finds
  arrest: 1.8, // busted: an officer this close …
  arrestTime: 1.3, // … this long, the player all but stopped …
  arrestStars: 2, // … at this many stars or fewer
  health: 100,
  eye: 1.6,
}

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a))
const UNIFORM = { shirt: 0x1d2a48, pants: 0x161d33, hair: 0x101218 }
const sightHit = {}, shot = {}
/** Where an officer can run: nothing standing more than a step over the ground, and not the sea. */
const walkable = (x, z) => {
  const g = groundAt(x, z)
  return g > 0.25 && solidTopAt(x, z, g + 2.2) - g < 0.45
}

/** An officer's look: someone from the city, in the police's navy, long trousers, dark shoes, a cap's dark top. */
function uniform(rnd) {
  const o = outfit(rnd, 'street')
  return { ...o, shirt: UNIFORM.shirt, pants: UNIFORM.pants, hair: UNIFORM.hair, style: [0.88, TOP.shirt, 0.17, SHOES.dark], lin: null }
}

export class Police {
  constructor() {
    this.wanted = new Wanted()
    this.cars = [] // the traffic's police vehicles: { v, state }
    this.officers = []
    this.rnd = mulberry32(1997)
    this.spawnT = 0
    this.lookT = 0
    this.seen = false
    this.arrestT = 0
    this.ctx = null
    this.crowd = null
    this.events = [] // { type: 'shot', x, y, z, burst } for the sound; 'busted'
    this.alerts = [] // { kind: 'spotted' | 'lost' | 'cleared' | 'shout' | 'wreck', x, z } for the HUD and the voices
    this.plans = 0 // ways found on foot this frame (one a frame)
    this.mask = null
    this.env = null
    this.time = 0
    this.pvx = this.pvz = 0 // the player's velocity, smoothed
    this.px = this.pz = null
  }

  /** Everyone stood down and gone (wasted, busted, a teleport). */
  reset(traffic, crowd) {
    this.wanted.clear()
    for (const c of this.cars) c.v.gone = true
    if (traffic) traffic.vehicles = traffic.vehicles.filter((v) => !v.police)
    if (crowd) for (const w of this.officers) crowd.remove(w)
    this.cars.length = 0
    this.officers.length = 0
    this.arrestT = 0
    this.seen = false
    this.alerts.length = 0
  }

  /** How many police are about (for the HUD and the minimap). */
  units() {
    return this.cars.length + this.officers.length
  }

  // ---- crimes ------------------------------------------------------------------

  /** Whether anyone (people about, or the police) is near enough (x, z) to see a crime there. */
  witnessed(x, z) {
    const crowd = this.crowd
    if (crowd) {
      let n = 0
      for (const w of crowd.walkers) {
        if (w.dead != null) continue
        const d2 = (w.x - x) ** 2 + (w.z - z) ** 2
        if (w.cop && d2 < 90 * 90) return true
        if (d2 < 40 * 40 && ++n >= 1) return true
      }
    }
    for (const c of this.cars) if ((c.v.x - x) ** 2 + (c.v.z - z) ** 2 < 90 * 90) return true
    return this.wanted.level > 0
  }

  /** A crime by the player at (x, z): 'shot' needs someone to see it; the rest have a victim who does. */
  crime(kind, x, z) {
    if ((kind === 'shot' || kind === 'steal') && !this.witnessed(x, z)) return false
    this.wanted.crime(kind, x, z)
    return true
  }

  // ---- the frame -------------------------------------------------------------------

  /**
   * ctx: { traffic, crowd, player: { x, y, z, speed, onFoot, chest, inRoom, disguised (in a car they aren't
   * after) }, hurt(amount, fromX, fromZ), knock(speed, fx, fz), alive }.
   * Returns 'busted' the frame the player is arrested, 'cleared' when they've got away, else null.
   */
  update(dt, ctx) {
    this.ctx = ctx
    this.plans = 0
    const { traffic, crowd, player } = ctx
    if (crowd && this.crowd !== crowd) {
      this.crowd = crowd
      crowd.copBrain = (w, d) => this.brain(w, d)
    }
    this.time += dt
    if (traffic && (!this.mask || this.mask.net !== traffic.net)) {
      // pursuit driving: the roads as a mask, and the traffic hands chasing cars to freeDrive()
      this.mask = new RoadMask(traffic.net)
      const mask = this.mask
      this.env = { drivable: (x, z) => mask.drivable(x, z), solidTop: solidTopAt, ground: traffic.ground, others: (v, r) => traffic.around(v, r) }
      traffic.freeDriver = (v, step) => this.freeStep(v, step)
    }
    // the player's velocity (where the cars aim ahead of them)
    if (this.px !== null && dt > 0) {
      const k = Math.min(1, dt * 4)
      this.pvx += ((player.x - this.px) / dt - this.pvx) * k
      this.pvz += ((player.z - this.pz) / dt - this.pvz) * k
      if (Math.hypot(player.x - this.px, player.z - this.pz) > 30) this.pvx = this.pvz = 0 // a teleport
    }
    this.px = player.x
    this.pz = player.z
    this.stillT = player.onFoot || player.speed < 2 ? (this.stillT || 0) + dt : 0
    const W = this.wanted
    // let go of what the traffic and the crowd have dropped
    this.cars = this.cars.filter((c) => !c.v.gone)
    if (crowd) this.officers = this.officers.filter((w) => crowd.walkers.includes(w))
    if (!traffic) return null

    // what the police can see
    this.lookT -= dt
    if (this.lookT <= 0) {
      const wasSeen = this.seen, wasSearching = W.searching
      this.seen = W.level > 0 && this.canSee(player, POLICE.look)
      this.lookT = POLICE.look
      if (this.seen && !wasSeen && wasSearching) this.alerts.push({ kind: 'spotted', x: player.x, z: player.z })
      if (this.seen) this.everSeen = true
      // anyone close enough that hiding right there doesn't wind the stars down
      const n2 = POLICE.near * POLICE.near
      this.near = this.officers.some((w) => w.dead == null && (w.x - player.x) ** 2 + (w.z - player.z) ** 2 < n2) ||
        this.cars.some((c) => !c.state.abandoned && (c.v.x - player.x) ** 2 + (c.v.z - player.z) ** 2 < n2)
    }
    if (W.level === 0) this.everSeen = false
    const wasSearching = W.searching
    const result = W.update(dt, this.seen, player.x, player.z, this.near)
    if (W.searching && !wasSearching && this.everSeen) this.alerts.push({ kind: 'lost', x: W.lastX, z: W.lastZ })
    if (result === 'cleared') { this.standDown(); this.alerts.push({ kind: 'cleared', x: player.x, z: player.z }) }

    if (W.level > 0) {
      // more cars as the stars go up
      const active = this.cars.filter((c) => !c.state.abandoned).length
      this.spawnT -= dt
      if (active < POLICE.cars[W.level] && this.spawnT <= 0) {
        this.spawnT = POLICE.spawnGap
        const state = { siren: true, target: { x: W.lastX, z: W.lastZ }, parked: false, crew: POLICE.crew, out: [], stuck: 0, abandoned: false, jx: 0, jz: 0 }
        const v = traffic.addPolice(player, POLICE.spawn[0], POLICE.spawn[1], state)
        if (v) this.cars.push({ v, state })
      }
    }
    for (const c of this.cars) this.drive(c, dt, player)
    // knocked off the bike by a chasing car
    if (!player.onFoot && W.level >= POLICE.ramStars && ctx.knock) {
      for (const c of this.cars) {
        const v = c.v
        if (!v.free || c.state.parked || v.speed < POLICE.ram || (c.state.ramT ?? 0) > this.time) continue
        const dx = player.x - v.x, dz = player.z - v.z
        const along = dx * Math.sin(v.heading) + dz * Math.cos(v.heading)
        const across = -dx * Math.cos(v.heading) + dz * Math.sin(v.heading)
        if (Math.abs(along) < v.hl + 0.7 && Math.abs(across) < v.hw + 0.5) {
          c.state.ramT = this.time + 3
          ctx.knock(v.speed, Math.sin(v.heading), Math.cos(v.heading))
        }
      }
    }

    // busted: an officer right there and the player not getting away, at a star or two
    let close = false
    if (W.level > 0 && W.level <= POLICE.arrestStars && player.speed < 1.2 && ctx.alive) {
      for (const w of this.officers) {
        if (w.dead == null && (w.x - player.x) ** 2 + (w.z - player.z) ** 2 < POLICE.arrest ** 2) { close = true; break }
      }
    }
    this.arrestT = close ? this.arrestT + dt : 0
    if (this.arrestT >= POLICE.arrestTime) {
      this.arrestT = 0
      return 'busted'
    }
    return result
  }

  /**
   * Whether any officer or car can see (or hear) the player: in a cone ahead of them within range (shorter at
   * night, much shorter with the player inside a shop), nothing in the way; once one has seen the player it
   * keeps its eyes on them in any direction for `sight.track` s. Each unit keeps its cone for the minimap.
   */
  canSee(p, dt) {
    const S = POLICE.sight, H = POLICE.hear
    const chestY = p.y + p.chest
    const dark = 1 - (1 - S.night) * (NIGHT.value || 0)
    const hidden = p.inRoom ? S.room : Infinity
    // while they're searching, a car they aren't looking for (not the one you were seen in) is hard to pick out
    const disguise = p.disguised && this.wanted.searching ? S.disguise : 1
    const hear = p.onFoot ? (p.speed > 2.5 ? H.run : H.walk) : Math.min(H.bikeMax, H.bike + p.speed * H.bikePerSpeed)
    const look = (u, x, y, z, facing, range, cone) => {
      u.trackT = Math.max(0, (u.trackT || 0) - dt)
      const cn = (u.cone ||= { x: 0, z: 0, h: 0, r: 0, a: 0, sees: false })
      cn.x = x; cn.z = z; cn.h = facing; cn.r = range; cn.a = cone
      const dx = p.x - x, dy = chestY - y, dz = p.z - z
      const d = Math.hypot(dx, dz)
      let sees = false
      if (d < hear * (disguise < 1 ? 0.5 : 1)) sees = true
      else if (d <= Math.min(range * (u.trackT > 0 ? 1.15 : disguise), hidden)) {
        const off = Math.abs(wrap(Math.atan2(dx, dz) - facing))
        if (u.trackT > 0 || off < cone) {
          const d3 = Math.hypot(dx, dy, dz)
          sees = d3 < 3 || !rayHit(x, y, z, dx / d3, dy / d3, dz / d3, d3 - 0.8, sightHit)
        }
      }
      if (sees) u.trackT = S.track
      cn.sees = sees
      return sees
    }
    let any = false
    for (const w of this.officers) {
      if (w.dead != null) { w.sees = false; continue }
      // standing still while searching, they look about them
      const scan = !w.moving || w.speed < 0.5 ? Math.sin(this.time * 0.9 + w.id) * 1.3 : 0
      w.sees = look(w, w.x, w.y + POLICE.eye * (w.look.sy || 1), w.z, w.heading + scan, S.foot * dark, S.footCone)
      if (w.sees && !w.shouted && Math.hypot(w.x - p.x, w.z - p.z) < POLICE.shout) {
        w.shouted = true
        this.alerts.push({ kind: 'shout', x: w.x, z: w.z })
      }
      any ||= w.sees
    }
    for (const c of this.cars) {
      if (c.state.abandoned || c.state.crew === 0) { c.state.cone = null; continue }
      any = look(c.state, c.v.x, c.v.y + 1.4, c.v.z, c.v.heading, S.car * dark, S.carCone) || any
    }
    return any
  }

  /**
   * A car: where it's going (the player while they're seen, else its own guess at where they went), whether
   * it drives the lanes or chases straight at them (pursuit.js), when to pull up and let the officers out, and
   * when to take them back and go on.
   */
  drive(c, dt, player) {
    const { v, state } = c
    const W = this.wanted
    if (W.level === 0) return
    // stood down after an escape, and now after you again (a new crime before it drove off)
    if (!state.target) {
      state.target = { x: W.lastX, z: W.lastZ }
      if (v.police) v.police.target = state.target
      state.siren = true
    }
    // live officers still out of the car
    state.out = state.out.filter((w) => w.dead == null && this.officers.includes(w))
    if (state.parked && state.crew === 0 && state.out.length === 0) {
      // nobody left to drive it
      state.abandoned = true
      state.siren = false
      return
    }
    const searching = W.searching
    if (searching) {
      // its own place to look, out the way the player was going (wanted.js guess()), a new one now and then
      state.lookT = (state.lookT ?? 0) - dt
      if (!state.guess || state.lookT <= 0 || Math.hypot(v.x - state.guess.x, v.z - state.guess.z) < 15) {
        state.guess = W.guess(this.cars.indexOf(c), this.rnd)
        state.lookT = 9 + this.rnd() * 5
      }
      state.target.x = state.guess.x
      state.target.z = state.guess.z
    } else {
      state.guess = null
      state.target.x = player.x
      state.target.z = player.z
    }
    const d = Math.hypot(v.x - player.x, v.z - player.z)
    const dt2 = Math.hypot(v.x - state.target.x, v.z - state.target.z)
    const tracking = !searching && this.seen

    // off the lanes and straight at them, close by and in sight; back to the lanes once far or lost
    if (!state.parked) {
      if (!v.free && tracking && d < POLICE.chase && this.mask.drivable(v.x, v.z)) {
        v.free = true
        v.chase = { aim: { x: player.x, z: player.z }, aimSpeed: 0, ram: false, lookT: 0, want: v.heading, clear: 0, ahead: 0, stuck: 0, reverseT: 0, wreck: 0, revSide: 1 }
        state.blockedT = 0
      } else if (v.free && !v.chase.wreck && (d > POLICE.release || (searching && dt2 > 40)) && rejoin(v, this.ctx.traffic.net)) {
        v.free = false
        v.chase = null
        state.plan = 0
        state.minD = Infinity
      }
    }
    if (state.parked && !searching && !player.onFoot && player.speed > 5 && d > 20 &&
      state.out.every((w) => Math.hypot(w.x - player.x, w.z - player.z) > 15)) {
      // the player's got away from them on the bike: back in the car and after them
      for (const w of state.out) w.toCar = c
    }
    if (v.free) {
      const ch = v.chase
      const lead = Math.min(1.2, d / 25)
      ch.aim.x = searching ? state.target.x : player.x + this.pvx * lead
      ch.aim.z = searching ? state.target.z : player.z + this.pvz * lead
      ch.aimSpeed = searching ? 0 : Math.hypot(this.pvx, this.pvz)
      ch.ram = !player.onFoot && player.speed > 4 && W.level >= POLICE.ramStars && !searching
      if (state.parked) return
      // out to arrest (or shoot) once the player's stopped or on foot near them; or the car can't get any nearer
      const slow = player.onFoot || this.stillT > POLICE.stopped
      const blocked = v.speed < 1 && !ch.wreck && (ch.ahead < 4 || ch.hitT > 0) && d < 70
      state.blockedT = blocked ? (state.blockedT || 0) + dt : 0
      const arrive = (slow && d < POLICE.dismount && v.speed < 3 && tracking) || (searching && dt2 < POLICE.dismount)
      if ((arrive || state.blockedT > POLICE.blocked) && state.crew > 0) this.dismount(c)
      return
    }

    if (!state.parked) {
      // a fresh way there every few seconds, or when where they're going has moved on
      state.plan = (state.plan ?? 0) - dt
      const moved = !state.planned || Math.hypot(state.planned.x - state.target.x, state.planned.z - state.target.z) > 25
      if (state.plan <= 0 || moved) {
        state.plan = 2.5
        if (moved) state.minD = Infinity // a new place to get to: measure the approach afresh
        state.planned = { x: state.target.x, z: state.target.z }
        state.endEdge = this.ctx.traffic.routeTo(v, state.target)
      }
      state.stuck = v.speed < 0.6 ? state.stuck + dt : 0
      // the nearest it has come to where it's going (and to the player)
      const goal = searching ? dt2 : d
      state.minD = Math.min(state.minD ?? Infinity, goal)
      const slow = player.onFoot || this.stillT > POLICE.stopped
      const arrive = searching ? dt2 < POLICE.dismount : (d < POLICE.dismount && this.seen && slow) || d < 12
      const stuck = state.stuck > POLICE.stuck && d < POLICE.stuckNear
      // on the edge that gets nearest (the lanes go no closer), or past the nearest it came: get out
      const last = state.endEdge && v.route[0] === state.endEdge && v.s > state.endEdge.length * 0.6 && d < POLICE.stuckNear * 1.25
      const passing = (last || (state.minD < POLICE.stuckNear && goal > state.minD + POLICE.passing)) && (slow || searching)
      if ((arrive || stuck || passing) && state.crew > 0) { this.dismount(c); state.minD = Infinity }
    }
    if (state.parked && state.out.length === 0 && state.crew > 0) {
      state.parked = false
      state.stuck = 0
      state.minD = Infinity
    }
  }

  /** A chasing car's fixed step (the traffic calls it for `v.free` cars): pulled up it stays, else freeDrive(). */
  freeStep(v, dt) {
    const state = v.police
    if (!v.chase || !state) return
    if (state.parked || this.wanted.level === 0) {
      v.braking = v.speed > 0.05
      v.speed = Math.max(0, v.speed - 9 * dt)
      // the crew back in: off again
      if (state.parked && state.out.length === 0 && state.crew > 0) state.parked = false
      return
    }
    if (freeDrive(v, dt, this.env) === 'wreck') this.alerts.push({ kind: 'wreck', x: v.x, z: v.z })
  }

  /** Pull up and get out, one officer from each side of the car. */
  dismount(c) {
    const { v, state } = c
    const crowd = this.crowd
    if (!crowd) return
    state.parked = true
    const fx = Math.sin(v.heading), fz = Math.cos(v.heading)
    for (let k = 0; k < state.crew && this.officers.length < POLICE.maxOfficers; k++) {
      const side = k === 0 ? 1 : -1
      const x = v.x + fz * side * 1.4 + fx * 0.3, z = v.z - fx * side * 1.4 + fz * 0.3
      const w = crowd.addFree(uniform(this.rnd), x, v.y, z, v.heading, {
        cop: true, health: POLICE.health, kind: POSE.jog, stride: 2.3, cruise: POLICE.walk, car: c,
        fireT: 0.6 + this.rnd() * 0.8, burstLeft: 0, burstT: 0, aiming: false, sees: false, sx: 0, sz: 0, toCar: null,
      })
      this.officers.push(w)
      state.out.push(w)
    }
    state.crew = 0
  }

  /** The player has got away: officers back to their cars, sirens off, and off they go. */
  standDown() {
    for (const c of this.cars) {
      c.state.siren = false
      c.state.target = null
      c.v.police.target = null
      c.state.cone = null
      // a chasing car back onto the lanes to drive off (or, nowhere near one, gone)
      if (c.v.free) {
        if (this.ctx && rejoin(c.v, this.ctx.traffic.net, 40)) { c.v.free = false; c.v.chase = null; this.ctx.traffic.extend(c.v) }
        else c.v.gone = true
      }
    }
    for (const w of this.officers) w.toCar = w.car && !w.car.v.gone ? w.car : null
  }

  // ---- an officer on foot (called from the crowd's update, once a frame) ---------------------------

  brain(w, dt) {
    const ctx = this.ctx
    if (!ctx) return
    const P = ctx.player, W = this.wanted
    w.aiming = false
    // going back to the car (left behind, or the chase is over)
    if (w.toCar || W.level === 0) {
      const c = w.toCar && !w.toCar.v.gone ? w.toCar : null
      if (!c) {
        // no car to go back to: walk off, and go once well away
        this.steer(w, dt, w.x + Math.sin(w.heading) * 10, w.z + Math.cos(w.heading) * 10, POLICE.walk)
        if (Math.hypot(w.x - P.x, w.z - P.z) > 90) this.leave(w)
        return
      }
      const v = c.v
      if (Math.hypot(w.x - v.x, w.z - v.z) < 2.6) {
        // in
        c.state.crew++
        c.state.out = c.state.out.filter((o) => o !== w)
        this.leave(w)
        return
      }
      this.chase(w, dt, v.x, v.z, W.level === 0 ? POLICE.walk : POLICE.run)
      return
    }
    const dx = P.x - w.x, dz = P.z - w.z, d = Math.hypot(dx, dz)
    if (W.searching && !w.sees) {
      // looking round where the player went (each their own guess); stopping now and then to look about them
      w.searchT = (w.searchT ?? 0) - dt
      if (!w.sx || w.searchT <= 0) {
        const g = W.guess(this.officers.indexOf(w) + 1, this.rnd)
        w.sx = g.x
        w.sz = g.z
        w.searchT = 10 + this.rnd() * 6
      }
      if (Math.hypot(w.x - w.sx, w.z - w.sz) < 3) {
        w.speed = Math.max(0, w.speed - 6 * dt)
        if (w.searchT > 4) w.searchT = 2.5 + this.rnd() * 2 // a look round, then on
        return
      }
      this.chase(w, dt, w.sx, w.sz, POLICE.run * 0.85)
      return
    }
    w.sx = 0
    if (!w.sees) w.shouted = w.shouted && W.level > 0 && !W.searching
    if (W.level >= 2 && w.sees && d < POLICE.range[W.level] && ctx.alive) {
      // stand and shoot
      w.aiming = true
      w.speed = Math.max(0, w.speed - 10 * dt)
      const want = Math.atan2(dx, dz)
      w.heading += Math.max(-7 * dt, Math.min(7 * dt, wrap(want - w.heading)))
      if (Math.abs(wrap(want - w.heading)) < 0.25) this.trigger(w, dt, d)
      return
    }
    if (d < POLICE.arrest * 0.8) {
      // right there (arresting, at a star or two): stand over them
      w.speed = Math.max(0, w.speed - 10 * dt)
      w.heading += Math.max(-7 * dt, Math.min(7 * dt, wrap(Math.atan2(dx, dz) - w.heading)))
      w.aiming = W.level >= 2
      return
    }
    this.chase(w, dt, P.x, P.z, POLICE.run)
  }

  /**
   * Toward (x, z) on foot: straight there when nothing's in the way, else along a way round the buildings
   * (navigate.js), found again every couple of seconds or when the goal has moved on.
   */
  chase(w, dt, x, z, speed) {
    const d = Math.hypot(x - w.x, z - w.z)
    w.pathT = (w.pathT ?? 0) - dt
    const eye = w.y + 1
    const clear = d < 5 || rayDistance(w.x, eye, w.z, (x - w.x) / d, 0, (z - w.z) / d, d) >= d - 0.5
    if (clear) {
      w.path = null
      this.steer(w, dt, x, z, speed)
      return
    }
    const stale = !w.path || w.pathT <= 0 || Math.hypot(w.goalX - x, w.goalZ - z) > 8
    if (stale && this.plans < 1) {
      this.plans++
      w.path = findPath(w.x, w.z, x, z, walkable) || []
      w.pathI = 0
      w.pathT = 2 + this.rnd()
      w.goalX = x; w.goalZ = z
    }
    const path = w.path
    if (!path || !path.length) { this.steer(w, dt, x, z, speed); return }
    while (w.pathI < path.length - 1 && Math.hypot(path[w.pathI].x - w.x, path[w.pathI].z - w.z) < 1.6) w.pathI++
    const p = path[w.pathI]
    this.steer(w, dt, p.x, p.z, speed)
  }

  /** Toward (x, z) at `speed`, turning aside for a moment when something's in the way (the crowd's slide). */
  steer(w, dt, x, z, speed) {
    let want = Math.atan2(x - w.x, z - w.z)
    if (w.blocked > 0) {
      w.blocked -= dt
      want += (w.turnSide || 1) * 1.4
    } else w.turnSide = 0
    w.heading += Math.max(-6 * dt, Math.min(6 * dt, wrap(want - w.heading)))
    w.speed += Math.max(-6 * dt, Math.min(5 * dt, speed - w.speed))
    if (speed > 2.5) { w.kind = POSE.jog; w.stride = 2.3 } else { w.kind = POSE.walk; w.stride = 1.45 }
  }

  leave(w) {
    this.crowd?.remove(w)
    this.officers = this.officers.filter((o) => o !== w)
  }

  /** The trigger: a shot (or a burst at four stars and up) every so often. */
  trigger(w, dt, d) {
    const W = this.wanted
    if (w.burstLeft > 0) {
      w.burstT -= dt
      if (w.burstT <= 0) { w.burstLeft--; w.burstT = POLICE.burstGap; this.fire(w, d) }
      return
    }
    w.fireT -= dt
    if (w.fireT > 0) return
    w.fireT = POLICE.fireGap[W.level] * (0.75 + this.rnd() * 0.5)
    w.burstLeft = POLICE.burst[W.level] - 1
    w.burstT = POLICE.burstGap
    this.fire(w, d)
  }

  /** Where an officer's gun is (the right hand out in front, aimed). */
  muzzle(w, out) {
    const sx = w.look.sx || 1, sy = w.look.sy || 1
    const fx = Math.sin(w.heading), fz = Math.cos(w.heading)
    // the figure's +x (its left) is (cos h, -sin h) in the world: the right hand is at -0.235 of it, 0.8 out front
    out.x = w.x + fx * 0.8 * sx - fz * 0.235 * sx
    out.y = w.y + 1.4 * sy
    out.z = w.z + fz * 0.8 * sx + fx * 0.235 * sx
    return out
  }

  /** One shot at the player: a hit by chance (less far off, less at speed), else a miss that lands somewhere. */
  fire(w, d) {
    const ctx = this.ctx, P = ctx.player, W = this.wanted
    const m = this.muzzle(w, { x: 0, y: 0, z: 0 })
    const chestY = P.y + P.chest
    let chance = Math.max(0.1, Math.min(0.55, 0.6 - d * 0.011))
    chance *= P.onFoot ? (P.speed > 3 ? 0.7 : 1) : P.speed > 8 ? 0.45 : 0.75
    chance *= 0.85 + 0.06 * W.level
    let tx = P.x, ty = chestY, tz = P.z
    const hitRoll = this.rnd() < chance
    if (!hitRoll) {
      // off to one side, high or low, and on past
      const a = this.rnd() * Math.PI * 2, r = 0.7 + this.rnd() * 1.6
      tx += Math.cos(a) * r
      tz += Math.sin(a) * r
      ty += (this.rnd() - 0.4) * 1.4
    }
    let dx = tx - m.x, dy = ty - m.y, dz = tz - m.z
    const len = Math.hypot(dx, dy, dz) || 1
    dx /= len; dy /= len; dz /= len
    const range = hitRoll ? len : 90
    castShot(m.x, m.y, m.z, dx, dy, dz, range, shot)
    // a fellow officer in the way steps out of it: not a block
    const blocked = shot.kind !== 'none' && shot.t < len - 0.6 && !(shot.kind === 'person' && shot.ref?.w?.cop)
    let end
    if (hitRoll && !blocked) {
      ctx.hurt(POLICE.damage[0] + this.rnd() * (POLICE.damage[1] - POLICE.damage[0]), w.x, w.z)
      end = { kind: 'player', x: P.x - dx * 0.25, y: chestY, z: P.z - dz * 0.25, t: len }
    } else {
      end = shot.kind !== 'none' && !(shot.kind === 'person' && shot.ref?.w?.cop) ? { ...shot } : { kind: 'none', x: m.x + dx * range, y: m.y + dy * range, z: m.z + dz * range, t: range }
      if (shot.kind === 'person' && shot.provider && !shot.ref?.w?.cop) {
        // a miss can find someone else (but not a fellow officer standing behind: they step out of it)
        damage(shot, POLICE.civilianDamage, { weapon: 'pistol', head: false, dx, dz, fromX: w.x, fromZ: w.z, killed: false })
      }
    }
    this.events.push({ type: 'shot', from: m, dir: { x: dx, y: dy, z: dz }, end, burst: POLICE.burst[W.level] > 1 })
  }
}

export const police = new Police()
