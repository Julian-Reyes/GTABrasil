import { bikeAudio } from '../bike/bikeAudio.js'
import { countPlay, loadLive } from './live.js'

// The bike's radio: real Brazilian stations, live (live.js), on an FM dial
// in frequency order, plus off. Q / E (the radio display's › on touch, or the
// phone's music app) turn the dial, with a burst of static between stations
// and soft static while one connects. The stations are looked up when the
// radio first comes on; one that won't play is dropped from the dial. It
// follows the game's mute and menus through bikeAudio's level (paused, then
// reconnected so it's live again), ducks under the phone's cues, and saves
// the station and volume.

const STORE = 'groundrunner-radio'
/** Stream volume at full radio volume (it sits under the engine). */
const LIVE_GAIN = 0.4

function loadSaved() {
  try {
    const s = JSON.parse(localStorage.getItem(STORE) || '{}')
    return { station: typeof s.station === 'string' ? s.station : 'live', volume: Number.isFinite(s.volume) ? Math.min(1, Math.max(0, s.volume)) : 0.6 }
  } catch {
    return { station: 'live', volume: 0.6 }
  }
}

export class Radio {
  constructor() {
    const saved = typeof localStorage !== 'undefined' ? loadSaved() : { station: 'live', volume: 0.6 }
    this.volume = saved.volume
    // 'off', or 'live:<uuid>'; anything else (an old save) means the first station
    this.wanted = saved.station === 'off' || saved.station.startsWith('live:') ? saved.station : 'live'
    this.lastOn = this.wanted === 'off' ? 'live' : this.wanted
    this.live = null // null: not looked up; 'loading'; 'error'; or the list
    this.dial = 0
    this.ctx = null
    this.audio = null
    this.status = ''
    this.changedAt = -1e9
    this.volumeAt = -1e9
    this.audible = false
    this.duckUntil = 0
    this.lastDir = 1
    this.syncDial()
    bikeAudio.onCue = (seconds) => this.duck(seconds)
  }

  /** The dial: off, then the stations (one place for them until they're found). */
  get stations() {
    const live = Array.isArray(this.live) ? this.live.map((s) => ({ type: 'live', id: `live:${s.uuid}`, ...s })) : [{ type: 'pending', id: 'live' }]
    return [{ type: 'off', id: 'off' }, ...live]
  }

  get current() { return this.stations[this.dial] || this.stations[0] }

  syncDial() {
    const list = this.stations
    let i = list.findIndex((s) => s.id === this.wanted)
    if (i < 0 && this.wanted !== 'off') i = 1
    this.dial = Math.max(0, Math.min(list.length - 1, i))
  }

  save() {
    try { localStorage.setItem(STORE, JSON.stringify({ station: this.current.type === 'pending' ? this.wanted : this.current.id, volume: this.volume })) } catch { /* private mode */ }
  }

  setVolume(v) {
    this.volume = Math.round(Math.min(1, Math.max(0, v)) * 100) / 100
    this.volumeAt = performance.now()
    this.save()
  }

  attach(ctx) {
    this.ctx = ctx
    this.out = ctx.createGain()
    this.out.gain.value = 0
    this.out.connect(ctx.destination)
    // static: noise through a band-pass, on its own gain
    const buffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate)
    const d = buffer.getChannelData(0)
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
    const noise = ctx.createBufferSource()
    noise.buffer = buffer
    noise.loop = true
    const band = ctx.createBiquadFilter()
    band.type = 'bandpass'
    band.frequency.value = 1800
    band.Q.value = 0.6
    this.hiss = ctx.createGain()
    this.hiss.gain.value = 0
    noise.connect(band).connect(this.hiss).connect(this.out)
    noise.start()
  }

  /** Turn the dial one station along (dir ±1). */
  turn(dir) {
    this.lastDir = dir
    const n = this.stations.length
    this.dial = (this.dial + dir + n) % n
    this.wanted = this.current.id
    this.save()
    this.tune()
  }

  /** Tune straight to a station by its id (the music app's list). */
  tuneTo(id) {
    const i = this.stations.findIndex((s) => s.id === id)
    if (i < 0 || i === this.dial) return
    this.lastDir = i > this.dial ? 1 : -1
    this.dial = i
    this.wanted = id
    this.save()
    this.tune()
  }

  /** Off, or back on to the last station played. */
  toggle() {
    if (this.current.type !== 'off') { this.tuneTo('off'); return }
    const back = this.stations.some((s) => s.id === this.lastOn) ? this.lastOn : this.stations[1].id
    this.tuneTo(back)
  }

  /** Stop what's playing and start the station on the dial. */
  tune() {
    const st = this.current
    if (st.type !== 'off') this.lastOn = st.id
    if (this.audio) {
      this.audio.pause()
      this.audio.removeAttribute('src')
      this.audio.load()
    }
    this.changedAt = performance.now()
    this.status = ''
    if (!this.ctx) return
    if (st.type !== 'off') this.crackle(this.ctx.currentTime, 0.35)
    else this.searching(false)
    if (st.type === 'pending') this.lookUp()
    else if (st.type === 'live') this.play(st)
  }

  crackle(t, length) {
    const g = this.hiss.gain
    g.cancelScheduledValues(t)
    g.setValueAtTime(0.0001, t)
    g.linearRampToValueAtTime(0.16, t + 0.03)
    g.setValueAtTime(0.16, t + length * 0.6)
    g.linearRampToValueAtTime(0.0001, t + length)
    const whistle = this.ctx.createOscillator()
    whistle.frequency.setValueAtTime(3200, t)
    whistle.frequency.exponentialRampToValueAtTime(500, t + length)
    const wg = this.ctx.createGain()
    wg.gain.setValueAtTime(0.025, t)
    wg.gain.linearRampToValueAtTime(0, t + length)
    whistle.connect(wg).connect(this.out)
    whistle.start(t)
    whistle.stop(t + length + 0.02)
  }

  /** Hold soft static while a station connects. */
  searching(on) {
    if (!this.hiss) return
    this.hiss.gain.setTargetAtTime(on ? 0.035 : 0.0001, this.ctx.currentTime, 0.08)
  }

  /** Find the stations (the music app's button too); tunes in if the dial is waiting for them. */
  lookUp() {
    if (this.live === 'loading' || Array.isArray(this.live)) return
    this.live = 'loading'
    this.status = ''
    if (this.current.type === 'pending') { this.status = 'Sintonizando…'; this.searching(true) }
    loadLive().then((list) => {
      const waiting = this.current.type === 'pending'
      this.live = list
      this.syncDial()
      if (this.current.type === 'off' && waiting) this.dial = this.lastDir < 0 ? this.stations.length - 1 : 1
      if (waiting) { this.wanted = this.current.id; this.tune() }
    }).catch(() => {
      this.live = 'error'
      if (this.current.type === 'pending') { this.status = 'Sem sinal'; this.searching(false) }
    })
  }

  play(st) {
    if (!this.audio) {
      this.audio = new Audio()
      this.audio.preload = 'none'
      this.audio.addEventListener('playing', () => { this.status = 'Ao vivo'; this.searching(false) })
      this.audio.addEventListener('waiting', () => { if (this.current.type === 'live') { this.status = 'Sintonizando…'; this.searching(true) } })
      this.audio.addEventListener('error', () => { if (this.current.type === 'live' && this.audio.getAttribute('src')) this.dead(this.current) })
    }
    this.status = 'Sintonizando…'
    this.searching(true)
    this.audio.src = st.url
    this.audio.volume = 0
    this.audio.play().catch(() => {})
    countPlay(st.uuid)
  }

  /** A station that won't play: say so, then take it off the dial and carry on the way the dial was turning. */
  dead(st) {
    this.status = 'Sem sinal'
    this.searching(false)
    setTimeout(() => {
      if (this.current.id !== st.id || !Array.isArray(this.live)) return
      this.live = this.live.filter((s) => s.uuid !== st.uuid)
      if (this.lastDir < 0) this.dial--
      this.dial = (this.dial + this.stations.length) % this.stations.length
      if (this.current.type === 'off' && this.stations.length > 1) this.dial = this.lastDir < 0 ? this.stations.length - 1 : 1
      this.wanted = this.current.id
      this.save()
      this.tune()
    }, 1600)
  }

  /** Dip under the phone's buzz and the delivery chimes. */
  duck(seconds = 1.4) {
    this.duckUntil = performance.now() + seconds * 1000
  }

  /** Once a frame: follow the game's sound level. */
  update() {
    if (!this.ctx && bikeAudio.graph) {
      this.attach(bikeAudio.graph.context)
      this.tune()
      this.lookUp()
    }
    if (!this.ctx) return
    const level = bikeAudio.level
    const st = this.current
    const audible = level > 0 && this.volume > 0 && st.type !== 'off'
    this.audible = audible
    const ducked = performance.now() < this.duckUntil ? 0.45 : 1
    this.out.gain.setTargetAtTime(audible ? this.volume * level : 0, this.ctx.currentTime, 0.12)
    if (st.type === 'live' && this.audio) {
      this.audio.volume = Math.min(1, Math.max(0, audible ? this.volume * level * LIVE_GAIN * ducked : 0))
      if (!audible && !this.audio.paused) this.audio.pause()
      else if (audible && this.audio.paused && this.audio.getAttribute('src') && this.status !== 'Sem sinal') {
        // reconnect so it's live again, not where it was paused
        this.audio.src = st.url
        this.audio.play().catch(() => {})
      }
    }
  }

  /** What the display and the music app show. */
  info() {
    const st = this.current
    if (st.type === 'off') return { type: 'off', name: 'Rádio desligado' }
    if (st.type === 'pending') return { type: 'pending', name: 'Rádios do Brasil', genre: 'Ao vivo', status: this.status || 'Sintonizando…' }
    return { type: 'live', freq: st.freq, name: st.name, genre: st.label, colour: st.colour, status: this.status }
  }
}

export const radio = new Radio()
if (typeof window !== 'undefined' && import.meta.env?.DEV) window.__radio = radio
