import { ENGINE } from './tuning.js'

// The bike's sound, synthesised with the Web Audio API so there are no
// recordings to license. Ported from delivery-game (src/audio/bikeAudio.ts).
//
// The engine is a single cylinder firing every second revolution: an
// oscillator at the firing frequency with a pulse-shaped spectrum gives the
// putt-putt at idle that rises to a buzz near the redline, noise pulsed at the
// same rate gives it its roughness, and a soft clipper and a low-pass filter
// that open with throttle make it bark under load and go muffled on the
// overrun, with a few pops when the throttle snaps shut at high revs.
//
// Around it: wind that grows with speed, tyre squeal under hard braking, a
// grinding scrape along walls, a thump on landing, rumble on rough ground
// (sand, dirt; cobblestones in delivery-game), and the scuff of the rider's
// feet while paddling backwards.
//
// Browsers only allow audio after a user gesture, so nothing is built until start().

const MASTER = 0.65
/** How quickly sound parameters follow the bike, as a time constant in seconds. */
const SMOOTH = 0.035
/** Pops on the overrun above this share of the rev range (5200 rpm on the CG). */
const POP_REVS = 0.47
const SCUFF_EVERY = 0.55

function noiseBuffer(context) {
  const buffer = context.createBuffer(1, context.sampleRate * 2, context.sampleRate)
  const data = buffer.getChannelData(0)
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
  return buffer
}

/** A looping noise source through a filter into a gain that starts silent. */
export function noiseVoice(context, noise, type, frequency, q, out) {
  const source = context.createBufferSource()
  source.buffer = noise
  source.loop = true
  // Start each voice at a different point so they do not phase with each other.
  source.start(0, Math.random() * 2)
  const filter = context.createBiquadFilter()
  filter.type = type
  filter.frequency.value = frequency
  filter.Q.value = q
  const gain = context.createGain()
  gain.gain.value = 0
  source.connect(filter).connect(gain).connect(out)
  return { gain, filter }
}

/**
 * Spectrum of a single-cylinder exhaust: a train of short pulses, so every
 * harmonic of the firing rate is present and they fall off slowly.
 */
export function exhaustWave(context, cylinders = 1) {
  const harmonics = 48
  const real = new Float32Array(harmonics)
  const imag = new Float32Array(harmonics)
  // an inline four fires evenly four times as often: wider, smoother pulses whose harmonics fall away faster
  const duty = cylinders > 1 ? 0.42 : 0.22
  const fall = cylinders > 1 ? 1.35 : 1
  for (let n = 1; n < harmonics; n++) {
    imag[n] = (Math.abs(Math.sin(n * Math.PI * duty)) / n ** fall) * (n % 2 === 0 ? 0.8 : 1)
  }
  return context.createPeriodicWave(real, imag)
}

function softClip(amount) {
  const curve = new Float32Array(1024)
  for (let i = 0; i < curve.length; i++) {
    const x = (i / (curve.length - 1)) * 2 - 1
    curve[i] = Math.tanh(x * amount) / Math.tanh(amount)
  }
  return curve
}

export class BikeAudio {
  constructor() {
    this.graph = null
    this.lastLoad = 0
    this.scuffClock = 0
    this.level = 1
    this.spec = ENGINE
    this.cylinders = 1
    /** Called on every phone buzz and order chime (the radio ducks under them). */
    this.onCue = null
  }

  /** Sound like this bike (bikes.js): its rev range, and a single's thump or a four's howl. */
  setBike(bike) {
    this.spec = bike.engine
    const cylinders = bike.sound?.cylinders || 1
    if (cylinders !== this.cylinders && this.graph) this.graph.firing.setPeriodicWave(exhaustWave(this.graph.context, cylinders))
    this.cylinders = cylinders
  }

  /** Build the sound graph. Call from a user gesture (a click or key press). */
  start() {
    if (this.graph) {
      this.graph.context.resume()
      return
    }
    let context
    try {
      context = new (window.AudioContext || window.webkitAudioContext)()
    } catch {
      return // no Web Audio: play silently
    }
    const master = context.createGain()
    master.gain.value = MASTER * this.level
    const limiter = context.createDynamicsCompressor()
    limiter.threshold.value = -10
    limiter.ratio.value = 6
    master.connect(limiter).connect(context.destination)
    const noise = noiseBuffer(context)

    // Engine: exhaust pulses plus a little crank whine, clipped and filtered.
    const drive = context.createGain()
    const shaper = context.createWaveShaper()
    shaper.curve = softClip(2.2)
    shaper.oversample = '2x'
    const tone = context.createBiquadFilter()
    tone.type = 'lowpass'
    tone.Q.value = 0.9
    const engine = context.createGain()
    engine.gain.value = 0
    drive.connect(shaper).connect(tone).connect(engine).connect(master)

    const firing = context.createOscillator()
    firing.setPeriodicWave(exhaustWave(context, this.cylinders))
    const firingLevel = context.createGain()
    firingLevel.gain.value = 0.55
    firing.connect(firingLevel).connect(drive)

    const crank = context.createOscillator()
    crank.type = 'sawtooth'
    const crankLevel = context.createGain()
    crankLevel.gain.value = 0.06
    crank.connect(crankLevel).connect(drive)

    // Combustion roughness: noise whose level is pulsed at the firing rate.
    const rough = noiseVoice(context, noise, 'bandpass', 1400, 0.7, drive)
    const pulse = context.createOscillator()
    pulse.type = 'sine'
    const roughDepth = context.createGain()
    roughDepth.gain.value = 0.2
    pulse.connect(roughDepth).connect(rough.gain.gain)

    for (const oscillator of [firing, crank, pulse]) oscillator.start()

    const wind = noiseVoice(context, noise, 'lowpass', 800, 0.5, master)
    const skid = noiseVoice(context, noise, 'bandpass', 2300, 7, master)
    const scrape = noiseVoice(context, noise, 'bandpass', 650, 1.3, master)
    const rumble = noiseVoice(context, noise, 'lowpass', 220, 0.7, master)
    // Rough ground comes as a beat of bumps; this oscillator is the beat.
    const rumbleBeat = context.createOscillator()
    rumbleBeat.type = 'square'
    const beatDepth = context.createGain()
    beatDepth.gain.value = 0
    rumbleBeat.connect(beatDepth).connect(rumble.gain.gain)
    rumbleBeat.start()

    this.graph = {
      context, master, noise, firing, crank, crankLevel, pulse,
      roughness: rough.gain, roughDepth, roughFilter: rough.filter,
      drive, tone, engine,
      wind: wind.gain, windFilter: wind.filter,
      skid: skid.gain, scrape: scrape.gain,
      rumble: beatDepth, rumbleBeat,
    }

    document.addEventListener('visibilitychange', () => {
      if (document.hidden) context.suspend()
      else context.resume()
    })
  }

  /**
   * Overall level, 0..1: 0 when muted or on the title screen, a little while
   * paused, 1 while riding.
   */
  setLevel(level) {
    if (level === this.level) return
    this.level = level
    const g = this.graph
    if (!g) return
    g.master.gain.setTargetAtTime(MASTER * level, g.context.currentTime, 0.08)
  }

  /**
   * Follow the bike. Call once per rendered frame. `rough` is true on unpaved
   * ground; `landing` is the strongest landing since the last frame.
   */
  update(dt, ride, engine, rough, landing) {
    const g = this.graph
    if (!g || g.context.state !== 'running') return
    const now = g.context.currentTime
    const set = (param, value) => param.setTargetAtTime(value, now, SMOOTH)

    const spec = this.spec
    const four = this.cylinders > 1
    const revs = (engine.rpm - spec.idleRpm) / (spec.redlineRpm - spec.idleRpm)
    const load = engine.load
    // a four-stroke fires each cylinder every second revolution
    const firingHz = (engine.rpm / 120) * this.cylinders
    set(g.firing.frequency, firingHz)
    set(g.pulse.frequency, firingHz)
    set(g.crank.frequency, four ? firingHz * 2 : engine.rpm / 60) // the four's top-end howl
    set(g.crankLevel.gain, four ? 0.11 : 0.06)
    set(g.drive.gain, four ? 0.7 + load * 1.9 : 0.8 + load * 2.4)
    set(g.tone.frequency, four ? 520 + revs * 3600 + load * 2000 : 320 + revs * 2300 + load * 2400)
    set(g.roughFilter.frequency, 900 + revs * 2200)
    set(g.roughness.gain, four ? 0.05 + load * 0.16 : 0.12 + load * 0.35)
    set(g.roughDepth.gain, four ? 0.04 + load * 0.1 : 0.1 + load * 0.3)
    set(g.engine.gain, 0.16 + load * 0.2 + revs * 0.12)

    // Shutting the throttle at high revs: a few pops from the exhaust.
    if (this.lastLoad > 0.6 && load < 0.25 && revs > POP_REVS) this.pops(g)
    this.lastLoad = load

    const speed = Math.abs(ride.speed)
    set(g.wind.gain, Math.min(0.45, (speed / 28) ** 2 * 0.4))
    set(g.windFilter.frequency, 500 + speed * 45)

    const skidding = ride.grounded && ride.brake > 0.6 && ride.speed > 5
    set(g.skid.gain, skidding ? Math.min(0.22, 0.06 + ride.speed / 120) : 0)
    set(g.scrape.gain, ride.scrape * 0.55)

    const onRough = rough && ride.grounded && speed > 1
    set(g.rumble.gain, onRough ? Math.min(0.35, speed / 30) : 0)
    set(g.rumbleBeat.frequency, 4 + speed * 2.2)

    if (landing > 2.5) this.thump(g, Math.min(1, landing / 10))

    // Paddling backwards: the rider's feet scuffing the ground, one step at a time.
    if (ride.reversing) {
      this.scuffClock += dt
      if (this.scuffClock > SCUFF_EVERY) {
        this.scuffClock = 0
        this.burst(g, 'lowpass', 700, 0.12, 0.14)
      }
    } else {
      this.scuffClock = SCUFF_EVERY * 0.8
    }
  }

  /**
   * On foot instead of update(): the engine off and quiet, and a footstep for each of the walker's steps
   * (`steps` counts them), softer walking than running, duller on sand.
   */
  walk(steps, running, rough) {
    const g = this.graph
    if (!g || g.context.state !== 'running') return
    const now = g.context.currentTime
    for (const node of [g.engine, g.wind, g.skid, g.scrape, g.rumble]) node.gain.setTargetAtTime(0, now, 0.12)
    if (this.lastSteps === undefined) this.lastSteps = steps
    if (steps !== this.lastSteps) {
      this.lastSteps = steps
      const level = 0.05 + 0.07 * running
      if (rough) this.burst(g, 'lowpass', 420 + Math.random() * 120, level * 1.3, 0.12)
      else {
        this.burst(g, 'bandpass', 1500 + Math.random() * 500, level, 0.05) // the heel
        this.burst(g, 'lowpass', 600, level * 0.8, 0.07, 0.02)
      }
    }
  }

  /** Getting back on: the starter turning the engine over, and it catching. */
  starter() {
    const g = this.graph
    if (!g || g.context.state !== 'running') return
    this.lastSteps = undefined
    for (let k = 0; k < 4; k++) this.burst(g, 'bandpass', 900 + k * 60, 0.05, 0.06, k * 0.07)
  }

  /** A short filtered noise burst, fading out. */
  burst(g, type, frequency, level, length, delay = 0) {
    const start = g.context.currentTime + delay
    const source = g.context.createBufferSource()
    source.buffer = g.noise
    const filter = g.context.createBiquadFilter()
    filter.type = type
    filter.frequency.value = frequency
    const gain = g.context.createGain()
    gain.gain.setValueAtTime(level, start)
    gain.gain.exponentialRampToValueAtTime(0.001, start + length)
    source.connect(filter).connect(gain).connect(g.master)
    source.start(start, Math.random() * 1.5, length + 0.05)
  }

  pops(g) {
    const count = 2 + Math.floor(Math.random() * 4)
    for (let i = 0; i < count; i++) {
      this.burst(g, 'bandpass', 700 + Math.random() * 600, 0.35, 0.05, 0.05 + Math.random() * 0.7)
    }
  }

  thump(g, strength) {
    const start = g.context.currentTime
    const body = g.context.createOscillator()
    body.type = 'sine'
    body.frequency.setValueAtTime(95, start)
    body.frequency.exponentialRampToValueAtTime(38, start + 0.25)
    const gain = g.context.createGain()
    gain.gain.setValueAtTime(0.7 * strength, start)
    gain.gain.exponentialRampToValueAtTime(0.001, start + 0.32)
    body.connect(gain).connect(g.master)
    body.start(start)
    body.stop(start + 0.35)
    // The suspension bottoming out.
    this.burst(g, 'lowpass', 500, 0.4 * strength, 0.12)
  }

  /**
   * A horn from the traffic, `distance` metres away: a car's two-tone blare, or
   * a motorbike's thin double beep. Quieter with distance, silent past ~120 m.
   */
  horn(distance, bike = false) {
    const g = this.graph
    if (!g || g.context.state !== 'running' || this.level <= 0) return
    const level = 0.22 * Math.max(0, 1 - distance / 120) ** 2
    if (level < 0.004) return
    const now = g.context.currentTime
    const beeps = bike ? [[0, 0.09], [0.14, 0.09]] : [[0, 0.32 + Math.random() * 0.25]]
    const tones = bike ? [880, 1046] : [415, 523]
    const filter = g.context.createBiquadFilter()
    filter.type = 'lowpass'
    filter.frequency.value = bike ? 3200 : 1800
    filter.connect(g.master)
    for (const [delay, length] of beeps) {
      const start = now + delay
      const gain = g.context.createGain()
      gain.gain.setValueAtTime(0.0001, start)
      gain.gain.linearRampToValueAtTime(level, start + 0.012)
      gain.gain.setValueAtTime(level, start + length)
      gain.gain.exponentialRampToValueAtTime(0.0001, start + length + 0.05)
      gain.connect(filter)
      for (const f of tones) {
        const osc = g.context.createOscillator()
        osc.type = 'square'
        osc.frequency.value = f
        osc.connect(gain)
        osc.start(start)
        osc.stop(start + length + 0.06)
      }
    }
  }

  /** The phone on vibrate: two rattling pulses, then the app's soft ping. */
  buzz() {
    const g = this.graph
    if (!g || g.context.state !== 'running' || this.level <= 0) return
    this.onCue?.(2.2)
    const ctx = g.context, now = ctx.currentTime
    for (const t of [0, 0.42]) {
      const start = now + t
      const motor = ctx.createOscillator()
      motor.type = 'sawtooth'
      motor.frequency.value = 148
      // the phone rattling on whatever it lies on: the motor chopped at 28 Hz
      const rattle = ctx.createOscillator()
      rattle.type = 'square'
      rattle.frequency.value = 28
      const depth = ctx.createGain()
      depth.gain.value = 0.025
      const amp = ctx.createGain()
      amp.gain.setValueAtTime(0, start)
      amp.gain.linearRampToValueAtTime(0.045, start + 0.03)
      amp.gain.setValueAtTime(0.045, start + 0.27)
      amp.gain.linearRampToValueAtTime(0, start + 0.32)
      rattle.connect(depth).connect(amp.gain)
      const tone = ctx.createBiquadFilter()
      tone.type = 'lowpass'
      tone.frequency.value = 520
      motor.connect(tone).connect(amp).connect(g.master)
      for (const o of [motor, rattle]) { o.start(start); o.stop(start + 0.34) }
    }
    ;[1175, 1568].forEach((f, i) => {
      const start = now + 0.86 + i * 0.1
      const o = ctx.createOscillator()
      o.type = 'sine'
      o.frequency.value = f
      const gain = ctx.createGain()
      gain.gain.setValueAtTime(0.001, start)
      gain.gain.linearRampToValueAtTime(0.06, start + 0.015)
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.25)
      o.connect(gain).connect(g.master)
      o.start(start)
      o.stop(start + 0.27)
    })
  }

  /** Short order cues through the existing master gain, including its mute. */
  playChime(kind) {
    const g = this.graph
    if (!g || g.context.state !== 'running' || this.level <= 0) return
    if (kind === 'offers') { this.buzz(); return }
    this.onCue?.(kind === 'levelup' ? 2.2 : 1.2)
    // achievements sparkle up an arpeggio; a level-up climbs a full fanfare
    const notes = kind === 'pickup' ? [523, 784] : kind === 'delivery' ? [523, 659, 988] : kind === 'rush' ? [988, 988, 988]
      : kind === 'achievement' ? [784, 988, 1175, 1568] : kind === 'levelup' ? [523, 659, 784, 1047, 1319, 1568] : [160, 115]
    const now = g.context.currentTime + (kind === 'achievement' || kind === 'levelup' ? 0.45 : 0) // after the delivery's own chime
    for (let i = 0; i < notes.length; i++) {
      const start = now + i * (kind === 'delivery' ? 0.11 : kind === 'rush' ? 0.09 : kind === 'achievement' || kind === 'levelup' ? 0.08 : 0.13)
      const oscillator = g.context.createOscillator()
      oscillator.type = kind === 'fail' || kind === 'hit' || kind === 'late' ? 'triangle' : kind === 'rush' ? 'square' : 'sine'
      oscillator.frequency.value = notes[i]
      const gain = g.context.createGain()
      gain.gain.setValueAtTime(0.001, start)
      gain.gain.linearRampToValueAtTime(kind === 'hit' ? 0.07 : kind === 'rush' ? 0.05 : 0.13, start + 0.018)
      const tail = kind === 'rush' ? 0.07 : kind === 'levelup' && i === notes.length - 1 ? 0.7 : 0.22
      gain.gain.exponentialRampToValueAtTime(0.001, start + tail)
      oscillator.connect(gain).connect(g.master)
      oscillator.start(start)
      oscillator.stop(start + tail + 0.01)
    }
  }
}

/** The one bike sound in the game, started from the Ride button. */
export const bikeAudio = new BikeAudio()
