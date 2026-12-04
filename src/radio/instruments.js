import { midiToHz } from './music.js'

// The radio's band, synthesised with the Web Audio API like the bike's engine,
// so there are no recordings. Drums are pitched sines and filtered noise;
// strings (cavaquinho, nylon and steel guitars, banjo, bandolim, viola
// caipira, basses) are Karplus–Strong plucks rendered once per note into a
// small buffer; accordion, flute, electric piano, voices and the funk synths
// are oscillators through filters. Each instrument has its own channel (level,
// tone, place in the stereo field, how much goes to the shared room reverb).

const PLUCK_RATE = 24000
/** Karplus–Strong strings: ring time (s), damping blend S, excitation brightness, pluck position, buffer length (s). */
const STRINGS = {
  nylon: { t60: 2.6, S: 0.5, tone: 0.35, pos: 0.18, len: 2.0 },
  cavaco: { t60: 1.1, S: 0.3, tone: 0.75, pos: 0.12, len: 1.2 },
  bandolim: { t60: 1.0, S: 0.25, tone: 0.85, pos: 0.1, len: 1.0 },
  steel: { t60: 2.4, S: 0.28, tone: 0.7, pos: 0.14, len: 1.8 },
  viola: { t60: 1.8, S: 0.24, tone: 0.85, pos: 0.12, len: 1.6 },
  banjo: { t60: 0.9, S: 0.18, tone: 0.9, pos: 0.08, len: 1.0 },
  upright: { t60: 1.3, S: 0.5, tone: 0.18, pos: 0.25, len: 1.6 },
  ebass: { t60: 2.0, S: 0.45, tone: 0.3, pos: 0.2, len: 1.8 },
}

/** Which string sound plays each comping, bass and lead instrument. */
const STRING_OF = {
  cavaco: 'cavaco', nylon: 'nylon', steel: 'steel', banjo: 'banjo',
  violao7: 'nylon', thumb: 'nylon', upright: 'upright', ebass: 'ebass',
  bandolim: 'bandolim', cavacoSolo: 'cavaco', viola: 'viola',
}

const CHANNELS = {
  surdo: { level: 1.0, pan: 0, send: 0.12, eq: [['lowpass', 900, 0.7]] },
  pandeiro: { level: 0.9, pan: -0.25, send: 0.18 },
  tamborim: { level: 0.8, pan: 0.3, send: 0.15 },
  agogo: { level: 0.6, pan: -0.45, send: 0.2 },
  ganza: { level: 1.8, pan: 0.45, send: 0.1 },
  cuica: { level: 1.0, pan: 0.2, send: 0.25 },
  tanta: { level: 0.95, pan: -0.05, send: 0.12 },
  repique: { level: 0.75, pan: 0.3, send: 0.15 },
  zabumba: { level: 0.95, pan: 0, send: 0.12 },
  triangle: { level: 1.0, pan: 0.35, send: 0.18 },
  kick: { level: 1, pan: 0, send: 0.05 },
  kick808: { level: 0.8, pan: 0, send: 0.03 },
  snare: { level: 1.6, pan: 0.05, send: 0.2 },
  hat: { level: 3.2, pan: 0.3, send: 0.05 },
  clap: { level: 2.8, pan: 0, send: 0.25 },
  tom: { level: 0.6, pan: -0.15, send: 0.12 },
  brush: { level: 2.0, pan: 0.2, send: 0.2 },
  rim: { level: 2.0, pan: -0.2, send: 0.2 },
  cavaco: { level: 0.55, pan: 0.25, send: 0.2, eq: [['highpass', 220, 0.7], ['peaking', 2600, 1, 3]] },
  nylon: { level: 0.8, pan: -0.1, send: 0.25, eq: [['peaking', 220, 1, 3], ['lowpass', 6000, 0.7]] },
  thumb: { level: 0.75, pan: -0.1, send: 0.2, eq: [['lowpass', 2500, 0.7]] },
  violao7: { level: 0.85, pan: -0.2, send: 0.18, eq: [['peaking', 160, 1, 3], ['lowpass', 4500, 0.7]] },
  upright: { level: 1, pan: 0.05, send: 0.12, eq: [['lowpass', 1200, 0.7]] },
  ebass: { level: 0.9, pan: 0, send: 0.06, eq: [['lowpass', 1800, 0.7]] },
  bass808: { level: 0.3, pan: 0, send: 0.02 },
  banjo: { level: 0.5, pan: 0.3, send: 0.18, eq: [['highpass', 300, 0.7], ['peaking', 1800, 1.2, 4]] },
  keys: { level: 0.35, pan: -0.2, send: 0.3 },
  steel: { level: 0.6, pan: -0.25, send: 0.2, eq: [['highpass', 120, 0.7], ['highshelf', 4000, 0.7, 3]] },
  accordion: { level: 0.25, pan: 0.25, send: 0.25, eq: [['peaking', 1200, 1, 3]] },
  accChord: { level: 0.28, pan: 0.15, send: 0.2, eq: [['peaking', 1200, 1, 3]] },
  accBass: { level: 0.3, pan: -0.1, send: 0.12, eq: [['lowpass', 1400, 0.7]] },
  stab: { level: 0.45, pan: 0, send: 0.3 },
  bandolim: { level: 1.0, pan: 0.1, send: 0.25, eq: [['highpass', 300, 0.7], ['peaking', 3000, 1, 2]] },
  cavacoSolo: { level: 1.0, pan: 0.05, send: 0.25, eq: [['highpass', 250, 0.7]] },
  flute: { level: 0.6, pan: 0.1, send: 0.35 },
  epiano: { level: 0.7, pan: 0.1, send: 0.3 },
  voice: { level: 0.75, pan: 0, send: 0.3 },
  choir: { level: 0.8, pan: 0, send: 0.35 },
  duet: { level: 0.6, pan: 0, send: 0.3 },
  viola: { level: 0.8, pan: 0.2, send: 0.25, eq: [['highpass', 200, 0.7]] },
  accordionLead: { level: 0.55, pan: 0.05, send: 0.25, eq: [['peaking', 1200, 1, 3]] },
  pife: { level: 0.6, pan: 0.05, send: 0.3 },
  pluck: { level: 0.7, pan: 0.1, send: 0.2 },
  whistle: { level: 0.6, pan: 0.05, send: 0.3 },
  jingle: { level: 0.5, pan: 0, send: 0.35 },
}

const FORMANTS = { a: [730, 1090, 2440], o: [570, 840, 2410], u: [300, 870, 2240], e: [530, 1840, 2480] }

/** Render one plucked string note (Karplus–Strong) at the nearest whole period; played back at the exact pitch. */
function renderString(kind, f) {
  const k = STRINGS[kind]
  const N = Math.max(2, Math.round(PLUCK_RATE / f - k.S))
  const actual = PLUCK_RATE / (N + k.S)
  const len = Math.floor(k.len * PLUCK_RATE)
  const out = new Float32Array(len)
  const ring = new Float32Array(N)
  let lp = 0
  for (let i = 0; i < N; i++) {
    lp += (Math.random() * 2 - 1 - lp) * k.tone
    ring[i] = lp
  }
  // plucked away from the bridge: some harmonics cancel
  const p = Math.max(1, Math.round(N * k.pos))
  const copy = ring.slice()
  let mean = 0, peak = 1e-6
  for (let i = 0; i < N; i++) { ring[i] = copy[i] - 0.8 * copy[(i + p) % N]; mean += ring[i] }
  mean /= N
  for (let i = 0; i < N; i++) { ring[i] -= mean; peak = Math.max(peak, Math.abs(ring[i])) }
  for (let i = 0; i < N; i++) ring[i] /= peak
  const rho = Math.pow(0.001, 1 / (f * k.t60))
  let idx = 0
  for (let i = 0; i < len; i++) {
    const cur = ring[idx]
    const nextIdx = idx + 1 === N ? 0 : idx + 1
    out[i] = cur
    ring[idx] = rho * ((1 - k.S) * cur + k.S * ring[nextIdx])
    idx = nextIdx
  }
  return { data: out, rate: f / actual }
}

function softClip(amount) {
  const curve = new Float32Array(1024)
  for (let i = 0; i < curve.length; i++) {
    const x = (i / (curve.length - 1)) * 2 - 1
    curve[i] = Math.tanh(x * amount) / Math.tanh(amount)
  }
  return curve
}

export class Kit {
  /** A band on an audio context (live or offline), playing into `out`. */
  constructor(ctx, out) {
    this.ctx = ctx
    this.out = out
    this.channels = {}
    this.strings = new Map()
    const noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate)
    const d = noise.getChannelData(0)
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
    this.noise = noise
    this.clip = softClip(2.5)
    // a room: decaying stereo noise, darker as it fades
    const len = Math.floor(ctx.sampleRate * 1.8)
    const ir = ctx.createBuffer(2, len, ctx.sampleRate)
    for (let c = 0; c < 2; c++) {
      const data = ir.getChannelData(c)
      let lp = 0
      for (let i = 0; i < len; i++) {
        const t = i / len
        lp += (Math.random() * 2 - 1 - lp) * (0.9 - 0.75 * t)
        data[i] = lp * Math.pow(1 - t, 3.2) * 0.5
      }
    }
    this.reverb = ctx.createConvolver()
    this.reverb.buffer = ir
    this.reverb.connect(out)
  }

  channel(name) {
    if (this.channels[name]) return this.channels[name]
    const c = CHANNELS[name] || { level: 0.5, pan: 0, send: 0.2 }
    const ctx = this.ctx
    const input = ctx.createGain()
    input.gain.value = c.level
    let node = input
    for (const [type, freq, q, gain] of c.eq || []) {
      const f = ctx.createBiquadFilter()
      f.type = type
      f.frequency.value = freq
      f.Q.value = q
      if (gain) f.gain.value = gain
      node.connect(f)
      node = f
    }
    const pan = ctx.createStereoPanner ? ctx.createStereoPanner() : ctx.createGain()
    if (pan.pan) pan.pan.value = c.pan
    node.connect(pan).connect(this.out)
    const send = ctx.createGain()
    send.gain.value = c.send
    node.connect(send).connect(this.reverb)
    return (this.channels[name] = input)
  }

  /** Forget rendered strings (when the station changes, so memory stays small). */
  clear() { this.strings.clear() }

  string(kind, midi) {
    const key = kind + midi
    let s = this.strings.get(key)
    if (!s) {
      if (this.strings.size > 160) this.strings.clear()
      const { data, rate } = renderString(kind, midiToHz(midi))
      const buffer = this.ctx.createBuffer(1, data.length, PLUCK_RATE)
      buffer.getChannelData(0).set(data)
      s = { buffer, rate }
      this.strings.set(key, s)
    }
    return s
  }

  // ---- building blocks -------------------------------------------------

  env(t, attack, peak, decay, dest, hold = 0) {
    const g = this.ctx.createGain()
    g.gain.setValueAtTime(0.0001, t)
    g.gain.linearRampToValueAtTime(Math.max(0.0002, peak), t + attack)
    if (hold > 0) g.gain.setValueAtTime(Math.max(0.0002, peak), t + attack + hold)
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + hold + decay)
    g.connect(dest)
    return g
  }

  osc(type, f, t, stop, dest) {
    const o = this.ctx.createOscillator()
    o.type = type
    o.frequency.setValueAtTime(f, t)
    o.connect(dest)
    o.start(t)
    o.stop(stop)
    return o
  }

  filter(type, f, q, dest) {
    const b = this.ctx.createBiquadFilter()
    b.type = type
    b.frequency.value = f
    b.Q.value = q
    b.connect(dest)
    return b
  }

  noiseBurst(t, dur, dest) {
    const s = this.ctx.createBufferSource()
    s.buffer = this.noise
    s.connect(dest)
    s.start(t, Math.random() * 0.7)
    s.stop(t + dur)
  }

  /** A drum: a sine (or other wave) falling from f0 to f1. */
  drum(dest, t, f0, f1, sweep, decay, vel, type = 'sine') {
    const g = this.env(t, 0.002, vel, decay, dest)
    const o = this.osc(type, f0, t, t + decay + 0.05, g)
    o.frequency.exponentialRampToValueAtTime(f1, t + sweep)
  }

  /** Filtered noise with an envelope. */
  hiss(dest, t, type, f, q, decay, vel, attack = 0.001) {
    const g = this.env(t, attack, vel, decay, dest)
    this.noiseBurst(t, attack + decay + 0.02, this.filter(type, f, q, g))
  }

  /** A struck metal: partials [ratio, level, decay share]. */
  bell(dest, t, f, partials, decay, vel) {
    for (const [ratio, level, share] of partials) {
      const g = this.env(t, 0.001, vel * level, decay * share, dest)
      this.osc('sine', f * ratio, t, t + decay * share + 0.05, g)
    }
  }

  pluck(dest, t, kind, midi, vel, dur, rateMul = 1) {
    const { buffer, rate } = this.string(kind, midi)
    const r = rate * rateMul
    const src = this.ctx.createBufferSource()
    src.buffer = buffer
    src.playbackRate.value = r
    const g = this.ctx.createGain()
    const end = t + Math.max(0.03, Math.min(dur, buffer.duration / r - 0.08))
    g.gain.setValueAtTime(vel, t)
    g.gain.setValueAtTime(vel, end)
    g.gain.exponentialRampToValueAtTime(0.0001, end + 0.07)
    src.connect(g).connect(dest)
    src.start(t)
    src.stop(end + 0.08)
  }

  reed(dest, t, f, dur, vel, bright = 1) {
    const g = this.ctx.createGain()
    g.gain.setValueAtTime(0.0001, t)
    g.gain.linearRampToValueAtTime(vel, t + 0.025)
    g.gain.setValueAtTime(vel, t + Math.max(0.03, dur))
    g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(0.03, dur) + 0.09)
    g.connect(dest)
    const lp = this.filter('lowpass', 2600 * bright, 0.7, g)
    for (const cents of [-9, 0, 9]) {
      const o = this.osc('sawtooth', f, t, t + dur + 0.12, lp)
      o.detune.value = cents
    }
  }

  flute(dest, t, f, dur, vel, breath = 0.06) {
    const end = t + Math.max(0.06, dur)
    const g = this.ctx.createGain()
    g.gain.setValueAtTime(0.0001, t)
    g.gain.linearRampToValueAtTime(vel, t + 0.05)
    g.gain.setValueAtTime(vel, end)
    g.gain.exponentialRampToValueAtTime(0.0001, end + 0.12)
    g.connect(dest)
    const o = this.osc('sine', f, t, end + 0.13, g)
    const over = this.ctx.createGain()
    over.gain.value = 0.08
    over.connect(g)
    const o2 = this.osc('triangle', f * 2, t, end + 0.13, over)
    if (dur > 0.3) {
      const lfo = this.ctx.createOscillator()
      lfo.frequency.value = 5.2
      const depth = this.ctx.createGain()
      depth.gain.setValueAtTime(0, t)
      depth.gain.linearRampToValueAtTime(0, t + 0.18)
      depth.gain.linearRampToValueAtTime(f * 0.005, t + 0.45)
      lfo.connect(depth)
      depth.connect(o.frequency)
      depth.connect(o2.frequency)
      lfo.start(t)
      lfo.stop(end + 0.13)
    }
    const air = this.env(t, 0.015, vel * breath * 6, 0.18, g)
    this.noiseBurst(t, 0.25, this.filter('bandpass', Math.min(9000, f * 2), 1.4, air))
  }

  epiano(dest, t, f, dur, vel) {
    const end = t + Math.max(0.1, dur)
    const g = this.ctx.createGain()
    g.gain.setValueAtTime(0.0001, t)
    g.gain.linearRampToValueAtTime(vel, t + 0.003)
    g.gain.exponentialRampToValueAtTime(vel * 0.35, t + 0.9)
    g.gain.setValueAtTime(vel * 0.35, Math.max(t + 0.9, end))
    g.gain.exponentialRampToValueAtTime(0.0001, Math.max(t + 0.9, end) + 0.25)
    g.connect(dest)
    const stop = Math.max(t + 0.9, end) + 0.26
    const carrier = this.osc('sine', f, t, stop, g)
    const index = this.ctx.createGain()
    index.gain.setValueAtTime(f * 2.2 * vel, t)
    index.gain.exponentialRampToValueAtTime(f * 0.35, t + 0.6)
    index.connect(carrier.frequency)
    this.osc('sine', f, t, stop, index)
    const tine = this.env(t, 0.001, vel * 0.08, 0.12, g)
    this.osc('sine', f * 4, t, t + 0.15, tine)
  }

  voice(dest, t, f, dur, vel, vowel = 'a', detune = 0) {
    const end = t + Math.max(0.08, dur)
    const g = this.ctx.createGain()
    g.gain.setValueAtTime(0.0001, t)
    g.gain.linearRampToValueAtTime(vel, t + 0.07)
    g.gain.setValueAtTime(vel, end)
    g.gain.exponentialRampToValueAtTime(0.0001, end + 0.15)
    g.connect(dest)
    const sum = this.ctx.createGain()
    sum.gain.value = 3.2
    const [f1, f2, f3] = FORMANTS[vowel]
    for (const [freq, level, q] of [[f1, 1, 7], [f2, 0.5, 9], [f3, 0.22, 12]]) {
      const lv = this.ctx.createGain()
      lv.gain.value = level
      lv.connect(g)
      const bp = this.filter('bandpass', freq, q, lv)
      sum.connect(bp)
    }
    const lfo = this.ctx.createOscillator()
    lfo.frequency.value = 5.4
    const depth = this.ctx.createGain()
    depth.gain.setValueAtTime(0, t)
    depth.gain.linearRampToValueAtTime(0, t + 0.2)
    depth.gain.linearRampToValueAtTime(f * 0.006, t + 0.5)
    lfo.connect(depth)
    for (const cents of [detune - 4, detune + 4]) {
      const o = this.osc('sawtooth', f, t, end + 0.16, sum)
      o.detune.value = cents
      depth.connect(o.frequency)
    }
    lfo.start(t)
    lfo.stop(end + 0.16)
  }

  // ---- what the band plays ---------------------------------------------

  /** A drum stroke (genres.js's pattern characters). */
  hit(inst, t, stroke, vel) {
    const d = this.channel(inst)
    const v = vel * (stroke === 'X' || stroke === 'O' || stroke === 'T' || stroke === 'F' || stroke === 'H' || stroke === 'L' ? 1 : stroke === 'o' || stroke === 'h' || stroke === 't' ? 0.5 : 0.75)
    switch (inst) {
      case 'surdo':
        if (stroke === 'm') { this.drum(d, t, 95, 70, 0.05, 0.16, v * 0.7); this.hiss(d, t, 'bandpass', 700, 1, 0.04, v * 0.3) }
        else { this.drum(d, t, 100, 56, 0.09, 0.95, v * 0.9); this.hiss(d, t, 'lowpass', 500, 0.7, 0.05, v * 0.25) }
        break
      case 'pandeiro': {
        const jingles = (j) => { this.hiss(d, t, 'bandpass', 8200, 1.2, 0.08, j * 0.5); this.hiss(d, t + 0.012, 'highpass', 6000, 0.7, 0.045, j * 0.3) }
        if (stroke === 'T' || stroke === 't' || stroke === 'X') { this.drum(d, t, 170, 105, 0.05, stroke === 't' ? 0.15 : 0.22, v * 0.8); jingles(v * 0.6) }
        else if (stroke === 'S') { this.hiss(d, t, 'bandpass', 1600, 1, 0.05, v * 0.7); jingles(v * 0.7) }
        else jingles(stroke === 'F' ? v : v * 0.55)
        break
      }
      case 'tamborim':
        this.drum(d, t, 720, 560, 0.02, 0.07, v * 0.55, 'triangle')
        this.hiss(d, t, 'bandpass', 3000, 1.4, 0.025, v * 0.4)
        break
      case 'agogo':
        this.bell(d, t, stroke === 'L' || stroke === 'l' ? 700 : 930, [[1, 0.9, 1], [2.71, 0.35, 0.6], [5.15, 0.12, 0.35]], 0.32, v * 0.3)
        break
      case 'ganza':
      case 'shaker':
        this.hiss(d, t, 'bandpass', 6500, 0.8, stroke === 'X' ? 0.085 : stroke === 'x' ? 0.06 : 0.045, v * 0.35, 0.008)
        break
      case 'cuica': {
        const up = stroke !== 'D'
        const g = this.env(t, 0.02, v * 0.35, 0.22, d)
        const bp = this.filter('bandpass', 900, 3, g)
        const o = this.osc('triangle', up ? 360 : 720, t, t + 0.3, bp)
        o.frequency.exponentialRampToValueAtTime(up ? 720 : 380, t + 0.14)
        break
      }
      case 'tanta':
        if (stroke === 'O' || stroke === 'X') { this.drum(d, t, 118, 74, 0.08, 0.7, v * 0.85); this.hiss(d, t, 'lowpass', 900, 0.7, 0.04, v * 0.25) }
        else if (stroke === 'm') { this.hiss(d, t, 'bandpass', 900, 1.2, 0.06, v * 0.5); this.drum(d, t, 200, 160, 0.02, 0.06, v * 0.3) }
        else this.drum(d, t, 190, 150, 0.02, 0.1, v * 0.35)
        break
      case 'repique':
        this.drum(d, t, 330, 270, 0.03, 0.12, v * 0.5)
        this.hiss(d, t, 'bandpass', 2200, 1.2, 0.04, v * 0.4)
        break
      case 'zabumba':
        if (stroke === 'b') { this.hiss(d, t, 'bandpass', 3800, 3, 0.03, vel * 0.45); this.drum(d, t, 1300, 1100, 0.01, 0.025, vel * 0.2, 'triangle') }
        else if (stroke === 'm') this.drum(d, t, 100, 75, 0.04, 0.14, v * 0.6)
        else { this.drum(d, t, 110, 62, 0.07, 0.55, v * 0.9); this.hiss(d, t, 'lowpass', 800, 0.7, 0.05, v * 0.3) }
        break
      case 'triangle': {
        const open = stroke === 'O' || stroke === 'o' || stroke === 'X'
        this.bell(d, t, 1850, [[1, 1, 1], [2.76, 0.5, 0.7], [5.4, 0.3, 0.5], [8.9, 0.15, 0.3]], open ? 0.8 : 0.045, vel * (open ? 0.17 : 0.12))
        break
      }
      case 'kick':
        this.drum(d, t, 120, 50, 0.05, 0.35, v)
        this.hiss(d, t, 'highpass', 2500, 0.7, 0.012, v * 0.2)
        break
      case 'kick808':
        this.drum(d, t, 160, 46, 0.06, 0.55, v)
        this.hiss(d, t, 'highpass', 2500, 0.7, 0.01, v * 0.18)
        break
      case 'snare':
        this.drum(d, t, 200, 165, 0.03, 0.1, v * 0.5, 'triangle')
        this.hiss(d, t, 'bandpass', 2400, 0.7, stroke === 'o' ? 0.08 : 0.18, v * 0.65)
        break
      case 'hat':
        this.hiss(d, t, 'highpass', 8000, 0.7, stroke === 'o' ? 0.22 : stroke === 'x' ? 0.045 : 0.035, vel * (stroke === 'x' ? 0.42 : 0.3))
        break
      case 'clap':
        for (const dt of [0, 0.009, 0.02]) this.hiss(d, t + dt, 'bandpass', 1300, 1.1, 0.011, v * 0.6)
        this.hiss(d, t + 0.02, 'bandpass', 1300, 1.1, 0.14, v * 0.45)
        break
      case 'tom': {
        const [f0, f1] = stroke === 'H' ? [250, 175] : stroke === 'M' ? [210, 145] : [170, 115]
        this.drum(d, t, f0, f1, 0.05, stroke === 'L' ? 0.3 : 0.22, vel * 0.7)
        this.hiss(d, t, 'bandpass', 1100, 1, 0.03, vel * 0.25)
        break
      }
      case 'brush':
        if (stroke === 'S') this.hiss(d, t, 'bandpass', 4500, 0.6, 0.2, vel * 0.22, 0.03)
        else this.hiss(d, t, 'bandpass', 5000, 0.7, stroke === 'x' ? 0.08 : 0.06, vel * (stroke === 'x' ? 0.24 : 0.15))
        break
      case 'rim':
        this.hiss(d, t, 'bandpass', 2600, 2.5, 0.03, v * 0.45)
        this.drum(d, t, 420, 380, 0.01, 0.04, v * 0.35, 'triangle')
        break
    }
  }

  /** A chord: strummed down or up, a muted chuck, plucked together or held. */
  comp(inst, t, stroke, notes, dur, vel) {
    const d = this.channel(inst)
    const kind = STRING_OF[inst]
    const accent = stroke === stroke.toUpperCase() ? 1 : 0.62
    if (kind) {
      if (stroke === 'm') {
        notes.forEach((n, i) => this.pluck(d, t + i * 0.004, kind, n, vel * 0.35, 0.04))
        this.hiss(d, t, 'bandpass', 2000, 1, 0.03, vel * 0.15)
        return
      }
      const gap = inst === 'nylon' ? 0.016 : 0.011
      if (stroke === 'U' || stroke === 'u') {
        notes.slice(-3).reverse().forEach((n, i) => this.pluck(d, t + i * gap * 0.8, kind, n, vel * accent * 0.75, dur))
      } else if (stroke === 'P' || stroke === 'p') {
        notes.forEach((n) => this.pluck(d, t + Math.random() * 0.006, kind, n, vel * accent * 0.7, dur))
      } else {
        notes.forEach((n, i) => this.pluck(d, t + i * gap, kind, n, vel * accent * (0.8 + 0.2 * i / notes.length), dur))
      }
      return
    }
    switch (inst) {
      case 'keys':
        for (const n of notes) this.epiano(d, t + Math.random() * 0.01, midiToHz(n), dur, vel * accent * 0.35)
        break
      case 'accordion':
      case 'accChord':
        for (const n of notes) this.reed(d, t, midiToHz(n), inst === 'accChord' ? Math.min(dur, 0.16) : dur, vel * accent * 0.3, 0.9)
        break
      case 'stab': {
        const g = this.env(t, 0.004, vel * 0.5, 0.42, d)
        const lp = this.filter('lowpass', 3500, 0.8, g)
        lp.frequency.exponentialRampToValueAtTime(1100, t + 0.25)
        for (const n of notes) for (const cents of [-12, 12]) this.osc('sawtooth', midiToHz(n), t, t + 0.5, lp).detune.value = cents
        this.osc('square', midiToHz(notes[0] - 12), t, t + 0.5, lp)
        this.hiss(d, t, 'bandpass', 3000, 0.8, 0.08, vel * 0.3)
        break
      }
    }
  }

  /** A bass note. */
  bass(inst, t, midi, dur, vel) {
    const d = this.channel(inst)
    const kind = STRING_OF[inst]
    if (kind) { this.pluck(d, t, kind, midi, vel, dur); return }
    if (inst === 'accBass') { this.reed(d, t, midiToHz(midi), Math.min(dur, 0.22), vel * 0.5, 0.5); return }
    if (inst === 'bass808') {
      const f = midiToHz(midi)
      const end = t + Math.max(0.12, dur)
      const g = this.ctx.createGain()
      g.gain.setValueAtTime(0.0001, t)
      g.gain.linearRampToValueAtTime(vel, t + 0.003)
      g.gain.setValueAtTime(vel, end)
      g.gain.exponentialRampToValueAtTime(0.0001, end + 0.12)
      g.connect(d)
      const lp = this.filter('lowpass', 1400, 0.7, g)
      const shaper = this.ctx.createWaveShaper()
      shaper.curve = this.clip
      shaper.connect(lp)
      const o = this.osc('sine', f * 2.2, t, end + 0.13, shaper)
      o.frequency.exponentialRampToValueAtTime(f, t + 0.04)
    }
  }

  /** A melody note (with a second voice a third below for a duet or choir). */
  lead(inst, t, midi, dur, vel, midi2) {
    const d = this.channel(inst)
    const f = midiToHz(midi)
    switch (inst) {
      case 'bandolim': {
        // long notes tremolo-picked, the way the bandolim sustains
        if (dur > 0.45) {
          for (let x = 0; x < dur - 0.05; x += 0.072) {
            const v = vel * (x === 0 ? 0.9 : 0.55)
            this.pluck(d, t + x, 'bandolim', midi, v, 0.09)
            this.pluck(d, t + x + 0.004, 'bandolim', midi, v * 0.8, 0.09, 1.003)
          }
        } else {
          this.pluck(d, t, 'bandolim', midi, vel, dur)
          this.pluck(d, t + 0.004, 'bandolim', midi, vel * 0.8, dur, 1.003)
        }
        break
      }
      case 'cavacoSolo':
        this.pluck(d, t, 'cavaco', midi, vel, dur)
        break
      case 'viola':
        this.pluck(d, t, 'viola', midi, vel, dur)
        this.pluck(d, t + 0.006, 'viola', midi, vel * 0.6, dur, 1.0025)
        break
      case 'flute':
        this.flute(d, t, f, dur, vel * 0.5)
        break
      case 'pife':
        this.flute(d, t, f * 2, dur, vel * 0.42, 0.12)
        break
      case 'epiano':
        this.epiano(d, t, f, dur, vel * 0.5)
        break
      case 'accordionLead':
        this.reed(d, t, f, dur, vel * 0.35)
        break
      case 'voice':
        this.voice(d, t, f, dur, vel * 0.4, 'a')
        break
      case 'duet':
        this.voice(d, t, f, dur, vel * 0.36, 'a', -3)
        if (midi2) this.voice(d, t + 0.012, midiToHz(midi2), dur, vel * 0.3, 'e', 3)
        break
      case 'choir':
        this.voice(d, t, f, dur, vel * 0.32, 'o', -6)
        this.voice(d, t + 0.01, f, dur, vel * 0.22, 'o', 7)
        if (midi2) this.voice(d, t + 0.016, midiToHz(midi2), dur, vel * 0.24, 'u', 0)
        break
      case 'pluck': {
        const g = this.env(t, 0.003, vel * 0.4, Math.max(0.2, dur) + 0.08, d)
        const lp = this.filter('lowpass', 5000, 4, g)
        lp.frequency.exponentialRampToValueAtTime(900, t + 0.18)
        this.osc('square', f, t, t + Math.max(0.2, dur) + 0.1, lp)
        this.osc('sawtooth', f * 1.005, t, t + Math.max(0.2, dur) + 0.1, lp)
        break
      }
      case 'whistle': {
        const end = t + Math.max(0.08, dur)
        const g = this.ctx.createGain()
        g.gain.setValueAtTime(0.0001, t)
        g.gain.linearRampToValueAtTime(vel * 0.4, t + 0.03)
        g.gain.setValueAtTime(vel * 0.4, end)
        g.gain.exponentialRampToValueAtTime(0.0001, end + 0.08)
        g.connect(d)
        const o = this.osc('sine', f * 0.89, t, end + 0.09, g)
        o.frequency.exponentialRampToValueAtTime(f, t + 0.05)
        break
      }
    }
  }

  /** The station's jingle: a rising arpeggio on its lead over a held chord. */
  jingle(t, inst, notes) {
    notes.forEach((n, i) => this.lead(inst, t + i * 0.16, n, i === notes.length - 1 ? 1.2 : 0.18, 0.95))
    const d = this.channel('jingle')
    for (const n of notes.slice(0, 3)) this.epiano(d, t + 0.48, midiToHz(n - 12), 1.6, 0.18)
    const g = this.env(t, 0.5, 0.12, 0.4, d)
    const bp = this.filter('bandpass', 600, 1.2, g)
    bp.frequency.exponentialRampToValueAtTime(7000, t + 0.6)
    this.noiseBurst(t, 1, bp)
  }
}
