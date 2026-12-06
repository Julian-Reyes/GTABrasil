import { bikeAudio, noiseVoice, exhaustWave } from '../bike/bikeAudio.js'
import { NIGHT } from '../world/env.js'
import { seaAt, greenAt, surfLevel, doppler, passLevel, pickVoices } from './soundscape.js'

// The world's sounds, synthesised like the bike's (no recordings): the surf
// and the waves breaking on the beach, louder and brighter the nearer the
// water and from its side; the cars and motoboys going by, each of the nearest
// given a voice (engine and tyres, a single cylinder's buzz for the bikes)
// that rises and falls in pitch as it passes; a low hum of the city's traffic;
// by day gulls over the beach, bem-te-vis, sabiás, small birds' chirps and now
// and then a flock of parakeets among the trees; at night crickets in the green
// and a dog barking somewhere off. It plays into bikeAudio's master, so it's
// muted and silenced on the menus with the bike. Bike.jsx calls update() every
// frame with the listener (the rider or the courier, facing the camera's way)
// and the traffic; City.jsx gives it the soundscape (soundscape.js).

const CAR_VOICES = 5
const BIKE_VOICES = 4
const HEAR = 90 // metres: vehicles further off than this get no voice
const SMOOTH = 0.06

const rand = (a, b) => a + Math.random() * (b - a)
const pick = (list) => list[Math.floor(Math.random() * list.length)]

class Ambience {
  constructor() {
    this.graph = null
    this.map = null
    this.sea = { d: Infinity, dx: 0, dz: 1 }
    this.nextWave = 0
    this.held = new Set()
    this.heard = []
    this.debug = { sea: 0, green: 0, voices: 0 }
  }

  setMap(map) {
    this.map = map
  }

  build() {
    const g0 = bikeAudio.graph
    const ctx = g0.context
    const out = ctx.createGain()
    out.gain.value = 1
    out.connect(g0.master)
    const analyser = ctx.createAnalyser()
    analyser.fftSize = 1024
    out.connect(analyser)
    // and everything, the bike included, for comparing in the console
    const mix = ctx.createAnalyser()
    mix.fftSize = 1024
    g0.master.connect(mix)
    const panner = (pan = 0) => {
      const p = ctx.createStereoPanner()
      p.pan.value = pan
      p.connect(out)
      return p
    }
    // the surf: a low roar and a hiss of foam, swelling slowly, from the sea's side
    const seaPan = panner()
    const roar = noiseVoice(ctx, g0.noise, 'lowpass', 400, 0.4, seaPan)
    const foam = noiseVoice(ctx, g0.noise, 'bandpass', 2200, 0.5, seaPan)
    const swell = ctx.createOscillator()
    swell.frequency.value = 0.11
    const swellDepth = ctx.createGain()
    swellDepth.gain.value = 0
    swell.connect(swellDepth).connect(roar.gain.gain)
    swell.start()
    // the city: a low hum of traffic all round
    const hum = noiseVoice(ctx, g0.noise, 'lowpass', 170, 0.5, out)
    // the vehicles' voices
    const voices = []
    for (let k = 0; k < CAR_VOICES + BIKE_VOICES; k++) {
      const bike = k >= CAR_VOICES
      const pan = panner()
      const level = ctx.createGain()
      level.gain.value = 0
      level.connect(pan)
      const engine = ctx.createOscillator()
      if (bike) engine.setPeriodicWave(exhaustWave(ctx, 1))
      else engine.type = 'sawtooth'
      const engineFilter = ctx.createBiquadFilter()
      engineFilter.type = 'lowpass'
      engineFilter.frequency.value = bike ? 1300 : 260
      engineFilter.Q.value = bike ? 1.1 : 0.7
      const engineLevel = ctx.createGain()
      engineLevel.gain.value = bike ? 0.55 : 0.6
      engine.connect(engineFilter).connect(engineLevel).connect(level)
      engine.start()
      const tyres = noiseVoice(ctx, g0.noise, 'bandpass', 600, 0.6, level)
      voices.push({ bike, pan, level, engine, engineFilter, tyres, id: null })
    }
    // crickets: a few voices, each a high tone gated in pulses, the pulses gated in chirps
    const crickets = []
    const cricketLevel = ctx.createGain()
    cricketLevel.gain.value = 0
    cricketLevel.connect(out)
    for (const [f, pulse, chirp, pan] of [[4300, 30, 2.3, -0.6], [4700, 26, 1.7, 0.5], [3900, 33, 2.9, 0.1]]) {
      const tone = ctx.createOscillator()
      tone.frequency.value = f
      const gate = (rate, duty) => {
        const g = ctx.createGain()
        g.gain.value = duty
        const lfo = ctx.createOscillator()
        lfo.type = 'square'
        lfo.frequency.value = rate
        const depth = ctx.createGain()
        depth.gain.value = duty
        lfo.connect(depth).connect(g.gain)
        lfo.start(ctx.currentTime + Math.random())
        return g
      }
      const p = ctx.createStereoPanner()
      p.pan.value = pan
      tone.connect(gate(pulse, 0.5)).connect(gate(chirp, 0.5)).connect(p).connect(cricketLevel)
      tone.start()
      crickets.push(tone)
    }
    this.graph = { ctx, out, analyser, mix, panner, seaPan, roar, foam, swellDepth, hum, voices, cricketLevel, noise: g0.noise }
  }

  /**
   * One frame. `L`: the listener { x, z, fx, fz } (fx, fz: the way the camera faces, on the ground); `traffic`:
   * the Traffic, or null.
   */
  update(dt, L, traffic) {
    if (!this.graph) {
      if (!bikeAudio.graph) return
      this.build()
    }
    const G = this.graph
    if (G.ctx.state !== 'running') return
    const now = G.ctx.currentTime
    const set = (param, value, tc = SMOOTH) => param.setTargetAtTime(value, now, tc)
    // the camera's right, for panning
    const fl = Math.hypot(L.fx, L.fz) || 1
    const rx = -L.fz / fl, rz = L.fx / fl
    const panTo = (dx, dz) => {
      const d = Math.hypot(dx, dz) || 1
      return Math.max(-1, Math.min(1, (dx * rx + dz * rz) / d))
    }
    const night = NIGHT.value > 0.5

    // the surf
    const sea = this.map ? seaAt(this.map, L.x, L.z, this.sea) : this.sea
    const surf = surfLevel(sea.d)
    this.debug.sea = surf
    set(G.roar.gain.gain, 0.1 * surf, 0.3)
    set(G.swellDepth.gain, 0.035 * surf, 0.3)
    set(G.roar.filter.frequency, 220 + 520 * surf, 0.3)
    set(G.foam.gain.gain, 0.025 * surf * surf, 0.3)
    set(G.seaPan.pan, panTo(sea.dx, sea.dz) * 0.6 * Math.min(1, 0.3 + sea.d / 40), 0.3)
    if (now >= this.nextWave) {
      this.nextWave = now + rand(6, 11)
      if (surf > 0.02) this.wave(surf, panTo(sea.dx, sea.dz) * 0.5)
    }

    // the traffic going by
    const heard = this.heard
    heard.length = 0
    let busy = 0
    const byId = this.byId || (this.byId = new Map())
    byId.clear()
    if (traffic) {
      for (const v of traffic.vehicles) {
        const dx = v.x - L.x, dz = v.z - L.z
        const d2 = dx * dx + dz * dz
        if (d2 < 250 * 250) busy++
        if (d2 > HEAR * HEAR || v.gone) continue
        const d = Math.sqrt(d2)
        heard.push({ id: v.id, level: passLevel(d, v.speed), v, d, dx, dz })
        byId.set(v.id, heard[heard.length - 1])
      }
    }
    set(G.hum.gain.gain, 0.012 + 0.03 * Math.min(1, busy / 25), 0.5)
    for (const bike of [false, true]) {
      const pool = G.voices.filter((p) => p.bike === bike)
      const mine = heard.filter((h) => (h.v.kind === 'bike') === bike)
      const want = pickVoices(mine, this.held, pool.length)
      // free the voices whose vehicle has gone quiet, then give the new ones a free voice
      for (const p of pool) if (p.id !== null && !want.has(p.id)) { this.held.delete(p.id); p.id = null }
      for (const id of want) {
        if (this.held.has(id)) continue
        const p = pool.find((q) => q.id === null)
        if (!p) break
        p.id = id
        this.held.add(id)
      }
      for (const p of pool) {
        const h = p.id !== null && byId.get(p.id)
        if (!h) { set(p.level.gain, 0, 0.15); continue }
        const v = h.v, speed = Math.max(0, v.speed)
        // coming toward the listener: higher; going away: lower
        const approach = h.d > 0.5 ? -(Math.sin(v.heading) * h.dx + Math.cos(v.heading) * h.dz) * speed / h.d : 0
        const k = doppler(approach)
        if (bike) {
          const rpm = 2600 + speed * 300 + (v.reckless ? 600 : 0)
          set(p.engine.frequency, (rpm / 120) * k)
          set(p.engineFilter.frequency, (900 + speed * 70) * k)
          set(p.tyres.gain.gain, 0.15 * Math.min(1, speed / 15) ** 2)
          set(p.level.gain, 0.17 * h.level)
        } else {
          set(p.engine.frequency, (26 + speed * 2.4) * k)
          set(p.engineFilter.frequency, (200 + speed * 12) * k)
          set(p.tyres.filter.frequency, (450 + speed * 30) * k)
          set(p.tyres.gain.gain, 0.5 * Math.min(1, speed / 14) ** 2)
          set(p.level.gain, 0.15 * h.level)
        }
        set(p.pan.pan, panTo(h.dx, h.dz) * Math.min(1, h.d / 4))
      }
    }
    this.debug.voices = this.held.size

    // the birds by day, crickets and dogs at night
    const green = this.map ? greenAt(this.map, L.x, L.z) : 0.2
    this.debug.green = green
    set(G.cricketLevel.gain, night ? 0.004 + 0.014 * Math.min(1, green * 1.4) : 0, 1.5)
    const chance = (perSecond) => Math.random() < perSecond * dt
    if (!night) {
      if (surf > 0.12 && chance(0.18 * surf)) this.gull(surf)
      if (chance(0.06 + 0.5 * green)) {
        const r = Math.random()
        if (r < 0.3) this.bemTeVi(green)
        else if (r < 0.6) this.sabia(green)
        else this.chirps(green)
      }
      if (chance(0.025 * green)) this.parakeets(green)
    } else if (chance(1 / 35)) this.dog()
    if (!night && chance(1 / 150)) this.dog()
  }

  // ---- one-off sounds -----------------------------------------------------------

  /** A short note: `path` [[seconds, Hz], ...], through an envelope, panned. */
  note(path, level, pan, { type = 'sine', at = 0, attack = 0.015, release = 0.05, filter = null, vibrato = 0, vibratoRate = 0 } = {}) {
    const G = this.graph
    const t0 = G.ctx.currentTime + at
    const end = t0 + path[path.length - 1][0]
    const osc = G.ctx.createOscillator()
    osc.type = type
    osc.frequency.setValueAtTime(path[0][1], t0)
    for (const [t, f] of path.slice(1)) osc.frequency.linearRampToValueAtTime(f, t0 + t)
    if (vibrato) {
      const lfo = G.ctx.createOscillator()
      lfo.frequency.value = vibratoRate
      const depth = G.ctx.createGain()
      depth.gain.value = vibrato
      lfo.connect(depth).connect(osc.frequency)
      lfo.start(t0)
      lfo.stop(end + release)
    }
    const env = G.ctx.createGain()
    env.gain.setValueAtTime(0, t0)
    env.gain.linearRampToValueAtTime(level, t0 + attack)
    env.gain.setValueAtTime(level, Math.max(t0 + attack, end - release))
    env.gain.linearRampToValueAtTime(0, end)
    let node = osc
    if (filter) {
      const f = G.ctx.createBiquadFilter()
      f.type = filter[0]
      f.frequency.value = filter[1]
      f.Q.value = filter[2]
      node = node.connect(f)
    }
    node.connect(env).connect(G.panner(pan))
    osc.start(t0)
    osc.stop(end + 0.02)
  }

  /** Filtered noise with an envelope: [[seconds, level, Hz], ...]. */
  noise(path, pan, type = 'lowpass', q = 0.7, at = 0) {
    const G = this.graph
    const t0 = G.ctx.currentTime + at
    const src = G.ctx.createBufferSource()
    src.buffer = G.noise
    src.loop = true
    const f = G.ctx.createBiquadFilter()
    f.type = type
    f.Q.value = q
    const env = G.ctx.createGain()
    env.gain.setValueAtTime(0.0001, t0)
    f.frequency.setValueAtTime(path[0][2], t0)
    for (const [t, level, hz] of path) {
      env.gain.linearRampToValueAtTime(Math.max(0.0001, level), t0 + t)
      f.frequency.linearRampToValueAtTime(hz, t0 + t)
    }
    src.connect(f).connect(env).connect(G.panner(pan))
    const end = path[path.length - 1][0]
    src.start(t0, Math.random() * 1.5)
    src.stop(t0 + end + 0.05)
  }

  /** A wave breaking: building, the crash, and the long wash of foam up the sand. */
  wave(surf, pan) {
    const top = 400 + 1300 * surf, peak = 0.16 * surf * rand(0.7, 1.2)
    this.noise([[0, 0, 200], [1.3, peak * 0.5, top * 0.6], [1.6, peak, top], [2.4, peak * 0.6, top * 0.7], [5.5, 0, 300]], pan)
    if (surf > 0.3) this.noise([[1.5, 0, 2500], [1.9, 0.05 * surf, 3200], [4.8, 0, 1800]], pan * 0.6, 'bandpass', 0.6)
  }

  /** A gull: a few harsh, falling cries, somewhere out over the beach. */
  gull(surf) {
    const pan = rand(-0.9, 0.9), level = 0.05 * rand(0.4, 1) * Math.min(1, surf * 1.5)
    const cries = Math.floor(rand(1, 5))
    for (let k = 0; k < cries; k++) {
      const f = rand(1150, 1450)
      this.note([[0, f], [0.07, f * 1.75], [0.32, f * 1.05]], level, pan,
        { type: 'sawtooth', at: k * rand(0.32, 0.45), filter: ['bandpass', 2300, 2.2], vibrato: 40, vibratoRate: 28, release: 0.12 })
    }
  }

  /** "Bem-te-vi": three notes, the last a long slide. */
  bemTeVi(green) {
    const pan = rand(-0.9, 0.9), level = 0.035 * rand(0.5, 1) * (0.4 + green), f = rand(2300, 2700)
    this.note([[0, f], [0.09, f * 1.12]], level, pan, { type: 'triangle' })
    this.note([[0, f * 1.3], [0.08, f * 1.32]], level, pan, { type: 'triangle', at: 0.17 })
    this.note([[0, f * 1.05], [0.12, f * 1.38], [0.38, f * 1.18]], level, pan, { type: 'triangle', at: 0.33, release: 0.1 })
  }

  /** A sabiá's phrase: flute-like whistles up and down. */
  sabia(green) {
    const pan = rand(-0.9, 0.9), level = 0.025 * rand(0.5, 1) * (0.4 + green)
    let at = 0
    for (let k = Math.floor(rand(3, 7)); k > 0; k--) {
      const f = rand(1900, 3500), len = rand(0.1, 0.28)
      this.note([[0, f], [len * 0.4, f * rand(0.92, 1.12)], [len, f * rand(0.85, 1.1)]], level, pan, { at, vibrato: 18, vibratoRate: 9, release: 0.06 })
      at += len + rand(0.04, 0.12)
    }
  }

  /** A small bird's chirps: quick high falling notes. */
  chirps(green) {
    const pan = rand(-0.9, 0.9), level = 0.02 * rand(0.5, 1) * (0.4 + green), f = rand(4800, 6800)
    for (let k = Math.floor(rand(3, 9)), at = 0; k > 0; k--, at += rand(0.07, 0.11)) {
      this.note([[0, f], [0.045, f * 0.72]], level, pan, { at, attack: 0.005, release: 0.02 })
    }
  }

  /** A flock of parakeets (maritacas) flying over, screeching, from one side to the other. */
  parakeets(green) {
    const from = rand(-1, 1), to = -from * rand(0.4, 1), level = 0.03 * (0.5 + green)
    const n = Math.floor(rand(8, 16))
    for (let k = 0; k < n; k++) {
      const t = k / n, f = rand(2400, 3600)
      this.note([[0, f], [0.03, f * 1.25], [0.09, f * 0.9]], level * Math.sin(Math.PI * (0.15 + 0.7 * t)), from + (to - from) * t,
        { type: 'sawtooth', at: t * 2.2 + rand(0, 0.08), filter: ['bandpass', 3000, 3], vibrato: 160, vibratoRate: 70, attack: 0.008, release: 0.03 })
    }
  }

  /** A dog barking somewhere off: two or three woofs, dulled by distance. */
  dog() {
    const pan = rand(-1, 1), level = rand(0.02, 0.05), f = rand(180, 320)
    for (let k = Math.floor(rand(2, 4)), at = 0; k > 0; k--, at += rand(0.28, 0.45)) {
      this.note([[0, f * 1.5], [0.04, f * 1.2], [0.13, f * 0.8]], level, pan, { type: 'square', at, filter: ['lowpass', 900, 1.5], attack: 0.006, release: 0.05 })
      this.noise([[0, level * 0.8, 700], [0.1, 0, 500]], pan, 'bandpass', 1.4, at)
    }
  }

  /** RMS level of what it's playing (or with `all`, of all the game's sound), in dB, for checking it in the console. */
  meter(all = false) {
    if (!this.graph) return -Infinity
    const a = all ? this.graph.mix : this.graph.analyser, buf = new Float32Array(a.fftSize)
    a.getFloatTimeDomainData(buf)
    let s = 0
    for (const x of buf) s += x * x
    return 10 * Math.log10(s / buf.length + 1e-12)
  }
}

export const ambience = new Ambience()
if (import.meta.env?.DEV && typeof window !== 'undefined') window.__ambience = ambience
