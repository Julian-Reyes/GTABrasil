// Draws the Confeitaria Colombo (colombo.js): outside, the Belle Époque front on Gonçalves Dias (display windows and
// open doors you see into, the gilt name on its band, tall arched windows to the gallery, balconies, the cornice and
// its date) and the old houses beside it; inside, the salon: hydraulic tiles, jacaranda wainscot and pilasters, the
// mirrors, the marble counter and glass cases of pastries, the cashier's booth, the back cabinet of jars, iron
// columns, tables and bentwood chairs, the gallery and its railing round the opening, brass chandeliers, the
// stained-glass skylight. The mirrors: each pane resets the depth buffer to far where it shows (after everything else
// has drawn), and a copy of the room reflected in that wall is drawn next, so it appears only through the glass.
import * as THREE from 'three'
import { skyEnvironment } from '../skyEnvironment.js'
import { builder, nightMaterial, sobrado, interiorMaterial, canvasTexture, quad, texBuilder, WHITE, GLASS, WARM, STONE, IRON } from './build.js'
import { COLOMBO as C, colomboMid } from './colombo.js'

const JACARANDA = '#4a2618', JAC_LIGHT = '#6b3a24', GOLD = '#c9a14a', MARBLE = '#f1eee8', CREAM = '#efe4cc', FACADE = '#e8dcc2', TRIM = '#d4c39e'

/** Rectangles covering a0..a1 by y0..y1 minus the holes [{ a0, a1, y0, y1 }] (split into strips at the holes' edges). */
export function wallPieces(a0, a1, y0, y1, holes) {
  const xs = [...new Set([a0, a1, ...holes.flatMap((h) => [h.a0, h.a1])])].filter((x) => x >= a0 && x <= a1).sort((p, q) => p - q)
  const out = []
  for (let i = 0; i < xs.length - 1; i++) {
    const s0 = xs[i], s1 = xs[i + 1], mid = (s0 + s1) / 2
    const cut = holes.filter((h) => mid > h.a0 && mid < h.a1).sort((p, q) => p.y0 - q.y0)
    let y = y0
    for (const h of cut) {
      if (h.y0 > y) out.push([s0, s1, y, Math.min(h.y0, y1)])
      y = Math.max(y, h.y1)
    }
    if (y < y1) out.push([s0, s1, y, y1])
  }
  return out
}

function signTexture() {
  return canvasTexture(1024, 96, (ctx, w, h) => {
    ctx.fillStyle = '#16302a'
    ctx.fillRect(0, 0, w, h)
    ctx.strokeStyle = '#c9a14a'
    ctx.lineWidth = 4
    ctx.strokeRect(6, 6, w - 12, h - 12)
    ctx.fillStyle = '#e2bf62'
    ctx.font = 'bold 58px Georgia, "Times New Roman", serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText('CONFEITARIA  COLOMBO', w / 2, h / 2 + 3)
  }, { repeat: false })
}

/** Hydraulic tiles, 20 cm each, a 4 × 4 repeat of 80 cm. */
function tileTexture() {
  return canvasTexture(256, 256, (ctx, w) => {
    const t = w / 4
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
      const x = i * t, y = j * t
      ctx.fillStyle = '#efe6d4'
      ctx.fillRect(x, y, t, t)
      ctx.fillStyle = (i + j) % 2 ? '#2b2b2b' : '#8a3a2a'
      ctx.beginPath()
      ctx.moveTo(x + t / 2, y + 4); ctx.lineTo(x + t - 4, y + t / 2); ctx.lineTo(x + t / 2, y + t - 4); ctx.lineTo(x + 4, y + t / 2)
      ctx.fill()
      ctx.fillStyle = '#c9a14a'
      ctx.beginPath(); ctx.arc(x + t / 2, y + t / 2, t * 0.12, 0, Math.PI * 2); ctx.fill()
      for (const [cx, cy] of [[x, y], [x + t, y], [x, y + t], [x + t, y + t]]) { ctx.fillStyle = '#2b2b2b'; ctx.beginPath(); ctx.arc(cx, cy, t * 0.16, 0, Math.PI * 2); ctx.fill() }
      ctx.strokeStyle = 'rgba(0,0,0,0.25)'
      ctx.strokeRect(x + 0.5, y + 0.5, t - 1, t - 1)
    }
  })
}

/** The skylight's stained glass: an oval garland of Art Nouveau colour on pale amber, leaded. */
function skylightTexture() {
  return canvasTexture(512, 320, (ctx, w, h) => {
    ctx.fillStyle = '#f2d99a'
    ctx.fillRect(0, 0, w, h)
    let s = 7
    const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647)
    const COLS = ['#2f7d5b', '#3f6fb5', '#c2452f', '#e3a93a', '#7b4aa0', '#4fa3a0', '#f0c75a']
    // a border of coloured panes, an oval garland, a rosette in the middle
    for (let i = 0; i < 40; i++) {
      for (const [x, y] of [[(i / 40) * w, 0], [(i / 40) * w, h - 24]]) { ctx.fillStyle = COLS[i % COLS.length]; ctx.fillRect(x, y, w / 40, 24) }
    }
    for (let i = 0; i < 26; i++) for (const x of [0, w - 24]) { ctx.fillStyle = COLS[(i + 3) % COLS.length]; ctx.fillRect(x, (i / 26) * h, 24, h / 26) }
    for (let k = 0; k < 90; k++) {
      const a = (k / 90) * Math.PI * 2, rx = w * 0.36, ry = h * 0.32
      const x = w / 2 + Math.cos(a) * rx, y = h / 2 + Math.sin(a) * ry
      ctx.fillStyle = k % 3 === 0 ? '#c2452f' : COLS[k % COLS.length]
      ctx.beginPath(); ctx.ellipse(x, y, 10 + rnd() * 6, 6 + rnd() * 4, a, 0, Math.PI * 2); ctx.fill()
    }
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * Math.PI * 2
      ctx.fillStyle = COLS[k % COLS.length]
      ctx.beginPath(); ctx.ellipse(w / 2 + Math.cos(a) * 34, h / 2 + Math.sin(a) * 34, 26, 10, a, 0, Math.PI * 2); ctx.fill()
    }
    ctx.fillStyle = '#e3a93a'; ctx.beginPath(); ctx.arc(w / 2, h / 2, 16, 0, Math.PI * 2); ctx.fill()
    // the leading
    ctx.strokeStyle = 'rgba(30,30,30,0.85)'
    ctx.lineWidth = 2
    for (let x = 0; x <= w; x += 32) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke() }
    for (let y = 0; y <= h; y += 32) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke() }
    ctx.lineWidth = 3
    ctx.beginPath(); ctx.ellipse(w / 2, h / 2, w * 0.36, h * 0.32, 0, 0, Math.PI * 2); ctx.stroke()
  }, { repeat: false })
}

const PASTRY = ['#c98a3a', '#e0b060', '#f2a7b5', '#5a3420', '#f7ead0', '#a8c27a', '#c0282d', '#d9963f', '#fff4dc']

/** A glass case of pastries on a marble-topped jacaranda counter, x0..x1 by z0..z1 (glass goes to `glassB`). */
function counterCase(b, glassB, { x0, x1, z0, z1, h }, y, seed) {
  b.box((x0 + x1) / 2, (z0 + z1) / 2, x1 - x0, z1 - z0, y, y + h - 0.06, 0, JACARANDA)
  for (let x = x0 + 0.6; x < x1 - 0.3; x += 1.2) for (const z of [z0 - 0.02, z1 + 0.02]) b.box(x, z, 0.8, 0.03, y + 0.2, y + h - 0.2, 0, JAC_LIGHT) // carved panels
  b.box((x0 + x1) / 2, (z0 + z1) / 2, x1 - x0 + 0.08, z1 - z0 + 0.08, y + h - 0.06, y + h, 0, MARBLE)
  b.box((x0 + x1) / 2, (z0 + z1) / 2, x1 - x0 + 0.1, z1 - z0 + 0.1, y + h - 0.1, y + h - 0.06, 0, GOLD)
  // the case: glass on a brass frame, two shelves of pastries
  const top = y + h + 0.5
  glassB.box((x0 + x1) / 2, (z0 + z1) / 2, x1 - x0 - 0.1, z1 - z0 - 0.1, y + h, top, 0, '#cfe0e6')
  for (const x of [x0 + 0.05, x1 - 0.05]) for (const z of [z0 + 0.05, z1 - 0.05]) b.box(x, z, 0.04, 0.04, y + h, top, 0, GOLD)
  b.box((x0 + x1) / 2, (z0 + z1) / 2, x1 - x0 - 0.06, z1 - z0 - 0.06, top, top + 0.03, 0, GOLD)
  let k = seed
  for (const sy of [y + h + 0.02, y + h + 0.26]) {
    b.box((x0 + x1) / 2, (z0 + z1) / 2, x1 - x0 - 0.2, z1 - z0 - 0.2, sy, sy + 0.015, 0, '#e8e8e8')
    for (let x = x0 + 0.2; x < x1 - 0.15; x += 0.16) for (let z = z0 + 0.18; z < z1 - 0.12; z += 0.16) {
      k = (k * 16807) % 2147483647
      const col = PASTRY[k % PASTRY.length], r = 0.045 + (k % 7) * 0.004
      if (k % 3 === 0) b.add(new THREE.CylinderGeometry(r, r * 1.1, 0.05, 6).translate(x, sy + 0.04, z), col)
      else b.box(x, z, r * 1.8, r * 1.3, sy + 0.015, sy + 0.06 + (k % 4) * 0.01, 0, col)
    }
  }
}

function chair(b, x, z, y, ry) {
  const c = Math.cos(ry), s = Math.sin(ry)
  const at = (dx, dz) => [x + c * dx + s * dz, z - s * dx + c * dz]
  b.add(new THREE.CylinderGeometry(0.21, 0.21, 0.04, 10).translate(x, y + 0.45, z), '#3b2416')
  for (const [dx, dz] of [[0.14, 0.14], [-0.14, 0.14], [0.14, -0.14], [-0.14, -0.14]]) { const [lx, lz] = at(dx, dz); b.add(new THREE.CylinderGeometry(0.014, 0.018, 0.45, 4).translate(lx, y + 0.225, lz), '#3b2416') }
  // the bentwood back: a hoop behind the seat
  const [bx, bz] = at(0, -0.2)
  b.add(new THREE.TorusGeometry(0.17, 0.014, 4, 10, Math.PI).rotateY(ry).translate(bx, y + 0.62, bz), '#3b2416')
  for (const sx of [-1, 1]) { const [px, pz] = at(sx * 0.17, -0.2); b.add(new THREE.CylinderGeometry(0.014, 0.014, 0.2, 4).translate(px, y + 0.55, pz), '#3b2416') }
}

function table(b, x, z, y, k) {
  b.add(new THREE.CylinderGeometry(0.36, 0.36, 0.04, 14).translate(x, y + 0.76, z), MARBLE)
  b.add(new THREE.CylinderGeometry(0.03, 0.04, 0.72, 6).translate(x, y + 0.38, z), IRON)
  b.add(new THREE.CylinderGeometry(0.22, 0.25, 0.04, 8).translate(x, y + 0.02, z), IRON)
  // cups and saucers, now and then a cake
  for (let i = 0; i < 2; i++) {
    const a = k * 1.7 + i * Math.PI, cx = x + Math.cos(a) * 0.18, cz = z + Math.sin(a) * 0.18
    b.add(new THREE.CylinderGeometry(0.06, 0.06, 0.01, 8).translate(cx, y + 0.785, cz), WHITE)
    b.add(new THREE.CylinderGeometry(0.035, 0.03, 0.06, 8).translate(cx, y + 0.82, cz), WHITE)
  }
  if (k % 3 === 0) {
    b.add(new THREE.CylinderGeometry(0.12, 0.12, 0.012, 10).translate(x, y + 0.79, z), WHITE)
    b.add(new THREE.CylinderGeometry(0.08, 0.08, 0.07, 10).translate(x, y + 0.83, z), PASTRY[k % PASTRY.length])
  }
}

function chandelier(b, { x, z, y, size }, ceiling) {
  b.add(new THREE.CylinderGeometry(0.03, 0.03, ceiling - y, 4).translate(x, (ceiling + y) / 2, z), GOLD)
  b.add(new THREE.SphereGeometry(0.16 * size, 8, 6).translate(x, y, z), GOLD)
  b.add(new THREE.TorusGeometry(0.55 * size, 0.03 * size, 4, 16).rotateX(Math.PI / 2).translate(x, y - 0.1 * size, z), GOLD)
  b.add(new THREE.TorusGeometry(0.32 * size, 0.025 * size, 4, 12).rotateX(Math.PI / 2).translate(x, y + 0.35 * size, z), GOLD)
  const n = Math.round(8 * size)
  for (let k = 0; k < n; k++) {
    const a = (k / n) * Math.PI * 2
    const gx = x + Math.cos(a) * 0.55 * size, gz = z + Math.sin(a) * 0.55 * size
    b.add(new THREE.SphereGeometry(0.09 * Math.sqrt(size), 6, 5).translate(gx, y + 0.02, gz), '#fff1cf', '#ffd99a')
  }
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2 + 0.3
    b.add(new THREE.SphereGeometry(0.07 * Math.sqrt(size), 6, 5).translate(x + Math.cos(a) * 0.32 * size, y + 0.42 * size, z + Math.sin(a) * 0.32 * size), '#fff1cf', '#ffd99a')
  }
  b.add(new THREE.ConeGeometry(0.12 * size, 0.4 * size, 8).rotateX(Math.PI).translate(x, y - 0.35 * size, z), GOLD)
}

// The mirrors work with the stencil buffer (the composer keeps one). Bits: 1 the north wall's panes, 2 the south's,
// 4 the far wall's panes seen in either. A pane marks the pixels where it is really seen (depth tested, no colour, no
// depth); there the depth is reset to far (stencil equal, depth always: a written gl_FragDepth is what the depth test
// compares, so the reset can't be depth tested itself); the room reflected in it draws there and nowhere else.
const S = THREE

/** Mark where a pane is seen: stencil := ref where (stencil & mask) == (ref & mask) and the depth test passes. */
function markMaterial(ref, mask) {
  return new THREE.ShaderMaterial({
    vertexShader: 'void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'void main() { gl_FragColor = vec4(0.0); }',
    colorWrite: false, depthWrite: false, depthTest: true, side: THREE.DoubleSide,
    stencilWrite: true, stencilRef: ref, stencilFuncMask: mask, stencilWriteMask: 0xff,
    stencilFunc: mask ? S.EqualStencilFunc : S.AlwaysStencilFunc, stencilZPass: S.ReplaceStencilOp, stencilFail: S.KeepStencilOp, stencilZFail: S.KeepStencilOp,
  })
}

/** Reset the depth to far where the stencil is exactly `ref`. */
function resetMaterial(ref) {
  return new THREE.ShaderMaterial({
    vertexShader: 'void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'void main() { gl_FragDepth = 1.0; gl_FragColor = vec4(0.0); }',
    colorWrite: false, depthWrite: true, depthTest: true, depthFunc: S.AlwaysDepth, side: THREE.DoubleSide,
    stencilWrite: true, stencilRef: ref, stencilFunc: S.EqualStencilFunc, stencilWriteMask: 0,
    stencilZPass: S.KeepStencilOp, stencilFail: S.KeepStencilOp, stencilZFail: S.KeepStencilOp,
  })
}

/** Draw everything in `obj` only where the stencil is exactly `ref`, at `order`. */
export function stencilled(obj, ref, order) {
  obj.traverse((m) => {
    // on the meshes only: a group's renderOrder would become its children's groupOrder, sorted before any renderOrder
    if (!m.material) return
    m.renderOrder = order
    for (const mat of Array.isArray(m.material) ? m.material : [m.material]) {
      mat.stencilWrite = true
      mat.stencilRef = ref
      mat.stencilFunc = S.EqualStencilFunc
      mat.stencilFuncMask = 0xff
      mat.stencilWriteMask = 0
      mat.stencilZPass = mat.stencilFail = mat.stencilZFail = S.KeepStencilOp
    }
  })
  return obj
}

export function colomboMeshes(P) {
  const ext = builder(), extGlass = builder(), see = builder() // outside; window glass you see through
  const room = builder(), roomGlass = builder(), backing = builder()
  const tiles = texBuilder(), sky = texBuilder(), sign = texBuilder()
  const Y = P.floor, zm = colomboMid(), w = C.wall, { ix0, ix1, iz0, iz1 } = P.inner
  const G = Y + C.ground, top = Y + C.top, ceil = G + C.upper
  const U = (u) => C.x0 + u

  // ---- the front: openings for the doors and two display windows below, three arched windows to the gallery ----
  const win = 3.4, doorH = 3.7
  const front = [
    { a0: zm - C.door / 2, a1: zm + C.door / 2, y0: 0, y1: doorH + 0.9 },
    ...[-1, 1].map((s) => ({ a0: zm + s * 5 - win / 2, a1: zm + s * 5 + win / 2, y0: 0.55, y1: 4.6 })),
    ...[-1, 0, 1].map((s) => ({ a0: zm + s * 5 - 1.1, a1: zm + s * 5 + 1.1, y0: C.ground + 0.9, y1: C.ground + 4.3 })),
  ]
  for (const [a0, a1, y0, y1] of wallPieces(C.z0, C.z1, -1.5, C.top, front)) {
    ext.box(C.x0 + w / 2, (a0 + a1) / 2, w, a1 - a0, Y + y0, Y + y1, 0, FACADE)
    if (y1 > 0 && y0 < C.ground) room.box(ix0 + 0.02, (a0 + a1) / 2, 0.04, a1 - a0, Y + Math.max(0, y0), Y + Math.min(C.ground, y1), 0, y0 < 1.2 ? JACARANDA : CREAM)
    if (y1 > C.ground && y0 < C.ground + C.upper) room.box(ix0 + 0.02, (a0 + a1) / 2, 0.04, a1 - a0, Y + Math.max(C.ground, y0), Y + Math.min(C.ground + C.upper, y1), 0, CREAM)
  }
  // the front's dress: pilasters, the sign band, cornices, balconies, the attic floors' windows, the date
  for (const z of [C.z0 + 0.4, zm - 7.3, zm - 2.7, zm + 2.7, zm + 7.3, C.z1 - 0.4]) ext.box(C.x0 - 0.12, z, 0.3, 0.7, Y - 1.5, Y + C.ground - 0.4, 0, TRIM)
  ext.box(C.x0 - 0.18, zm, 0.36, C.z1 - C.z0 + 0.4, Y + 4.6, Y + 4.75, 0, TRIM)
  ext.box(C.x0 - 0.25, zm, 0.5, C.z1 - C.z0 + 0.6, Y + C.ground - 0.4, Y + C.ground, 0, TRIM)
  sign.add(quad([C.x0 - 0.05, Y + 4.8, C.z0 + 2.5], [C.x0 - 0.05, Y + 4.8, C.z1 - 2.5], [C.x0 - 0.05, Y + 5.75, C.z1 - 2.5], [C.x0 - 0.05, Y + 5.75, C.z0 + 2.5])) // read left to right from the street (+z on the right)
  for (const s of [-1, 0, 1]) {
    const z = zm + s * 5
    ext.add(new THREE.CylinderGeometry(1.25, 1.25, 0.3, 14, 1, false, 0, Math.PI).rotateZ(Math.PI / 2).translate(C.x0 - 0.1, Y + C.ground + 4.3, z), TRIM) // the arch's hood
    ext.box(C.x0 - 0.45, z, 0.9, 2.8, Y + C.ground + 0.65, Y + C.ground + 0.85, 0, STONE) // balcony slab
    ext.box(C.x0 - 0.88, z, 0.05, 2.7, Y + C.ground + 0.85, Y + C.ground + 1.85, 0, IRON)
    for (let k = -1.2; k <= 1.21; k += 0.3) ext.box(C.x0 - 0.88, z + k, 0.04, 0.04, Y + C.ground + 0.85, Y + C.ground + 1.85, 0, IRON)
    for (const fy of [C.ground + C.upper + 0.9, C.ground + C.upper + 4.1]) {
      const on = (s + fy) % 2 === 0
      extGlass.box(C.x0 - 0.06, z, 0.12, 1.5, Y + fy, Y + fy + 2.3, 0, GLASS, on ? WARM : null)
      ext.box(C.x0 - 0.12, z, 0.2, 2.1, Y + fy - 0.2, Y + fy, 0, TRIM)
      ext.box(C.x0 - 0.12, z, 0.2, 2.1, Y + fy + 2.3, Y + fy + 2.6, 0, TRIM)
      for (const d of [-0.9, 0.9]) ext.box(C.x0 - 0.12, z + d, 0.2, 0.3, Y + fy, Y + fy + 2.3, 0, TRIM)
    }
  }
  ext.box(C.x0 - 0.3, zm, 0.6, C.z1 - C.z0 + 0.8, top - 0.7, top, 0, TRIM)
  ext.box(C.x0 + 0.3, zm, 0.6, 7, top, top + 2.2, 0, FACADE) // the attic over the middle, with the date
  ext.add(new THREE.CylinderGeometry(3.5, 3.5, 0.6, 16, 1, false, 0, Math.PI).rotateZ(Math.PI / 2).translate(C.x0 + 0.3, top + 2.2, zm), FACADE)
  for (const z of [C.z0 + 0.6, C.z1 - 0.6]) { ext.box(C.x0 + 0.2, z, 0.6, 0.6, top, top + 1.0, 0, TRIM); ext.add(new THREE.SphereGeometry(0.32, 8, 6).translate(C.x0 + 0.2, top + 1.3, z), TRIM) }
  // the door: two leaves of carved wood and glass folded back into the reveals, a fanlight over them
  for (const s of [-1, 1]) ext.box(C.x0 + w + 0.3, zm + s * (C.door / 2 - 0.08), 0.75, 0.08, Y, Y + doorH, 0, JACARANDA)
  see.box(C.x0 + w / 2, zm, 0.06, C.door, Y + doorH, Y + doorH + 0.9, 0, '#d8e4e8')
  ext.box(C.x0 + w / 2, zm, w + 0.1, C.door, Y + doorH - 0.08, Y + doorH + 0.04, 0, JACARANDA)
  // the display windows' glass in bronze frames
  for (const s of [-1, 1]) {
    const z = zm + s * 5
    see.box(C.x0 + w / 2, z, 0.04, win, Y + 0.55, Y + 4.6, 0, '#d8e4e8')
    for (const d of [-win / 2, 0, win / 2]) ext.box(C.x0 + w / 2, z + d, 0.12, 0.1, Y + 0.55, Y + 4.6, 0, '#6b5130')
    ext.box(C.x0 + w / 2, z, 0.12, win, Y + 3.6, Y + 3.7, 0, '#6b5130')
    ext.box(C.x0 - 0.1, z, 0.3, win + 0.4, Y + 0.35, Y + 0.55, 0, STONE)
  }
  // the gallery's arched windows
  for (const s of [-1, 0, 1]) see.box(C.x0 + w / 2, zm + s * 5, 0.04, 2.2, Y + C.ground + 0.9, Y + C.ground + 4.3, 0, '#d8e4e8')
  // steps up from the sidewalk
  for (const st of P.steps) ext.box(st.x, st.z, st.run, st.w, st.y - 0.5, st.y, 0, '#a8a196')

  // ---- the other walls: the sides and back, plain outside, windows on the street sides ----
  ext.box(C.x1 - w / 2, zm, w, C.z1 - C.z0, Y - 1.5, top, 0, FACADE)
  ext.box((C.x0 + C.x1) / 2, C.z0 + w / 2, C.x1 - C.x0, w, Y - 1.5, top, 0, FACADE)
  ext.box((C.x0 + C.x1) / 2, C.z1 - w / 2, C.x1 - C.x0, w, Y - 1.5, top, 0, FACADE)
  for (let x = C.x0 + 2.5; x < C.x1 - 1.5; x += 3) for (const fy of [C.ground + 1, C.ground + C.upper + 0.9, C.ground + C.upper + 4.1]) {
    extGlass.box(x, C.z1 + 0.06, 1.3, 0.12, Y + fy, Y + fy + 2.2, 0, GLASS, (x + fy) % 3 < 1 ? WARM : null)
    ext.box(x, C.z1 + 0.1, 1.7, 0.14, Y + fy - 0.15, Y + fy, 0, TRIM)
  }
  for (let z = C.z0 + 2; z < C.z1 - 1; z += 3.2) for (const fy of [1.2, C.ground + 1, C.ground + C.upper + 0.9, C.ground + C.upper + 4.1]) {
    extGlass.box(C.x1 + 0.06, z, 0.12, 1.3, Y + fy, Y + fy + 2.2, 0, GLASS, (z + fy) % 3 < 1 ? WARM : null)
  }
  ext.box((C.x0 + C.x1) / 2, zm, C.x1 - C.x0 + 0.6, C.z1 - C.z0 + 0.6, top - 0.6, top, 0, TRIM)
  ext.box((C.x0 + C.x1) / 2, zm, C.x1 - C.x0 - 1, C.z1 - C.z0 - 1, top - 0.1, top, 0, '#8e8a84') // the roof
  // the skylight's lantern on the roof, over the opening
  const wl = C.well
  extGlass.box(U((wl.u0 + wl.u1) / 2), zm, wl.u1 - wl.u0 + 1, wl.v * 2 + 1, top, top + 1.2, 0, '#9fb7bf', '#ffe6b0')
  ext.add(new THREE.ConeGeometry(Math.hypot(wl.u1 - wl.u0 + 1, wl.v * 2 + 1) / 2, 2.2, 4).rotateY(Math.PI / 4).scale(1, 1, (wl.v * 2 + 1) / (wl.u1 - wl.u0 + 1)).translate(U((wl.u0 + wl.u1) / 2), top + 2.3, zm), '#7c8f96')
  // the houses on Ouvidor beside it
  for (const h of P.houses) sobrado(ext, extGlass, h)

  // ---- inside: the floor, the ceilings, the gallery ----
  tiles.add(quad([ix0, Y + 0.012, iz1], [ix1, Y + 0.012, iz1], [ix1, Y + 0.012, iz0], [ix0, Y + 0.012, iz0], (ix1 - ix0) / 0.8, (iz1 - iz0) / 0.8))
  const wx0 = U(wl.u0), wx1 = U(wl.u1), wz0 = zm - wl.v, wz1 = zm + wl.v
  const around = [[ix0, wx0, iz0, iz1], [wx1, ix1, iz0, iz1], [wx0, wx1, iz0, wz0], [wx0, wx1, wz1, iz1]]
  for (const [a0, a1, b0, b1] of around) {
    room.box((a0 + a1) / 2, (b0 + b1) / 2, a1 - a0, b1 - b0, G - 0.4, G - 0.05, 0, CREAM)
    room.box((a0 + a1) / 2, (b0 + b1) / 2, a1 - a0, b1 - b0, G - 0.05, G, 0, '#7a4a2c') // the gallery's boards
    // gilt mouldings across the ceiling in coffers
    for (let x = a0 + 1.2; x < a1; x += 2.4) room.box(x, (b0 + b1) / 2, 0.08, b1 - b0, G - 0.46, G - 0.4, 0, GOLD)
    for (let z = b0 + 1.2; z < b1; z += 2.4) room.box((a0 + a1) / 2, z, a1 - a0, 0.08, G - 0.46, G - 0.4, 0, GOLD)
  }
  // the opening's edge: a carved fascia, the iron railing on the gallery above it
  for (const [x, z, sx, sz] of [[(wx0 + wx1) / 2, wz0, wx1 - wx0, 0.12], [(wx0 + wx1) / 2, wz1, wx1 - wx0, 0.12], [wx0, zm, 0.12, wz1 - wz0], [wx1, zm, 0.12, wz1 - wz0]]) {
    room.box(x, z, sx + 0.12, sz + 0.12, G - 0.9, G, 0, JACARANDA)
    room.box(x, z, sx + 0.14, sz + 0.14, G - 0.95, G - 0.88, 0, GOLD)
    room.box(x, z, sx, sz, G + 0.98, G + 1.05, 0, '#2a2a2a')
    const n = Math.round(Math.max(sx, sz) / 0.14)
    for (let k = 0; k <= n; k++) {
      const t = k / n
      const px = sx > sz ? x - sx / 2 + sx * t : x, pz = sx > sz ? z : z - sz / 2 + sz * t
      room.box(px, pz, 0.025, 0.025, G, G + 1.0, 0, '#2a2a2a')
      if (k % 4 === 0) room.add(new THREE.TorusGeometry(0.1, 0.012, 4, 8).rotateY(sx > sz ? 0 : Math.PI / 2).translate(px, G + 0.5, pz), GOLD)
    }
  }
  // the upper ceiling round the skylight, the skylight itself in its iron frame
  const sx0 = wx0 - 0.6, sx1 = wx1 + 0.6, sz0 = wz0 - 0.6, sz1 = wz1 + 0.6
  for (const [a0, a1, b0, b1] of [[ix0, sx0, iz0, iz1], [sx1, ix1, iz0, iz1], [sx0, sx1, iz0, sz0], [sx0, sx1, sz1, iz1]]) room.box((a0 + a1) / 2, (b0 + b1) / 2, a1 - a0, b1 - b0, ceil, ceil + 0.3, 0, CREAM)
  sky.add(quad([sx0, ceil + 0.6, sz1], [sx1, ceil + 0.6, sz1], [sx1, ceil + 0.6, sz0], [sx0, ceil + 0.6, sz0]))
  for (const [x, z, sxx, szz] of [[(sx0 + sx1) / 2, sz0, sx1 - sx0, 0.3], [(sx0 + sx1) / 2, sz1, sx1 - sx0, 0.3], [sx0, (sz0 + sz1) / 2, 0.3, sz1 - sz0], [sx1, (sz0 + sz1) / 2, 0.3, sz1 - sz0]]) room.box(x, z, sxx, szz, ceil, ceil + 0.6, 0, GOLD)
  for (let x = sx0 + 2; x < sx1 - 0.5; x += 2) room.box(x, (sz0 + sz1) / 2, 0.06, sz1 - sz0, ceil + 0.5, ceil + 0.58, 0, '#2a2a2a')
  room.box((sx0 + sx1) / 2, (sz0 + sz1) / 2, sx1 - sx0, 0.06, ceil + 0.5, ceil + 0.58, 0, '#2a2a2a')

  // ---- the walls inside: wainscot, pilasters and the mirrors down both long walls, panelling, the back cabinet ----
  const panes = []
  for (const [z, f] of [[iz0, 1], [iz1, -1]]) {
    const zi = z + f * 0.03
    for (const [y0, y1, lo] of [[0, C.ground - 0.4, true], [C.ground, C.ground + C.upper, false]]) {
      const by = Y + y0
      room.box((ix0 + ix1) / 2, zi, ix1 - ix0, 0.06, by, by + (lo ? 1.2 : 0.9), 0, JACARANDA)
      room.box((ix0 + ix1) / 2, zi + f * 0.03, ix1 - ix0, 0.06, by + (lo ? 1.2 : 0.9), by + (lo ? 1.28 : 0.98), 0, GOLD)
      const m0 = by + (lo ? C.mirror.y0 : 1.05), m1 = by + (lo ? C.mirror.y1 : C.upper - 0.9)
      room.box((ix0 + ix1) / 2, zi, ix1 - ix0, 0.04, m1, Y + y1, 0, CREAM)
      for (let u = C.mirror.u0; u <= C.mirror.u1 + 1e-6; u += C.mirror.bay) {
        const x = U(u)
        room.box(x, zi + f * 0.05, 0.42, 0.12, by + (lo ? 1.28 : 0.98), m1 + 0.3, 0, JAC_LIGHT) // pilaster
        room.box(x, zi + f * 0.09, 0.52, 0.16, m1 + 0.05, m1 + 0.35, 0, GOLD) // its capital
        if (u + C.mirror.bay <= C.mirror.u1 + 1e-6) {
          const a = x + 0.21, b = U(u + C.mirror.bay) - 0.21
          // the mirror's frame, its arched head, the pane
          room.box((a + b) / 2, zi + f * 0.02, b - a, 0.06, m0 - 0.08, m0, 0, JACARANDA)
          room.box((a + b) / 2, zi + f * 0.02, b - a, 0.06, m1, m1 + 0.12, 0, JACARANDA)
          room.add(new THREE.RingGeometry((b - a) / 2 - 0.12, (b - a) / 2, 12, 1, 0, Math.PI).translate((a + b) / 2, m1 + 0.05, zi + f * 0.05), GOLD)
          panes.push({ x0: a, x1: b, y0: m0, y1: m1 + (b - a) / 2 - 0.12, z: zi + f * 0.055, f })
          backing.box((a + b) / 2, zi, b - a, 0.02, m0, m1 + (b - a) / 2 - 0.12, 0, '#38444a')
        }
      }
      // panels where there are no mirrors: by the doors and at the back
      for (const [a, b] of [[ix0, U(C.mirror.u0) - 0.21], [U(C.mirror.u1) + 0.21, ix1]]) if (b > a) room.box((a + b) / 2, zi, b - a, 0.05, by + (lo ? 1.28 : 0.98), m1 + 0.3, 0, '#5a301e')
    }
  }
  // the back wall: panelling, the great cabinet of jars and bottles in its middle
  room.box(ix1 - 0.03, zm, 0.06, iz1 - iz0, Y, Y + 1.2, 0, JACARANDA)
  room.box(ix1 - 0.03, zm, 0.05, iz1 - iz0, Y + 1.2, G - 0.4, 0, '#5a301e')
  room.box(ix1 - 0.03, zm, 0.05, iz1 - iz0, G, ceil, 0, CREAM)
  {
    const K = P.items.cabinet
    room.box((K.x0 + K.x1) / 2, zm, K.x1 - K.x0, K.z1 - K.z0, Y, Y + K.h, 0, JACARANDA)
    room.box((K.x0 + K.x1) / 2 - 0.1, zm, K.x1 - K.x0 + 0.2, K.z1 - K.z0 + 0.3, Y + K.h, Y + K.h + 0.35, 0, GOLD)
    let k = 3
    for (let y = Y + 1.1; y < Y + K.h - 0.3; y += 0.55) {
      room.box(K.x0 - 0.02, zm, 0.04, K.z1 - K.z0 - 0.3, y, y + 0.03, 0, JAC_LIGHT)
      for (let z = K.z0 + 0.3; z < K.z1 - 0.25; z += 0.22) {
        k = (k * 16807) % 2147483647
        const jar = k % 3 !== 0
        if (jar) roomGlass.add(new THREE.CylinderGeometry(0.07, 0.07, 0.24, 8).translate(K.x0 - 0.12, y + 0.15, z), '#e6eef0')
        room.add(new THREE.CylinderGeometry(jar ? 0.055 : 0.04, jar ? 0.055 : 0.045, jar ? 0.14 : 0.3, 6).translate(K.x0 - 0.12, y + (jar ? 0.1 : 0.18), z), jar ? PASTRY[k % PASTRY.length] : ['#3c5a2a', '#6b1d1d', '#a0752a'][k % 3])
      }
    }
    roomGlass.box(K.x0 - 0.25, zm, 0.03, K.z1 - K.z0 - 0.2, Y + 1.0, Y + K.h - 0.1, 0, '#e0eaee')
  }

  // ---- the counter and cases, the cashier's booth, the columns, the tables and chairs, the chandeliers ----
  P.items.counters.forEach((c, i) => counterCase(room, roomGlass, c, Y, 11 + i))
  P.items.cases.forEach((c, i) => counterCase(room, roomGlass, c, Y, 37 + i))
  {
    const b = P.items.booth, cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2
    room.box(cx, cz, b.x1 - b.x0, b.z1 - b.z0, Y, Y + 1.1, 0, JACARANDA)
    roomGlass.box(cx, cz, b.x1 - b.x0 - 0.1, b.z1 - b.z0 - 0.1, Y + 1.1, Y + 2.3, 0, '#cfe0e6')
    for (const x of [b.x0, b.x1]) for (const z of [b.z0, b.z1]) room.box(x, z, 0.1, 0.1, Y, Y + 2.4, 0, JACARANDA)
    room.box(cx, cz, b.x1 - b.x0 + 0.3, b.z1 - b.z0 + 0.3, Y + 2.3, Y + 2.6, 0, JACARANDA)
    room.box(cx, cz, b.x1 - b.x0 + 0.34, b.z1 - b.z0 + 0.34, Y + 2.5, Y + 2.56, 0, GOLD)
    room.box(cx, b.z0 + 0.35, 0.5, 0.35, Y + 1.1, Y + 1.4, 0, '#b8913e') // the brass till
  }
  for (const c of P.items.columns) {
    room.add(new THREE.CylinderGeometry(0.15, 0.17, C.ground - 0.9, 10).translate(c.x, Y + 0.3 + (C.ground - 0.9) / 2, c.z), '#24302b')
    room.add(new THREE.CylinderGeometry(0.24, 0.26, 0.3, 10).translate(c.x, Y + 0.15, c.z), '#24302b')
    room.add(new THREE.CylinderGeometry(0.34, 0.16, 0.5, 10).translate(c.x, G - 0.65, c.z), GOLD)
  }
  P.items.tables.forEach((t, k) => table(room, t.x, t.z, t.y, k))
  for (const c of P.items.chairs) chair(room, c.x, c.z, c.y, c.ry)
  for (const ch of P.items.chandeliers) chandelier(room, ch, ch.size > 1 ? ceil : G - 0.4)

  // ---- materials, meshes; the mirrors and the reflected copies ----
  const env = skyEnvironment()
  const tileTex = tileTexture(), skyTex = skylightTexture()
  const statics = [
    ext.mesh(nightMaterial({ side: THREE.DoubleSide })),
    extGlass.mesh(nightMaterial({ roughness: 0.18, metalness: 0.45, envMap: env, envMapIntensity: 0.9 }), { cast: false }),
    new THREE.Mesh(sign.geometry(), new THREE.MeshBasicMaterial({ map: signTexture(), side: THREE.DoubleSide })),
  ]
  const seeMat = new THREE.MeshStandardMaterial({ color: 0xd8e4e8, transparent: true, opacity: 0.18, roughness: 0.05, metalness: 0.3, envMap: env, depthWrite: false })
  const seeMesh = see.mesh(seeMat, { cast: false })
  statics.push(seeMesh)

  const roomParts = (gain) => {
    const mat = interiorMaterial({ gain }), tileMat = interiorMaterial({ map: tileTex, gain }), skyMat = interiorMaterial({ map: skyTex, gain: gain * 1.9 })
    const glassMat = new THREE.MeshLambertMaterial({ color: 0xdfeaee, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true })
    return [room.mesh(mat, { cast: false }), new THREE.Mesh(tiles.geometry(), tileMat), new THREE.Mesh(sky.geometry(), skyMat), roomGlass.mesh(glassMat, { cast: false })]
  }
  const interior = new THREE.Group()
  for (const m of roomParts(1)) interior.add(m)

  // the panes: the depth reset, then the reflected room (both after the opaque world), then a faint silvering on top
  const paneGeo = (list) => {
    const pos = []
    for (const p of list) pos.push(p.x0, p.y0, p.z, p.x1, p.y0, p.z, p.x1, p.y1, p.z, p.x0, p.y0, p.z, p.x1, p.y1, p.z, p.x0, p.y1, p.z)
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    return g
  }
  // Each wall's chain, in draw order: its panes marked (100), the depth reset there (101), the room reflected in it
  // (102); in that reflection the far wall's mirrors stand where they reflect to, marked in turn (103), the depth
  // reset (104), and the room reflected twice, which is the room moved across by twice the width (105); a faint
  // silvering over both (transparent, after all of it).
  const copies = []
  const silverMat = () => new THREE.MeshBasicMaterial({ color: 0xc8d4d8, transparent: true, opacity: 0.08, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true })
  const N = iz0 + 0.03, Sz = iz1 - 0.03
  for (const [plane, other, f, ref] of [[N, Sz, 1, 1], [Sz, N, -1, 2]]) {
    const ref2 = ref | 4
    const list = panes.filter((p) => p.f === f)
    const far = panes.filter((p) => p.f !== f).map((p) => ({ ...p, z: 2 * plane - p.z + f * 0.02 })) // the far mirrors, as reflected here
    const mark = new THREE.Mesh(paneGeo(list), markMaterial(ref, 0))
    mark.renderOrder = 100
    const reset = new THREE.Mesh(paneGeo(list), resetMaterial(ref))
    reset.renderOrder = 101
    const copy = new THREE.Group()
    for (const m of roomParts(0.82)) copy.add(m)
    copy.scale.z = -1
    copy.position.z = 2 * plane
    stencilled(copy, ref, 102)
    const mark2 = new THREE.Mesh(paneGeo(far), markMaterial(ref2, ref))
    mark2.renderOrder = 103
    const reset2 = new THREE.Mesh(paneGeo(far), resetMaterial(ref2))
    reset2.renderOrder = 104
    const copy2 = new THREE.Group()
    for (const m of roomParts(0.68)) copy2.add(m)
    copy2.add(backing.mesh(interiorMaterial({ gain: 0.68 }), { cast: false }))
    copy2.position.z = 2 * (plane - other)
    stencilled(copy2, ref2, 105)
    const silver = new THREE.Mesh(paneGeo(list), silverMat())
    const silver2 = stencilled(new THREE.Mesh(paneGeo(far), silverMat()), ref2, 106)
    silver.renderOrder = 106
    const g = new THREE.Group()
    g.add(mark, reset, copy, mark2, reset2, copy2, silver, silver2)
    g.userData = { plane, shift: 2 * (plane - other), f, ref, ref2 }
    copies.push(g)
  }
  return { statics, interior, copies, panes }
}
