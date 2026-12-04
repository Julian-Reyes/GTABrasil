// The radio's stations: real Brazilian radio, found in the community directory
// radio-browser.info (free, open, no key) when the radio first comes on, and
// played straight from the stations' own public streams with an <audio>
// element. Each gets a place on the FM dial: its own frequency when its name
// gives one ("O Dia 99.7 FM"), else a made-up one, and the dial runs in
// frequency order like a real one.

const HOSTS = ['https://de1.api.radio-browser.info', 'https://de2.api.radio-browser.info', 'https://all.api.radio-browser.info']

/** The styles looked up, in dial order. */
export const LIVE_GENRES = [
  { tag: 'samba', label: 'Samba', colour: '#ffcf3a' },
  { tag: 'pagode', label: 'Pagode', colour: '#ff8a3d' },
  { tag: 'bossa nova', label: 'Bossa nova', colour: '#7fd6e8' },
  { tag: 'mpb', label: 'MPB', colour: '#c49bff' },
  { tag: 'funk', label: 'Funk', colour: '#ff4fa0' },
  { tag: 'sertanejo', label: 'Sertanejo', colour: '#c9a46a' },
  { tag: 'forró', label: 'Forró', colour: '#5fd36b' },
]

/** Brazilian FM channels: 87.5 to 107.9 MHz, odd tenths. */
const CHANNELS = []
for (let f = 875; f <= 1079; f += 2) CHANNELS.push(f)

/** The FM frequency in a station's name, as tenths of a MHz, if it gives one. */
export function frequencyIn(name) {
  const m = /(?:^|[^\d])(8[7-9]|9\d|10[0-7])[.,](\d)(?!\d)/.exec(name)
  return m ? Number(m[1]) * 10 + Number(m[2]) : null
}

function hashString(s) {
  let h = 0x811c9dc5
  for (const c of String(s)) { h ^= c.charCodeAt(0); h = Math.imul(h, 0x01000193) }
  return h >>> 0
}

/**
 * Give every station a frequency (tenths of a MHz), none shared: its own when
 * its name has one, else a channel picked from its id; then sort by it.
 */
export function placeOnDial(stations) {
  const taken = new Set()
  const out = stations.map((s) => ({ ...s }))
  for (const s of out) {
    const own = frequencyIn(s.name)
    if (own && !taken.has(own)) { s.tenths = own; taken.add(own) }
  }
  for (const s of out) {
    if (s.tenths) continue
    let i = hashString(s.uuid) % CHANNELS.length
    while (taken.has(CHANNELS[i])) i = (i + 1) % CHANNELS.length
    s.tenths = CHANNELS[i]
    taken.add(s.tenths)
  }
  for (const s of out) s.freq = (s.tenths / 10).toFixed(1)
  return out.sort((a, b) => a.tenths - b.tenths)
}

const PLAYABLE = new Set(['MP3', 'AAC', 'AAC+'])

const cleanName = (name) => {
  const n = String(name || '').replace(/\s+/g, ' ').trim()
  return n.length > 34 ? n.slice(0, 33).trimEnd() + '…' : n
}

/**
 * From the directory's answers (style → stations, most voted first), the
 * ones a secure web page can play: an https stream in MP3 or AAC that passed
 * the directory's last check, not HLS; `perGenre` of each, none twice.
 */
export function pickLive(lists, perGenre = 2) {
  const seen = new Set()
  const out = []
  for (const [genre, stations] of Object.entries(lists)) {
    const style = LIVE_GENRES.find((g) => g.tag === genre)
    const label = style?.label || genre
    let taken = 0
    for (const s of stations || []) {
      if (taken >= perGenre) break
      const url = s.url_resolved || s.url || ''
      const name = cleanName(s.name)
      const key = name.toLowerCase()
      if (!url.startsWith('https://') || !PLAYABLE.has(String(s.codec).toUpperCase()) || s.lastcheckok !== 1 || s.hls) continue
      if (/\.m3u8?($|\?)|\.pls($|\?)/i.test(url)) continue
      if (!name || seen.has(s.stationuuid) || seen.has(key)) continue
      seen.add(s.stationuuid)
      seen.add(key)
      out.push({ name, uuid: s.stationuuid, url, genre, label, colour: style?.colour || '#ff5a4a', bitrate: s.bitrate || 0 })
      taken++
    }
  }
  return out
}

async function query(path) {
  let error
  for (const host of HOSTS) {
    try {
      const res = await fetch(host + path, { signal: AbortSignal.timeout?.(6000) })
      if (res.ok) return await res.json()
      error = new Error(`HTTP ${res.status}`)
    } catch (e) {
      error = e
    }
  }
  throw error
}

/** The live stations, a few per style, in dial order; rejects if the directory can't be reached. */
export async function loadLive(perGenre = 3) {
  const lists = {}
  const answers = await Promise.allSettled(LIVE_GENRES.map((g) => query(
    `/json/stations/search?countrycode=BR&tag=${encodeURIComponent(g.tag)}&hidebroken=true&order=votes&reverse=true&limit=12`)))
  answers.forEach((a, i) => { lists[LIVE_GENRES[i].tag] = a.status === 'fulfilled' ? a.value : [] })
  const out = placeOnDial(pickLive(lists, perGenre))
  if (!out.length) throw new Error('no live stations')
  return out
}

/** Tell the directory a station was played, as its API asks clients to (it ranks stations by it). */
export function countPlay(uuid) {
  query(`/json/url/${encodeURIComponent(uuid)}`).catch(() => {})
}
