import { test } from 'node:test'
import assert from 'node:assert/strict'
import { frequencyIn, pickLive, placeOnDial } from './live.js'

const station = (name, extra) => ({ name, stationuuid: name, url_resolved: `https://example.com/${name}`, codec: 'MP3', lastcheckok: 1, votes: 10, hls: 0, ...extra })

test('only stations a secure web page can play, a few per style, none twice', () => {
  const lists = {
    samba: [station('A'), station('B', { url_resolved: 'http://insecure/stream' }), station('C', { codec: 'UNKNOWN' }), station('D')],
    pagode: [station('A'), station('E', { hls: 1 }), station('F', { lastcheckok: 0 }), station('G')],
  }
  const out = pickLive(lists, 2)
  assert.deepEqual(out.map((s) => s.name), ['A', 'D', 'G'])
  assert.equal(out[0].label, 'Samba')
  assert.ok(out[0].colour)
})

test('a station keeps the frequency its name gives', () => {
  assert.equal(frequencyIn('Rádio FM O Dia 99.7 FM'), 997)
  assert.equal(frequencyIn('BH FM 102,1 MHz'), 1021)
  assert.equal(frequencyIn('Hunter FM - Pagode'), null)
  assert.equal(frequencyIn('Rádio 2024.5'), null)
})

test('every station gets its own FM channel, and the dial runs in frequency order', () => {
  const names = ['O Dia 99.7 FM', 'Clube 99.7', 'Hunter FM', 'Piatã FM', 'Joli', 'Maroca', 'Soul One', 'Buteco', 'Xodó']
  const dial = placeOnDial(names.map((n) => ({ name: n, uuid: `id-${n}` })))
  const freqs = dial.map((s) => s.tenths)
  assert.equal(new Set(freqs).size, names.length)
  assert.deepEqual(freqs, [...freqs].sort((a, b) => a - b))
  for (const s of dial) {
    assert.ok(s.tenths >= 875 && s.tenths <= 1079)
    assert.match(s.freq, /^\d{2,3}\.\d$/)
  }
  assert.equal(dial.find((s) => s.name === 'O Dia 99.7 FM').freq, '99.7')
  // the same stations get the same channels every time
  assert.deepEqual(placeOnDial(names.map((n) => ({ name: n, uuid: `id-${n}` }))).map((s) => s.freq), dial.map((s) => s.freq))
})
