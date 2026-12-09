import { bikeAudio } from '../bike/bikeAudio.js'

// The sirens, synthesised like everything else: the nearest police cars with
// their sirens on (up to `SIREN.voices`) each get a wail, a bright square wave
// through a band-pass, its pitch sweeping up and down (`SIREN.low`..`high`
// every `period` seconds, each car a little out of step), louder the nearer,
// a touch higher coming toward you and lower going away. Into the bike's
// master, so it mutes and pauses with everything else.

export const SIREN = { voices: 2, low: 620, high: 1350, period: 3.6, reach: 260, gain: 0.16 }

class PoliceAudio {
  constructor() {
    this.voices = null
    this.context = null
  }

  build(g) {
    const ctx = g.context
    this.context = ctx
    this.voices = []
    for (let i = 0; i < SIREN.voices; i++) {
      const osc = ctx.createOscillator()
      osc.type = 'square'
      osc.frequency.value = SIREN.low
      const band = ctx.createBiquadFilter()
      band.type = 'bandpass'
      band.frequency.value = 1100
      band.Q.value = 0.7
      const amp = ctx.createGain()
      amp.gain.value = 0
      osc.connect(band).connect(amp).connect(g.master)
      osc.start()
      this.voices.push({ osc, amp, car: null })
    }
  }

  /** Once a frame: `cars` the traffic's police vehicles, the listener at (x, z). */
  update(cars, x, z, time) {
    const g = bikeAudio.graph
    if (!g) return
    if (!this.voices || this.context !== g.context) this.build(g)
    const now = g.context.currentTime
    const loud = cars
      .filter((v) => v.police?.siren && !v.gone)
      .map((v) => ({ v, d: Math.hypot(v.x - x, v.z - z) }))
      .filter((c) => c.d < SIREN.reach)
      .sort((a, b) => a.d - b.d)
      .slice(0, SIREN.voices)
    this.voices.forEach((voice, i) => {
      const c = loud[i]
      if (!c) {
        voice.amp.gain.setTargetAtTime(0, now, 0.15)
        return
      }
      const v = c.v
      // coming or going: the speed toward the listener
      const toward = c.d > 1 ? ((x - v.x) * Math.sin(v.heading) + (z - v.z) * Math.cos(v.heading)) / c.d * v.speed : 0
      const doppler = 1 + Math.max(-0.08, Math.min(0.08, toward / 340 * 1.6))
      const phase = (time / SIREN.period + v.id * 0.29) % 1
      const sweep = 0.5 - 0.5 * Math.cos(phase * Math.PI * 2)
      voice.osc.frequency.setTargetAtTime((SIREN.low + (SIREN.high - SIREN.low) * sweep) * doppler, now, 0.03)
      voice.amp.gain.setTargetAtTime(SIREN.gain / (1 + c.d / 30), now, 0.1)
    })
  }
}

PoliceAudio.prototype.squelch = function () {
  // the radio keying up: a burst of filtered noise and a click
  const g = bikeAudio.graph
  if (!g) return
  const ctx = g.context, now = ctx.currentTime
  const len = Math.floor(ctx.sampleRate * 0.12)
  const buf = ctx.createBuffer(1, len, ctx.sampleRate)
  const d = buf.getChannelData(0)
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len)
  const src = ctx.createBufferSource()
  src.buffer = buf
  const band = ctx.createBiquadFilter()
  band.type = 'bandpass'
  band.frequency.value = 2400
  band.Q.value = 1.2
  const amp = ctx.createGain()
  amp.gain.setValueAtTime(0.12, now)
  amp.gain.exponentialRampToValueAtTime(0.001, now + 0.12)
  src.connect(band).connect(amp).connect(g.master)
  src.start(now)
}

PoliceAudio.prototype.sting = function (kind) {
  // a short cue: spotted (two rising notes, hard), lost (a falling one), cleared (a soft resolve)
  const g = bikeAudio.graph
  if (!g) return
  const ctx = g.context, now = ctx.currentTime
  const notes = kind === 'spotted' ? [[392, 0], [587, 0.09]] : kind === 'lost' ? [[523, 0], [392, 0.12]] : [[392, 0], [494, 0.14], [587, 0.28]]
  for (const [f, t] of notes) {
    const osc = ctx.createOscillator()
    osc.type = kind === 'spotted' ? 'sawtooth' : 'triangle'
    osc.frequency.value = f
    const lp = ctx.createBiquadFilter()
    lp.type = 'lowpass'
    lp.frequency.value = 1800
    const amp = ctx.createGain()
    amp.gain.setValueAtTime(0, now + t)
    amp.gain.linearRampToValueAtTime(kind === 'spotted' ? 0.1 : 0.07, now + t + 0.015)
    amp.gain.exponentialRampToValueAtTime(0.001, now + t + 0.35)
    osc.connect(lp).connect(amp).connect(g.master)
    osc.start(now + t)
    osc.stop(now + t + 0.4)
  }
}

export const policeAudio = new PoliceAudio()
