import { ENGINE } from './tuning.js'

// The bike's engine and gearbox as plain numbers: revs from road speed and
// gear, a slipping clutch to pull away, automatic shifts the way a rider would
// make them, a short throttle cut while shifting, and free revving with the
// wheel off the ground. The sound is driven from this; nothing here knows
// about audio. Ported from delivery-game (src/sim/engine.ts).

/**
 * { rpm, gear (1..spec.gears), load (0..1), shifting (seconds of throttle cut
 * left), spec (the bike's engine numbers, tuning.js's ENGINE by default) }
 */
export function createEngine(spec = ENGINE) {
  return { rpm: spec.idleRpm, gear: 1, load: 0, shifting: 0, spec }
}

/** Road speed per rpm in a gear. */
function speedPerRpm(gear, spec) {
  const ratio = spec.ratios[gear - 1] ?? 1
  return (spec.topSpeed / spec.topGearRpm) * ratio
}

/** Revs the wheel would turn the engine at, in a gear. */
export function wheelRpm(speed, gear, spec = ENGINE) {
  return Math.abs(speed) / speedPerRpm(gear, spec)
}

function approach(value, target, rate, dt) {
  return value + (target - value) * Math.min(1, rate * dt)
}

/**
 * Advance the engine one simulation step. `input` is { speed (m/s, negative
 * while paddling backwards), throttle (0..1), grounded }. Mutates and returns `state`.
 */
export function stepEngine(state, input, dt) {
  const ENGINE = state.spec
  const throttle = Math.max(0, Math.min(1, input.throttle))
  state.shifting = Math.max(0, state.shifting - dt)

  // Shift the way a rider does: up near the top when pulling, a little earlier
  // when cruising; down when the revs sag, sooner when slowing down.
  if (input.grounded && state.shifting === 0) {
    const revs = wheelRpm(input.speed, state.gear, ENGINE)
    const upAt = throttle > 0.5 ? ENGINE.shiftUpRpm : ENGINE.cruiseShiftRpm
    // Nobody changes up with the throttle shut; they coast in the gear they are in.
    if (state.gear < ENGINE.gears && revs > upAt && throttle > ENGINE.shiftThrottle) {
      state.gear += 1
      state.shifting = ENGINE.shiftTime
    } else if (state.gear > 1 && revs < ENGINE.shiftDownRpm) {
      state.gear -= 1
      state.shifting = ENGINE.shiftTime * 0.7
    }
  }

  // What the revs want to be: tied to the wheel when the clutch is in, free otherwise.
  const free = ENGINE.idleRpm + throttle * (ENGINE.redlineRpm - ENGINE.idleRpm)
  let target
  if (!input.grounded) {
    target = free
  } else if (input.speed <= 0) {
    // Standing or being paddled backwards: clutch out, the engine just idles or revs.
    target = ENGINE.idleRpm + throttle * ENGINE.clutchRevs
  } else {
    const tied = wheelRpm(input.speed, state.gear, ENGINE)
    // Pulling away the clutch slips, holding the revs up until the wheel catches them.
    const slipping = state.gear === 1 && tied < ENGINE.clutchRpm
    target = slipping ? Math.max(tied, ENGINE.idleRpm + throttle * ENGINE.clutchRevs) : tied
    target = Math.max(target, ENGINE.idleRpm)
  }
  if (state.shifting > 0) target = Math.max(ENGINE.idleRpm, target * 0.97)
  state.rpm = approach(state.rpm, Math.min(ENGINE.redlineRpm, target), ENGINE.revRate, dt)

  const wantedLoad = state.shifting > 0 ? 0 : throttle
  state.load = approach(state.load, wantedLoad, ENGINE.loadRate, dt)
  return state
}
