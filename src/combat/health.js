// The player's health (src/police/ shoots at it): 100 at full, hits taken off
// it, and after a while unhurt it comes back (`HEALTH.regen` a second, after
// `HEALTH.wait` seconds since the last hit). At nothing: wasted (Bike.jsx).
// One for the courier and the rider alike: a bullet finds you on the bike too.

export const HEALTH = { max: 100, wait: 9, regen: 6 }

export class PlayerHealth {
  constructor() {
    this.reset()
  }

  reset() {
    this.value = HEALTH.max
    this.since = Infinity // seconds since the last hit
    this.hitAt = -Infinity // performance.now() of the last hit, for the HUD's flash
    this.fromX = this.fromZ = 0 // where the last hit came from
  }

  get alive() {
    return this.value > 0
  }

  /** A hit of `amount` from (fromX, fromZ). Returns true if that was the end of you. */
  hurt(amount, fromX = 0, fromZ = 0) {
    if (this.value <= 0) return false
    this.value = Math.max(0, this.value - amount)
    this.since = 0
    this.hitAt = typeof performance !== 'undefined' ? performance.now() : 0
    this.fromX = fromX
    this.fromZ = fromZ
    return this.value <= 0
  }

  update(dt) {
    if (this.value <= 0) return
    this.since += dt
    if (this.since > HEALTH.wait) this.value = Math.min(HEALTH.max, this.value + HEALTH.regen * dt)
  }
}
