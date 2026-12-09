import { WEAPONS, CYCLE } from './weapons.js'

// What the player carries and the state of the gun in hand (tested in Node):
// ammunition in the magazine and in reserve, the trigger (semi-automatic or
// automatic), the time between shots, reloading (by hand with R, or by itself
// when the magazine runs dry), drawing a gun after a switch, and the spread
// cone (aimed or from the hip, wider on the move, blooming with every shot and
// closing again). Runs in Bike.jsx's fixed step; `events` collects what
// happened for the sound and the HUD, and is emptied by the caller.

/** Reloading: when in the reload the magazine comes out, goes in, and the gun is cocked (fractions of it). */
export const RELOAD_STAGES = { magOut: 0.15, magIn: 0.68, rack: 0.86 }
/** After a shot from the hip, the gun stays up this long (s), as if aimed. */
export const HIP_HOLD = 0.7

/** Whether a weapon (or 'unarmed') can be held on the bike (`onBike`), or at all. */
export function usable(id, onBike) {
  return id === 'unarmed' || !!(WEAPONS[id] && (!onBike || WEAPONS[id].oneHanded))
}

export class Arsenal {
  constructor(owned = ['pistol', 'smg', 'rifle']) {
    /** id → { mag, reserve } for every gun carried. */
    this.ammo = {}
    for (const id of owned) this.ammo[id] = { mag: WEAPONS[id].mag, reserve: WEAPONS[id].reserve }
    this.current = 'unarmed'
    this.cool = 0 // seconds until the next shot can go
    this.reloadT = -1 // seconds into a reload, or -1
    this.drawT = 0 // seconds left drawing the gun
    this.bloom = 0
    this.trigger = false // held last step
    this.raised = 0 // seconds the gun stays up after a shot from the hip
    this.shots = 0 // fired in all
    this.events = []
  }

  get weapon() {
    return WEAPONS[this.current] || null
  }
  get reloading() {
    return this.reloadT >= 0
  }
  /** 0..1 through the reload. */
  get reloadProgress() {
    return this.reloading ? this.reloadT / this.weapon.reload : 0
  }
  owns(id) {
    return id === 'unarmed' || !!this.ammo[id]
  }

  /** Change to a gun (or 'unarmed'): any reload is dropped, and the new gun takes a moment to draw. */
  select(id) {
    if (!this.owns(id) || id === this.current) return false
    this.current = id
    this.reloadT = -1
    this.bloom = 0
    this.drawT = WEAPONS[id] ? WEAPONS[id].draw : 0
    this.events.push({ type: 'draw', weapon: id })
    return true
  }

  /** Put the gun away at once (getting on the bike): unarmed, no reload going, nothing to hear. */
  holster() {
    this.current = 'unarmed'
    this.reloadT = -1
    this.drawT = 0
    this.bloom = 0
    this.trigger = false
    this.raised = 0
  }

  /**
   * The next (dir 1) or previous (-1) weapon carried, in the mouse wheel's order; `oneHanded` only those that can
   * be fired from the bike.
   */
  cycle(dir, oneHanded = false) {
    const list = CYCLE.filter((id) => this.owns(id) && (!oneHanded || usable(id, true)))
    const i = list.indexOf(this.current)
    return this.select(list[(i + dir + list.length) % list.length])
  }

  /** Start a reload, if there's a gun in hand, room in it and rounds in reserve. */
  reload() {
    const w = this.weapon
    if (!w || this.reloading || this.drawT > 0) return false
    const a = this.ammo[w.id]
    if (a.mag >= w.mag || a.reserve <= 0) return false
    this.reloadT = 0
    this.events.push({ type: 'reloadStart', weapon: w.id })
    return true
  }

  /** Fill every gun back up (a respawn). */
  refill() {
    for (const id in this.ammo) this.ammo[id] = { mag: WEAPONS[id].mag, reserve: WEAPONS[id].reserve }
    this.reloadT = -1
  }

  /**
   * The cone a shot leaves in now (half-angle, radians). `aiming`: down the sights; `move`: 0 standing .. 1 at
   * walking pace or more.
   */
  spread(aiming, move = 0) {
    const w = this.weapon
    if (!w) return 0
    const s = w.spread
    return (aiming ? s.aim : s.hip) + s.move * Math.min(1, move) + this.bloom
  }

  /** Whether the gun is up (aimed, or just fired from the hip). */
  up(aiming) {
    return !!this.weapon && (aiming || this.raised > 0)
  }

  /**
   * One fixed step. `input`: { trigger (held), aiming }. Returns how many shots go this step (each also
   * pushed to `events` as { type: 'shot' }).
   */
  step(dt, input) {
    const w = this.weapon
    const pressed = input.trigger && !this.trigger
    this.trigger = input.trigger
    this.raised = Math.max(0, this.raised - dt)
    if (!w) return 0
    this.cool = Math.max(-dt, this.cool - dt)
    this.drawT = Math.max(0, this.drawT - dt)
    if (!input.trigger || this.reloading) this.bloom = Math.max(0, this.bloom - w.spread.recover * dt)
    const a = this.ammo[w.id]

    if (this.reloading) {
      const before = this.reloadT / w.reload
      this.reloadT += dt
      const after = this.reloadT / w.reload
      for (const stage in RELOAD_STAGES) {
        const at = RELOAD_STAGES[stage]
        if (before < at && after >= at) this.events.push({ type: stage, weapon: w.id })
      }
      if (this.reloadT >= w.reload) {
        const take = Math.min(w.mag - a.mag, a.reserve)
        a.mag += take
        a.reserve -= take
        this.reloadT = -1
        this.events.push({ type: 'reloadEnd', weapon: w.id })
      }
      return 0
    }
    if (this.drawT > 0) return 0

    let shots = 0
    if (input.trigger) this.raised = HIP_HOLD
    // a semi-automatic fires once per pull; an automatic as long as it's held
    const wants = w.auto ? input.trigger : pressed
    if (wants && this.cool <= 0) {
      if (a.mag <= 0) {
        if (pressed) this.events.push({ type: 'dry', weapon: w.id })
        if (!this.reload() && pressed) this.cool = 0.25
        return 0
      }
      // an automatic can fire more than once in a step at a high rate; the cooldown carries the remainder
      while (this.cool <= 0 && a.mag > 0 && (shots === 0 || w.auto)) {
        a.mag--
        shots++
        this.shots++
        this.cool += 1 / w.rate
        this.bloom = Math.min(w.spread.maxBloom, this.bloom + w.spread.bloom)
        this.events.push({ type: 'shot', weapon: w.id })
      }
      if (this.cool < 0) this.cool = 0
      // empty: reload by itself
      if (a.mag === 0 && a.reserve > 0) this.reload()
    } else if (this.cool < 0) this.cool = 0
    return shots
  }
}
