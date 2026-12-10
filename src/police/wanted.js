// The wanted level (tested in Node): how hard the police come after the
// player, 0 to 5 stars. Crimes add heat (`HEAT`) and each sets a floor
// (`FLOOR`: shooting at the police is always three stars); the stars are the
// heat's level (`LEVELS`) or the floor, whichever is higher, and never go down
// while the police are still after you. Seen by the police, the stars hold
// steady and the police know where you are (and which way you're going);
// out of their sight for a moment, they search round where you were last seen
// (`radius`, wider with more stars, and growing the longer they search, but
// never following you) and the stars flash. The units fan out from there the
// way you were heading (`guess()`), so doubling back or hiding close by can
// beat them. Stay out of sight long enough (`SEARCH.evade`; inside the circle
// it counts `SEARCH.inside` as fast) and they give up: back to no stars. A
// crime seen while they're searching brings them straight back.

/** Heat per crime. */
export const HEAT = {
  shot: 0.6, // a shot fired with people about (or police)
  hit: 1.4, // someone hit
  kill: 3.2, // someone killed
  hitCop: 4, // a police officer hit
  killCop: 6.5, // a police officer killed
  steal: 0.8, // a parked car broken into, seen
  carjack: 1.6, // a driver pulled out of their car
  stealCop: 4, // a police car taken
}
/** The fewest stars each crime brings. */
export const FLOOR = { shot: 1, hit: 1, kill: 2, hitCop: 3, killCop: 3, steal: 1, carjack: 1, stealCop: 2 }
/** Heat for 1..5 stars. */
export const LEVELS = [0.5, 4, 10, 20, 34]

export const SEARCH = {
  lose: 2.2, // seconds out of sight before they're searching (the stars flash)
  radius: [0, 70, 95, 125, 160, 200], // the search circle round where you were last seen, by stars (m)
  evade: [0, 7, 10, 14, 18, 24], // seconds outside it and unseen before they give up, by stars
  inside: 0.35, // hidden inside the circle, the evade clock runs this fast
  grow: 0.6, // the circle grows by up to this share …
  growTime: 40, // … over this many seconds of searching
  fan: [0, 0.75, -0.75, 1.5, -1.5, 3.1], // where unit k looks: this far round from the way you were going (rad)
}

export const levelFor = (heat) => {
  let n = 0
  while (n < LEVELS.length && heat >= LEVELS[n]) n++
  return n
}

export class Wanted {
  constructor() {
    this.clear()
  }

  /** No stars: nobody's after you. */
  clear() {
    this.level = 0
    this.heat = 0
    this.lastX = this.lastZ = 0 // where the police last saw you (or where the crime was)
    this.unseen = 0 // seconds since the police last saw you
    this.searching = false
    this.searchT = 0 // seconds they've been searching
    this.lastVX = this.lastVZ = 0 // your velocity when last seen (smoothed), for where they look
    this.evading = 0 // seconds out of sight and outside the search circle
    this.changed = 0 // performance-free clock of the last rise, for the HUD's flash (seconds since)
    this.rose = false // the level went up this update (read and cleared by the caller)
  }

  /** A crime at (x, z). Returns the new level. */
  crime(kind, x, z) {
    const before = this.level
    this.heat += HEAT[kind] ?? 0
    this.level = Math.min(5, Math.max(this.level, FLOOR[kind] ?? 0, levelFor(this.heat)))
    // the police know where it happened (not yet which way you went)
    this.lastX = x
    this.lastZ = z
    this.lastVX = this.lastVZ = 0
    this.unseen = 0
    this.searching = false
    this.searchT = 0
    this.evading = 0
    if (this.level > before) { this.rose = true; this.changed = 0 }
    return this.level
  }

  get radius() {
    return SEARCH.radius[this.level] * (1 + SEARCH.grow * Math.min(1, this.searchT / SEARCH.growTime))
  }

  /**
   * Where search unit `k` looks: out from where you were last seen the way you were going (turned by
   * `SEARCH.fan[k]`), as far as you could have got by now, inside the circle, plus a scatter (`rnd`).
   */
  guess(k, rnd) {
    const speed = Math.hypot(this.lastVX, this.lastVZ)
    const r = this.radius
    let a
    if (speed > 1) a = Math.atan2(this.lastVX, this.lastVZ) + SEARCH.fan[k % SEARCH.fan.length] + (rnd() - 0.5) * 0.5
    else a = rnd() * Math.PI * 2
    const far = Math.min(r * 0.85, 12 + Math.min(speed, 15) * Math.max(this.unseen, 1) * 0.8) * (0.55 + rnd() * 0.45)
    return { x: this.lastX + Math.sin(a) * far + (rnd() - 0.5) * 16, z: this.lastZ + Math.cos(a) * far + (rnd() - 0.5) * 16 }
  }

  /**
   * One update: `seen` whether any police can see the player now, at (x, z); `near` whether any are close by
   * (hiding inside the circle only counts while none are). Returns 'cleared' the update the police give up.
   */
  update(dt, seen, x, z, near = false) {
    this.changed += dt
    if (this.level === 0) return null
    if (seen) {
      if (dt > 0 && this.unseen === 0) {
        // which way you're going, smoothed over about half a second
        const k = Math.min(1, dt * 2)
        this.lastVX += ((x - this.lastX) / dt - this.lastVX) * k
        this.lastVZ += ((z - this.lastZ) / dt - this.lastVZ) * k
      }
      this.lastX = x
      this.lastZ = z
      this.unseen = 0
      this.searching = false
      this.searchT = 0
      this.evading = 0
      return null
    }
    this.unseen += dt
    if (this.unseen > SEARCH.lose) this.searching = true
    if (!this.searching) return null
    this.searchT += dt
    const outside = (x - this.lastX) ** 2 + (z - this.lastZ) ** 2 > this.radius ** 2
    this.evading += dt * (outside ? 1 : near ? 0 : SEARCH.inside)
    if (this.evading >= SEARCH.evade[this.level]) {
      this.clear()
      return 'cleared'
    }
    return null
  }
}
