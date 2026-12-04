import { GENRES } from './genres.js'
import { SCALES, chordScale, stepIn } from './music.js'
import { IDENT, makeSong, onAir, partPlays, strokeAt } from './songs.js'

// Plays one generated station on a Kit: finds where the station is on air,
// then schedules its songs a sixteenth at a time a little ahead of the audio
// clock (the usual Web Audio look-ahead), the jingle between songs, and on
// into the next slot's song.

const AHEAD = 0.3

/** The MIDI note with pitch class pc at or above lo. */
const placed = (pc, lo) => lo + ((pc - lo) % 12 + 12) % 12

export class StationPlayer {
  constructor(kit, genreId) {
    this.kit = kit
    this.genre = GENRES[genreId]
    this.id = genreId
    this.song = null
    this.onSong = null
  }

  load(slot) {
    this.slot = slot
    this.song = makeSong(this.id, slot)
    this.onSong?.(this.song)
  }

  /** Start from wherever the station is now (wall-clock seconds), playing from audio time `t0`. */
  tuneIn(t0, wallSeconds) {
    const { slot, at } = onAir(this.id, wallSeconds)
    this.load(slot)
    const song = this.song
    if (at < song.length) {
      this.step = Math.ceil(at / song.step)
      this.next = t0 + (this.step * song.step - at)
      this.phase = 'song'
    } else {
      this.phase = 'gap'
      this.nextSongAt = t0 + (song.length + IDENT - at)
    }
  }

  pump(now) {
    for (let guard = 0; guard < 400; guard++) {
      if (this.phase === 'song') {
        const song = this.song
        if (this.step >= song.steps) {
          this.jingle(this.next + 0.7)
          this.nextSongAt = this.next + IDENT
          this.phase = 'gap'
          continue
        }
        if (this.next > now + AHEAD) return
        if (this.next > now - 0.05) this.playStep(this.next)
        this.step++
        this.next += song.step
      } else {
        if (this.nextSongAt > now + AHEAD) return
        this.load(this.slot + 1)
        this.step = 0
        this.next = this.nextSongAt
        this.phase = 'song'
      }
    }
  }

  jingle(t) {
    const { song, genre } = this
    const lo = genre.leadRange[0] + 2
    const root = placed(song.key, lo)
    const third = root + (song.scale === 'minor' ? 3 : 4)
    const lead = genre.lead.A === 'duet' || genre.lead.A === 'choir' ? 'voice' : genre.lead.A
    this.kit.jingle(t, lead, [root, third, root + 7, root + 12])
  }

  /** Steps until this part's next stroke (so a chord rings until the next one). */
  until(p, barIndex, s) {
    const { song, genre } = this
    for (let k = 1; k <= 32; k++) {
      const step = barIndex * song.spb + s + k
      const b = Math.floor(step / song.spb)
      if (b >= song.bars.length) return k
      if (strokeAt(genre, song, b, step % song.spb, p) !== '.') return k
    }
    return 32
  }

  bassNote(part, p, bar, barIndex, s, stroke) {
    const { song } = this
    const [lo, hi] = part.range
    const chord = bar.chords[bar.chords.length > 1 && s >= song.spb / 2 ? 1 : 0]
    const nextBar = song.bars[barIndex + 1]
    const nextChord = nextBar ? nextBar.chords[0] : chord
    const root = placed((song.key + chord.root) % 12, lo)
    const nextRoot = placed((song.key + nextChord.root) % 12, lo)
    // a walk down (or up) the scale into the next chord over the bar's last four sixteenths
    if (bar.runs.includes(p) && s >= song.spb - 4) {
      const k = s - (song.spb - 4)
      const dir = nextRoot >= root ? 1 : -1
      const pcs = chordScale(song.key, SCALES[song.scale], nextChord)
      return { midi: stepIn(nextRoot, -(4 - k) * dir, pcs), walk: true }
    }
    let midi = root
    switch (stroke.toUpperCase()) {
      case 'F': midi = root + 7 > hi ? root - 5 : root + 7; break
      case 'O': midi = root + 12 > hi ? root : root + 12; break
      case '3': midi = root + (chord.minor ? 3 : 4); break
      case 'A': midi = nextRoot - 1 < lo ? nextRoot + 1 : nextRoot - 1; break
    }
    return { midi, walk: false }
  }

  playStep(t) {
    const { song, genre, kit } = this
    const spb = song.spb
    const barIndex = Math.floor(this.step / spb)
    const s = this.step % spb
    const bar = song.bars[barIndex]
    const tt = t + genre.swing[s % 4] * song.step
    genre.parts.forEach((part, p) => {
      const walking = part.kind === 'bass' && bar.runs.includes(p) && s >= spb - 4 && !bar.breque && !bar.end && partPlays(genre, bar, p)
      const stroke = walking ? 'x' : strokeAt(genre, song, barIndex, s, p)
      if (stroke === '.') return
      const vel = 0.85 + Math.random() * 0.15
      const time = tt + (Math.random() - 0.5) * 0.006
      if (!part.kind) kit.hit(part.inst, time, stroke, vel)
      else if (part.kind === 'comp') {
        const notes = song.voicings[p][barIndex][bar.chords.length > 1 && s >= spb / 2 ? 1 : 0]
        const dur = bar.end ? 2.6 : this.until(p, barIndex, s) * song.step
        kit.comp(part.inst, time, stroke === 'X' ? 'D' : stroke, notes, dur, vel)
      } else {
        const { midi, walk } = this.bassNote(part, p, bar, barIndex, s, stroke)
        const dur = bar.end ? 2.6 : walk ? song.step * 0.95 : this.until(p, barIndex, s) * song.step * 0.95
        kit.bass(part.inst, time, midi, dur, stroke === stroke.toLowerCase() && !walk ? vel * 0.75 : vel)
      }
    })
    const notes = song.notes.get(this.step)
    if (notes) for (const n of notes) kit.lead(n.inst, tt + Math.random() * 0.004, n.midi, n.dur * song.step, n.vel, n.midi2)
  }
}
