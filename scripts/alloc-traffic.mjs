// Rio-Revamp.md P0b: the traffic's garbage per simulated second, with Node's sampling heap
// profiler (functions by source line), and its cost per fixed step. Run: node scripts/alloc-traffic.mjs
import { Session } from 'node:inspector/promises'
import { planCity } from '../src/world/buildings.js'
import { planStreets, CELL } from '../src/world/streets.js'
import { planCoast, coastPoint, N } from '../src/world/coast.js'
import { cityCols, cityRows } from '../src/world/terrain.js'
import { buildTrafficNet } from '../src/traffic/trafficNet.js'
import { Traffic } from '../src/traffic/traffic.js'

const city = planCity()
const built = new Float32Array(cityCols * cityRows)
for (const { i, top } of city.blocks) built[i] = top
const cells = new Uint8Array(cityCols * cityRows)
for (const i of city.plazas) cells[i] = CELL.square
for (const i of city.forecourts) cells[i] = CELL.forecourt
const streets = planStreets(built, cells)
const coast = planCoast(streets)
const traffic = new Traffic(buildTrafficNet(streets, coast), { seed: 3 })
const at = coastPoint(300, N.oceanRoad + 3)
const player = { x: at.x, y: 2, z: at.z, r: 0.55 }
for (let i = 0; i < 60 * 20; i++) traffic.step(1 / 60, player) // fill and settle
const s = new Session()
s.connect()
await s.post('HeapProfiler.enable')
await s.post('HeapProfiler.startSampling', { samplingInterval: 1024, includeObjectsCollectedByMinorGC: true, includeObjectsCollectedByMajorGC: true })
const SECONDS = 20
const t0 = performance.now()
for (let i = 0; i < 60 * SECONDS; i++) traffic.step(1 / 60, player)
const ms = performance.now() - t0
const { profile } = await s.post('HeapProfiler.stopSampling')
const self = new Map()
let total = 0
const walk = (n) => {
  const f = n.callFrame
  const k = `${f.functionName || '(anon)'} ${f.url.split('/').pop()}:${f.lineNumber + 1}`
  total += n.selfSize
  if (n.selfSize) self.set(k, (self.get(k) || 0) + n.selfSize)
  n.children.forEach(walk)
}
walk(profile.head)
console.log(`${traffic.vehicles.length} vehicles, ${(ms / (60 * SECONDS)).toFixed(3)} ms a step, ${(total / 1e6 / SECONDS).toFixed(2)} MB per simulated second`)
for (const [k, b] of [...self].sort((a, b) => b[1] - a[1]).slice(0, 15)) console.log(`${(b / 1e3 / SECONDS).toFixed(0).padStart(7)} KB/s  ${k}`)
