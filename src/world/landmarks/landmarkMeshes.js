// Draws the landmarks planned in landmarks.js: the cable car's stations, cables and glass cabins; the rack
// railway's track (rails, rack and sleepers on a ballast bed, piers where it crosses a hollow, portals where it
// goes into the hill), its stations, the lift and the red two-car train; the Christ's terrace, pedestal and statue;
// railings, steps and coin binoculars. Low-poly and flat-shaded, vertex-coloured parts merged per material.
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { part } from '../propParts.js'
import { CORCOVADO } from '../terrain.js'
import { terrainAt as heightAt } from '../terrainGrid.js'
import { onTimeChange } from '../env.js'
import { CABIN, TRAIN, TERRACE, trackAt } from './landmarks.js'

const C = {
  concrete: '#d9d4c9', plinth: '#a39b8e', roof: '#ece8df', fascia: '#d2582c', floor: '#8d8a84', iron: '#2b2f33',
  stone: '#cfc6b6', paving: '#d8d0c0', rail: '#5b5f63', rack: '#44474a', sleeper: '#8f877a', ballast: '#7a7468',
  red: '#c8312b', white: '#f1efe9', glassDark: '#26323b', grey: '#5a5d61', orange: '#e3742d', viewer: '#3a6f8f',
}

const flat = () => new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.85, metalness: 0 })
const glass = () => new THREE.MeshStandardMaterial({ color: '#a9d2e4', transparent: true, opacity: 0.32, roughness: 0.1, metalness: 0.2, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true })

function box(list, w, h, d, color, pose) { list.push(part(new THREE.BoxGeometry(w, h, d), color, 0, pose)) }
function mesh(list, material) {
  if (!list.length) return null
  const m = new THREE.Mesh(mergeGeometries(list), material)
  m.castShadow = m.receiveShadow = true
  return m
}

/** A bar from a to b (world points), `w` thick: yawed and pitched to lie along the line. */
function bar(list, a, b, w, h, color) {
  const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, len = Math.hypot(dx, dz)
  const l3 = Math.hypot(len, dy)
  if (l3 < 1e-3) return
  box(list, l3, h, w, color, { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: (a.z + b.z) / 2, ry: Math.atan2(-dz, dx), rz: Math.atan2(dy, len) })
}

/** A rectangular rail along a path (points with y), offset `o` across it, `w` wide, from y0 to y1 over the path: top and both sides. */
function tube(list, pts, o, w, y0, y1, color) {
  const pos = []
  const corner = (i, side, top) => {
    const p = pts[i], q = pts[Math.min(pts.length - 1, i + 1)], r = pts[Math.max(0, i - 1)]
    const dx = q.x - r.x, dz = q.z - r.z, l = Math.hypot(dx, dz) || 1
    const lx = -dz / l, lz = dx / l, off = o + side * w / 2
    return [p.x + lx * off, p.y + (top ? y1 : y0), p.z + lz * off]
  }
  const quad = (a, b, c, d) => pos.push(...a, ...b, ...c, ...a, ...c, ...d)
  for (let i = 0; i < pts.length - 1; i++) {
    const L0 = corner(i, -1, true), R0 = corner(i, 1, true), L1 = corner(i + 1, -1, true), R1 = corner(i + 1, 1, true)
    const l0 = corner(i, -1, false), r0 = corner(i, 1, false), l1 = corner(i + 1, -1, false), r1 = corner(i + 1, 1, false)
    quad(L0, L1, R1, R0) // top
    quad(l0, l1, L1, L0) // one side
    quad(R0, R1, r1, r0) // the other
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.computeVertexNormals()
  const n = pos.length / 3, c = new THREE.Color(color), col = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) col.set([c.r, c.g, c.b], i * 3)
  g.setAttribute('color', new THREE.BufferAttribute(col, 3))
  g.setAttribute('aTint', new THREE.BufferAttribute(new Float32Array(n), 1))
  list.push(g)
}

// ---- the cable car ------------------------------------------------------------------------------

function stationParts(s, list) {
  const { L, W, H, ry } = s
  const at = (u, y, v) => ({ x: s.x + s.f.x * u - s.f.z * v, y: s.y + y, z: s.z + s.f.z * u + s.f.x * v, ry })
  // the plinth down to the lowest ground under it
  let low = s.y
  for (const u of [-0.5, 0, 0.5]) for (const v of [-0.5, 0, 0.5]) low = Math.min(low, heightAt(s.x + s.f.x * u * L - s.f.z * v * W, s.z + s.f.z * u * L + s.f.x * v * W))
  const drop = s.y - low + 1
  box(list, L, drop, W, C.plinth, at(0, -drop / 2, 0))
  box(list, L - 0.2, 0.08, W - 0.2, C.floor, at(0, 0.0, 0))
  const t = 0.4
  const frontSign = Math.sign(s.front.x * -s.f.z + s.front.z * s.f.x)
  for (const side of [-1, 1]) {
    const v = side * (W / 2 - t / 2)
    if (s.open === 'front' && side === frontSign) {
      // columns along the open front
      for (let u = -L / 2 + 0.4; u <= L / 2 - 0.3; u += L / 4) box(list, 0.5, H, 0.5, C.concrete, at(u, H / 2, v))
    } else {
      box(list, L, H * 0.45, t, C.concrete, at(0, H * 0.225, v))
      box(list, L, H * 0.2, t, C.concrete, at(0, H * 0.9, v))
      // a glazed band between
      box(list, L - 0.2, H * 0.35, t * 0.5, C.glassDark, at(0, H * 0.625, v))
    }
  }
  for (const end of [-1, 1]) {
    if (s.open === 'end' && end === 1) {
      box(list, t, H * 0.25, W, C.concrete, at(end * (L / 2 - t / 2), H * 0.875, 0)) // a lintel over the open end
      continue
    }
    // the ends the cables come through: an opening from 2 m up
    const u = end * (L / 2 - t / 2)
    box(list, t, 2, W, C.concrete, at(u, 1, 0))
    box(list, t, H - 2, 1.4, C.concrete, at(u, 1 + H / 2, W / 2 - 0.7))
    box(list, t, H - 2, 1.4, C.concrete, at(u, 1 + H / 2, -W / 2 + 0.7))
  }
  box(list, L + 1.6, 0.5, W + 1.6, C.roof, at(0, H + 0.25, 0))
  box(list, L + 1.7, 0.35, W + 1.7, C.fascia, at(0, H - 0.1, 0))
  // the cable machinery on the roof
  box(list, L * 0.3, 1.6, W * 0.4, C.grey, at(0, H + 1.3, 0))
}

/** One cabin, centred, +z along its way: [opaque parts, glass]. */
export function cabinGeometry() {
  const list = [], { w, l, h, hang } = CABIN
  box(list, w, 0.25, l, C.grey, { y: -h / 2 + 0.12 })
  box(list, w + 0.1, 0.3, l + 0.1, C.white, { y: h / 2 - 0.15 })
  box(list, w + 0.14, 0.28, l + 0.14, C.orange, { y: h / 2 - 0.42 })
  box(list, w + 0.14, 0.3, l + 0.14, C.orange, { y: -h / 2 + 0.3 })
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(list, 0.16, h, 0.16, C.orange, { x: sx * (w / 2 - 0.05), z: sz * (l / 2 - 0.05) })
  // the hanger up to the carriage on the cable
  box(list, 0.2, hang, 0.2, C.iron, { y: h / 2 + hang / 2 })
  box(list, 0.2, 0.2, 1.6, C.iron, { y: h / 2 + 0.1 })
  box(list, 0.7, 0.55, 2.4, C.grey, { y: h / 2 + hang })
  const g = new THREE.BoxGeometry(w - 0.12, h - 0.6, l - 0.12)
  return [mergeGeometries(list), g]
}

function cableLines(b) {
  const pos = []
  for (const span of b.spans) {
    for (const lane of [-1, 1]) for (const rope of [-0.35, 0.35, 0]) {
      const o = lane * CABIN.lane + rope, drop = rope === 0 ? 0.5 : 0
      let prev = null
      for (let k = 0; k <= 32; k++) {
        const u = k / 32
        const p = [span.a.x + (span.b.x - span.a.x) * u + span.lat.x * o, span.a.y + (span.b.y - span.a.y) * u - span.sag * 4 * u * (1 - u) + 0.3 - drop, span.a.z + (span.b.z - span.a.z) * u + span.lat.z * o]
        if (prev) pos.push(...prev, ...p)
        prev = p
      }
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  return new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: '#1d1d1d' }))
}

// ---- railings, steps, binoculars ----------------------------------------------------------------

function railingParts(rails, list) {
  for (const { a, b } of rails) {
    const len = Math.hypot(b.x - a.x, b.z - a.z)
    const n = Math.max(1, Math.round(len / 1.6))
    for (let k = 0; k <= n; k++) {
      const t = k / n
      box(list, 0.07, 1.1, 0.07, C.iron, { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t + 0.55, z: a.z + (b.z - a.z) * t })
    }
    for (const y of [1.08, 0.55]) bar(list, { x: a.x, y: a.y + y, z: a.z }, { x: b.x, y: b.y + y, z: b.z }, 0.06, 0.06, C.iron)
  }
}

function viewerParts(viewers, list) {
  for (const v of viewers) {
    box(list, 0.12, 1.0, 0.12, C.viewer, { x: v.x, y: v.y + 0.5, z: v.z })
    box(list, 0.32, 0.34, 0.55, C.viewer, { x: v.x, y: v.y + 1.15, z: v.z, ry: v.ry, rx: -0.2 })
    box(list, 0.36, 0.12, 0.12, C.iron, { x: v.x + Math.sin(v.ry) * 0.3, y: v.y + 1.2, z: v.z + Math.cos(v.ry) * 0.3, ry: v.ry })
  }
}

// ---- the railway ---------------------------------------------------------------------------------

function trackParts(trem, list) {
  const t = trem.track
  // the ballast bed and the rails, with the rack between them
  tube(list, t, 0, 2.6, -0.45, -0.15, C.ballast)
  for (const o of [-0.5, 0.5]) tube(list, t, o, 0.08, -0.05, 0.1, C.rail)
  tube(list, t, 0, 0.14, -0.05, 0.13, C.rack)
  // sleepers, a metre apart
  const p = {}
  for (let s = 0.5; s < trem.length; s += 1) {
    trackAt(trem, s, p)
    box(list, 2.0, 0.12, 0.24, C.sleeper, { x: p.x, y: p.y - 0.1, z: p.z, ry: Math.atan2(-p.dz, p.dx) + Math.PI / 2 })
  }
  // piers where it crosses a hollow, portals where it goes into the hill
  let wasIn = false
  for (let s = 4; s < trem.length - 4; s += 2) {
    trackAt(trem, s, p)
    const g = heightAt(p.x, p.z)
    const above = p.y - 0.45 - g
    if (above > 1.5 && Math.round(s) % 10 === 0) box(list, 0.9, above + 1, 2.2, C.concrete, { x: p.x, y: g + (above - 1) / 2, z: p.z, ry: Math.atan2(-p.dz, p.dx) })
    const inside = g - p.y > 3.2
    if (inside !== wasIn) {
      const ry = Math.atan2(-p.dz, p.dx) + Math.PI / 2
      const lx = -p.dz, lz = p.dx
      for (const side of [-1, 1]) box(list, 0.8, 4.6, 0.8, C.stone, { x: p.x + lx * side * 2.1, y: p.y + 1.9, z: p.z + lz * side * 2.1, ry })
      box(list, 5.2, 1.2, 0.9, C.stone, { x: p.x, y: p.y + 4.6, z: p.z, ry })
      box(list, 7, 3, 1.2, C.stone, { x: p.x, y: p.y + 6.4, z: p.z, ry }) // the headwall above
      wasIn = inside
    }
  }
}

function platformParts(p, list, roofed = true) {
  const g = heightAt(p.x, p.z)
  const drop = Math.max(1, p.y - g + 1)
  box(list, p.L, drop, p.W, C.stone, { x: p.x, y: p.y - drop / 2, z: p.z, ry: p.ry })
  box(list, p.L, 0.06, 0.35, '#e8c341', { x: p.x - p.lat.x * (p.W / 2 - 0.3), y: p.y + 0.01, z: p.z - p.lat.z * (p.W / 2 - 0.3), ry: p.ry }) // the yellow edge line
  if (!roofed) return
  // a canopy over the platform and the track
  const cx = p.x - p.lat.x * 1.8, cz = p.z - p.lat.z * 1.8
  box(list, p.L, 0.3, p.W + 4.4, C.roof, { x: cx, y: p.y + 4.3, z: cz, ry: p.ry })
  box(list, p.L + 0.1, 0.3, p.W + 4.5, C.red, { x: cx, y: p.y + 4.0, z: cz, ry: p.ry })
  for (let u = -p.L / 2 + 1; u <= p.L / 2 - 1; u += (p.L - 2) / 4) {
    box(list, 0.3, 4.2, 0.3, C.iron, { x: p.x + p.f.x * u + p.lat.x * (p.W / 2 - 0.4), y: p.y + 2.1, z: p.z + p.f.z * u + p.lat.z * (p.W / 2 - 0.4) })
  }
}

/** One car of the train, +z forward (uphill), its floor's middle at the origin: [body, glass]. */
export function carGeometry() {
  const list = [], { w, h, car } = TRAIN
  box(list, w, 1.2, car, C.red, { y: 0.4 })
  box(list, w + 0.04, 0.2, car - 0.2, C.white, { y: 1.08 })
  box(list, w, 0.45, car, C.red, { y: h - 0.5 })
  box(list, w - 0.1, 0.3, car - 0.1, C.white, { y: h - 0.12 })
  for (const sx of [-1, 1]) for (let k = 0; k <= 4; k++) box(list, 0.1, 1.25, 0.18, C.red, { x: sx * (w / 2 - 0.02), y: 1.82, z: -car / 2 + 0.2 + k * (car - 0.4) / 4 })
  // the bogies, the pantograph
  for (const sz of [-1, 1]) box(list, w - 0.5, 0.5, 2.2, C.iron, { y: -0.3, z: sz * car * 0.33 })
  box(list, 1.2, 0.12, 0.12, C.iron, { y: h + 0.5, z: -1 })
  box(list, 0.1, 0.8, 0.1, C.iron, { y: h + 0.15, z: -1, rx: 0.5 })
  const g = new THREE.BoxGeometry(w - 0.04, 1.2, car - 0.3).translate(0, 1.6, 0)
  return [mergeGeometries(list), g]
}

// ---- the Christ ----------------------------------------------------------------------------------

/** The statue: the robe, the arms spread wide with their hanging sleeves, the bowed head; about 30 m at scale 1. */
function statueGeometry() {
  const list = []
  const prof = [[3.3, 0], [3.1, 3], [2.7, 8], [2.35, 13], [2.05, 18], [2.25, 21], [2.5, 23.4], [1.7, 24.8], [0.65, 25.4]].map(([r, y]) => new THREE.Vector2(r, y))
  const robe = new THREE.LatheGeometry(prof, 10).scale(1, 1, 0.72)
  list.push(part(robe, C.white, 0))
  for (const side of [-1, 1]) {
    // the arm, tapering to the wrist
    const arm = new THREE.CylinderGeometry(0.5, 1.05, 11.2, 6).rotateZ(Math.PI / 2)
    list.push(part(arm, C.white, 0, { x: side * 7.6, y: 23.4 }))
    // the sleeve hanging under it
    const sleeve = new THREE.BoxGeometry(7.5, 2.2, 0.45)
    list.push(part(sleeve, C.white, 0, { x: side * 6.2, y: 22.2, rz: side * 0.08 }))
    list.push(part(new THREE.BoxGeometry(1.3, 0.45, 0.95), C.white, 0, { x: side * 13.7, y: 23.3 }))
  }
  list.push(part(new THREE.CylinderGeometry(0.6, 0.7, 1.2, 6), C.white, 0, { y: 25.9 }))
  list.push(part(new THREE.IcosahedronGeometry(1.25, 1).scale(0.92, 1.18, 1), C.white, 0, { y: 27.5, z: 0.15, rx: 0.18 }))
  return mergeGeometries(list)
}

function terraceParts(trem, list) {
  const T = TERRACE, R = T.half / Math.cos(Math.PI / 8)
  const oct = new THREE.CylinderGeometry(R, R + 1.5, 20, 8, 1).rotateY(Math.PI / 8)
  list.push(part(oct, C.paving, 0, { x: CORCOVADO.x, y: T.top - 10, z: CORCOVADO.z }))
  // the art deco pedestal, stepped
  const P = T.pedestal
  box(list, P * 2 + 1.4, 1.2, P * 2 + 1.4, C.stone, { x: CORCOVADO.x, y: T.top + 0.6, z: CORCOVADO.z })
  box(list, P * 2, 8.6, P * 2, C.stone, { x: CORCOVADO.x, y: T.top + 5.5, z: CORCOVADO.z })
  box(list, P * 2 + 0.8, 1, P * 2 + 0.8, C.stone, { x: CORCOVADO.x, y: T.top + 10.3, z: CORCOVADO.z })
  // the chapel's door in the pedestal's foot, facing the terrace's open side
  box(list, 2, 3, 0.2, C.glassDark, { x: CORCOVADO.x - P - 0.02, y: T.top + 2.7, z: CORCOVADO.z, ry: Math.PI / 2 })
  // the lift: a tower from the top platform to over the terrace, a bridge across
  const L = trem.lift, h = L.top + 3 - L.bottom
  box(list, 4, h, 4, C.concrete, { x: L.x, y: L.bottom + h / 2, z: L.z, ry: L.ry })
  box(list, 4.1, h - 4, 1.2, C.glassDark, { x: L.x, y: L.bottom + h / 2 - 1, z: L.z, ry: L.ry })
  const toCx = Math.cos(L.ry), toCz = -Math.sin(L.ry)
  const gx = CORCOVADO.x - toCx * T.half, gz = CORCOVADO.z - toCz * T.half
  bar(list, { x: L.x + toCx * 2, y: T.top - 0.15, z: L.z + toCz * 2 }, { x: gx, y: T.top - 0.15, z: gz }, 2.6, 0.3, C.paving)
}

// ---- everything ------------------------------------------------------------------------------------

/** The static meshes, and the moving parts' geometry for Landmarks.jsx. */
export function landmarkMeshes(lm) {
  const { bondinho: b, trem } = lm
  const parts = [], fine = []
  for (const s of b.stations) stationParts(s, parts)
  railingParts([...b.rails, ...trem.rails], fine)
  viewerParts([...b.viewers, ...trem.viewers], fine)
  for (const s of [...b.steps, ...trem.steps]) box(fine, 0.42, 0.6, s.w, C.stone, { x: s.x, y: s.y - 0.3, z: s.z, ry: s.ry })
  trackParts(trem, parts)
  for (const p of trem.platforms) platformParts(p, parts)
  // the foot station's ticket hall beside the platform, toward the forecourt
  const lowP = trem.platforms[0]
  // the foot station's ticket hall: a roof on columns over the steps down to the forecourt, a ticket office behind
  const hx = lowP.x + lowP.lat.x * 5.2 - lowP.f.x * 4, hz = lowP.z + lowP.lat.z * 5.2 - lowP.f.z * 4
  box(parts, 12.8, 0.4, 6.8, C.roof, { x: hx, y: lowP.y + 3.6, z: hz, ry: lowP.ry })
  box(parts, 12.9, 0.3, 6.9, C.red, { x: hx, y: lowP.y + 3.3, z: hz, ry: lowP.ry })
  for (const a of [-1, 1]) for (const c of [-1, 1]) {
    const px = hx + lowP.f.x * a * 6 + lowP.lat.x * c * 3, pz = hz + lowP.f.z * a * 6 + lowP.lat.z * c * 3
    const g = heightAt(px, pz)
    box(parts, 0.35, lowP.y + 3.4 - g, 0.35, C.white, { x: px, y: (lowP.y + 3.4 + g) / 2, z: pz })
  }
  const { office } = trem, ox = office.x, oz = office.z, og = heightAt(ox, oz)
  box(parts, office.s, office.top - og, office.s, C.concrete, { x: ox, y: (office.top + og) / 2, z: oz, ry: office.ry })
  box(parts, 3.2, 1.2, 0.1, C.glassDark, { x: ox + lowP.lat.x * 2.52, y: og + 1.6, z: oz + lowP.lat.z * 2.52, ry: lowP.ry })
  terraceParts(trem, parts)
  const statics = [mesh(parts, flat()), mesh(fine, flat()), cableLines(b)]
  // the statue, floodlit at night
  const stone = new THREE.MeshStandardMaterial({ color: '#f1ede2', emissive: '#ffd9a8', emissiveIntensity: 0.25, flatShading: true })
  onTimeChange((t) => {
    stone.emissive.set(t === 'night' ? '#e8eeff' : '#ffd9a8')
    stone.emissiveIntensity = t === 'night' ? 1.2 : 0.25
  })
  const statue = new THREE.Mesh(statueGeometry(), stone)
  statue.material.vertexColors = false
  statue.scale.setScalar(1.45)
  statue.position.set(CORCOVADO.x, TERRACE.top + 10.8, CORCOVADO.z)
  statue.rotation.y = Math.PI / 2 // arms north and south, facing east toward Pão de Açúcar
  statue.castShadow = true
  statics.push(statue)
  return { statics, cabin: cabinGeometry(), car: carGeometry(), flat, glass }
}
