// Music theory for the radio, as plain data (tested): seeded random numbers,
// chords written as Roman numerals relative to the key, chord scales for the
// melodies, and voice-led voicings for the comping instruments.

export function mulberry32(a) {
  return function () {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** A 32-bit hash of a string (FNV-1a), for seeding a stream from names and numbers. */
export function hash(...parts) {
  let h = 0x811c9dc5
  for (const c of parts.join('|')) {
    h ^= c.charCodeAt(0)
    h = Math.imul(h, 0x01000193)
  }
  return h >>> 0
}

export const pick = (rand, list) => list[Math.floor(rand() * list.length) % list.length]

export const SCALES = {
  major: [0, 2, 4, 5, 7, 9, 11],
  minor: [0, 2, 3, 5, 7, 8, 10],
  mixolydian: [0, 2, 4, 5, 7, 9, 10],
}

const DEGREE = { I: 0, II: 2, III: 4, IV: 5, V: 7, VI: 9, VII: 11 }
const ROMAN = /^([b#]?)(VII|VI|V|IV|III|II|I|vii|vi|v|iv|iii|ii|i)(.*)$/

/** Intervals above the root for a chord suffix; the case of the numeral decides major or minor. */
function intervals(suffix, minor) {
  switch (suffix) {
    case '': return minor ? [0, 3, 7] : [0, 4, 7]
    case '7': return minor ? [0, 3, 7, 10] : [0, 4, 7, 10]
    case '6': return minor ? [0, 3, 7, 9] : [0, 4, 7, 9]
    case '9': return minor ? [0, 3, 7, 10, 14] : [0, 4, 7, 10, 14]
    case 'maj7': return [0, 4, 7, 11]
    case 'maj9': return [0, 4, 7, 11, 14]
    case '7b9': return [0, 4, 7, 10, 13]
    case '13': return [0, 4, 10, 14, 21]
    case 'sus': return [0, 5, 7, 10]
    case 'o7': return [0, 3, 6, 9]
    case 'h7': return [0, 3, 6, 10]
    default: throw new Error(`unknown chord suffix "${suffix}"`)
  }
}

/**
 * One chord from a Roman numeral: 'I6', 'VI7b9', 'ii7', 'bII7', '#Io7', 'iih7'.
 * → { symbol, root (semitones above the key), tones (intervals above the root), minor }
 */
export function parseChord(symbol) {
  const m = ROMAN.exec(symbol)
  if (!m) throw new Error(`not a chord: "${symbol}"`)
  const [, accidental, numeral, suffix] = m
  const minor = numeral === numeral.toLowerCase()
  const root = (DEGREE[numeral.toUpperCase()] + (accidental === 'b' ? -1 : accidental === '#' ? 1 : 0) + 12) % 12
  const tones = intervals(suffix, minor)
  return { symbol, root, tones, minor: tones.includes(3) && !tones.includes(4) }
}

/**
 * A progression, one token a bar, two chords in a bar joined by a comma:
 * 'I6 VI7 ii7,V7 I6' → [[I6], [VI7], [ii7, V7], [I6]].
 */
export function parseProgression(text) {
  return text.trim().split(/\s+/).map((bar) => bar.split(',').map(parseChord))
}

/** Pitch classes (0–11, absolute) of a chord in a key, root first. */
export const chordPitches = (key, chord) => chord.tones.map((t) => (key + chord.root + t) % 12)

/**
 * The notes a melody may use over a chord: the key's scale, with any scale
 * note a semitone from a chord tone replaced by that chord tone (so a VI7 in
 * C major gets its C#, and nothing rubs against it).
 */
export function chordScale(key, scale, chord) {
  const tones = new Set(chordPitches(key, chord))
  const out = new Set(tones)
  for (const s of scale) {
    const pc = (key + s) % 12
    if (tones.has(pc)) continue
    const rubs = [...tones].some((t) => (pc - t + 12) % 12 === 1 || (t - pc + 12) % 12 === 1)
    if (!rubs) out.add(pc)
  }
  return [...out].sort((a, b) => a - b)
}

/** The nearest MIDI note at or above `from` with pitch class pc. */
const atOrAbove = (from, pc) => from + ((pc - from) % 12 + 12) % 12

/**
 * A voicing of a chord between lo and hi (MIDI) with at most `size` notes,
 * moving as little as possible from the previous voicing: every inversion is
 * tried and the closest one kept. Drops the fifth first, then the root, when
 * the chord has more notes than strings.
 */
export function voicing(key, chord, lo, hi, prev = null, size = 4) {
  let tones = chord.tones.slice()
  while (tones.length > size) {
    const drop = tones.includes(7) && tones.length > 3 ? 7 : tones.includes(0) ? 0 : tones[tones.length - 1]
    tones = tones.filter((t) => t !== drop)
  }
  const pcs = tones.map((t) => (key + chord.root + t) % 12)
  let best = null, bestCost = Infinity
  const centre = (lo + hi) / 2
  for (let inv = 0; inv < pcs.length; inv++) {
    const order = pcs.slice(inv).concat(pcs.slice(0, inv))
    for (let octave = 0; octave < 2; octave++) {
      const notes = []
      let n = atOrAbove(lo + octave * 12, order[0])
      for (const pc of order) {
        n = notes.length ? atOrAbove(notes[notes.length - 1] + 1, pc) : n
        notes.push(n)
      }
      if (notes[notes.length - 1] > hi) continue
      const mean = notes.reduce((a, b) => a + b, 0) / notes.length
      let cost
      if (prev && prev.length) {
        const prevMean = prev.reduce((a, b) => a + b, 0) / prev.length
        cost = Math.abs(mean - prevMean) * 2
        for (const note of notes) cost += Math.min(...prev.map((p) => Math.abs(p - note)))
      } else cost = Math.abs(mean - centre)
      if (cost < bestCost) { bestCost = cost; best = notes }
    }
  }
  return best || pcs.map((pc) => atOrAbove(lo, pc)).sort((a, b) => a - b)
}

/** The MIDI note nearest to `target` whose pitch class is in `pcs`. */
export function nearestIn(target, pcs) {
  let best = target, dist = Infinity
  for (let d = 0; d <= 6; d++) {
    for (const n of [target - d, target + d]) {
      if (pcs.includes(((n % 12) + 12) % 12) && d < dist) { best = n; dist = d }
    }
    if (dist < Infinity) break
  }
  return best
}

/** Move `steps` notes up (positive) or down within the pitch classes `pcs`. */
export function stepIn(note, steps, pcs) {
  let n = note
  const dir = Math.sign(steps)
  for (let i = 0; i < Math.abs(steps); i++) {
    do n += dir
    while (!pcs.includes(((n % 12) + 12) % 12))
  }
  return n
}

export const midiToHz = (m) => 440 * Math.pow(2, (m - 69) / 12)
