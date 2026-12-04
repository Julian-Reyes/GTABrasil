// "Ao vivo": real Brazilian radio stations, found in the community directory
// radio-browser.info (free, open, no key) the first time the dial reaches
// them, and played straight from the stations' own public streams with an
// <audio> element. Nothing is fetched until then.

const HOSTS = ['https://de1.api.radio-browser.info', 'https://de2.api.radio-browser.info', 'https://all.api.radio-browser.info']

/** The styles looked up, in dial order. */
export const LIVE_GENRES = [
  { tag: 'samba', label: 'Samba' },
  { tag: 'pagode', label: 'Pagode' },
  { tag: 'bossa nova', label: 'Bossa nova' },
  { tag: 'mpb', label: 'MPB' },
  { tag: 'funk', label: 'Funk' },
  { tag: 'sertanejo', label: 'Sertanejo' },
  { tag: 'forró', label: 'Forró' },
]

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
    const label = LIVE_GENRES.find((g) => g.tag === genre)?.label || genre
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
      out.push({ name, uuid: s.stationuuid, url, genre, label, bitrate: s.bitrate || 0 })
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

/** The live stations, a couple per style; rejects if the directory can't be reached. */
export async function loadLive(perGenre = 2) {
  const lists = {}
  const answers = await Promise.allSettled(LIVE_GENRES.map((g) => query(
    `/json/stations/search?countrycode=BR&tag=${encodeURIComponent(g.tag)}&hidebroken=true&order=votes&reverse=true&limit=12`)))
  answers.forEach((a, i) => { lists[LIVE_GENRES[i].tag] = a.status === 'fulfilled' ? a.value : [] })
  const out = pickLive(lists, perGenre)
  if (!out.length) throw new Error('no live stations')
  return out
}

/** Tell the directory a station was played, as its API asks clients to (it ranks stations by it). */
export function countPlay(uuid) {
  query(`/json/url/${encodeURIComponent(uuid)}`).catch(() => {})
}
