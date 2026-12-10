// Rio-Revamp.md P0b: where the game's JS heap and its garbage come from, in a real browser.
// Starts a separate Chrome (its own temporary profile) on the profiling build, lets the game
// load, then over the bike route (`?revamp=route`) samples allocations (HeapProfiler sampling:
// which functions allocate the bytes that become garbage), and takes a heap snapshot (what the
// live heap is made of, by constructor). Needs `npm run preview:profile` running on 5321.
//   node scripts/heap-profile.mjs [seconds=30] [quality=low] [view=route]
import { spawn } from 'node:child_process'
import { mkdtempSync, writeFileSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const [seconds = 30, quality = 'low', view = 'route'] = process.argv.slice(2)
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const PORT = 9333
const url = `http://127.0.0.1:5321/?revamp=${view}&quality=${quality}`
const outDir = join(process.cwd(), 'docs/revamp/captures')
mkdirSync(outDir, { recursive: true })

const profile = mkdtempSync(join(tmpdir(), 'gtab-heap-'))
const chrome = spawn(CHROME, [
  `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check',
  '--window-size=1280,720', '--enable-precise-memory-info', 'about:blank',
], { stdio: 'ignore' })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

let ws, id = 0
const pending = new Map()
const chunks = []
function send(method, params = {}) {
  const i = ++id
  ws.send(JSON.stringify({ id: i, method, params }))
  return new Promise((resolve, reject) => pending.set(i, { resolve, reject }))
}
try {
  let target
  for (let k = 0; k < 50 && !target; k++) {
    await sleep(200)
    try {
      const list = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()
      target = list.find((t) => t.type === 'page')
    } catch {}
  }
  if (!target) throw new Error('Chrome did not start')
  ws = new WebSocket(target.webSocketDebuggerUrl)
  await new Promise((r) => (ws.onopen = r))
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data)
    if (m.id && pending.has(m.id)) {
      const p = pending.get(m.id)
      pending.delete(m.id)
      m.error ? p.reject(new Error(m.error.message)) : p.resolve(m.result)
    } else if (m.method === 'HeapProfiler.addHeapSnapshotChunk') chunks.push(m.params.chunk)
  }
  await send('Runtime.enable')
  await send('HeapProfiler.enable')
  await send('Page.enable')
  await send('Page.navigate', { url })
  const evaluate = async (expression) => (await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })).result.value
  // wait for the game to load and the route to start riding
  for (let k = 0; k < 120; k++) {
    await sleep(1000)
    if (await evaluate(`window.__game?.phase === 'riding' && !!window.__revamp`)) break
  }
  await sleep(4000)
  console.log('loaded; heap', await evaluate('Math.round(performance.memory.usedJSHeapSize / 1e6)'), 'MB')
  await send('HeapProfiler.collectGarbage')
  console.log('after GC', await evaluate('Math.round(performance.memory.usedJSHeapSize / 1e6)'), 'MB')

  // allocation sampling over the route
  await evaluate('window.__revamp.restartRoute()')
  await send('HeapProfiler.startSampling', { samplingInterval: 16384, includeObjectsCollectedByMajorGC: true, includeObjectsCollectedByMinorGC: true })
  const h0 = await evaluate('performance.memory.usedJSHeapSize')
  await sleep(Number(seconds) * 1000)
  const { profile: sampled } = await send('HeapProfiler.stopSampling')
  const self = new Map()
  let total = 0
  const walk = (node, path) => {
    const f = node.callFrame
    const name = `${f.functionName || '(anonymous)'} ${f.url.split('/').pop()}:${f.lineNumber + 1}`
    const size = node.selfSize
    total += size
    if (size) self.set(name, (self.get(name) || 0) + size)
    for (const c of node.children) walk(c, path)
  }
  walk(sampled.head)
  const rate = total / 1e6 / Number(seconds)
  console.log(`\nallocated ${rate.toFixed(1)} MB/s over ${seconds} s; top allocating functions (MB/s):`)
  const top = [...self].sort((a, b) => b[1] - a[1]).slice(0, 40)
  for (const [k, b] of top) console.log(`${(b / 1e6 / Number(seconds)).toFixed(2).padStart(7)}  ${k}`)
  console.log('heap during route', Math.round(h0 / 1e6), '->', await evaluate('Math.round(performance.memory.usedJSHeapSize / 1e6)'), 'MB')

  // live heap by constructor
  await send('HeapProfiler.collectGarbage')
  chunks.length = 0
  await send('HeapProfiler.takeHeapSnapshot', { reportProgress: false })
  const snap = JSON.parse(chunks.join(''))
  const meta = snap.snapshot.meta
  const F = meta.node_fields.length
  const typeNames = meta.node_types[0]
  const iType = meta.node_fields.indexOf('type'), iName = meta.node_fields.indexOf('name'), iSize = meta.node_fields.indexOf('self_size')
  const by = new Map()
  let heapBytes = 0
  for (let i = 0; i < snap.nodes.length; i += F) {
    const type = typeNames[snap.nodes[i + iType]]
    const name = type === 'object' || type === 'native' ? snap.strings[snap.nodes[i + iName]] : `(${type})`
    const size = snap.nodes[i + iSize]
    heapBytes += size
    const e = by.get(name) || { n: 0, b: 0 }
    e.n++; e.b += size
    by.set(name, e)
  }
  console.log(`\nlive heap ${(heapBytes / 1e6).toFixed(0)} MB, ${snap.snapshot.node_count} nodes; by constructor (MB, count):`)
  for (const [k, e] of [...by].sort((a, b) => b[1].b - a[1].b).slice(0, 40)) console.log(`${(e.b / 1e6).toFixed(1).padStart(7)} ${String(e.n).padStart(9)}  ${k.slice(0, 80)}`)
  writeFileSync(join(outDir, `heap-${view}-${quality}.json`), JSON.stringify({
    url, seconds: Number(seconds), allocMBps: rate,
    allocTop: top.map(([k, b]) => [k, +(b / 1e6 / Number(seconds)).toFixed(3)]),
    liveMB: +(heapBytes / 1e6).toFixed(1), nodes: snap.snapshot.node_count,
    liveTop: [...by].sort((a, b) => b[1].b - a[1].b).slice(0, 60).map(([k, e]) => [k.slice(0, 80), +(e.b / 1e6).toFixed(2), e.n]),
  }, null, 1))
} finally {
  ws?.close()
  chrome.kill()
}
