// The guns, as plain data (tested in arsenal.test.js). Angles are radians,
// times seconds, distances metres. `spread` is the half-angle of the cone a
// shot can leave in: `aim` aimed down the sights, `hip` fired from the hip,
// with `move` added at full walking pace and `bloom` added per shot (up to
// `maxBloom`, recovering at `recover` per second). `kick` is how far a shot
// throws the camera up (and `kickYaw` at most to either side). `oneHanded`:
// can be fired from the bike, the other hand on the bars.

export const WEAPONS = {
  pistol: {
    id: 'pistol', name: 'Pistol', slot: 'handgun', auto: false, oneHanded: true,
    damage: 34, headshot: 4, rate: 6.5, mag: 12, reserve: 96, reload: 1.25, draw: 0.3, range: 140,
    spread: { aim: 0.004, hip: 0.03, move: 0.012, bloom: 0.012, maxBloom: 0.03, recover: 0.09 },
    kick: 0.032, kickYaw: 0.008, shake: 0.12,
    stats: { damage: 0.42, rate: 0.35, accuracy: 0.68, range: 0.45 },
  },
  smg: {
    id: 'smg', name: 'Submachine Gun', slot: 'smg', auto: true, oneHanded: true,
    damage: 22, headshot: 3, rate: 13, mag: 32, reserve: 256, reload: 1.85, draw: 0.38, range: 110,
    spread: { aim: 0.008, hip: 0.035, move: 0.008, bloom: 0.0045, maxBloom: 0.04, recover: 0.12 },
    kick: 0.011, kickYaw: 0.009, shake: 0.07,
    stats: { damage: 0.3, rate: 0.9, accuracy: 0.5, range: 0.35 },
  },
  rifle: {
    id: 'rifle', name: 'Assault Rifle', slot: 'rifle', auto: true, oneHanded: false,
    damage: 30, headshot: 3.5, rate: 10, mag: 30, reserve: 240, reload: 2.25, draw: 0.5, range: 220,
    spread: { aim: 0.0045, hip: 0.032, move: 0.01, bloom: 0.0045, maxBloom: 0.035, recover: 0.11 },
    kick: 0.017, kickYaw: 0.007, shake: 0.1,
    stats: { damage: 0.55, rate: 0.72, accuracy: 0.72, range: 0.8 },
  },
}

/** The weapon wheel's eight slots, clockwise from the top. `weapon`: what fills it, if anything yet. */
export const WHEEL = [
  { slot: 'unarmed', label: 'Unarmed', weapon: 'unarmed' },
  { slot: 'handgun', label: 'Handguns', weapon: 'pistol' },
  { slot: 'smg', label: 'Submachine Guns', weapon: 'smg' },
  { slot: 'rifle', label: 'Assault Rifles', weapon: 'rifle' },
  { slot: 'shotgun', label: 'Shotguns', weapon: null },
  { slot: 'heavy', label: 'Heavy', weapon: null },
  { slot: 'throwable', label: 'Throwables', weapon: null },
  { slot: 'melee', label: 'Melee', weapon: null },
]

/** The order the mouse wheel steps through. */
export const CYCLE = ['unarmed', 'pistol', 'smg', 'rifle']

/** How much health the people about have; a weapon's damage is taken off it (× headshot to the head). */
export const CIVILIAN_HEALTH = 60
