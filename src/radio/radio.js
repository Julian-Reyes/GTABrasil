import { bikeAudio } from '../bike/bikeAudio.js'
import { GENRES, STATION_ORDER } from './genres.js'
import { Kit } from './instruments.js'
import { countPlay, loadLive } from './live.js'
import { StationPlayer } from './player.js'

// The bike's radio. A dial of stations: off, the generated ones (a band per
// Brazilian style, player.js) and "Ao vivo", real stations streamed live
// (live.js). Q / E (or the touch Radio button) turn the dial, with a burst of
// static between stations. It plays on the bike's audio context but beside
// the engine's limiter, so the engine doesn't pump the music, follows the
// game's mute and menus through bikeAudio's level, and ducks under the
// phone's cues. The station and volume are saved.

const STORE = 'groundrunner-radio'
/** Output of the generated stations, and of live streams, at full radio volume (both sit under the engine). */
const GEN_GAIN = 0.55
const LIVE_GAIN = 0.4

function loadSaved() {
  try {
    const s = JSON.parse(localStorage.getItem(STORE) || '{}')
    return { station: typeof s.station === 'string' ? s.station : 'samba', volume: Number.isFinite(s.volume) ? Math.min(1, Math.max(0, s.volume)) : 0.6 }
  } catch {
    return { station: 'samba', volume: 0.6 }
  }
}

export class Radio {
  constructor() {
    const saved = typeof localStorage !== 'undefined' ? loadSaved() : { station: 'samba', volume: 0.6 }
    this.volume = saved.volume
    this.wanted = saved.station // 'off', a genre id, or 'live:<uuid>'
    this.live = null // null: not looked up; 'loading'; 'error'; or the list
    this.dial = 0
    this.ctx = null
    this.kit = null
    this.player = null
    this.audio = null
    this.status = ''
    this.changedAt = -1e9
    this.song = null
    this.audible = false
    this.idle = true
    this.duckUntil = 0
    this.lastDir = 1
    this.lastOn = saved.station !== 'off' ? saved.station : 'samba'
    this.volumeAt = -1e9
    this.syncDial()
    bikeAudio.onCue = (seconds) => this.duck(seconds)
  }

  /** The dial: off, the generated stations, then the live ones (one "Ao vivo" place until they're found). */
  get stations() {
    const live = Array.isArray(this.live) ? this.live.map((s) => ({ type: 'live', id: `live:${s.uuid}`, ...s })) : [{ type: 'live-pending', id: 'live' }]
    return [{ type: 'off', id: 'off' }, ...STATION_ORDER.map((id) => ({ type: 'gen', id, genre: GENRES[id] })), ...live]
  }

  get current() { return this.stations[this.dial] || this.stations[0] }

  syncDial() {
    const list = this.stations
    let i = list.findIndex((s) => s.id === this.wanted)
    if (i < 0 && this.wanted.startsWith('live')) i = list.findIndex((s) => s.type === 'live' || s.type === 'live-pending')
    this.dial = Math.max(0, i)
  }

  save() {
    try { localStorage.setItem(STORE, JSON.stringify({ station: this.current.id, volume: this.volume })) } catch { /* private mode */ }
  }

  setVolume(v) {
    this.volume = Math.round(Math.min(1, Math.max(0, v)) * 100) / 100
    this.volumeAt = performance.now()
    this.save()
  }

  /** Tune straight to a station on the dial by its id (the music app's list). */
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
    if (this.current.type === 'off') this.tuneTo(this.stations.some((s) => s.id === this.lastOn) ? this.lastOn : 'samba')
    else this.tuneTo('off')
  }

  attach(ctx) {
    this.ctx = ctx
    const bus = ctx.createGain()
    const glue = ctx.createDynamicsCompressor()
    glue.threshold.value = -16
    glue.ratio.value = 3
    glue.knee.value = 10
    glue.attack.value = 0.01
    glue.release.value = 0.2
    const low = ctx.createBiquadFilter()
    low.type = 'highpass'
    low.frequency.value = 40
    this.out = ctx.createGain()
    this.out.gain.value = 0
    bus.connect(glue).connect(low).connect(this.out).connect(ctx.destination)
    this.kit = new Kit(ctx, bus)
    // static between stations: noise and a whistle sweeping down, on its own gain
    const noise = ctx.createBufferSource()
    noise.buffer = this.kit.noise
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

  /** Stop what's playing and start the station on the dial. */
  tune() {
    if (this.current.type !== 'off') this.lastOn = this.current.id
    this.player = null
    this.song = null
    this.kit?.clear()
    if (this.audio) {
      this.audio.pause()
      this.audio.removeAttribute('src')
      this.audio.load()
    }
    this.changedAt = performance.now()
    const st = this.current
    this.status = ''
    if (!this.ctx) return
    const now = this.ctx.currentTime
    if (st.type !== 'off') this.crackle(now, 0.35)
    if (st.type === 'gen') {
      this.player = new StationPlayer(this.kit, st.id)
      this.player.onSong = (song) => { this.song = song; if (this.player?.id === st.id && this.audible) this.changedAt = performance.now() }
      this.player.tuneIn(now + 0.32, Date.now() / 1000)
      this.song = this.player.song
      this.idle = false
    } else if (st.type === 'live-pending') {
      this.lookUpLive()
    } else if (st.type === 'live') {
      this.playLive(st)
    }
  }

  crackle(t, length) {
    if (!this.hiss) return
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

  /** Hold soft static while a live station connects. */
  searching(on) {
    if (!this.hiss || !this.ctx) return
    this.hiss.gain.setTargetAtTime(on ? 0.035 : 0.0001, this.ctx.currentTime, 0.08)
  }

  lookUpLive() {
    if (this.live === 'loading') return
    this.live = 'loading'
    this.status = 'Sintonizando…'
    this.searching(true)
    loadLive().then((list) => {
      const onPending = this.current.type === 'live-pending'
      this.live = list
      if (onPending) {
        this.syncDial()
        const lives = this.stations.map((s, i) => (s.type === 'live' ? i : -1)).filter((i) => i >= 0)
        // turned back onto them from "off": land on the last one, the way the dial was going
        if (this.current.type !== 'live' || (this.lastDir < 0 && !this.wanted.startsWith('live:'))) this.dial = this.lastDir < 0 ? lives[lives.length - 1] : lives[0]
        this.wanted = this.current.id
        this.tune()
      }
    }).catch(() => {
      this.live = 'error'
      if (this.current.type === 'live-pending') { this.status = 'Sem sinal'; this.searching(false) }
      // try again next time the dial comes round
      setTimeout(() => { if (this.live === 'error') this.live = null }, 15000)
    })
  }

  playLive(st) {
    if (!this.audio) {
      this.audio = new Audio()
      this.audio.preload = 'none'
      this.audio.addEventListener('playing', () => { this.status = 'Ao vivo'; this.searching(false) })
      this.audio.addEventListener('waiting', () => { if (this.current.type === 'live') { this.status = 'Sintonizando…'; this.searching(true) } })
      this.audio.addEventListener('error', () => { if (this.current.type === 'live' && this.audio.getAttribute('src')) this.deadStation(this.current) })
    }
    this.status = 'Sintonizando…'
    this.searching(true)
    this.audio.src = st.url
    this.audio.volume = 0
    this.audio.play().catch(() => {})
    countPlay(st.uuid)
  }

  /** A live station that won't play: say so, then take it off the dial and carry on the way the dial was turning. */
  deadStation(st) {
    this.status = 'Sem sinal'
    this.searching(false)
    setTimeout(() => {
      if (this.current.id !== st.id || !Array.isArray(this.live)) return
      this.live = this.live.filter((s) => s.uuid !== st.uuid)
      if (this.lastDir < 0) this.dial--
      this.dial = (this.dial + this.stations.length) % this.stations.length
      this.wanted = this.current.id
      this.save()
      this.tune()
    }, 1600)
  }

  /** Dip under the phone's buzz and the delivery chimes. */
  duck(seconds = 1.4) {
    this.duckUntil = performance.now() + seconds * 1000
  }

  /** Once a frame: follow the game's sound level and keep the band scheduled. */
  update() {
    if (!this.ctx && bikeAudio.graph) {
      this.attach(bikeAudio.graph.context)
      this.tune()
    }
    if (!this.ctx) return
    const level = bikeAudio.level
    const audible = level > 0 && this.volume > 0 && this.current.type !== 'off'
    const wasAudible = this.audible
    this.audible = audible
    const ducked = performance.now() < this.duckUntil ? 0.45 : 1
    const st = this.current
    const now = this.ctx.currentTime
    const trim = st.type === 'gen' ? st.genre.gain || 1 : 1
    this.out.gain.setTargetAtTime(audible ? this.volume * level * GEN_GAIN * trim * ducked : 0, now, audible && !wasAudible ? 0.4 : 0.12)
    if (st.type === 'gen' && this.player) {
      if (!audible) {
        this.idle = true
      } else if (this.ctx.state === 'running') {
        // back from a menu or a hidden tab: pick the station up where it is on air now
        if (this.idle) { this.player.tuneIn(now + 0.1, Date.now() / 1000); this.song = this.player.song; this.idle = false }
        this.player.pump(now)
      }
    }
    if (st.type === 'live' && this.audio) {
      const target = audible ? this.volume * level * LIVE_GAIN * ducked : 0
      this.audio.volume = Math.min(1, Math.max(0, target))
      if (!audible && !this.audio.paused) this.audio.pause()
      else if (audible && this.audio.paused && this.audio.getAttribute('src') && this.status !== 'Sem sinal') {
        // reconnect so it's live again, not where it was paused
        this.audio.src = st.url
        this.audio.play().catch(() => {})
      }
    }
  }

  /** What the display shows. */
  info() {
    const st = this.current
    if (st.type === 'off') return { type: 'off', name: 'Rádio desligado' }
    if (st.type === 'gen') {
      const g = st.genre
      const between = this.player?.phase === 'gap'
      return {
        type: 'gen', freq: g.freq, name: g.station, genre: g.name, colour: g.colour,
        title: between ? `Você está na ${g.station}` : this.song?.title, artist: between ? `${g.freq} FM · ${g.name}` : this.song?.artist,
      }
    }
    if (st.type === 'live-pending') return { type: 'live', pending: true, name: 'Rádios do Brasil', genre: 'Brazil', status: this.status || 'Sintonizando…' }
    return { type: 'live', name: st.name, genre: st.label, status: this.status }
  }
}

export const radio = new Radio()
if (typeof window !== 'undefined' && import.meta.env?.DEV) window.__radio = radio
