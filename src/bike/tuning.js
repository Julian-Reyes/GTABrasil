// Every bike tuning number in one place. Ported from delivery-game
// (src/sim/tuning.ts and the constants in src/bike/rider.ts); keep the two in
// step when the handling changes there.

/**
 * Size of the bike and rider against the world: 1 is life size, like the
 * streets, buildings and parked cars around them; a little under reads
 * better from the chase camera. The model, its collision circle, the chase
 * camera and the parked motorbikes all scale by this.
 */
export const BIKE_SCALE = 0.75
/**
 * Potholes (potholes.js): a wheel dropping into one jolts the bike by
 * (speed − speed) / scale, at most max: the speed it loses (drag × jolt), the
 * drop and pitch kick it gives the body's springs (k stiffness, c damping,
 * for height and pitch alike); below `speed` m/s it rolls through.
 */
export const POTHOLE = { speed: 2.5, scale: 9, max: 1.4, drag: 0.04, drop: 2.1, kick: 2.3, k: 260, c: 18 }

/** Arcade handling: acceleration, brakes, drag, top speed in m/s (about 100 km/h). */
export const RIDE = {
  /**
   * Full-throttle push in top gear, m/s². Lower gears multiply it by
   * 1 / ENGINE.ratios[gear], so first pulls hard and fifth gently, and the
   * throttle cut while shifting is felt. delivery-game used a flat 14 here,
   * which hit 70 km/h in 3 s and then stalled at 84 km/h in any gear.
   */
  drive: 3.5,
  /**
   * Air resistance, per (m/s)². Set so full throttle in top gear tops out just
   * past maxSpeed: only fifth reaches 100 km/h, about 12 s from a standstill.
   */
  aero: 3.5 / (29.5 * 29.5),
  brake: 26,
  /** Off the throttle the engine brakes the bike: this much of its speed per second. */
  drag: 0.6,
  maxSpeed: 28,
  /**
   * Steering. A tap or a gentle turn uses the base rate; holding full lock
   * tightens the turn over `holdRamp` seconds to the held rate, with more lean,
   * the way a rider commits to a tight corner. Below the full-steer speed
   * steering fades out, so the bike cannot spin on the spot.
   */
  turnRate: 1.4,
  heldTurnRate: 2.8,
  /** Fraction of the turn rate left at maxSpeed, so fast corners are wider. */
  highSpeedSteer: 0.5,
  /**
   * How fast the steering follows the input, per second. Keys are all or
   * nothing, so this eases a tap in over about a tenth of a second.
   */
  steerResponse: 8,
  fullSteerSpeed: 6,
  heldFullSteerSpeed: 3.5,
  maxLean: 0.55,
  heldMaxLean: 0.8,
  holdRamp: 0.35,
  /** Steering at least this hard counts as holding full lock. */
  fullLock: 0.9,
  gravity: 22,
  /** How far below the predicted path the ground can be before we count as airborne. */
  stick: 0.06,
  airSteer: 0.35,
  /** Fraction of speed kept, per second, while scraping along a wall. */
  scrapeKeep: 0.25,
  /** Backing up: hold the brake at a standstill and the rider paddles backwards. */
  reverseSpeed: 2.1,
  reverseAccel: 2.9,
  /** How long the brake is held at a standstill before the feet start paddling. */
  reverseDelay: 0.35,
  /** Stopped means slower than this. */
  stopped: 0.05,
  /** How much of the full steering rate paddling backwards allows. */
  reverseSteer: 0.45,
  /** How far the bars turn on full lock: a lot at walking pace, a touch at speed. */
  barLockSlow: 0.55,
  barLockFast: 0.08,
  wheelRadius: 0.3,
  /** Below this speed the rider puts their feet down. */
  feetDownSpeed: 1.8,
}

/**
 * A small single-cylinder commuter bike, the kind delivery riders use: about
 * 150 cc, five gears, top speed around 100 km/h.
 */
export const ENGINE = {
  idleRpm: 1450,
  redlineRpm: 9500,
  /** Revs in top gear at the bike's top speed. */
  topGearRpm: 9000,
  /** m/s, matching the rider's maximum speed. */
  topSpeed: RIDE.maxSpeed,
  gears: 5,
  /** Road speed per rpm in each gear, relative to top gear. */
  ratios: [0.36, 0.55, 0.72, 0.87, 1],
  /** Shift up here when pulling hard, here when just cruising, down below this. */
  shiftUpRpm: 8600,
  cruiseShiftRpm: 6200,
  shiftDownRpm: 3300,
  /** No upshift with less throttle than this. */
  shiftThrottle: 0.15,
  /** Seconds the throttle is cut while a gear changes. */
  shiftTime: 0.2,
  /** The clutch slips below these revs in first, and lets the engine rev this far over idle. */
  clutchRpm: 3600,
  clutchRevs: 3800,
  /** How quickly revs and load follow what they want to be, per second. */
  revRate: 9,
  loadRate: 12,
}
