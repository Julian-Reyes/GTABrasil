// Rio-Revamp.md P0: reproducible captures. Opens its own Chrome window (a temporary profile, the
// real GPU, a fixed window size) on the profiling build, and for each view × quality: loads it,
// waits for the city to settle, times the harness's fixed workload (the machine check), runs the
// route to its end (or samples a still view), then saves the harness report and a screenshot to
// docs/revamp/captures/<view>-<quality>-<label>.json / .png. A run whose machine check reads over
// 1.5x CAL_NORMAL is retried once after a pause, then saved marked `slowMachine`.
// Needs `npm run build:profile` and `npm run preview:profile` (port 5321; --port for another build).
//   node scripts/capture.mjs <label> [views=route,car-route] [qualities=low,high] [--width=1280 --height=720 --port=5321]
import { spawn } from 'node:child_process'
import { mkdtempSync, writeFileSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const args = process.argv.slice(2).filter((a) => !a.startsWith('--'))
const flag = (name, fallback) => Number(process.argv.find((a) => a.startsWith(`--${name}=`))?.split('=')[1] ?? fallback)
const [label = 'local', viewList = 'route,car-route', qualityList = 'low,high'] = args
const WIDTH = flag('width', 1280), HEIGHT = flag('height', 720), APP = flag('port', 5321)
const CAL_NORMAL = 265 // ms, the machine check on the P0 MacBook when it runs at full speed
const STILL_SECONDS = 12
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const PORT = 9334
const outDir = join(process.cwd(), 'docs/revamp/captures')
mkdirSync(outDir, { recursive: true })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const chrome = spawn(CHROME, [
  `--remote-debugging-port=${PORT}`, `--user-data-dir=${mkdtempSync(join(tmpdir(), 'gtab-capture-'))}`,
  '--no-first-run', '--no-default-browser-check', `--window-size=${WIDTH},${HEIGHT}`, '--enable-precise-memory-info',
  // keep the timers and frames running even if the window is covered
  '--disable-background-timer-throttling', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding',
  'about:blank',
], { stdio: 'ignore' })

let ws, id = 0
const pending = new Map()
const send = (method, params = {}) => {
  const i = ++id
  ws.send(JSON.stringify({ id: i, method, params }))
  return new Promise((resolve, reject) => pending.set(i, { resolve, reject }))
}
const evaluate = async (expression) => {
  const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text)
  return r.result.value
}

async function capture(view, quality) {
  await send('Page.navigate', { url: `http://127.0.0.1:${APP}/?revamp=${view}&quality=${quality}` })
  let ready = false
  for (let k = 0; k < 180 && !ready; k++) {
    await sleep(1000)
    ready = await evaluate(`!!window.__revamp && window.__game?.phase === 'riding'`).catch(() => false)
  }
  if (!ready) throw new Error(`${view} ${quality}: the game did not start`)
  await sleep(6000) // near detail streams in, shaders compile
  const calibrationMs = await evaluate('window.__revamp.calibrate()')
  const route = view.includes('route')
  if (route) {
    await evaluate('window.__revamp.restartRoute()')
    for (let k = 0; k < 120; k++) {
      await sleep(1000)
      if (await evaluate('window.__revamp.routeDone')) break
    }
  } else {
    await evaluate('window.__revamp.clear()')
    await sleep(STILL_SECONDS * 1000)
  }
  const report = await evaluate('window.__revamp.report()')
  const shot = await send('Page.captureScreenshot', { format: 'png' })
  return { report: { ...report, calibrationMs }, png: Buffer.from(shot.data, 'base64') }
}

try {
  let target
  for (let k = 0; k < 50 && !target; k++) {
    await sleep(200)
    try { target = (await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()).find((t) => t.type === 'page') } catch {}
  }
  if (!target) throw new Error('Chrome did not start')
  ws = new WebSocket(target.webSocketDebuggerUrl)
  await new Promise((r) => (ws.onopen = r))
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data)
    const p = m.id && pending.get(m.id)
    if (!p) return
    pending.delete(m.id)
    m.error ? p.reject(new Error(m.error.message)) : p.resolve(m.result)
  }
  await send('Page.enable')
  await send('Runtime.enable')
  for (const view of viewList.split(',')) {
    for (const quality of qualityList.split(',')) {
      let run = await capture(view, quality)
      if (run.report.calibrationMs > CAL_NORMAL * 1.5) {
        console.log(`${view} ${quality}: machine check ${run.report.calibrationMs} ms (normal ${CAL_NORMAL}), retrying in 60 s`)
        await sleep(60000)
        run = await capture(view, quality)
        if (run.report.calibrationMs > CAL_NORMAL * 1.5) run.report.slowMachine = true
      }
      const name = `${view}-${quality}-${label}`
      writeFileSync(join(outDir, `${name}.json`), JSON.stringify(run.report, null, 2))
      writeFileSync(join(outDir, `${name}.png`), run.png)
      const r = run.report, f = r.frameIntervalMs, g = r.gpu
      console.log(`${name}: ${r.viewport.join('×')} @${r.pixelRatio}  ${f?.averageFps} fps  median ${f?.median}  p95 ${f?.p95}  p99 ${f?.p99} ms` +
        (g?.available ? `  GPU ${g.totalMs.median} ms  CPU ${g.cpuMs.median} ms (p99 ${g.cpuMs.p99})` : '') +
        `  check ${r.calibrationMs} ms${r.slowMachine ? ' SLOW' : ''}  heap ${r.jsHeapMb} MB`)
    }
  }
} finally {
  ws?.close()
  chrome.kill()
}
