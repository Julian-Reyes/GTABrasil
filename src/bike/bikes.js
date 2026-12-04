import { RIDE, ENGINE } from './tuning.js'

// The bikes the courier can ride, chosen on the bike screen after Start shift
// or Free ride. Each carries its handling and engine (on top of tuning.js's
// numbers, which are the CG's), its sound, and the bars the selection screen
// shows. The sport bike unlocks at level 5 (levels.js).

/** A 600 cc four-cylinder sport bike: 6 gears, about 140 km/h, quicker steering and stronger brakes. */
const SPORT_RIDE = {
  drive: 5.6,
  aero: 5.6 / (39.5 * 39.5),
  brake: 32,
  maxSpeed: 39,
  turnRate: 1.6,
  heldTurnRate: 3.1,
  highSpeedSteer: 0.42,
  steerResponse: 11,
  maxLean: 0.62,
  heldMaxLean: 0.9,
  barLockSlow: 0.42,
  barLockFast: 0.06,
  wheelRadius: 0.305,
}
const SPORT_ENGINE = {
  idleRpm: 1300,
  redlineRpm: 14000,
  topGearRpm: 13000,
  topSpeed: SPORT_RIDE.maxSpeed,
  gears: 6,
  ratios: [0.38, 0.52, 0.64, 0.76, 0.88, 1],
  shiftUpRpm: 13200,
  cruiseShiftRpm: 8200,
  shiftDownRpm: 4600,
  shiftTime: 0.12,
  clutchRpm: 4600,
  clutchRevs: 5200,
  revRate: 13,
  loadRate: 16,
}

export const BIKES = {
  cg: {
    id: 'cg',
    name: 'CG 160',
    kind: 'Commuter · 160 cc single',
    blurb: 'The motoboy\'s workhorse: forgiving, light on its feet, and it carries the box.',
    level: 1,
    ride: RIDE,
    engine: ENGINE,
    sound: { cylinders: 1 },
    stats: { speed: '100 km/h', accel: '0–80 in 5 s' },
    bars: { speed: 0.45, accel: 0.4, handling: 0.6 },
  },
  sport: {
    id: 'sport',
    name: 'RS 600',
    kind: 'Sport · 600 cc inline four',
    blurb: 'Fully faired, screaming to 14,000 rpm. Faster, sharper, and the cargo rides in a backpack.',
    level: 5,
    ride: { ...RIDE, ...SPORT_RIDE },
    engine: { ...ENGINE, ...SPORT_ENGINE },
    sound: { cylinders: 4 },
    stats: { speed: '140 km/h', accel: '0–80 in 2 s' },
    bars: { speed: 0.85, accel: 0.85, handling: 0.85 },
  },
}
export const BIKE_ORDER = ['cg', 'sport']
export const bikeById = (id) => BIKES[id] || BIKES.cg
