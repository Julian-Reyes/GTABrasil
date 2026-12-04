import { GENRES } from './genres.js'
import { SCALES, chordPitches, chordScale, hash, mulberry32, nearestIn, parseProgression, pick, stepIn, voicing } from './music.js'

// Songs for the generated stations, as plain data (tested). Each station is
// "on air" all the time: the day is cut into slots of SLOT seconds, each slot
// one song and the station's jingle, and the song in a slot depends only on
// the station and the slot's number. So tuning in lands mid-song, tuning away
// and back finds it further on, and everyone hears the same song at the same time.
//
// A song: a key, a progression for its verse (A) and chorus (B) and a form
// (intro, verses, choruses, a solo or two, outro), the tempo that makes it
// fill its slot exactly, a melody for the verse and one for the chorus (each
// a few rhythmic motifs repeated and moved onto the chords, so it sounds
// written), and a new improvised one for every solo.

export const SLOT = 200
/** Seconds at the end of each slot for the station's jingle and a breath. */
export const IDENT = 5
export const SONG_LENGTH = SLOT - IDENT

/** Where a station is now: its slot number and how far into it (seconds). */
export function onAir(genreId, nowSeconds) {
  const t = nowSeconds + (hash('offset', genreId) % SLOT)
  const slot = Math.floor(t / SLOT)
  return { slot, at: t - slot * SLOT }
}

const MIDDLE_CYCLE = ['solo', 'solo', 'A', 'B', 'solo', 'A', 'solo']
/** The sections between intro and outro: verses and a chorus, solos, then chorus and verse to close. */
function middle(count) {
  const fill = []
  while (fill.length < count - 6) fill.push(MIDDLE_CYCLE[fill.length % MIDDLE_CYCLE.length])
  return ['A', 'A', 'B', 'A', ...fill, 'B', 'A']
}

/** The section counts whose tempo for SONG_LENGTH falls within the genre's range. */
export function fittingForms(genre) {
  const edge = 16 // beats in the intro, and again in the outro
  const section = genre.phrase * genre.meter
  const out = []
  for (let k = 6; k < 30; k++) {
    const beats = 2 * edge + k * section
    const bpm = (beats * 60) / SONG_LENGTH
    if (bpm >= genre.tempo[0] && bpm <= genre.tempo[1]) out.push({ k, bpm, beats })
  }
  return out
}

function rhythm(rand, genre, density, cadence) {
  const onsets = []
  for (let s = 0; s < 16; s++) {
    let w = genre.feel[s] * density
    if (cadence && s >= 8) w *= 0.12
    if (rand() < w) onsets.push(s)
  }
  if (!onsets.length || onsets[0] > 3) onsets.unshift(rand() < 0.6 ? 0 : 2)
  while (onsets.length < 3) {
    const s = Math.floor(rand() * (cadence ? 8 : 16))
    if (!onsets.includes(s)) onsets.push(s)
    onsets.sort((a, b) => a - b)
  }
  while (onsets.length > 10) onsets.splice(1 + Math.floor(rand() * (onsets.length - 1)), 1)
  return onsets
}

function contour(rand, n) {
  const out = [0]
  let dir = rand() < 0.5 ? -1 : 1
  for (let i = 1; i < n; i++) {
    const last = out[i - 1]
    if (Math.abs(last) >= 3) dir = -Math.sign(last) // after a leap, step back
    else if (rand() < 0.3) dir = -dir
    const r = rand()
    const size = r < 0.4 ? 1 : r < 0.65 ? 2 : r < 0.78 ? 0 : r < 0.92 ? 3 : 4
    out.push(dir * size)
  }
  return out
}

/**
 * A melody over a section's progression (one array of chords per bar):
 * phrases of four 16-step cells, [motif, motif moved onto the next chords,
 * motif or a second one, cadence], the second phrase repeating the first with
 * its own ending on the key's tonic. Notes { at (step in the section), midi, dur, vel, midi2? }.
 */
export function makeMelody(rand, genre, key, scaleName, prog, { density = genre.density, solo = false, duet = false } = {}) {
  const spb = genre.meter * 4
  const total = prog.length * spb
  const [lo, hi] = genre.leadRange
  const scale = SCALES[scaleName]
  const chordAt = (step) => {
    const chords = prog[Math.min(prog.length - 1, Math.floor(step / spb))]
    return chords[chords.length > 1 && step % spb >= spb / 2 ? 1 : 0]
  }
  const motifA = { r: rhythm(rand, genre, density, false), c: null }
  motifA.c = contour(rand, motifA.r.length)
  const motifB = { r: rhythm(rand, genre, density, false), c: null }
  motifB.c = contour(rand, motifB.r.length)
  const cadence = { r: rhythm(rand, genre, density * 0.8, true), c: null }
  cadence.c = contour(rand, cadence.r.length)
  const finalCadence = { r: rhythm(rand, genre, density * 0.8, true), c: null }
  finalCadence.c = contour(rand, finalCadence.r.length)

  const notes = []
  let prev = Math.round((lo + hi) / 2)
  const cells = Math.ceil(total / 16)
  for (let cell = 0; cell < cells; cell++) {
    const inPhrase = cell % 4
    const lastCell = cell === cells - 1
    let motif
    if (genre.repeat && !solo) motif = inPhrase === 3 ? cadence : motifA
    else if (solo) motif = inPhrase === 3 ? cadence : { r: rhythm(rand, genre, density, false), c: contour(rand, 8) }
    else motif = inPhrase === 3 ? (lastCell || cell % 8 === 7 ? finalCadence : cadence) : inPhrase === 2 && cell % 8 >= 4 ? motifB : motifA
    const start = cell * 16
    // the motif's first note: a chord tone near where the last one left off
    const first = chordAt(start + motif.r[0])
    let note = nearestIn(prev + (rand() < 0.5 ? 0 : rand() < 0.5 ? 2 : -2), chordPitches(key, first))
    for (let i = 0; i < motif.r.length; i++) {
      const at = start + motif.r[i]
      if (at >= total) break
      const chord = chordAt(at)
      const pcs = chordScale(key, scale, chord)
      const tones = chordPitches(key, chord)
      if (i > 0) note = stepIn(note, motif.c[i % motif.c.length] || 0, pcs)
      const next = i + 1 < motif.r.length ? start + motif.r[i + 1] : start + 16
      let dur = Math.max(1, Math.min(8, Math.round((next - at) * genre.legato)))
      const strong = at % 4 === 0 || dur >= 4
      if (strong) note = nearestIn(note, tones)
      if (inPhrase === 3 && i === motif.r.length - 1) {
        // the cadence lands on the chord's root or third, and holds
        const land = (lastCell || cell % 8 === 7) ? [(key + chord.root) % 12] : [tones[0], tones[1]]
        note = nearestIn(note, land)
        dur = Math.min(16 - motif.r[i], 12)
      }
      while (note > hi) note -= 12
      while (note < lo) note += 12
      const vel = Math.min(1, 0.7 + (at % 4 === 0 ? 0.14 : at % 2 === 0 ? 0.05 : 0) + rand() * 0.08)
      const out = { at, midi: note, dur, vel }
      if (duet) out.midi2 = stepIn(note, -2, pcs)
      notes.push(out)
      prev = note
    }
  }
  return notes
}

/** The song in a station's slot. Deterministic: the same slot gives the same song. */
export function makeSong(genreId, slot) {
  const genre = GENRES[genreId]
  const rand = mulberry32(hash('song', genreId, slot))
  const family = pick(rand, genre.harmony)
  const key = pick(rand, genre.keys)
  const progA = parseProgression(pick(rand, family.A))
  const progB = parseProgression(pick(rand, family.B))
  const forms = fittingForms(genre)
  const form = pick(rand, forms)
  const spb = genre.meter * 4
  const edgeBars = 16 / genre.meter
  const sections = ['intro', ...middle(form.k), 'outro']

  const progFor = (kind) => {
    if (kind === 'B') return progB
    if (kind === 'intro') return progA.slice(progA.length - edgeBars)
    if (kind === 'outro') {
      const out = progA.slice(0, edgeBars)
      return [...out.slice(0, -1), progA[0]]
    }
    return progA
  }

  const bars = []
  const seen = {}
  sections.forEach((kind, s) => {
    const prog = progFor(kind)
    const index = seen[kind] = (seen[kind] ?? -1) + 1
    for (let b = 0; b < prog.length; b++) {
      bars.push({
        section: kind, index, s, bar: b, chords: prog[b],
        first: b === 0, last: b === prog.length - 1,
        fill: b === prog.length - 1 && s < sections.length - 1,
      })
    }
  })
  const last = bars[bars.length - 1]
  last.end = true
  last.fill = false
  // a breque: the band stops dead in the bar before the first solo
  if (genre.breque) {
    const solo = bars.findIndex((b) => b.section === 'solo')
    if (solo > 0) { bars[solo - 1].breque = true; bars[solo - 1].fill = false }
  }

  // per bar, which chance parts play and which bass lines walk
  bars.forEach((bar, i) => {
    bar.skip = []
    bar.runs = []
    genre.parts.forEach((part, p) => {
      if (part.chance != null && rand() > part.chance) bar.skip.push(p)
      const next = bars[i + 1]
      if (part.runs && next && next.chords[0].root !== bar.chords[bar.chords.length - 1].root && rand() < part.runs) bar.runs.push(p)
    })
  })

  // voice-led voicings for every comping part
  const voicings = genre.parts.map((part) => {
    if (part.kind !== 'comp') return null
    let prev = null
    return bars.map((bar) => bar.chords.map((chord) => (prev = voicing(key, chord, part.range[0], part.range[1], prev, part.size))))
  })

  // melodies: one for the verse, one for the chorus, a fresh one for each solo
  const melodies = {}
  const melodyFor = (kind, index, prog) => {
    if (kind === 'A' || kind === 'B') return (melodies[kind] ??= makeMelody(rand, genre, key, family.scale, prog, { duet: genre.lead[kind] === 'duet' || genre.lead[kind] === 'choir' }))
    if (kind === 'solo') return makeMelody(rand, genre, key, family.scale, prog, { solo: true, density: Math.min(1, genre.density * 1.3) })
    if (kind === 'intro' && genre.lead.intro) return makeMelody(rand, genre, key, family.scale, prog, { density: genre.density * 0.8 })
    return []
  }
  const notes = new Map()
  let barStart = 0
  sections.forEach((kind, s) => {
    const prog = progFor(kind)
    const inst = genre.lead[kind]
    const index = bars.find((b) => b.s === s).index
    const offset = barStart * spb
    if (inst) {
      for (const n of melodyFor(kind, index, prog)) {
        const step = offset + n.at
        if (!notes.has(step)) notes.set(step, [])
        notes.get(step).push({ ...n, inst })
      }
    }
    barStart += prog.length
  })

  const step = 60 / form.bpm / 4
  return {
    genre: genreId, slot, key, scale: family.scale, bpm: form.bpm, step, spb,
    bars, voicings, notes, steps: bars.length * spb, length: bars.length * spb * step,
    title: `${pick(rand, genre.titles.a)} ${pick(rand, genre.titles.b)}`,
    artist: pick(rand, genre.artists),
  }
}

/** Whether a part plays at all in a bar (its sections, its entry in the intro, its chance). */
export function partPlays(genre, bar, partIndex) {
  const part = genre.parts[partIndex]
  if (bar.skip.includes(partIndex)) return false
  if (bar.section === 'intro') return part.intro != null && bar.bar >= part.intro
  return !part.only || part.only.includes(bar.section)
}

/** The pattern character a part plays at a step of a bar ('.' when it rests). */
export function strokeAt(genre, song, barIndex, stepInBar, partIndex) {
  const part = genre.parts[partIndex]
  const bar = song.bars[barIndex]
  if (!partPlays(genre, bar, partIndex)) return '.'
  if (bar.breque || bar.end) return stepInBar === 0 ? 'X' : '.'
  const pattern = bar.fill && part.fill ? part.fill : part.pat
  const local = bar.fill && part.fill ? stepInBar : bar.bar * song.spb + stepInBar
  return pattern[local % pattern.length]
}
