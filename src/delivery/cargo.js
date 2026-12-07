// Per-step cargo damage. Only the fixed simulation step calls this function.
import { CARGO } from './tuning.js'

export const freshCargo = () => ({ condition: 1, elapsed: 0, events: [] })
const clamp = (n) => Math.max(0, Math.min(1, n))

export function stepCargo(state, sample, spec, { par = Infinity } = {}) {
  if (typeof spec === 'string') spec = CARGO[spec]
  if (!spec) throw new Error('Unknown cargo kind')
  const dt = sample.dt
  state.elapsed += dt
  const damage = (what, amount) => {
    if (amount <= 0 || state.condition <= 0) return
    const actual = Math.min(state.condition, amount)
    state.condition = clamp(state.condition - amount)
    // the same knock again within a moment (both wheels through one pothole) adds to the last
    const last = state.events[state.events.length - 1]
    if (last && last.what === what && state.elapsed - last.t < 1.5) { last.amount += actual; last.t = state.elapsed }
    else if (actual >= 0.04) state.events.push({ t: state.elapsed, what, amount: actual })
  }
  if (sample.grounded) {
    if (spec.brake) damage('Hard braking', Math.max(0, -sample.accel - spec.brake.above) * spec.brake.per * dt)
    if (spec.lateral) damage('Hard corner', Math.max(0, sample.lateral - spec.lateral.above) * spec.lateral.per * dt)
    if (spec.lean) damage('Hard lean', Math.max(0, Math.abs(sample.lean) - spec.lean.above) * spec.lean.per * dt)
  }
  if (spec.landing && sample.landing > 0) damage('Hard landing', Math.max(0, sample.landing - spec.landing.above) * spec.landing.per)
  if (spec.crash && sample.crash > 0) damage('Crash', sample.crash * spec.crash)
  if (spec.pothole && sample.pothole > 0) damage('Pothole', sample.pothole * spec.pothole.per)
  if (spec.scrape) damage('Wall scrape', sample.scrape * Math.abs(sample.speed) * spec.scrape.per * dt)
  if (spec.melt) damage('Melting', (state.elapsed > par ? spec.melt.lateRate : spec.melt.rate) * dt)
  return state
}
