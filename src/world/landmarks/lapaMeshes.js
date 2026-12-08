// Draws Lapa (lapa.js) and the Santa Teresa tram's line (bonde.js): the esplanade and the Catedral's plaza; the
// Arcos da Lapa, one outline extruded through their width (the lower tier's arches notched up into it from the
// ground, the upper tier's cut through it), cornices and parapets, the track on the deck and the overhead line; the
// Carioca station; the Catedral's cone of concrete lattice with its four stained-glass windows running up to the
// cross of glass on top (glowing at night) and its bell tower; the Circo Voador's membrane on its masts; the Selarón
// steps' tiles and the painted houses beside them; the track up the hill and the stop on the Largo do Curvelo.
// The tram car itself is `tramGeometry()`, moved by Landmarks.jsx.
import * as THREE from 'three'
import { LARGO_ARCOS, CATEDRAL_PLAZA } from '../terrain.js'
import { terrainAt } from '../terrainGrid.js'
import { NIGHT } from '../env.js'
import { makeInstanced } from '../instancing.js'
import { propMaterial } from '../propParts.js'
import { benchGeo, parkLampGeo } from '../parkMeshes.js'
import { builder, nightMaterial, sobrado, paving, canvasTexture, quad, texBuilder, GLASS, WARM, IRON } from './build.js'
import { ARCOS, CARIOCA, CATEDRAL, CIRCO, SELARON } from './lapa.js'
import { TRAM } from './bonde.js'

// floodlit at night from below, warm, as the real arches are
const ARCO_LIGHT = '#4a3c26'
const WHITEWASH = '#f0ece2', CONCRETE = '#b9b4aa', RAIL = '#5d5a55', SLEEPER = '#4a3a2c', YELLOW = '#f0bd2b', TRAM_RED = '#8e2b1f', WOOD = '#7a4a2a'

function mosaicTexture() {
  return canvasTexture(256, 256, (ctx, w) => {
    let s = 1990
    const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647)
    const COLS = ['#c8261f', '#c8261f', '#d93a2c', '#1e7b3a', '#f2c418', '#2a5aa8', '#f4f1e8', '#e4572e', '#3a9a4a', '#18406e']
    ctx.fillStyle = '#e9e4da'
    ctx.fillRect(0, 0, w, w)
    const t = w / 16
    for (let i = 0; i < 16; i++) for (let j = 0; j < 16; j++) {
      ctx.fillStyle = COLS[Math.floor(rnd() * COLS.length)]
      ctx.fillRect(i * t + 1, j * t + 1, t - 2, t - 2)
      if (rnd() < 0.12) { ctx.fillStyle = '#f4f1e8'; ctx.beginPath(); ctx.arc(i * t + t / 2, j * t + t / 2, t / 4, 0, Math.PI * 2); ctx.fill() }
    }
  })
}

function latticeTexture() {
  // all the way round the cone: concrete lattice in four quarters, each with its stained-glass window in the middle
  return canvasTexture(2048, 512, (ctx, w, h) => {
    ctx.fillStyle = '#a7a296'
    ctx.fillRect(0, 0, w, h)
    const rows = 22, cols = 120
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
      const x = (i / cols) * w, y = (j / rows) * h
      ctx.fillStyle = (i + j) % 7 === 0 ? '#3c3a36' : '#55524b'
      ctx.fillRect(x + 3, y + 3, w / cols - 6, h / rows - 6)
    }
    ctx.fillStyle = 'rgba(0,0,0,0.12)'
    for (let j = 0; j < rows; j++) ctx.fillRect(0, (j / rows) * h, w, 2)
  }, { repeat: false })
}

function stainedTexture() {
  // the four windows, side by side (u 0-1 each quarter): green, red, blue, yellow, each a field of panes
  return canvasTexture(1024, 512, (ctx, w, h) => {
    const BASE = [['#1f7a4a', '#3fa66a', '#bfe0a0'], ['#a8231c', '#d8492e', '#f2b25c'], ['#1c3f8a', '#3a6fc8', '#a6c8f0'], ['#c8961a', '#f2c84a', '#fff0b0']]
    let s = 1964
    const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647)
    for (let k = 0; k < 4; k++) {
      const x0 = (k / 4) * w, ww = w / 4
      for (let j = 0; j < 40; j++) for (let i = 0; i < 8; i++) {
        const c = BASE[k][Math.floor(rnd() * 3)]
        ctx.fillStyle = c
        ctx.fillRect(x0 + (i / 8) * ww, (j / 40) * h, ww / 8, h / 40)
      }
      ctx.strokeStyle = 'rgba(20,20,20,0.7)'
      ctx.lineWidth = 2
      for (let i = 0; i <= 8; i++) { ctx.beginPath(); ctx.moveTo(x0 + (i / 8) * ww, 0); ctx.lineTo(x0 + (i / 8) * ww, h); ctx.stroke() }
      for (let j = 0; j <= 40; j++) { ctx.beginPath(); ctx.moveTo(x0, (j / 40) * h); ctx.lineTo(x0 + ww, (j / 40) * h); ctx.stroke() }
    }
  }, { repeat: false })
}

function signTexture(text, sub) {
  return canvasTexture(1024, 160, (ctx, w, h) => {
    ctx.fillStyle = '#1d3d2c'
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = '#f3e7c4'
    ctx.textAlign = 'center'
    ctx.font = 'bold 70px Georgia, serif'
    ctx.fillText(text, w / 2, 82)
    ctx.font = '36px Georgia, serif'
    ctx.fillText(sub, w / 2, 134)
  }, { repeat: false })
}

/** Lit from inside at night: the map's own colour glows, dim by day. */
function glowMaterial(map, day = 0.15, night = 1.25) {
  const mat = new THREE.MeshLambertMaterial({ map, side: THREE.DoubleSide })
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uNight = NIGHT
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uNight;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * mix(${day.toFixed(2)}, ${night.toFixed(2)}, uNight);`)
  }
  return mat
}

/** The tram's rails and sleepers along a run of its track, on `b`. */
function rails(b, track, i0, i1) {
  for (let i = i0 + 1; i <= i1; i++) {
    const a = track[i - 1], c = track[i]
    const dx = c.x - a.x, dz = c.z - a.z, len = Math.hypot(dx, dz), ry = Math.atan2(-dz, dx)
    const lx = -dz / len, lz = dx / len, mx = (a.x + c.x) / 2, mz = (a.z + c.z) / 2, my = (a.y + c.y) / 2
    const pitch = Math.atan2(c.y - a.y, len)
    for (const o of [-0.5, 0.5]) b.add(new THREE.BoxGeometry(len + 0.04, 0.12, 0.08).rotateZ(pitch).rotateY(ry).translate(mx + lx * o, my, mz + lz * o), RAIL)
    for (let t = 0.25; t < 1; t += 0.5) b.box(a.x + dx * t, a.z + dz * t, 1.6, 0.22, a.y + (c.y - a.y) * t - 0.16, a.y + (c.y - a.y) * t - 0.04, ry + Math.PI / 2, SLEEPER)
  }
}

export function lapaMeshes(P, bonde) {
  const matte = builder(), glass = builder(), plaza = builder(), tiles = texBuilder(), lattice = texBuilder(), stained = texBuilder(), signs = texBuilder()
  const Y = P.Y, top = P.top, A = ARCOS, W = A.W

  // ---- the paving: the esplanade's granite setts, the Catedral's plaza in pale slabs ----
  const L = LARGO_ARCOS, K = CATEDRAL_PLAZA
  paving(plaza, L.x0, L.x1, L.z0, L.z1, Y + 0.012, '#a9a196')
  paving(plaza, K.x0, K.x1, K.z0, L.z0, Y + 0.012, '#cdc6b8')

  // ---- the Arcos ----
  const west = [...P.bays.piers].reverse() // west to east
  const g = (x) => Math.min(terrainAt(x, A.z - W / 2), terrainAt(x, A.z + W / 2)) - 0.6
  const shape = new THREE.Shape()
  const x0 = P.bays.x0, x1 = A.x1
  shape.moveTo(x1, g(x1))
  shape.lineTo(x1, top)
  shape.lineTo(x0, top)
  shape.lineTo(x0, g(x0))
  for (let k = 0; k < west.length - 1; k++) {
    const e0 = west[k] + A.pier / 2, e1 = west[k + 1] - A.pier / 2
    const open = P.openings.find((o) => Math.abs(o.w - e0) < 0.01)?.open
    shape.lineTo(e0, g(e0))
    if (open) {
      const r = (e1 - e0) / 2, cx = (e0 + e1) / 2, spring = top - A.lower.crown - r
      shape.lineTo(e0, spring)
      for (let t = 1; t < 12; t++) { const a = Math.PI - (t / 12) * Math.PI; shape.lineTo(cx + Math.cos(a) * r, spring + Math.sin(a) * r) }
      shape.lineTo(e1, spring)
    }
    shape.lineTo(e1, g(e1))
  }
  shape.lineTo(x1, g(x1))
  // the upper tier, wherever the hill leaves room under it
  for (let k = 0; k < west.length - 1; k++) {
    const e0 = west[k] + A.pier / 2 + 0.3, e1 = west[k + 1] - A.pier / 2 - 0.3
    if (e1 - e0 < 2.4) continue
    const foot = top - A.upper.foot
    if (Math.max(terrainAt(e0, A.z), terrainAt(e1, A.z), terrainAt((e0 + e1) / 2, A.z)) > foot - 1) continue
    const r = (e1 - e0) / 2, cx = (e0 + e1) / 2, spring = top - A.upper.crown - r
    const hole = new THREE.Path()
    hole.moveTo(e0, foot)
    hole.lineTo(e1, foot)
    hole.lineTo(e1, spring)
    for (let t = 1; t < 10; t++) { const a = (t / 10) * Math.PI; hole.lineTo(cx + Math.cos(a) * r, spring + Math.sin(a) * r) }
    hole.lineTo(e0, spring)
    shape.holes.push(hole)
  }
  matte.add(new THREE.ExtrudeGeometry(shape, { depth: W, bevelEnabled: false, curveSegments: 1 }).translate(0, 0, A.z - W / 2), WHITEWASH, ARCO_LIGHT)
  // the band between the tiers, the cornice under the deck, the parapets
  const band = top - A.lower.crown + 0.25, len = x1 - x0, xm = (x0 + x1) / 2
  matte.box(xm, A.z, len, W + 0.35, band, band + 0.45, 0, '#e4dfd3', ARCO_LIGHT)
  matte.box(xm, A.z, len, W + 0.5, top - 0.45, top, 0, '#e4dfd3', ARCO_LIGHT)
  for (const s of [-1, 1]) matte.box(xm, A.z + s * (W / 2 - 0.12), len, 0.24, top, top + 1.05, 0, WHITEWASH, ARCO_LIGHT)
  // a pilaster strip down each pier face
  for (const x of P.bays.piers) for (const s of [-1, 1]) matte.box(x, A.z + s * (W / 2 + 0.06), A.pier * 0.7, 0.12, Math.max(Y, g(x) + 0.6) - 0.3, band, 0, '#e8e4d9', ARCO_LIGHT)

  // ---- the track: on the deck, then up the hill (stone walls under it where it stands over the ground) ----
  const T = bonde.track
  rails(matte, T, 0, T.length - 1)
  for (let i = bonde.level; i < T.length; i += 1) {
    const p = T[i], under = p.y - 0.2 - terrainAt(p.x, p.z)
    if (under > 0.3 && i % 2 === 0) {
      const q = T[Math.min(T.length - 1, i + 1)], ry = Math.atan2(-(q.z - p.z), q.x - p.x)
      matte.box(p.x, p.z, 2.2, 2.6, terrainAt(p.x, p.z) - 0.5, p.y - 0.2, ry, '#8d877c')
    }
  }
  // the overhead line: poles every 24 m beside the track, the wire between their arms
  let last = null
  const step = 12
  for (let i = 0; i < T.length; i += step) {
    const p = T[i], q = T[Math.min(T.length - 1, i + 1)]
    const dx = q.x - p.x, dz = q.z - p.z, l = Math.hypot(dx, dz) || 1, lx = -dz / l, lz = dx / l
    const px = p.x + lx * 1.9, pz = p.z + lz * 1.9
    const base = i < bonde.level ? p.y : Math.min(p.y, terrainAt(px, pz))
    matte.add(new THREE.CylinderGeometry(0.07, 0.09, p.y + 6.2 - base, 6).translate(px, (base + p.y + 6.2) / 2, pz), IRON)
    matte.box(p.x + lx * 0.95, p.z + lz * 0.95, 1.9, 0.08, p.y + 5.6, p.y + 5.7, Math.atan2(-lz, lx), IRON)
    const wire = { x: p.x, y: p.y + 5.5, z: p.z }
    if (last) {
      const wx = wire.x - last.x, wy = wire.y - last.y, wz = wire.z - last.z, wl = Math.hypot(wx, wy, wz)
      const m = new THREE.Matrix4().lookAt(new THREE.Vector3(0, 0, 0), new THREE.Vector3(wx, wy, wz), new THREE.Vector3(0, 1, 0))
      matte.add(new THREE.CylinderGeometry(0.02, 0.02, wl, 3).rotateX(Math.PI / 2).applyMatrix4(m).translate((wire.x + last.x) / 2, (wire.y + last.y) / 2, (wire.z + last.z) / 2), IRON)
    }
    last = wire
  }

  // ---- the Carioca station ----
  {
    const C = CARIOCA, cx = (C.x0 + C.x1) / 2, cz = (C.z0 + C.z1) / 2, sx = C.x1 - C.x0, sz = C.z1 - C.z0
    matte.box(cx, cz, sx, sz, Y - 0.5, top - 0.3, 0, CONCRETE)
    // bands of windows up the tower, the hall's glass front and door on the esplanade
    for (let y = Y + 5; y < top - 2; y += 3.4) {
      glass.box(cx, C.z1 + 0.02, sx - 3, 0.06, y, y + 1.6, 0, GLASS, WARM)
      glass.box(cx, C.z0 - 0.02, sx - 3, 0.06, y, y + 1.6, 0, GLASS, WARM)
      glass.box(C.x1 + 0.02, cz, 0.06, sz - 3, y, y + 1.6, 0, GLASS, WARM)
    }
    glass.box(cx, C.z1 + 0.03, sx - 2, 0.06, Y, Y + 3.6, 0, '#3d5560', WARM)
    matte.box(cx, C.z1 + 0.06, 2.4, 0.08, Y, Y + 2.6, 0, '#1d2a30')
    matte.box(cx, C.z1 + 1.2, sx, 2.6, Y + 3.8, Y + 4.1, 0, '#8d877c') // the canopy over the door
    signs.add(quad([C.x0 + 2, Y + 4.25, C.z1 + 0.05], [C.x1 - 2, Y + 4.25, C.z1 + 0.05], [C.x1 - 2, Y + 5.55, C.z1 + 0.05], [C.x0 + 2, Y + 5.55, C.z1 + 0.05]))
    // the platform on top: the slab, the roof on posts, open to the Arcos
    matte.box(cx, cz, sx, sz, top - 0.3, top, 0, '#8d877c')
    matte.box(cx, cz, sx + 0.6, sz + 0.6, top + 4.6, top + 5.0, 0, '#6d7072')
    for (const x of [C.x0 + 0.4, cx, C.x1 - 0.4]) for (const z of [C.z0 + 0.4, C.z1 - 0.4]) matte.box(x, z, 0.4, 0.4, top, top + 4.6, 0, CONCRETE)
    matte.box(cx, C.z0 + 0.15, sx, 0.3, top, top + 1.1, 0, CONCRETE)
    matte.box(C.x1 - 0.15, cz, 0.3, sz, top, top + 1.1, 0, CONCRETE)
  }

  // ---- the Catedral: the cone, its windows, the glass cross on top, four doorways; the bell tower ----
  {
    const C = CATEDRAL, H = C.H
    const cone = new THREE.CylinderGeometry(C.r1, C.r0, H, 64, 1, true).translate(C.x, Y + H / 2, C.z)
    lattice.add(cone, '#ffffff')
    // the windows: a strip a quarter round, its middle at each of the four faces, a little proud of the lattice
    for (let k = 0; k < 4; k++) {
      const th = 0.22, mid = (k * Math.PI) / 2
      const strip = new THREE.CylinderGeometry(C.r1 + 0.08, C.r0 + 0.08, H - 1, 6, 1, true, mid - th / 2, th).translate(C.x, Y + H / 2 + 0.3, C.z)
      // each window takes its own quarter of the stained texture
      const uv = strip.attributes.uv
      for (let i = 0; i < uv.count; i++) uv.setX(i, (k + uv.getX(i)) / 4)
      stained.add(strip, '#ffffff')
    }
    matte.add(new THREE.CylinderGeometry(C.r1 + 0.3, C.r1 + 0.3, 1.2, 64).translate(C.x, Y + H + 0.1, C.z), '#9a958b')
    for (const ry of [0, Math.PI / 2]) stained.add(new THREE.BoxGeometry(C.r1 * 2 - 1, 0.6, 3.2).rotateY(ry).translate(C.x, Y + H + 0.9, C.z), '#ffffff')
    for (let k = 0; k < 4; k++) {
      // a doorway between each pair of windows: dark doors set in the lattice's foot under a concrete lintel
      const a = (k * Math.PI) / 2 + Math.PI / 4, x = C.x + Math.sin(a) * (C.r0 - 0.05), z = C.z + Math.cos(a) * (C.r0 - 0.05)
      matte.box(x, z, 5.0, 0.3, Y, Y + 4.2, a, '#2a2724')
      matte.box(x + Math.sin(a) * 0.25, z + Math.cos(a) * 0.25, 6.0, 0.5, Y + 4.2, Y + 4.8, a, '#9a958b')
    }
    const tw = C.tower
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) matte.box(tw.x + sx * (tw.half - 0.3), tw.z + sz * (tw.half - 0.3), 0.6, 0.6, Y, Y + tw.H, 0, CONCRETE)
    for (let y = Y + 6; y < Y + tw.H; y += 6) matte.box(tw.x, tw.z, tw.half * 2, tw.half * 2, y, y + 0.4, 0, CONCRETE)
    for (let k = 0; k < 3; k++) matte.add(new THREE.LatheGeometry([[0, 0], [0.55, 0], [0.5, 0.15], [0.38, 0.6], [0.32, 0.95], [0, 1.0]].map(([r, y]) => new THREE.Vector2(r, y)), 10).translate(tw.x, Y + tw.H - 4.5 - k * 2.2, tw.z), '#8a6a2a')
    matte.box(tw.x, tw.z, 0.25, 0.25, Y + tw.H, Y + tw.H + 3.2, 0, IRON)
    matte.box(tw.x, tw.z, 1.4, 0.25, Y + tw.H + 2.2, Y + tw.H + 2.5, 0, IRON)
  }

  // ---- the Circo Voador ----
  {
    const V = CIRCO, y0 = P.cvY, R = V.r
    matte.add(new THREE.CylinderGeometry(R - 0.8, R - 0.8, 3, 32, 1, true, Math.PI * 0.6, Math.PI * 1.8).translate(V.x, y0 + 1.5, V.z), '#2f5d8a')
    for (const m of P.masts) matte.add(new THREE.CylinderGeometry(0.18, 0.25, V.H + 2, 6).translate(m.x, y0 + (V.H + 2) / 2, m.z), '#d9d4c8')
    // the membrane: peaks at the masts and the centre, sagging between
    const ring = 8, na = 64, nr = 8, pos = []
    const height = (a, r) => {
      const t = r / R, dip = 0.5 - 0.5 * Math.cos((a - Math.PI / 8) * ring)
      const edge = y0 + V.H + 1.6 - dip * 3.2
      return edge + (y0 + V.H + 4.2 - edge) * (1 - t) ** 1.6
    }
    const pt = (a, r) => [V.x + Math.cos(a) * r, height(a, r), V.z + Math.sin(a) * r]
    for (let i = 0; i < na; i++) for (let j = 0; j < nr; j++) {
      const a0 = (i / na) * Math.PI * 2, a1 = ((i + 1) / na) * Math.PI * 2, r0 = 1.2 + (j / nr) * (R - 1.2), r1 = 1.2 + ((j + 1) / nr) * (R - 1.2)
      pos.push(...pt(a0, r0), ...pt(a1, r0), ...pt(a1, r1), ...pt(a0, r0), ...pt(a1, r1), ...pt(a0, r1))
    }
    matte.tris(pos, '#f6f4ee')
    matte.add(new THREE.CylinderGeometry(1.3, 1.3, 1.2, 12).translate(V.x, y0 + V.H + 4.6, V.z), '#d9d4c8')
    // the stage at the back, its lights
    matte.box(V.x, V.z + R - 5, 10, 4, y0, y0 + 1.1, 0, '#2a2a2e')
    for (let k = -2; k <= 2; k++) glass.box(V.x + k * 1.8, V.z + R - 4, 0.4, 0.4, y0 + 5.5, y0 + 5.9, 0, '#333', ['#ff4a8a', '#4ac8ff', '#ffd24a', '#8a4aff', '#4aff9a'][k + 2])
  }

  // ---- the Selarón steps ----
  {
    const S = SELARON, steps = P.steps
    let prev = steps[0].y - 0.5
    for (const st of steps) {
      const b0 = Math.min(prev, st.y - 0.05) - 0.4
      matte.box((st.x0 + st.x1) / 2, S.z, st.x0 - st.x1, S.W, b0, st.y, 0, '#b8352a')
      if (st.y - prev > 0.02) tiles.add(quad([st.x0 + 0.005, prev, S.z + S.W / 2], [st.x0 + 0.005, prev, S.z - S.W / 2], [st.x0 + 0.005, st.y, S.z - S.W / 2], [st.x0 + 0.005, st.y, S.z + S.W / 2], S.W / 2, (st.y - prev) / 2))
      prev = st.y
    }
    for (const w of P.walls) {
      const zi = w.z - w.side * 0.2 // the face toward the steps
      const b = w.y0 - 0.6, t = w.y1 + S.wall
      matte.box((w.x0 + w.x1) / 2, w.z, w.x1 - w.x0, 0.4, b, t, 0, '#e9e4da')
      const f = zi - w.side * 0.005
      if (w.side < 0) tiles.add(quad([w.x1, b, f], [w.x0, b, f], [w.x0, t, f], [w.x1, t, f], (w.x1 - w.x0) / 2, (t - b) / 2))
      else tiles.add(quad([w.x0, b, f], [w.x1, b, f], [w.x1, t, f], [w.x0, t, f], (w.x1 - w.x0) / 2, (t - b) / 2))
      tiles.add(quad([w.x0, t + 0.005, w.z + 0.2], [w.x1, t + 0.005, w.z + 0.2], [w.x1, t + 0.005, w.z - 0.2], [w.x0, t + 0.005, w.z - 0.2], (w.x1 - w.x0) / 2, 0.2))
    }
    for (const h of P.houses) {
      if (h.base < h.y) matte.box(h.x, h.z, h.w, h.d, h.base, h.y, h.ry, '#9a9186')
      sobrado(matte, glass, h)
    }
  }

  // ---- the stop on the Largo do Curvelo ----
  {
    const s = bonde.stop
    matte.box(s.x, s.z, 7, 3.2, s.y - 0.6, s.y + 0.02, s.ry, '#b7afa3')
    matte.box(s.x + s.lat.x * 1.1, s.z + s.lat.z * 1.1, 6, 0.25, s.y, s.y + 2.6, s.ry, '#2d5a3a')
    matte.box(s.x, s.z, 6.6, 2.8, s.y + 2.6, s.y + 2.8, s.ry, '#2d5a3a')
    matte.box(s.x + s.lat.x * 0.7, s.z + s.lat.z * 0.7, 4, 0.45, s.y + 0.4, s.y + 0.5, s.ry, WOOD)
  }

  const objects = [
    plaza.mesh(nightMaterial({ roughness: 0.95 }), { cast: false }),
    matte.mesh(nightMaterial({ side: THREE.DoubleSide })),
    glass.mesh(nightMaterial({ roughness: 0.2, metalness: 0.4 }), { cast: false }),
    new THREE.Mesh(tiles.geometry(), new THREE.MeshLambertMaterial({ map: mosaicTexture(), vertexColors: true, side: THREE.DoubleSide })),
    new THREE.Mesh(lattice.geometry(), new THREE.MeshLambertMaterial({ map: latticeTexture(), vertexColors: true, side: THREE.DoubleSide })),
    new THREE.Mesh(stained.geometry(), glowMaterial(stainedTexture())),
    new THREE.Mesh(signs.geometry(), new THREE.MeshBasicMaterial({ map: signTexture('ESTAÇÃO CARIOCA', 'Bonde de Santa Teresa'), toneMapped: true })),
  ]
  objects[1].castShadow = true
  const props = propMaterial()
  const one = (list, c) => list.map((it) => ({ ...it, sx: 1, sy: 1, sz: 1, c }))
  objects.push(
    makeInstanced(benchGeo(), props, one(P.benches, 0x6e5034), { cast: false }),
    makeInstanced(parkLampGeo(), props, one(P.lamps, 0x23352a), { cast: false }),
  )
  return objects
}

/** The open yellow car, its floor's middle `TRAM.floor` over the origin (the rail between its bogies), +z forward. */
export function tramGeometry() {
  const b = builder(), { car, w, floor } = TRAM
  b.box(0, 0, w, car, floor - 0.25, floor, 0, '#3a2a20')
  b.box(0, 0, w + 0.06, car - 0.4, floor - 0.6, floor - 0.25, 0, YELLOW)
  for (const s of [-1, 1]) {
    b.box(s * (w / 2 + 0.25), 0, 0.3, car - 1.2, floor - 0.45, floor - 0.35, 0, '#2c2a28') // the running boards
    b.box(s * (w / 2 - 0.03), 0, 0.06, car, floor, floor + 0.35, 0, YELLOW)
  }
  // the benches across it, backs swinging
  for (let k = 0; k < 8; k++) {
    const z = -car / 2 + 0.9 + k * ((car - 1.8) / 7)
    b.box(0, z, w - 0.2, 0.45, floor + 0.42, floor + 0.5, 0, WOOD)
    b.box(0, z - 0.2, w - 0.2, 0.06, floor + 0.5, floor + 0.95, 0, WOOD)
    for (const s of [-1, 1]) b.box(s * (w / 2 - 0.05), z + 0.3, 0.07, 0.07, floor + 0.35, TRAM.h - 0.2, 0, TRAM_RED)
  }
  // the ends: dashboards, a lamp on each
  for (const s of [-1, 1]) {
    b.box(0, s * (car / 2 - 0.1), w, 0.2, floor, floor + 1.1, 0, YELLOW)
    b.box(0, s * (car / 2 - 0.06), w + 0.04, 0.14, floor + 0.25, floor + 0.4, 0, TRAM_RED)
    b.add(new THREE.CylinderGeometry(0.16, 0.16, 0.12, 10).rotateX(Math.PI / 2).translate(0, floor + 0.85, s * (car / 2 + 0.02)), '#fff3c8', '#ffe6a0')
    for (const x of [-w / 2 + 0.1, w / 2 - 0.1]) b.box(x, s * (car / 2 - 0.15), 0.1, 0.1, floor, TRAM.h - 0.2, 0, TRAM_RED)
  }
  // the roof, its clerestory, the trolley pole
  b.box(0, 0, w + 0.2, car + 0.2, TRAM.h - 0.2, TRAM.h - 0.05, 0, '#d9d2c0')
  b.box(0, 0, w * 0.5, car - 1.6, TRAM.h - 0.05, TRAM.h + 0.15, 0, '#c9c2b0')
  b.add(new THREE.CylinderGeometry(0.04, 0.04, 3.2, 4).rotateX(-1.1).translate(0, TRAM.h + 1.3, -0.9), IRON)
  // the bogies
  for (const s of [-1, 1]) b.box(0, s * car * 0.3, 1.5, 2.0, 0.1, floor - 0.6, 0, '#2a2826')
  return b.mesh(nightMaterial(), { cast: false })
}
