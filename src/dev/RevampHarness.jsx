import { useEffect, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { game, keys, startRide } from '../game.js'
import { touchInput } from '../input.js'
import { currentTraffic } from '../traffic/trafficWorld.js'
import { coastPoint, coastAxes, toCoast, N, roadLevel } from '../world/coast.js'
import { roomToWorld } from '../interiors/interiorPlan.js'
import { setTimeOfDay, timeOfDay } from '../world/env.js'

// Development-only, repeatable views. The ride position stays on a real road;
// the camera is locked after Bike's camera update so screenshots are comparable.
const coast = (t, n, lift = 0) => {
  const p = coastPoint(t, n)
  return [p.x, roadLevel(1, t) + lift, p.z]
}
const roadSpot = (t) => {
  const p = coastPoint(t, N.oceanRoad + 1.9)
  const a = coastAxes(t)
  return { x: p.x, z: p.z, heading: Math.atan2(a.tx, a.tz) }
}
const view = (label, t, eyeT, eyeN, eyeY, lookT, lookN, lookY, extra = {}) => ({
  label, spot: roadSpot(t), eye: coast(eyeT, eyeN, eyeY), look: coast(lookT, lookN, lookY), fov: 62, ...extra,
})

export const REVAMP_VIEWS = {
  'copa-city': view('Waterfront toward city', 180, 180, 64, 2.4, 195, 113, 12),
  'copa-ocean': view('Waterfront toward ocean', 180, 180, 78, 2.6, 180, 12, 1),
  'copa-street': view('Copacabana street and facades', 310, 305, 95, 2.2, 360, 111, 4),
  'copa-traffic': view('Waterfront traffic', 310, 290, 87, 5, 365, 76, 1.6),
  'copa-bike': view('Player bike closeup', 180, 174, 81, 2.3, 180, 74.5, 1.2, { fov: 48 }),
  'beach-water': view('Waterline close up', 180, 170, 26, 0.2, 195, 6, -2.2, { fov: 55, foot: true }),
  'beach-sand': view('Beach sand among the umbrellas', 180, 172, 44, 0.6, 186, 28, -1.6, { fov: 55, foot: true }),
  'copa-person': view('Courier closeup', 180, 176, 79, 2.2, 180, 74.5, 1.4, { fov: 48, foot: true }),
  arpoador: {
    label: 'Pedra do Arpoador', spot: { x: -270, z: -22, heading: 0.9 },
    eye: [-266, 7, -16], look: [-150, 34, 115], fov: 62,
  },
  fort: {
    label: 'Forte de Copacabana', spot: { x: -24, z: -13, heading: 0.45 },
    eye: [-38, 6, -15], look: [25, 11, 83], fov: 58,
  },
  'night-street': view('Copacabana night street', 310, 305, 95, 2.2, 360, 111, 4, { time: 'night' }),
  'night-city': view('Waterfront toward city at night', 180, 180, 64, 2.4, 195, 113, 12, { time: 'night' }),
  // the hills (P3): Dois Irmãos from Ipanema's beach, Pão de Açúcar across Botafogo's cove, Corcovado over the Lagoa
  'dois-irmaos': {
    label: 'Dois Irmãos from Ipanema', spot: roadSpot(-700),
    eye: coast(-700, 8, 2.4), look: [-1800, 110, -260], fov: 55,
  },
  sugarloaf: {
    label: 'Pão de Açúcar from Botafogo', spot: { x: 1560, z: -860, heading: 2.4 },
    eye: [1530, 9, -820], look: [2060, 160, -70], fov: 50,
  },
  corcovado: {
    label: 'Corcovado over the Lagoa', spot: { x: -460, z: -470, heading: 3.1 },
    eye: [-460, 6, -480], look: [340, 260, -1480], fov: 55,
  },
  shops: { label: 'Copacabana shopfronts at street level', spot: { x: 388, z: -350, heading: 0 }, eye: [386, 4.5, -344], look: [401, 4.9, -362], fov: 58 },
  'night-shops': { label: 'Copacabana shopfronts at night', spot: { x: 388, z: -350, heading: 0 }, eye: [386, 4.5, -344], look: [401, 4.9, -362], fov: 58, time: 'night' },
  cantagalo: { label: 'Cantagalo, up a main street', spot: { x: -309.1, z: -318.3, heading: -2.67 }, eye: [-307.6, 41.4, -315.2], look: [-316, 42.2, -333], fov: 62 },
  vidigal: { label: 'Vidigal, up a main street', spot: { x: -1722.8, z: 76.4, heading: 2.21 }, eye: [-1725.6, 52.6, 78.6], look: [-1711, 53.4, 68], fov: 62 },
  cinelandia: {
    label: 'Cinelândia and the Theatro Municipal', spot: { x: 2700, z: -1866, heading: 3.4 },
    eye: [2688, 6, -1858], look: [2722, 12, -1905], fov: 58,
  },
  'shop-interior': {
    label: 'Shop interior near Copacabana', spot: roadSpot(180),
    eye: null, look: null, fov: 64, foot: true, shop: true,
  },
  route: {
    label: 'Scripted Copacabana streaming route', spot: roadSpot(60),
    eye: null, look: null, fov: 62, route: true,
  },
  // the same stretch driven for real in a car (Car.step, the car chase camera, the traffic about it)
  'car-route': {
    label: 'Scripted Copacabana car drive', spot: roadSpot(60),
    eye: null, look: null, fov: 62, carRoute: true,
  },
}

const query = new URLSearchParams(window.location.search)
export const revampViewId = query.get('revamp')
export const revampView = REVAMP_VIEWS[revampViewId] || null
const showStats = query.get('stats') === '1'
// `&gpu=0` leaves the GPU timer queries out (each result read is a round trip to Chrome's GPU process)
const gpuTiming = query.get('gpu') !== '0'
const ROUTE_START = 60
const ROUTE_END = 470
const ROUTE_SPEED = 11
// the car route: the eastbound lane next to the median, at a city speed, braking for whatever's ahead in it
const CAR_LANE = N.oceanRoad + 3.5 + 1.75
const CAR_SPEED = 14
const CAR_LOOK = 14
const wrapAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a))

const round = (n, places = 1) => Number(n.toFixed(places))
const percentile = (sorted, q) => sorted[Math.min(sorted.length - 1, Math.floor((sorted.length - 1) * q))]

const stat = (values) => {
  if (!values.length) return null
  const v = [...values].sort((a, b) => a - b)
  return { median: round(percentile(v, 0.5), 2), p95: round(percentile(v, 0.95), 2), p99: round(percentile(v, 0.99), 2) }
}

// GPU time per composer pass, from EXT_disjoint_timer_query_webgl2 (Chrome on the P0 MacBook has it).
// Queries can't nest, so each pass is timed on its own and the frame's GPU time is their sum; the
// sun's shadow map is drawn inside the scene pass, so frames that redrew it are flagged.
function gpuTimer(gl) {
  const gl2 = gl.getContext()
  const ext = gl2.getExtension?.('EXT_disjoint_timer_query_webgl2')
  if (!ext) return null
  const pending = []
  const open = new Map()
  const done = []
  let frame = 0
  let active = null
  return {
    begin(label) {
      if (active) return null
      const q = gl2.createQuery()
      gl2.beginQuery(ext.TIME_ELAPSED_EXT, q)
      active = { q, frame, label }
      return active
    },
    end(h) {
      if (!h) return
      gl2.endQuery(ext.TIME_ELAPSED_EXT)
      active = null
      pending.push(h)
      const f = open.get(h.frame) || { passes: {}, waiting: 0, closed: false, bad: false }
      f.waiting++
      open.set(h.frame, f)
    },
    // called once the frame's passes are all issued, with what else is known about it
    close(meta) {
      const f = open.get(frame)
      if (f) {
        Object.assign(f, meta)
        f.closed = true
        if (!f.waiting) open.delete(frame)
      }
      frame++
    },
    poll() {
      const disjoint = gl2.getParameter(ext.GPU_DISJOINT_EXT)
      while (pending.length && gl2.getQueryParameter(pending[0].q, gl2.QUERY_RESULT_AVAILABLE)) {
        const h = pending.shift()
        const ns = gl2.getQueryParameter(h.q, gl2.QUERY_RESULT)
        gl2.deleteQuery(h.q)
        const f = open.get(h.frame)
        if (!f) continue
        if (disjoint) f.bad = true
        f.passes[h.label] = (f.passes[h.label] || 0) + ns / 1e6
        if (--f.waiting === 0 && f.closed) {
          open.delete(h.frame)
          if (!f.bad && f.sample) {
            f.total = Object.values(f.passes).reduce((a, b) => a + b, 0)
            done.push(f)
            if (done.length > 3600) done.shift()
          }
        }
      }
    },
    frames: done,
  }
}

const passLabel = (pass, i) => {
  const effects = pass.effects?.map((e) => (e.name || e.constructor.name).replace(/Effect$/, '')).join('+')
  return `${i} ${effects || pass.name || 'pass'}`
}

function gpuReport(timer) {
  if (!timer) return { available: false }
  const frames = timer.frames
  const labels = [...new Set(frames.flatMap((f) => Object.keys(f.passes)))].sort()
  const passes = {}
  for (const l of labels) passes[l] = stat(frames.map((f) => f.passes[l] || 0))
  const redraw = frames.filter((f) => f.shadow)
  const scene = labels.find((l) => /Render/i.test(l))
  return {
    available: true,
    frames: frames.length,
    totalMs: stat(frames.map((f) => f.total)),
    passes,
    shadowRedraws: redraw.length,
    scenePassOnShadowRedraw: scene ? stat(redraw.map((f) => f.passes[scene] || 0)) : null,
    cpuMs: stat(frames.map((f) => f.cpu)),
  }
}

let lastCalibration = null
function report(samples, gl, viewId, quality, timer) {
  const ms = samples.map((s) => s.ms).sort((a, b) => a - b)
  const mean = ms.length ? ms.reduce((a, b) => a + b, 0) / ms.length : 0
  const last = samples.at(-1)
  return {
    view: viewId || 'free', quality, timeOfDay,
    viewport: [gl.domElement.clientWidth, gl.domElement.clientHeight],
    pixelRatio: gl.getPixelRatio(), userAgent: navigator.userAgent,
    frames: ms.length,
    frameIntervalMs: ms.length ? {
      median: round(percentile(ms, 0.5)), p95: round(percentile(ms, 0.95)),
      p99: round(percentile(ms, 0.99)), averageFps: round(1000 / mean),
      onePercentLowFps: round(1000 / percentile(ms, 0.99)),
    } : null,
    // These counts refer to the last completed render, not GPU execution time.
    render: last ? { calls: last.calls, triangles: last.triangles } : null,
    memory: { geometries: gl.info.memory.geometries, textures: gl.info.memory.textures },
    jsHeapMb: performance.memory ? round(performance.memory.usedJSHeapSize / 1048576) : null,
    gpu: gpuReport(timer),
    calibrationMs: lastCalibration,
    build: import.meta.env.MODE,
    capturedAt: new Date().toISOString(),
  }
}

// A fixed main-thread workload (float maths and short-lived objects, like a frame's), in ms. On the
// P0 MacBook it reads about CAL_NORMAL; runs while the machine is throttled or busy read 2x or more
// and every timing in them is inflated with it, so captures record it and reject slow runs.
export const CAL_NORMAL = 265
let calSink = 0
function calibrate() {
  const t0 = performance.now()
  let acc = 0
  for (let i = 0; i < 3e6; i++) {
    const p = { x: Math.sin(i * 0.001), z: Math.cos(i * 0.002) }
    acc += Math.sqrt(p.x * p.x + p.z * p.z)
  }
  const arr = new Float64Array(1 << 16)
  for (let k = 0; k < 40; k++) for (let i = 0; i < arr.length; i++) arr[i] = arr[(i * 7) & 0xffff] * 0.5 + i
  calSink += acc + arr[3]
  return round(performance.now() - t0)
}

function downloadJson(value) {
  const blob = new Blob([JSON.stringify(value, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `revamp-${value.view}-${Date.now()}.json`
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export default function RevampHarness({ quality, composer }) {
  const { gl, scene, get } = useThree()
  const timer = useRef(null)
  const frameStart = useRef(0)
  const shadowDrawn = useRef(false)
  const carPhase = useRef(0)
  const carDone = useRef(false)
  const qualityRef = useRef(quality)
  qualityRef.current = quality
  const samples = useRef([])
  const phase = useRef(0)
  const roomView = useRef(null)
  const look = useRef(new THREE.Vector3())
  const overlay = useRef(null)
  const lastOverlay = useRef(0)
  const routeElapsed = useRef(0)
  const routePosition = useRef(ROUTE_START)

  useEffect(() => {
    const previousMute = game.muted
    const previousAutoReset = gl.info.autoReset
    gl.info.autoReset = false // count the scene and all composer passes together
    if (revampView) {
      keys.clear()
      setTimeOfDay(query.get('time') === 'night' ? 'night' : query.get('time') === 'day' ? 'day' : revampView.time || 'day')
      startRide()
      game.travel = revampView.spot
      game.muted = true // no live radio or audio variation during captures
    }
    if (showStats) {
      const el = document.createElement('div')
      el.style.cssText = 'position:fixed;top:10px;left:10px;z-index:99999;padding:9px 11px;color:#fff;background:#101820dc;font:12px/1.45 monospace;white-space:pre;pointer-events:none;border-radius:5px'
      document.body.appendChild(el)
      overlay.current = el
    }
    timer.current = gpuTiming ? gpuTimer(gl) : null
    const shadowMap = gl.shadowMap
    const drawShadow = shadowMap.render
    const shadowCpu = []
    shadowMap.render = function (...args) {
      if (!(this.enabled && (this.autoUpdate || this.needsUpdate))) return drawShadow.apply(this, args)
      shadowDrawn.current = true
      const t0 = performance.now()
      try { return drawShadow.apply(this, args) } finally { shadowCpu.push(round(performance.now() - t0, 2)) }
    }
    window.__revamp = {
      views: Object.keys(REVAMP_VIEWS),
      // time the fixed workload (best of three, so one GC doesn't count); recorded in the report
      calibrate: () => (lastCalibration = Math.min(calibrate(), calibrate(), calibrate())),
      get routeDone() {
        return (!!revampView?.route && routeElapsed.current >= (ROUTE_END - ROUTE_START) / ROUTE_SPEED) ||
          (!!revampView?.carRoute && carDone.current)
      },
      scene, gl,
      // main-thread ms of each shadow map redraw since load (Lights.jsx redraws it every 64 m)
      shadowCpu: () => shadowCpu.slice(),
      report: () => report(samples.current, gl, revampViewId, qualityRef.current, timer.current),
      download: () => downloadJson(report(samples.current, gl, revampViewId, qualityRef.current, timer.current)),
      // main-thread time of every useFrame callback over `seconds` (the composer's render is one of them),
      // in ms per frame, each named by the start of its source (the profiling build keeps names)
      frameCosts: async (seconds = 10, top = 25) => {
        const subs = get().internal.subscribers
        const cost = new Map()
        const wrapped = []
        for (const sub of subs) {
          const fn = sub.ref.current
          const label = `p${sub.priority} ${fn.toString().replace(/\s+/g, ' ').slice(0, 110)}`
          const timed = function (...args) {
            const t0 = performance.now()
            try { return fn.apply(this, args) } finally { cost.set(label, (cost.get(label) || 0) + performance.now() - t0) }
          }
          sub.ref.current = timed
          wrapped.push([sub, fn, timed])
        }
        let frames = 0
        const count = () => { frames++; if (live) requestAnimationFrame(count) }
        let live = true
        requestAnimationFrame(count)
        await new Promise((r) => setTimeout(r, seconds * 1000))
        live = false
        for (const [sub, fn, timed] of wrapped) if (sub.ref.current === timed) sub.ref.current = fn
        const total = [...cost.values()].reduce((a, b) => a + b, 0)
        return {
          frames, msPerFrame: round(total / frames, 2),
          callbacks: [...cost].sort((a, b) => b[1] - a[1]).slice(0, top).map(([k, ms]) => `${(ms / frames).toFixed(2)} ms  ${k}`),
        }
      },
      // materials whose shader program three.js re-resolves while rendering (getParameters and a
      // cache key string per draw, when a material's state doesn't match the object it's drawn
      // with: instanced or not, shadows, fog, a version bump): calls per frame, by material
      programChurn: async (seconds = 5) => {
        const counts = new Map()
        const wrapped = []
        scene.traverse((o) => {
          for (const m of [].concat(o.material || [])) {
            if (wrapped.some(([x]) => x === m)) continue
            const own = Object.prototype.hasOwnProperty.call(m, 'customProgramCacheKey')
            const fn = m.customProgramCacheKey
            m.customProgramCacheKey = function () {
              counts.set(m, (counts.get(m) || 0) + 1)
              return fn.call(this)
            }
            wrapped.push([m, own, fn])
          }
        })
        let frames = 0, live = true
        const count = () => { frames++; if (live) requestAnimationFrame(count) }
        requestAnimationFrame(count)
        await new Promise((r) => setTimeout(r, seconds * 1000))
        live = false
        for (const [m, own, fn] of wrapped) { if (own) m.customProgramCacheKey = fn; else delete m.customProgramCacheKey }
        const users = (m) => {
          const out = []
          scene.traverse((o) => { if ([].concat(o.material || []).includes(m)) out.push(`${o.type}${o.isInstancedMesh ? '' : ''}${o.receiveShadow ? '+rs' : ''}${o.castShadow ? '+cs' : ''}`) })
          const tally = {}
          for (const u of out) tally[u] = (tally[u] || 0) + 1
          return Object.entries(tally).map(([k, c]) => `${k}×${c}`).join(' ')
        }
        return {
          frames,
          materials: [...counts].sort((a, b) => b[1] - a[1]).slice(0, 25).map(([m, c]) => `${(c / frames).toFixed(1)}/frame ${m.type} '${m.name}' v${m.version} used by ${users(m)}`),
        }
      },
      // the frames longer than `over` ms in the next `seconds`: their interval, and the useFrame
      // callbacks (and the composer's render, under 'composer') that took more than 2 ms of it. A
      // long interval the callbacks don't account for is outside them: garbage collection, the HUD.
      spikes: async (seconds = 30, over = 60) => {
        const subs = get().internal.subscribers
        let cur = new Map()
        const wrapped = []
        const timeIt = (label, fn) => function (...args) {
          const t0 = performance.now()
          try { return fn.apply(this, args) } finally { cur.set(label, (cur.get(label) || 0) + performance.now() - t0) }
        }
        for (const sub of subs) {
          const fn = sub.ref.current
          const label = `p${sub.priority} ${fn.toString().replace(/[^A-Za-z0-9_.( ]+/g, ' ').replace(/\s+/g, ' ').slice(0, 70)}`
          const timed = timeIt(label, fn)
          sub.ref.current = timed
          wrapped.push([sub, fn, timed])
        }
        const out = []
        let last = performance.now(), live = true
        const t0 = last
        const tick = () => {
          const now = performance.now()
          if (now - last > over) {
            const parts = [...cur].filter(([, ms]) => ms > 2).sort((a, b) => b[1] - a[1]).map(([k, ms]) => `${ms.toFixed(1)} ${k}`)
            const sum = [...cur.values()].reduce((a, b) => a + b, 0)
            out.push({ at: round((last - t0) / 1000, 1), ms: round(now - last), callbacks: round(sum), parts })
          }
          cur = new Map()
          last = now
          if (live) requestAnimationFrame(tick)
        }
        requestAnimationFrame(tick)
        await new Promise((r) => setTimeout(r, seconds * 1000))
        live = false
        for (const [sub, fn, timed] of wrapped) if (sub.ref.current === timed) sub.ref.current = fn
        return out
      },
      // what each part of the scene costs the main thread: every top-level group (named by its
      // largest meshes' materials) hidden in turn for `seconds`, the composer's useFrame time
      // (scene traversal, culling, state and uniform setup, draw calls) compared with all shown
      sweep: async (seconds = 3, min = 8) => {
        // the composer's render (scene traversal, culling, state and uniform setup, draw calls, passes)
        const comp = composer?.current
        if (!comp) return 'composer not found'
        const render = comp.render
        let ms = 0, frames = 0
        comp.render = function (...args) {
          const t0 = performance.now()
          try { return render.apply(this, args) } finally { ms += performance.now() - t0; frames++ }
        }
        const measure = async () => {
          await new Promise((r) => setTimeout(r, 600))
          ms = 0; frames = 0
          await new Promise((r) => setTimeout(r, seconds * 1000))
          return frames ? ms / frames : 0
        }
        const groups = []
        const describe = (o) => {
          let meshes = 0, draws = 0
          const names = new Map()
          o.traverse((m) => {
            if (!m.isMesh && !m.isLine && !m.isPoints) return
            meshes++
            if (m.visible) draws++
            for (const mat of [].concat(m.material)) {
              const k = mat.name || mat.type
              names.set(k, (names.get(k) || 0) + 1)
            }
          })
          const top = [...names].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, c]) => `${k}×${c}`).join(' ')
          return { meshes, draws, label: `${o.name || o.type} [${top}]` }
        }
        // top-level groups, opening any that holds most of the scene (R3F's wrapper groups)
        const total = describe(scene).meshes
        const visit = (o) => {
          for (const child of o.children) {
            if (!child.visible) continue
            const d = describe(child)
            if (d.meshes > total * 0.3 && child.children.length > 1) visit(child)
            else if (d.meshes >= min) groups.push([child, d])
          }
        }
        visit(scene)
        const base = await measure()
        const out = []
        for (const [child, d] of groups) {
          child.visible = false
          const without = await measure()
          child.visible = true
          out.push({ saves: round(base - without, 2), meshes: d.meshes, label: d.label })
        }
        comp.render = render
        out.sort((a, b) => b.saves - a.saves)
        return { composerMs: round(base, 2), groups: out }
      },
      // what the renderer walks every frame: objects in the scene graph, meshes (visible ones,
      // instanced ones and their instances), distinct materials, compiled shader programs
      census: () => {
        let objects = 0, meshes = 0, visible = 0, instanced = 0, instances = 0
        const materials = new Set()
        scene.traverse((o) => {
          objects++
          if (!o.isMesh && !o.isLine && !o.isPoints) return
          meshes++
          if (o.visible) visible++
          if (o.isInstancedMesh) { instanced++; instances += o.count }
          for (const m of [].concat(o.material)) materials.add(m)
        })
        return { objects, meshes, visible, instanced, instances, materials: materials.size, programs: gl.info.programs?.length }
      },
      // JS sampling profile of the main thread for `seconds` (the profiling build serves the
      // Document-Policy header this needs): the functions with the most samples on top of the stack
      // (self) and anywhere in it (total), as % of samples
      cpuProfile: async (seconds = 10, top = 30) => {
        if (typeof Profiler === 'undefined') return 'JS self-profiling unavailable (serve with npm run preview:profile)'
        const profiler = new Profiler({ sampleInterval: 5, maxBufferSize: 200000 })
        await new Promise((r) => setTimeout(r, seconds * 1000))
        const trace = await profiler.stop()
        const name = (id) => {
          const f = trace.frames[id]
          return `${f.name || '(anonymous)'}${f.line != null ? `:${f.line}` : ''}`
        }
        const self = new Map(), total = new Map()
        let n = 0
        for (const s of trace.samples) {
          if (s.stackId == null) continue
          n++
          let id = s.stackId, first = true
          const seen = new Set()
          while (id != null) {
            const st = trace.stacks[id], k = name(st.frameId)
            if (first) self.set(k, (self.get(k) || 0) + 1)
            if (!seen.has(k)) { seen.add(k); total.set(k, (total.get(k) || 0) + 1) }
            first = false
            id = st.parentId
          }
        }
        const pct = (m) => [...m].sort((a, b) => b[1] - a[1]).slice(0, top).map(([k, c]) => `${(100 * c / n).toFixed(1)}% ${k}`)
        return { samples: n, idle: trace.samples.length - n, self: pct(self), total: pct(total) }
      },
      clear: () => {
        samples.current.length = 0
        if (timer.current) timer.current.frames.length = 0
      },
      restartRoute: () => {
        if (!revampView?.route || !game.teleport) return false
        routeElapsed.current = 0
        routePosition.current = ROUTE_START
        const spot = roadSpot(ROUTE_START)
        game.teleport(spot.x, spot.z, spot.heading)
        samples.current.length = 0
        if (timer.current) timer.current.frames.length = 0
        return true
      },
    }
    return () => {
      overlay.current?.remove()
      delete window.__revamp
      shadowMap.render = drawShadow
      touchInput.throttle = touchInput.brake = false
      touchInput.steer = 0
      game.muted = previousMute
      gl.info.autoReset = previousAutoReset
    }
  }, [gl])

  useFrame(() => {
    frameStart.current = performance.now()
    shadowDrawn.current = false
    const t = timer.current
    if (!t) return
    t.poll()
    // time every composer pass (wrapped again when the composer rebuilds them, e.g. on a quality change)
    const passes = composer?.current?.passes || []
    passes.forEach((pass, i) => {
      if (pass.__timed === i) return
      const render = pass.__render || pass.render
      pass.__render = render
      pass.__timed = i
      const label = passLabel(pass, i)
      pass.render = function (...args) {
        const h = t.begin(label)
        try {
          return render.apply(this, args)
        } finally {
          t.end(h)
        }
      }
    })
  }, -1000)

  useFrame(() => gl.info.reset(), -1)

  // the car route: into a car at the start, then steered along the lane by a look-ahead point,
  // held near CAR_SPEED, braking for any vehicle in the lane ahead, until ROUTE_END
  const driveCar = () => {
    if (carPhase.current === 0 && game.devCar) {
      const p = coastPoint(ROUTE_START, CAR_LANE)
      const a = coastAxes(ROUTE_START)
      if (game.devCar(p.x, p.z, Math.atan2(a.tx, a.tz))) carPhase.current = 1
      return
    }
    if (carPhase.current === 1 && game.inCar) {
      carPhase.current = 2
      samples.current.length = 0
      if (timer.current) timer.current.frames.length = 0
    }
    if (carPhase.current !== 2 || !game.car) return
    const car = game.car
    const c = toCoast(car.x, car.z)
    if (c.t >= ROUTE_END) {
      carDone.current = true
      touchInput.throttle = false
      touchInput.brake = true
      touchInput.steer = 0
      return
    }
    const aim = coastPoint(c.t + CAR_LOOK, CAR_LANE)
    const err = wrapAngle(Math.atan2(aim.x - car.x, aim.z - car.z) - car.heading)
    const fx = Math.sin(car.heading), fz = Math.cos(car.heading)
    let blocked = false
    for (const v of currentTraffic()?.vehicles || []) {
      const dx = v.x - car.x, dz = v.z - car.z
      const along = dx * fx + dz * fz, across = Math.abs(dx * fz - dz * fx)
      if (along > 0 && along < 18 && across < 2.2) {
        blocked = true
        break
      }
    }
    touchInput.steer = Math.max(-1, Math.min(1, -err * 3))
    touchInput.throttle = !blocked && car.speed < CAR_SPEED
    touchInput.brake = blocked || car.speed > CAR_SPEED + 3
  }

  useFrame(({ camera: activeCamera }, dt) => {
    if (revampView) {
      if (revampView.carRoute && game.phase === 'riding' && !game.travel && !game.respawn) driveCar()
      if (revampView.route && game.phase === 'riding' && !game.travel && game.teleport) {
        routeElapsed.current = Math.min((ROUTE_END - ROUTE_START) / ROUTE_SPEED, routeElapsed.current + Math.min(dt, 0.1))
        const t = Math.min(ROUTE_END, ROUTE_START + routeElapsed.current * ROUTE_SPEED)
        if (t - routePosition.current >= 4) {
          const spot = roadSpot(t)
          game.teleport(spot.x, spot.z, spot.heading)
          routePosition.current = t
        }
        roomView.current = {
          eye: coast(t - 11, 84, 4),
          look: coast(t + 16, 77, 1.8),
        }
      }
      if (revampView.foot && phase.current === 0 && game.phase === 'riding' && !game.travel && !game.respawn) {
        game.footToggle = true
        phase.current = 1
      }
      if (revampView.shop && phase.current === 1 && game.onFoot && game.teleport && window.__interiors?.rooms?.length) {
        const near = coastPoint(180, N.end + 20)
        const rooms = window.__interiors.rooms
        const room = rooms.reduce((best, r) => {
          const d = (r.x - near.x) ** 2 + (r.z - near.z) ** 2
          return !best || d < best.d ? { room: r, d } : best
        }, null).room
        const at = roomToWorld(room, room.W / 2, 0, Math.min(2, room.D / 3))
        game.teleport(at.x, at.z, room.ry + Math.PI)
        const p = roomToWorld(room, room.W / 2, 1.6, 0.8)
        const q = roomToWorld(room, room.W / 2, 1.5, Math.min(room.D - 1, 4))
        roomView.current = { eye: [p.x, p.y, p.z], look: [q.x, q.y, q.z] }
        phase.current = 2
      }
      const v = roomView.current || revampView
      if (v.eye) {
        activeCamera.position.fromArray(v.eye)
        look.current.fromArray(v.look)
        activeCamera.up.set(0, 1, 0)
        activeCamera.lookAt(look.current)
        if (activeCamera.fov !== revampView.fov || activeCamera.near !== 0.1) {
          activeCamera.fov = revampView.fov
          activeCamera.near = 0.1
          activeCamera.updateProjectionMatrix()
        }
      }
    }
  })

  // EffectComposer renders at priority 1. Read counters after it has finished.
  useFrame((_, dt) => {
    const routeDone = (revampView?.route && routeElapsed.current >= (ROUTE_END - ROUTE_START) / ROUTE_SPEED) ||
      (revampView?.carRoute && (carPhase.current !== 2 || carDone.current))
    const sample = !document.hidden && !routeDone && dt > 0 && dt < 0.25
    timer.current?.close({ sample, shadow: shadowDrawn.current, cpu: performance.now() - frameStart.current })
    if (sample) {
      const all = samples.current
      all.push({ ms: dt * 1000, calls: gl.info.render.calls, triangles: gl.info.render.triangles })
      if (all.length > 3600) all.shift()
    }
    if (overlay.current && performance.now() - lastOverlay.current > 500) {
      const r = report(samples.current, gl, revampViewId, qualityRef.current, timer.current)
      const g = r.gpu.available ? `\nGPU ${r.gpu.totalMs?.median ?? '—'} ms median · CPU ${r.gpu.cpuMs?.median ?? '—'} ms` : ''
      overlay.current.textContent = `${r.view} · ${r.quality} · ${r.timeOfDay}\n${r.frameIntervalMs?.averageFps ?? '—'} FPS avg · p95 ${r.frameIntervalMs?.p95 ?? '—'} ms\n${r.render?.calls ?? '—'} calls · ${r.render?.triangles ?? '—'} triangles\n${r.memory.geometries} geos · ${r.memory.textures} textures${g}`
      lastOverlay.current = performance.now()
    }
  }, 2)
  return null
}
