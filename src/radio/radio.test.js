import { test } from 'node:test'
import assert from 'node:assert/strict'
import { GENRES, STATION_ORDER } from './genres.js'
import { chordPitches, chordScale, parseChord, parseProgression, voicing } from './music.js'
import { SONG_LENGTH, fittingForms, makeSong, onAir, strokeAt } from './songs.js'
import { pickLive } from './live.js'

test('Roman numerals parse into chords relative to the key', () => {
  assert.deepEqual(parseChord('I6').tones, [0, 4, 7, 9])
  assert.equal(parseChord('VI7b9').root, 9)
  assert.equal(parseChord('bII7').root, 1)
  assert.equal(parseChord('#Io7').root, 1)
  assert.ok(parseChord('ii7').minor)
  assert.ok(!parseChord('V7').minor)
  assert.deepEqual(chordPitches(0, parseChord('V7')), [7, 11, 2, 5])
  assert.equal(parseProgression('I ii7,V7 I')[1].length, 2)
})

test('every progression in every genre parses and fits its phrase length', () => {
  for (const genre of Object.values(GENRES)) {
    for (const family of genre.harmony) {
      for (const text of [...family.A, ...family.B]) {
        assert.equal(parseProgression(text).length, genre.phrase, `${genre.id}: ${text}`)
      }
    }
  }
})

test('chord scales take the chord tones over clashing scale notes', () => {
  const pcs = chordScale(0, [0, 2, 4, 5, 7, 9, 11], parseChord('VI7')) // A7 in C: C# not C
  assert.ok(pcs.includes(1) && !pcs.includes(0))
})

test('voicings stay in range and move little from chord to chord', () => {
  const a = voicing(0, parseChord('ii7'), 52, 71, null, 4)
  const b = voicing(0, parseChord('V7'), 52, 71, a, 4)
  for (const v of [a, b]) for (const n of v) assert.ok(n >= 52 && n <= 71)
  const moved = b.reduce((s, n, i) => s + Math.abs(n - a[i]), 0)
  assert.ok(moved <= 8, `ii7 → V7 moved ${moved} semitones`)
})

test('patterns line up with the bar, and every part has its pieces', () => {
  for (const genre of Object.values(GENRES)) {
    const spb = genre.meter * 4
    assert.equal(genre.feel.length, 16)
    for (const part of genre.parts) {
      assert.equal(part.pat.length % spb, 0, `${genre.id} ${part.inst}`)
      if (part.fill) assert.equal(part.fill.length, spb, `${genre.id} ${part.inst} fill`)
      if (part.kind === 'comp' || part.kind === 'bass') assert.ok(part.range, `${genre.id} ${part.inst} range`)
    }
    assert.ok(fittingForms(genre).length > 0, `${genre.id} has a form that fits its slot`)
  }
  assert.deepEqual([...STATION_ORDER].sort(), Object.keys(GENRES).sort())
})

test('songs are deterministic, fill their slot and keep their tempo in range', () => {
  for (const id of STATION_ORDER) {
    const genre = GENRES[id]
    for (const slot of [0, 1, 7, 12345]) {
      const song = makeSong(id, slot)
      assert.ok(Math.abs(song.length - SONG_LENGTH) < 1e-6, `${id} ${slot}: ${song.length}`)
      assert.ok(song.bpm >= genre.tempo[0] && song.bpm <= genre.tempo[1])
      assert.equal(song.bars[0].section, 'intro')
      assert.equal(song.bars[song.bars.length - 1].section, 'outro')
      const again = makeSong(id, slot)
      assert.equal(again.title, song.title)
      assert.deepEqual([...again.notes.keys()], [...song.notes.keys()])
    }
  }
})

test('melodies stay in the lead range and the verse repeats note for note', () => {
  for (const id of STATION_ORDER) {
    const genre = GENRES[id]
    const song = makeSong(id, 42)
    const [lo, hi] = genre.leadRange
    for (const list of song.notes.values()) for (const n of list) {
      assert.ok(n.midi >= lo && n.midi <= hi, `${id}: ${n.midi}`)
      assert.ok(n.dur >= 1)
    }
    const starts = []
    song.bars.forEach((b, i) => { if (b.section === 'A' && b.first) starts.push(i * song.spb) })
    const verse = (s0) => [...song.notes.entries()].filter(([s]) => s >= s0 && s < s0 + genre.phrase * song.spb).map(([s, l]) => [s - s0, l[0].midi])
    assert.deepEqual(verse(starts[1]), verse(starts[0]), `${id}: second verse = first`)
    assert.ok(verse(starts[0]).length > 8, `${id}: the verse has a tune`)
  }
})

test('parts rest in the intro until their bar, and the band stops on the last bar', () => {
  const genre = GENRES.samba
  const song = makeSong('samba', 3)
  const tamborim = genre.parts.findIndex((p) => p.inst === 'tamborim')
  assert.equal(strokeAt(genre, song, 0, 0, tamborim), '.')
  const last = song.bars.length - 1
  assert.equal(strokeAt(genre, song, last, 0, 0), 'X')
  assert.equal(strokeAt(genre, song, last, 4, 0), '.')
})

test('stations are on air on their own clocks', () => {
  const a = onAir('samba', 1_000_000), b = onAir('samba', 1_000_010)
  assert.ok(b.at - a.at === 10 || b.slot === a.slot + 1)
  assert.notEqual(onAir('samba', 1_000_000).at, onAir('funk', 1_000_000).at)
})

test('live stations: only ones a web page can play, a few per style, no repeats', () => {
  const station = (name, extra) => ({ name, stationuuid: name, url_resolved: `https://example.com/${name}`, codec: 'MP3', lastcheckok: 1, votes: 10, hls: 0, ...extra })
  const lists = {
    samba: [station('A'), station('B', { url_resolved: 'http://insecure/stream' }), station('C', { codec: 'UNKNOWN' }), station('D')],
    pagode: [station('A'), station('E', { hls: 1 }), station('F', { lastcheckok: 0 }), station('G')],
  }
  const out = pickLive(lists, 2)
  assert.deepEqual(out.map((s) => s.name), ['A', 'D', 'G'])
  assert.equal(out[0].genre, 'samba')
})
