import { bikeAudio } from '../bike/bikeAudio.js'

// Gunfire, synthesised (no sound files, like the bike): each shot is a
// sharp crack of high noise, a body of mid noise driven a little into
// distortion, a low thump dropping in pitch, and a long tail of filtered noise,
// played into slapback echoes off the buildings round about. Each gun has its
// own voice (`VOICES`). Then the mechanics: dry clicks, the magazine out and
// in, the slide or the charging handle, drawing; the brass tinkling down; and
// the bullets arriving: dust off concrete, a ping off metal (and now and then
// a ricochet whining away), a thud into people, a plop in the water.
//
// Building a voice out of a dozen nodes per shot costs the main thread over a
// millisecond, so every sound is rendered once, ahead (an OfflineAudioContext,
// a few variants each), and a shot is just a buffer played through a gain.
// All through the bike's graph (its master gain, mute and limiter), so it
// starts with it.

const VOICES = {
  pistol: { crack: 2600, crackGain: 0.9, crackT: 0.018, body: 1700, bodyGain: 0.75, bodyT: 0.05, thump: 150, thumpGain: 0.7, tailGain: 0.32, tailT: 0.32, drive: 3, action: false },
  smg: { crack: 3200, crackGain: 0.7, crackT: 0.014, body: 2100, bodyGain: 0.6, bodyT: 0.035, thump: 170, thumpGain: 0.5, tailGain: 0.22, tailT: 0.24, drive: 2.5, action: true },
  rifle: { crack: 2200, crackGain: 1, crackT: 0.022, body: 1200, bodyGain: 0.85, bodyT: 0.07, thump: 110, thumpGain: 0.9, tailGain: 0.42, tailT: 0.45, drive: 4, action: true },
}
const GUN_GAIN = 0.85
const VARIANTS = 4

function curve(amount) {
  const c = new Float32Array(512)
  for (let i = 0; i < c.length; i++) {
    const x = (i / (c.length - 1)) * 2 - 1
    c[i] = Math.tanh(x * amount) / Math.tanh(amount)
  }
  return c
}

// ---- the voices, built into any context (rendered offline) --------------------------------------------------
function noise(ctx, buf, at, type, freq, q, gain, decay, out, attack = 0.0008) {
  const src = ctx.createBufferSource()
  src.buffer = buf
  const f = ctx.createBiquadFilter()
  f.type = type
  f.frequency.value = freq
  f.Q.value = q
  const amp = ctx.createGain()
  amp.gain.setValueAtTime(0, at)
  amp.gain.linearRampToValueAtTime(gain, at + attack)
  amp.gain.setTargetAtTime(0, at + attack, decay)
  src.connect(f).connect(amp).connect(out)
  src.start(at, Math.random() * 1.5)
  src.stop(at + attack + decay * 7)
}

function tone(ctx, at, type, f0, f1, glide, gain, decay, out) {
  const o = ctx.createOscillator()
  o.type = type
  o.frequency.setValueAtTime(f0, at)
  o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), at + glide)
  const amp = ctx.createGain()
  amp.gain.setValueAtTime(0, at)
  amp.gain.linearRampToValueAtTime(gain, at + 0.002)
  amp.gain.setTargetAtTime(0, at + 0.002, decay)
  o.connect(amp).connect(out)
  o.start(at)
  o.stop(at + decay * 7)
}

const BUILD = {
  shot(ctx, buf, out, id) {
    const v = VOICES[id]
    const jitter = 0.92 + Math.random() * 0.16
    // crack and body, driven together into a little distortion
    const shaper = ctx.createWaveShaper()
    shaper.curve = curve(v.drive)
    const drive = ctx.createGain()
    const post = ctx.createGain()
    post.gain.value = 0.6
    drive.connect(shaper).connect(post).connect(out)
    noise(ctx, buf, 0, 'highpass', v.crack * jitter, 0.7, v.crackGain, v.crackT, drive)
    noise(ctx, buf, 0, 'bandpass', v.body * jitter, 0.8, v.bodyGain, v.bodyT, drive)
    tone(ctx, 0, 'sine', v.thump * 1.6 * jitter, v.thump * 0.35, 0.09, v.thumpGain, 0.06, out)
    // the tail: the street ringing with it
    noise(ctx, buf, 0, 'lowpass', 900, 0.5, v.tailGain, v.tailT, out, 0.006)
    if (v.action) noise(ctx, buf, 0.012, 'bandpass', 4200, 4, 0.18, 0.012, out) // the action cycling
  },
  dry(ctx, buf, out) {
    noise(ctx, buf, 0, 'highpass', 3800, 1, 0.35, 0.008, out)
    tone(ctx, 0, 'square', 2400, 1800, 0.01, 0.05, 0.006, out)
  },
  magOut(ctx, buf, out) {
    noise(ctx, buf, 0, 'bandpass', 3000, 3, 0.3, 0.01, out)
    noise(ctx, buf, 0.02, 'bandpass', 1400, 1.5, 0.12, 0.05, out, 0.02)
  },
  magIn(ctx, buf, out) {
    noise(ctx, buf, 0, 'bandpass', 1600, 3, 0.45, 0.01, out)
    tone(ctx, 0, 'sine', 320, 160, 0.04, 0.25, 0.03, out)
    noise(ctx, buf, 0.03, 'bandpass', 3500, 3, 0.25, 0.01, out)
  },
  rackPistol(ctx, buf, out) {
    noise(ctx, buf, 0, 'bandpass', 2600, 2, 0.2, 0.03, out, 0.01)
    noise(ctx, buf, 0.07, 'bandpass', 3200, 3, 0.45, 0.01, out)
  },
  rackRifle(ctx, buf, out) {
    noise(ctx, buf, 0, 'bandpass', 2600, 3, 0.35, 0.01, out)
    noise(ctx, buf, 0.11, 'bandpass', 3400, 3, 0.45, 0.01, out)
  },
  draw(ctx, buf, out) {
    noise(ctx, buf, 0, 'bandpass', 900, 0.8, 0.08, 0.06, out, 0.04)
    noise(ctx, buf, 0.12, 'bandpass', 3000, 3, 0.2, 0.01, out)
  },
  reloadStart(ctx, buf, out) {
    noise(ctx, buf, 0, 'bandpass', 700, 0.8, 0.06, 0.05, out, 0.03)
  },
  casing(ctx, buf, out) {
    const base = 3000 + Math.random() * 1500
    for (const k of [1, 1.62, 2.41]) tone(ctx, 0, 'sine', base * k, base * k * 0.98, 0.05, 0.6 / k, 0.04 + Math.random() * 0.04, out)
  },
  flesh(ctx, buf, out) {
    noise(ctx, buf, 0, 'lowpass', 450, 0.8, 0.6, 0.04, out)
    tone(ctx, 0, 'sine', 140, 70, 0.05, 0.4, 0.04, out)
  },
  metal(ctx, buf, out) {
    noise(ctx, buf, 0, 'highpass', 2500, 1, 0.4, 0.015, out)
    const f = 1500 + Math.random() * 1500
    for (const k of [1, 1.47, 2.09]) tone(ctx, 0, 'sine', f * k, f * k, 0.1, 0.12 / k, 0.09, out)
  },
  water(ctx, buf, out) {
    noise(ctx, buf, 0, 'bandpass', 1100, 0.9, 0.35, 0.07, out, 0.01)
  },
  concrete(ctx, buf, out) {
    noise(ctx, buf, 0, 'bandpass', 2400, 1.1, 0.5, 0.025, out)
    noise(ctx, buf, 0, 'lowpass', 500, 0.7, 0.25, 0.04, out)
  },
  dirt(ctx, buf, out) {
    noise(ctx, buf, 0, 'bandpass', 1400, 1.1, 0.5, 0.025, out)
    noise(ctx, buf, 0, 'lowpass', 500, 0.7, 0.25, 0.04, out)
  },
  ricochet(ctx, buf, out) {
    const f0 = 2200 + Math.random() * 1400
    tone(ctx, 0.01, 'sine', f0, f0 * 0.35, 0.4, 0.5, 0.16, out)
  },
}
/** How long each sound runs (s), and how many takes of it. */
const LENGTH = { shot: 2.6, casing: 0.5, ricochet: 1.2, flesh: 0.4, metal: 0.8, water: 0.6, concrete: 0.4, dirt: 0.4 }
const TAKES = { shot: VARIANTS, casing: 4, ricochet: 3, flesh: 3, metal: 3, water: 2, concrete: 3, dirt: 3 }

function noiseBuffer(sampleRate) {
  const ctx = new OfflineAudioContext(1, 1, sampleRate)
  const b = ctx.createBuffer(1, sampleRate * 2, sampleRate)
  const d = b.getChannelData(0)
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
  return b
}

class GunAudio {
  constructor() {
    this.bus = null
    this.sounds = null // name → [AudioBuffer]
  }

  /** The bike's graph, once sound has started, with an echo bus of our own; the sounds rendered on first use. */
  get g() {
    const g = bikeAudio.graph
    if (!g) return null
    if (!this.bus || this.bus.context !== g.context) {
      const ctx = g.context
      const input = ctx.createGain()
      const out = ctx.createGain()
      out.gain.value = 0.55
      // two reflections, near and far, each darker
      for (const [time, fb, cut] of [[0.11, 0.28, 2200], [0.29, 0.22, 1200]]) {
        const delay = ctx.createDelay(1)
        delay.delayTime.value = time
        const filter = ctx.createBiquadFilter()
        filter.type = 'lowpass'
        filter.frequency.value = cut
        const feedback = ctx.createGain()
        feedback.gain.value = fb
        input.connect(delay).connect(filter).connect(feedback).connect(delay)
        filter.connect(out)
      }
      out.connect(g.master)
      this.bus = { context: ctx, input }
      this.render(ctx.sampleRate)
    }
    return g
  }

  /** Render every sound's takes, in the background; until they're ready, nothing plays. */
  async render(sampleRate) {
    if (typeof OfflineAudioContext === 'undefined') return
    const buf = noiseBuffer(sampleRate)
    const sounds = {}
    const one = async (name, build) => {
      const len = LENGTH[name] ?? 0.4
      const ctx = new OfflineAudioContext(1, Math.ceil(sampleRate * len), sampleRate)
      build(ctx, buf, ctx.destination)
      return ctx.startRendering()
    }
    const jobs = []
    for (const id of Object.keys(VOICES)) {
      sounds[`shot:${id}`] = []
      for (let k = 0; k < VARIANTS; k++) jobs.push(one('shot', (c, b, o) => BUILD.shot(c, b, o, id)).then((r) => sounds[`shot:${id}`].push(r)))
    }
    for (const name of Object.keys(BUILD)) {
      if (name === 'shot') continue
      sounds[name] = []
      for (let k = 0; k < (TAKES[name] ?? 1); k++) jobs.push(one(name, BUILD[name]).then((r) => sounds[name].push(r)))
    }
    try {
      await Promise.all(jobs)
      this.sounds = sounds
    } catch (e) { /* no offline rendering: stay silent */ }
  }

  /** Play a take of `name` at `gain`, into the master (and the echoes, if `echo`), through a lowpass at `cut` Hz. */
  play(name, gain, echo = false, delay = 0, cut = 0) {
    const g = this.g
    const takes = this.sounds?.[name]
    if (!g || !takes || takes.length === 0 || gain < 0.002) return
    const ctx = g.context
    const src = ctx.createBufferSource()
    src.buffer = takes[Math.floor(Math.random() * takes.length)]
    src.playbackRate.value = 0.96 + Math.random() * 0.08
    const amp = ctx.createGain()
    amp.gain.value = gain
    let node = src.connect(amp)
    if (cut > 0) {
      const f = ctx.createBiquadFilter()
      f.type = 'lowpass'
      f.frequency.value = cut
      node = node.connect(f)
    }
    node.connect(g.master)
    if (echo) node.connect(this.bus.input)
    src.start(ctx.currentTime + delay)
  }

  /** A shot from the player's gun. */
  shot(id) {
    this.play(`shot:${VOICES[id] ? id : 'pistol'}`, GUN_GAIN * (0.9 + Math.random() * 0.15), true)
  }

  /** Someone else's shot (the police), `d` metres away: quieter, later and darker with distance. */
  remote(id, d) {
    const gain = (GUN_GAIN * 0.95) / (1 + d / 9)
    const cut = d > 15 ? 14000 / (1 + d / 28) : 0
    this.play(`shot:${VOICES[id] ? id : 'pistol'}`, gain, d < 80, Math.min(0.3, d / 340), cut)
  }

  /** Nothing in the magazine. */
  dry() {
    this.play('dry', 1)
  }

  /** Reloading and drawing: 'magOut' | 'magIn' | 'rack' | 'draw' | 'reloadStart'. */
  mech(kind, id) {
    if (kind === 'rack') this.play(id === 'pistol' ? 'rackPistol' : 'rackRifle', 1)
    else if (BUILD[kind]) this.play(kind, 1)
  }

  /** A casing hitting the ground `d` metres from the listener. */
  casing(d, speed = 2) {
    this.play('casing', (0.12 * Math.min(1, speed / 3)) / (1 + d / 3))
  }

  /** A bullet arriving `d` metres away, at a 'wall' | 'ground' | 'roof' | 'metal' | 'flesh' | 'water'. */
  impact(surface, d) {
    const near = 1 / (1 + d / 7)
    if (near < 0.02) return
    const name = surface === 'flesh' || surface === 'metal' || surface === 'water' ? surface : surface === 'ground' ? 'dirt' : 'concrete'
    const delay = Math.min(0.25, d / 340)
    const cut = d > 15 ? 9000 / (1 + d / 25) : 0
    this.play(name, near, false, delay, cut)
    // now and then one whines away off something hard
    if ((surface === 'wall' || surface === 'metal' || surface === 'roof') && Math.random() < 0.13) this.play('ricochet', near * 0.14, false, delay)
  }
}

export const gunAudio = new GunAudio()
