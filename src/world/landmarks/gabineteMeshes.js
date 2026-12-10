// Draws the Real Gabinete Português de Leitura (gabinete.js): outside, the Neo-Manueline front in lioz (one extruded
// outline with its pointed portals, windows and rose cut through it; rope mouldings swept along every arch, twisted
// columns, the four statues in canopied niches, pinnacles, armillary spheres), plain lioz sides with blind arches;
// inside, the vestibule and the reading room: tiers of carved bookcases full of leather spines (a canvas texture)
// on every wall behind two iron galleries on brackets, the coffered ceiling, the stained-glass lantern and the great
// chandelier, the reading tables with their green lamps, the librarian's desk, the cases of old books, the silver
// monument at the back.
import * as THREE from 'three'
import { skyEnvironment } from '../skyEnvironment.js'
import { builder, nightMaterial, interiorMaterial, canvasTexture, quad, texBuilder, GLASS, WARM, IRON } from './build.js'
import { GABINETE as G, gabineteMid } from './gabinete.js'

const LIOZ = '#efe9dc', LIOZ_DARK = '#d8cfbd', WOOD = '#3a2214', WOOD_MID = '#55321d', GILT = '#c2a052', SILVER = '#c9cdd2'

/** A pointed (equilateral, lifted) arch outline: [a, y] points from the left foot up and over to the right foot. */
function arch(cx, y0, w, spring, lift = 1.08, n = 10) {
  const r = w * lift, pts = [[cx - w / 2, y0]]
  // the left arc is centred to the right of the opening, the right arc to the left
  const apexY = y0 + spring + Math.sqrt(r * r - (r - w / 2) ** 2)
  const left = [cx - w / 2 + r, y0 + spring], right = [cx + w / 2 - r, y0 + spring]
  const a0 = Math.PI, a1 = Math.PI - Math.acos((r - w / 2) / r)
  for (let i = 0; i <= n; i++) { const t = a0 + ((a1 - a0) * i) / n; pts.push([left[0] + Math.cos(t) * r, left[1] + Math.sin(t) * r]) }
  for (let i = n; i >= 0; i--) { const t = Math.PI - (a0 + ((a1 - a0) * i) / n); pts.push([right[0] + Math.cos(t) * r, right[1] + Math.sin(t) * r]) }
  pts.push([cx + w / 2, y0])
  return { pts, apexY }
}

/** A rope moulding along a 2D outline on a wall plane: world (x0 + a, y0 + y, z). */
function rope(b, pts, x0, y0, z, radius, color) {
  const curve = new THREE.CatmullRomCurve3(pts.map(([a, y]) => new THREE.Vector3(x0 + a, y0 + y, z)))
  b.add(new THREE.TubeGeometry(curve, pts.length * 2, radius, 5, false), color)
}

function bookTexture() {
  return canvasTexture(512, 512, (ctx, w, h) => {
    let s = 1837
    const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647)
    const LEATHER = ['#5a2a18', '#6e1f1a', '#2d3f2a', '#1f2a44', '#8a5a2b', '#3a2416', '#7a3b1f', '#4a1c22', '#2a2a2a', '#9a7040', '#51402a']
    ctx.fillStyle = '#1b0f08'
    ctx.fillRect(0, 0, w, h)
    const shelf = h / 4
    for (let k = 0; k < 4; k++) {
      const base = (k + 1) * shelf - 10
      let x = 2
      while (x < w - 4) {
        const bw = 9 + rnd() * 16, bh = shelf * (0.62 + rnd() * 0.3)
        const col = LEATHER[Math.floor(rnd() * LEATHER.length)]
        ctx.fillStyle = col
        ctx.fillRect(x, base - bh, bw - 1, bh)
        // gilt bands and a title label on the spine
        ctx.fillStyle = 'rgba(214,176,90,0.9)'
        for (const f of [0.1, 0.16, 0.84, 0.9]) ctx.fillRect(x + 1, base - bh * f, bw - 3, 2)
        if (rnd() < 0.6) { ctx.fillStyle = 'rgba(20,10,5,0.6)'; ctx.fillRect(x + 2, base - bh * 0.7, bw - 5, bh * 0.14) }
        ctx.fillStyle = 'rgba(0,0,0,0.25)'
        ctx.fillRect(x + bw - 2, base - bh, 1, bh)
        x += bw
        if (rnd() < 0.04) x += 10 // a gap
      }
      ctx.fillStyle = '#3a2214'
      ctx.fillRect(0, base, w, 10)
      ctx.fillStyle = 'rgba(194,160,82,0.6)'
      ctx.fillRect(0, base, w, 2)
    }
  })
}

function parquetTexture() {
  return canvasTexture(256, 256, (ctx, w) => {
    const t = w / 4
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
      const x = i * t, y = j * t, k = (i + j) % 2
      for (let p = 0; p < 4; p++) {
        ctx.fillStyle = ['#6b4126', '#7a4b2c', '#5e3820', '#734628'][(p + i * 3 + j) % 4]
        if (k) ctx.fillRect(x + (p * t) / 4, y, t / 4, t)
        else ctx.fillRect(x, y + (p * t) / 4, t, t / 4)
      }
      ctx.strokeStyle = 'rgba(0,0,0,0.35)'
      ctx.strokeRect(x + 0.5, y + 0.5, t - 1, t - 1)
    }
  })
}

function marbleTexture() {
  return canvasTexture(128, 128, (ctx, w) => {
    const t = w / 2
    for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) { ctx.fillStyle = (i + j) % 2 ? '#3d3d3f' : '#ece8e0'; ctx.fillRect(i * t, j * t, t, t) }
  })
}

function lanternTexture() {
  return canvasTexture(512, 384, (ctx, w, h) => {
    ctx.fillStyle = '#efd99a'
    ctx.fillRect(0, 0, w, h)
    const COLS = ['#2d6b8f', '#a83228', '#d9a032', '#3f7f4d', '#6b3f8f', '#e8c870']
    // a border, a cross of the Order of Christ in the middle on a ring of panes
    for (let i = 0; i < 32; i++) for (const y of [0, h - 20]) { ctx.fillStyle = COLS[i % COLS.length]; ctx.fillRect((i / 32) * w, y, w / 32, 20) }
    for (let i = 0; i < 24; i++) for (const x of [0, w - 20]) { ctx.fillStyle = COLS[(i + 2) % COLS.length]; ctx.fillRect(x, (i / 24) * h, 20, h / 24) }
    for (let k = 0; k < 48; k++) {
      const a = (k / 48) * Math.PI * 2
      ctx.fillStyle = COLS[k % COLS.length]
      ctx.beginPath(); ctx.arc(w / 2 + Math.cos(a) * 120, h / 2 + Math.sin(a) * 120, 12, 0, Math.PI * 2); ctx.fill()
    }
    ctx.fillStyle = '#f6f0e0'; ctx.beginPath(); ctx.arc(w / 2, h / 2, 95, 0, Math.PI * 2); ctx.fill()
    ctx.fillStyle = '#b8261d'
    const arm = (rot) => { ctx.save(); ctx.translate(w / 2, h / 2); ctx.rotate(rot); ctx.beginPath(); ctx.moveTo(-14, 0); ctx.lineTo(-30, -82); ctx.lineTo(30, -82); ctx.lineTo(14, 0); ctx.fill(); ctx.restore() }
    for (let k = 0; k < 4; k++) arm((k * Math.PI) / 2)
    ctx.fillStyle = '#f6f0e0'
    ctx.fillRect(w / 2 - 4, h / 2 - 70, 8, 140); ctx.fillRect(w / 2 - 70, h / 2 - 4, 140, 8)
    ctx.strokeStyle = 'rgba(25,25,25,0.85)'
    ctx.lineWidth = 2
    for (let x = 0; x <= w; x += 32) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke() }
    for (let y = 0; y <= h; y += 32) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke() }
  }, { repeat: false })
}

/** A robed stone figure on a plinth, facing -z. */
function statue(b, x, y, z, k) {
  b.box(x, z, 0.9, 0.7, y, y + 0.35, 0, LIOZ_DARK)
  b.add(new THREE.LatheGeometry([[0, 0], [0.42, 0], [0.36, 0.5], [0.3, 1.2], [0.26, 1.6], [0.3, 1.75], [0.12, 1.9], [0, 1.92]].map(([a, h]) => new THREE.Vector2(a, h)), 8).translate(x, y + 0.35, z), LIOZ)
  b.add(new THREE.SphereGeometry(0.17, 8, 6).translate(x, y + 2.4, z), LIOZ)
  // an arm with a book, a sword or a globe
  b.add(new THREE.BoxGeometry(0.12, 0.5, 0.12).rotateX(-0.9).translate(x + 0.22, y + 1.75, z - 0.2), LIOZ)
  if (k % 2) b.add(new THREE.SphereGeometry(0.16, 8, 6).translate(x + 0.24, y + 1.95, z - 0.42), LIOZ_DARK)
  else b.box(x + 0.24, z - 0.42, 0.3, 0.06, y + 1.85, y + 2.05, 0, LIOZ_DARK)
}

function armillary(b, x, y, z, r) {
  b.add(new THREE.TorusGeometry(r, r * 0.06, 4, 18).translate(x, y, z), GILT)
  b.add(new THREE.TorusGeometry(r, r * 0.06, 4, 18).rotateY(Math.PI / 2).translate(x, y, z), GILT)
  b.add(new THREE.TorusGeometry(r, r * 0.05, 4, 18).rotateX(Math.PI / 2).rotateZ(0.4).translate(x, y, z), GILT)
  b.add(new THREE.SphereGeometry(r * 0.25, 8, 6).translate(x, y, z), GILT)
}

function pinnacle(b, x, y, z, h, s = 0.32) {
  b.box(x, z, s * 2, s * 2, y, y + h * 0.5, 0, LIOZ)
  b.add(new THREE.ConeGeometry(s * 1.15, h * 0.55, 4).rotateY(Math.PI / 4).translate(x, y + h * 0.5 + h * 0.275, z), LIOZ)
  b.add(new THREE.SphereGeometry(s * 0.35, 6, 4).translate(x, y + h * 1.05, z), LIOZ)
}

function twisted(b, x, y0, y1, z) {
  b.add(new THREE.CylinderGeometry(0.15, 0.15, y1 - y0, 8).translate(x, (y0 + y1) / 2, z), LIOZ)
  for (let y = y0 + 0.12; y < y1; y += 0.2) b.add(new THREE.TorusGeometry(0.16, 0.045, 4, 10).rotateX(Math.PI / 2 + (Math.round(y * 5) % 2 ? 0.35 : -0.35)).translate(x, y, z), LIOZ_DARK)
  b.add(new THREE.CylinderGeometry(0.28, 0.2, 0.3, 8).translate(x, y1 + 0.15, z), LIOZ_DARK)
  b.add(new THREE.CylinderGeometry(0.22, 0.28, 0.3, 8).translate(x, y0 + 0.15, z), LIOZ_DARK)
}

function chandelier(b, x, y, z, top) {
  b.add(new THREE.CylinderGeometry(0.04, 0.04, top - y - 1.2, 4).translate(x, (top + y + 1.2) / 2, z), IRON)
  for (const [r, dy, n] of [[1.7, 0, 18], [1.05, 0.7, 12], [0.5, 1.3, 6]]) {
    b.add(new THREE.TorusGeometry(r, 0.05, 4, 24).rotateX(Math.PI / 2).translate(x, y + dy, z), GILT)
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2, lx = x + Math.cos(a) * r, lz = z + Math.sin(a) * r
      b.add(new THREE.CylinderGeometry(0.025, 0.03, 0.18, 4).translate(lx, y + dy + 0.1, lz), '#f4ecd8')
      b.add(new THREE.SphereGeometry(0.06, 5, 4).translate(lx, y + dy + 0.24, lz), '#fff2cc', '#ffd890')
    }
    for (let k = 0; k < 4; k++) { const a = (k / 4) * Math.PI * 2 + 0.4; b.add(new THREE.CylinderGeometry(0.015, 0.015, 1.4, 3).rotateZ(0.5).rotateY(-a).translate(x + Math.cos(a) * r * 0.5, y + dy + 0.6, z + Math.sin(a) * r * 0.5), IRON) }
  }
  b.add(new THREE.SphereGeometry(0.28, 8, 6).translate(x, y + 1.2, z), GILT)
  b.add(new THREE.ConeGeometry(0.22, 0.6, 8).rotateX(Math.PI).translate(x, y - 0.35, z), GILT)
}

export function gabineteMeshes(P) {
  const ext = builder(), extGlass = builder(), room = builder(), roomGlass = builder()
  const books = texBuilder(), floors = texBuilder(), marble = texBuilder(), lantern = texBuilder()
  const Y = P.floor, xm = gabineteMid(), w = G.wall, { ix0, ix1, iz0, iz1, rz0 } = P.inner
  const W = G.x1 - G.x0, top = Y + G.top, ceil = Y + G.H, cx = W / 2
  const topS = G.top - 2.6

  // ---- the front: one outline with its openings, extruded through the wall ----
  const outline = new THREE.Shape()
  outline.moveTo(0, -1.5); outline.lineTo(W, -1.5); outline.lineTo(W, topS); outline.lineTo(cx + 5.2, topS)
  outline.lineTo(cx + 5.2, G.top); outline.lineTo(cx, G.top + 2.4); outline.lineTo(cx - 5.2, G.top); outline.lineTo(cx - 5.2, topS); outline.lineTo(0, topS); outline.closePath()
  const portals = [{ cx, w: G.door, spring: 3.7, open: true }, { cx: cx - 6.6, w: 2.3, spring: 3.1 }, { cx: cx + 6.6, w: 2.3, spring: 3.1 }]
  const windows = [{ cx, w: 2.9, y0: 7.0, spring: 3.3 }, { cx: cx - 6.6, w: 2.2, y0: 7.0, spring: 3.0 }, { cx: cx + 6.6, w: 2.2, y0: 7.0, spring: 3.0 }]
  const rose = { cx, y: G.top - 2.6, r: 1.5 }
  const holeOf = (pts) => new THREE.Path(pts.map(([a, y]) => new THREE.Vector2(a, y)))
  const archs = []
  for (const p of portals) { const A = arch(p.cx, 0, p.w, p.spring); archs.push({ ...p, ...A, y0: 0 }); outline.holes.push(holeOf(A.pts)) }
  for (const p of windows) { const A = arch(p.cx, p.y0, p.w, p.spring); archs.push({ ...p, ...A, window: true }); outline.holes.push(holeOf(A.pts)) }
  const roseHole = new THREE.Path()
  roseHole.absarc(rose.cx, rose.y, rose.r, 0, Math.PI * 2, true)
  outline.holes.push(roseHole)
  ext.add(new THREE.ExtrudeGeometry(outline, { depth: w, bevelEnabled: false, curveSegments: 16 }).translate(G.x0, Y, G.z0), LIOZ)
  const zf = G.z0 - 0.02 // just in front of the face
  // rope mouldings round every arch, string courses across, the rose's ring
  for (const A of archs) {
    const lifted = A.pts.map(([a, y]) => [a + Math.sign(a - A.cx) * 0.16, y + (y > (A.y0 || 0) + A.spring ? 0.16 : 0)])
    rope(ext, lifted, G.x0, Y, zf - 0.08, 0.11, LIOZ_DARK)
    if (!A.window) for (const s of [-1, 1]) twisted(ext, G.x0 + A.cx + s * (A.w / 2 + 0.38), Y, Y + A.spring + 0.4, G.z0 - 0.24)
  }
  rope(ext, [[0.3, 5.8], [W / 2, 5.8], [W - 0.3, 5.8]], G.x0, Y, zf - 0.1, 0.13, LIOZ_DARK)
  rope(ext, [[0.3, topS - 0.6], [W / 2, topS - 0.6], [W - 0.3, topS - 0.6]], G.x0, Y, zf - 0.1, 0.15, LIOZ_DARK)
  ext.add(new THREE.TorusGeometry(rose.r + 0.15, 0.13, 5, 24).translate(G.x0 + rose.cx, Y + rose.y, zf - 0.1), LIOZ_DARK)
  // the plinth, broken by the main portal
  for (const [a0, a1] of [[-0.2, cx - G.door / 2 - 0.1], [cx + G.door / 2 + 0.1, W + 0.2]]) ext.box(G.x0 + (a0 + a1) / 2, G.z0 - 0.2, a1 - a0, 0.4, Y - 1.5, Y + 0.6, 0, LIOZ_DARK)
  ext.box(xm, G.z0 - 0.2, W + 0.5, 0.5, Y + topS - 0.3, Y + topS, 0, LIOZ_DARK) // cornice
  // the niches and their statues between the windows, canopies over them
  ;[-9.9, -3.3, 3.3, 9.9].forEach((d, k) => {
    const x = xm + d, ny = Y + 6.3
    ext.box(x, G.z0 - 0.08, 1.6, 0.16, ny, ny + 3.6, 0, LIOZ_DARK)
    ext.box(x, G.z0 - 0.3, 1.2, 0.5, ny - 0.4, ny, 0, LIOZ_DARK) // corbel
    rope(ext, arch(0, 0, 1.4, 2.8, 1.08, 6).pts, x, ny, G.z0 - 0.2, 0.07, LIOZ_DARK)
    statue(ext, x, ny, G.z0 - 0.45, k)
    ext.add(new THREE.ConeGeometry(0.8, 1.6, 4).rotateY(Math.PI / 4).translate(x, ny + 4.6, G.z0 - 0.35), LIOZ) // canopy
    pinnacle(ext, x, ny + 5.4, G.z0 - 0.35, 1.2, 0.18)
  })
  // the parapet: pinnacles along the top, tracery between, the gable's armillary sphere and cross
  for (let a = 0.6; a <= W - 0.5; a += 2.15) {
    if (Math.abs(a - cx) < 5.2) continue
    pinnacle(ext, G.x0 + a, top - 2.6, G.z0 + 0.3, 1.8, 0.24)
  }
  for (let a = 1.2; a < W - 1; a += 0.55) if (Math.abs(a - cx) > 5.3) ext.add(new THREE.TorusGeometry(0.2, 0.05, 3, 8, Math.PI).translate(G.x0 + a, top - 2.25, G.z0 + 0.3), LIOZ)
  for (const s of [-1, 1]) { pinnacle(ext, xm + s * 5.2, top, G.z0 + 0.3, 2.6, 0.36); armillary(ext, xm + s * 5.2, top + 3.3, G.z0 + 0.3, 0.5) }
  ext.box(xm, G.z0 + 0.3, 0.3, 0.3, top + 2.4, top + 4.6, 0, LIOZ)
  ext.box(xm, G.z0 + 0.3, 1.5, 0.3, top + 3.6, top + 3.95, 0, LIOZ)
  // the doors: the main one open (carved leaves folded back), the side portals shut
  for (const p of portals) {
    const A = arch(p.cx, 0, p.w, p.spring)
    const sh = new THREE.Shape(A.pts.map(([a, y]) => new THREE.Vector2(a, y)))
    if (p.open) {
      for (const s of [-1, 1]) ext.box(G.x0 + p.cx + s * (p.w / 2 - 0.08), G.z0 + w + 0.55, 0.1, 1.3, Y, Y + p.spring, 0, WOOD)
      const fan = new THREE.ShapeGeometry(new THREE.Shape(A.pts.filter(([, y]) => y >= p.spring - 0.01).map(([a, y]) => new THREE.Vector2(a, y))))
      extGlass.add(fan.translate(G.x0, Y, G.z0 + w * 0.5), '#3a5a6a', '#ffd9a0')
    } else {
      ext.add(new THREE.ShapeGeometry(sh).rotateY(Math.PI).translate(G.x0 + 2 * p.cx, Y, G.z0 + 0.35), WOOD) // turned to face the street (the arch is symmetric about cx)
      for (let y = 0.4; y < p.spring; y += 0.7) ext.box(G.x0 + p.cx, G.z0 + 0.32, p.w - 0.3, 0.04, Y + y, Y + y + 0.06, 0, GILT)
    }
  }
  // the windows' stained glass, a mullion and a roundel of tracery each; the rose
  for (const p of windows) {
    const A = arch(p.cx, p.y0, p.w, p.spring)
    extGlass.add(new THREE.ShapeGeometry(new THREE.Shape(A.pts.map(([a, y]) => new THREE.Vector2(a, y)))).translate(G.x0, Y, G.z0 + 0.3), '#3a4f8a', '#ffcf8a')
    ext.box(G.x0 + p.cx, G.z0 + 0.25, 0.14, 0.1, Y + p.y0, Y + p.y0 + p.spring + 0.3, 0, LIOZ)
    ext.add(new THREE.TorusGeometry(p.w * 0.2, 0.06, 4, 14).translate(G.x0 + p.cx, Y + p.y0 + p.spring + p.w * 0.35, G.z0 + 0.25), LIOZ)
  }
  extGlass.add(new THREE.CircleGeometry(rose.r, 20).translate(G.x0 + rose.cx, Y + rose.y, G.z0 + 0.3), '#8a2a3a', '#ffbf7a')
  for (let k = 0; k < 8; k++) ext.add(new THREE.BoxGeometry(0.08, rose.r * 2, 0.08).rotateZ((k * Math.PI) / 8).translate(G.x0 + rose.cx, Y + rose.y, G.z0 + 0.25), LIOZ)
  // steps up from the sidewalk
  for (const st of P.steps) ext.box(st.x, st.z, st.w, st.run, st.y - 0.6, st.y, 0, LIOZ_DARK)

  // ---- the sides and back: plain lioz with blind pointed arches, a cornice ----
  ext.box(G.x0 + w / 2, (G.z0 + G.z1) / 2, w, G.z1 - G.z0, Y - 1.5, top - 2.6, 0, LIOZ)
  ext.box(G.x1 - w / 2, (G.z0 + G.z1) / 2, w, G.z1 - G.z0, Y - 1.5, top - 2.6, 0, LIOZ)
  ext.box(xm, G.z1 - w / 2, W, w, Y - 1.5, top - 2.6, 0, LIOZ)
  for (let z = G.z0 + 3; z < G.z1 - 2; z += 3.4) for (const [x, f] of [[G.x0, -1], [G.x1, 1]]) {
    for (const y0 of [1.0, 7.0]) {
      const A = arch(0, 0, 1.6, y0 > 2 ? 3.2 : 2.6, 1.08, 6)
      const curve = new THREE.CatmullRomCurve3(A.pts.map(([a, y]) => new THREE.Vector3(x + f * 0.06, Y + y0 + y, z + a)))
      ext.add(new THREE.TubeGeometry(curve, 14, 0.07, 4, false), LIOZ_DARK)
      ext.add(new THREE.ShapeGeometry(new THREE.Shape(A.pts.map(([a, y]) => new THREE.Vector2(a, y)))).rotateY(f * Math.PI / 2).translate(x + f * 0.02, Y + y0, z), LIOZ_DARK)
    }
  }
  ext.box(xm, (G.z0 + G.z1) / 2, W + 0.5, G.z1 - G.z0 + 0.5, top - 3.1, top - 2.6, 0, LIOZ_DARK)
  ext.box(xm, (G.z0 + G.z1) / 2, W - 0.4, G.z1 - G.z0 - 0.4, top - 2.7, top - 2.6, 0, '#9a958c')
  // the lantern's roof, glazed, over the reading room's middle
  const lz = (rz0 + iz1) / 2, L = G.lantern
  extGlass.box(xm, lz, L.hx * 2 + 0.6, L.hz * 2 + 0.6, top - 2.6, top - 1.2, 0, '#8fa9b3', '#ffe0a8')
  ext.add(new THREE.ConeGeometry(Math.hypot(L.hx, L.hz) + 0.6, 2.2, 4).rotateY(Math.PI / 4).scale(1, 1, L.hz / L.hx).translate(xm, top - 0.1, lz), '#7c8f96')

  // ---- inside: the vestibule ----
  marble.add(quad([ix0, Y + 0.012, rz0 - 0.4], [ix1, Y + 0.012, rz0 - 0.4], [ix1, Y + 0.012, iz0], [ix0, Y + 0.012, iz0], (ix1 - ix0) / 0.9, (rz0 - 0.4 - iz0) / 0.9))
  const vy = Y + 5.2
  room.box(xm, (iz0 + rz0 - 0.4) / 2, ix1 - ix0, rz0 - 0.4 - iz0, vy, vy + 0.3, 0, WOOD_MID)
  for (let x = ix0 + 1.5; x < ix1; x += 1.8) room.box(x, (iz0 + rz0 - 0.4) / 2, 0.12, rz0 - 0.4 - iz0, vy - 0.2, vy, 0, WOOD)
  for (const [x, f] of [[ix0, 1], [ix1, -1]]) {
    room.box(x + f * 0.03, (iz0 + rz0) / 2, 0.06, rz0 - iz0, Y, Y + 1.3, 0, WOOD)
    room.box(x + f * 0.03, (iz0 + rz0) / 2, 0.05, rz0 - iz0, Y + 1.3, vy, 0, '#ece4d2')
  }
  // the front's inside face and the vestibule's wall with its pointed doorway, carved wood round it
  {
    const inner = new THREE.Shape()
    inner.moveTo(0, 0); inner.lineTo(W - 2 * w, 0); inner.lineTo(W - 2 * w, G.H); inner.lineTo(0, G.H); inner.closePath()
    const A = arch((W - 2 * w) / 2, 0, G.inner, 3.4)
    inner.holes.push(holeOf(A.pts))
    room.add(new THREE.ExtrudeGeometry(inner, { depth: 0.4, bevelEnabled: false, curveSegments: 12 }).translate(ix0, Y, rz0 - 0.4), '#ece4d2')
    rope(room, A.pts.map(([a, y]) => [a + Math.sign(a - (W - 2 * w) / 2) * 0.12, y + (y > 3.4 ? 0.12 : 0)]), ix0, Y, rz0 - 0.45, 0.09, GILT)
    rope(room, A.pts.map(([a, y]) => [a + Math.sign(a - (W - 2 * w) / 2) * 0.12, y + (y > 3.4 ? 0.12 : 0)]), ix0, Y, rz0 + 0.05, 0.09, GILT)
    const front = new THREE.Shape()
    front.moveTo(0, 0); front.lineTo(W - 2 * w, 0); front.lineTo(W - 2 * w, 5.2); front.lineTo(0, 5.2); front.closePath()
    front.holes.push(holeOf(arch((W - 2 * w) / 2, 0, G.door, 3.7).pts))
    room.add(new THREE.ExtrudeGeometry(front, { depth: 0.04, bevelEnabled: false, curveSegments: 12 }).translate(ix0, Y, iz0 + 0.01), '#ece4d2')
  }

  // ---- inside: the reading room ----
  floors.add(quad([ix0, Y + 0.012, iz1], [ix1, Y + 0.012, iz1], [ix1, Y + 0.012, rz0], [ix0, Y + 0.012, rz0], (ix1 - ix0) / 1.2, (iz1 - rz0) / 1.2))
  const tiers = [[0.25, G.levels[0] - 0.25], [G.levels[0] + 0.25, G.levels[1] - 0.25], [G.levels[1] + 0.25, G.H - 0.4]]
  // the four walls as runs along them: start, end, the inward normal, how to place a point (along a, out d)
  const walls = [
    { a0: ix0, a1: ix1, at: (a, d) => [a, iz1 - d], ry: 0, door: null }, // back
    { a0: ix0, a1: ix1, at: (a, d) => [a, rz0 + d], ry: 0, door: [xm - G.inner / 2 - 0.3, xm + G.inner / 2 + 0.3] }, // front (the vestibule's wall)
    { a0: rz0, a1: iz1, at: (a, d) => [ix0 + d, a], ry: Math.PI / 2, door: null }, // west
    { a0: rz0, a1: iz1, at: (a, d) => [ix1 - d, a], ry: Math.PI / 2, door: null }, // east
  ]
  const bay = 1.55, deep = 0.32
  walls.forEach((Wl, wi) => {
    const len = Wl.a1 - Wl.a0, n = Math.round(len / bay), step = len / n
    for (const [t0, t1] of tiers) {
      for (let k = 0; k < n; k++) {
        const a0 = Wl.a0 + k * step, a1 = a0 + step, am = (a0 + a1) / 2
        // the doorway, and the silver monument at the back wall's middle, take their bays
        if (Wl.door && t0 < 4 && a1 > Wl.door[0] && a0 < Wl.door[1]) continue
        if (wi === 0 && t0 < 8 && Math.abs(am - xm) < 1.6) continue
        const [px0, pz0] = Wl.at(a0 + 0.11, 0.06), [px1, pz1] = Wl.at(a1 - 0.11, 0.06)
        const u0 = ((k * 7 + wi * 3 + Math.round(t0)) % 5) * 0.2
        books.add(quad([px0, Y + t0, pz0], [px1, Y + t0, pz1], [px1, Y + t1, pz1], [px0, Y + t1, pz0], (step - 0.22) / 1.6, (t1 - t0) / 1.56, u0, 0))
        // the carved post at the bay's edge, a pointed head over the bay
        const [qx, qz] = Wl.at(a0, deep / 2)
        room.box(qx, qz, Wl.ry ? deep : 0.22, Wl.ry ? 0.22 : deep, Y + t0 - 0.2, Y + t1 + 0.2, 0, WOOD)
        const [hx, hz] = Wl.at(am, deep - 0.04)
        const A = arch(0, 0, step - 0.22, 0, 1.1, 5)
        const head = A.pts.map(([a, y]) => (Wl.ry ? [0, y, a] : [a, y, 0]))
        const curve = new THREE.CatmullRomCurve3(head.map(([a, y, b]) => new THREE.Vector3(hx + a, Y + t1 - (A.apexY) + y, hz + b)))
        room.add(new THREE.TubeGeometry(curve, 10, 0.05, 4, false), GILT)
      }
      const [ex, ez] = Wl.at(Wl.a1, deep / 2)
      room.box(ex, ez, Wl.ry ? deep : 0.22, Wl.ry ? 0.22 : deep, Y + t0 - 0.2, Y + t1 + 0.2, 0, WOOD)
      // a cornice along the top of each tier
      const [mx, mz] = Wl.at((Wl.a0 + Wl.a1) / 2, deep / 2)
      room.box(mx, mz, Wl.ry ? deep + 0.1 : len, Wl.ry ? len : deep + 0.1, Y + t1 + 0.05, Y + t1 + 0.25, 0, WOOD_MID)
    }
    // the galleries: a walkway on brackets with an iron railing, at each level
    for (const lv of G.levels) {
      const d = G.gallery
      const [gx, gz] = Wl.at((Wl.a0 + Wl.a1) / 2, d / 2)
      room.box(gx, gz, Wl.ry ? d : len, Wl.ry ? len : d, Y + lv - 0.28, Y + lv, 0, WOOD_MID)
      room.box(gx, gz, Wl.ry ? d : len, Wl.ry ? len : d, Y + lv - 0.02, Y + lv, 0, '#6b4a2e')
      const [rx, rz] = Wl.at((Wl.a0 + Wl.a1) / 2, d - 0.04)
      room.box(rx, rz, Wl.ry ? 0.08 : len, Wl.ry ? len : 0.08, Y + lv + 0.95, Y + lv + 1.02, 0, GILT)
      room.box(rx, rz, Wl.ry ? 0.06 : len, Wl.ry ? len : 0.06, Y + lv - 0.4, Y + lv - 0.28, 0, GILT)
      for (let a = Wl.a0 + 0.1; a < Wl.a1; a += 0.16) { const [bx, bz] = Wl.at(a, d - 0.04); room.box(bx, bz, 0.025, 0.025, Y + lv, Y + lv + 0.95, 0, IRON) }
      for (let a = Wl.a0 + 0.6; a < Wl.a1; a += 1.2) { const [bx, bz] = Wl.at(a, d - 0.04); room.add(new THREE.TorusGeometry(0.16, 0.018, 4, 10).rotateY(Wl.ry).translate(bx, Y + lv + 0.5, bz), GILT) }
      for (let a = Wl.a0 + step / 2; a < Wl.a1; a += step) { const [kx, kz] = Wl.at(a, d * 0.45); room.add(new THREE.BoxGeometry(Wl.ry ? d * 0.9 : 0.18, 0.7, Wl.ry ? 0.18 : d * 0.9).translate(kx, Y + lv - 0.6, kz), WOOD) }
    }
  })
  // the silver monument at the back wall's middle
  {
    const z = iz1 - 0.5
    room.box(xm, z, 3.0, 0.9, Y, Y + 1.2, 0, '#9fa4aa')
    room.box(xm, z, 2.4, 0.6, Y + 1.2, Y + 5.6, 0, SILVER)
    for (const s of [-1, 0, 1]) { room.box(xm + s * 0.9, z - 0.35, 0.3, 0.2, Y + 1.2, Y + 5.2, 0, '#dfe2e6'); room.add(new THREE.ConeGeometry(0.2, 1.3, 4).translate(xm + s * 0.9, Y + 6.2, z - 0.3), SILVER) }
    room.add(new THREE.ConeGeometry(0.5, 2.2, 6).translate(xm, Y + 6.7, z - 0.1), SILVER)
    armillary(room, xm, Y + 3.4, z - 0.6, 0.45)
  }
  // the ceiling: coffered dark wood round the lantern, the lantern's stained-glass walls and top, the chandelier
  const lx0 = xm - L.hx, lx1 = xm + L.hx, lzz0 = lz - L.hz, lzz1 = lz + L.hz
  for (const [a0, a1, b0, b1] of [[ix0, lx0, rz0, iz1], [lx1, ix1, rz0, iz1], [lx0, lx1, rz0, lzz0], [lx0, lx1, lzz1, iz1]]) {
    room.box((a0 + a1) / 2, (b0 + b1) / 2, a1 - a0, b1 - b0, ceil, ceil + 0.4, 0, WOOD_MID)
    for (let x = a0 + 1.1; x < a1; x += 2.2) room.box(x, (b0 + b1) / 2, 0.14, b1 - b0, ceil - 0.2, ceil, 0, WOOD)
    for (let z = b0 + 1.1; z < b1; z += 2.2) room.box((a0 + a1) / 2, z, a1 - a0, 0.14, ceil - 0.2, ceil, 0, WOOD)
    for (let x = a0 + 1.1; x < a1; x += 2.2) for (let z = b0 + 1.1; z < b1; z += 2.2) room.add(new THREE.SphereGeometry(0.1, 6, 4).translate(x, ceil - 0.22, z), GILT)
  }
  room.box(xm, (iz0 + rz0) / 2, ix1 - ix0, rz0 - iz0, ceil, ceil + 0.4, 0, WOOD_MID) // over the vestibule's wall
  const lt = ceil + G.lift
  for (const [x, z, sx, sz] of [[xm, lzz0, L.hx * 2, 0.1], [xm, lzz1, L.hx * 2, 0.1], [lx0, lz, 0.1, L.hz * 2], [lx1, lz, 0.1, L.hz * 2]]) {
    roomGlass.box(x, z, sx, sz, ceil, lt, 0, '#c9a868', '#ffcf86')
    const along = sx > sz ? sx : sz
    for (let t = -along / 2; t <= along / 2 + 0.01; t += 0.9) room.box(sx > sz ? x + t : x, sx > sz ? z : z + t, 0.08, 0.08, ceil, lt, 0, IRON)
    room.box(x, z, sx + 0.2, sz + 0.2, ceil + G.lift / 2 - 0.05, ceil + G.lift / 2 + 0.05, 0, IRON)
  }
  lantern.add(quad([lx0, lt, lzz1], [lx1, lt, lzz1], [lx1, lt, lzz0], [lx0, lt, lzz0]))
  room.box(xm, lz, L.hx * 2 + 0.4, L.hz * 2 + 0.4, lt - 0.1, lt, 0, GILT)
  chandelier(room, xm, Y + 7.6, lz, lt)
  // the tables, their chairs and green lamps, open books; the desk; the cases of old books
  for (const t of P.items.tables) {
    const zc = (t.z0 + t.z1) / 2, L2 = t.z1 - t.z0
    room.box(t.x, zc, t.w, L2, Y + 0.72, Y + 0.78, 0, WOOD_MID)
    room.box(t.x, zc, t.w - 0.15, L2 - 0.15, Y + 0.6, Y + 0.72, 0, WOOD)
    for (const dz of [-L2 / 2 + 0.3, 0, L2 / 2 - 0.3]) for (const dx of [-1, 1]) room.box(t.x + dx * (t.w / 2 - 0.12), zc + dz, 0.12, 0.12, Y, Y + 0.6, 0, WOOD)
    room.box(t.x, zc, 0.5, L2 - 0.4, Y + 0.78, Y + 0.8, 0, '#2e5a3a') // the green baize down the middle
  }
  for (const c of P.items.chairs) {
    const fx = Math.sin(c.ry), fz = Math.cos(c.ry)
    room.box(c.x, c.z, 0.46, 0.46, Y + 0.44, Y + 0.5, c.ry, '#2f4a33')
    room.box(c.x - fx * 0.21, c.z - fz * 0.21, 0.46, 0.05, Y + 0.5, Y + 1.05, c.ry, WOOD)
    for (const [dx, dz] of [[0.19, 0.19], [-0.19, 0.19], [0.19, -0.19], [-0.19, -0.19]]) room.box(c.x + dx, c.z + dz, 0.04, 0.04, Y, Y + 0.44, 0, WOOD)
  }
  for (const l of P.items.lamps) {
    room.add(new THREE.CylinderGeometry(0.02, 0.06, 0.4, 6).translate(l.x, Y + 1.0, l.z), '#b08a3a')
    room.add(new THREE.CylinderGeometry(0.1, 0.18, 0.14, 8, 1, true).translate(l.x, Y + 1.22, l.z), '#1f5a32', '#4a8a50')
    room.add(new THREE.SphereGeometry(0.05, 5, 4).translate(l.x, Y + 1.16, l.z), '#fff2cc', '#ffd890')
    for (const s of [-1, 1]) room.box(l.x + s * 0.32, l.z, 0.3, 0.22, Y + 0.8, Y + 0.83, 0.1 * s, '#efe6cf') // an open book at each place
  }
  {
    const d = P.items.desk
    room.box((d.x0 + d.x1) / 2, (d.z0 + d.z1) / 2, d.x1 - d.x0, d.z1 - d.z0, Y, Y + 0.9, 0, WOOD)
    room.box((d.x0 + d.x1) / 2, (d.z0 + d.z1) / 2, d.x1 - d.x0 + 0.1, d.z1 - d.z0 + 0.1, Y + 0.9, Y + 0.95, 0, WOOD_MID)
    room.add(new THREE.CylinderGeometry(0.02, 0.06, 0.4, 6).translate(d.x0 + 0.4, Y + 1.15, (d.z0 + d.z1) / 2), '#b08a3a')
    room.add(new THREE.CylinderGeometry(0.1, 0.18, 0.14, 8, 1, true).translate(d.x0 + 0.4, Y + 1.37, (d.z0 + d.z1) / 2), '#1f5a32', '#4a8a50')
  }
  for (const c of P.items.cases) {
    const cxx = (c.x0 + c.x1) / 2, czz = (c.z0 + c.z1) / 2
    room.box(cxx, czz, c.x1 - c.x0, c.z1 - c.z0, Y, Y + 0.85, 0, WOOD)
    roomGlass.box(cxx, czz, c.x1 - c.x0 - 0.1, c.z1 - c.z0 - 0.1, Y + 0.85, Y + 1.2, 0, '#dfeaee')
    for (let k = 0; k < 4; k++) room.box(c.x0 + 0.35 + k * 0.48, czz, 0.32, 0.24, Y + 0.85, Y + 0.9, 0.2 * (k - 1.5), ['#6e1f1a', '#2d3f2a', '#5a2a18', '#1f2a44'][k])
  }

  // ---- materials ----
  const env = skyEnvironment()
  const statics = [
    ext.mesh(nightMaterial({ side: THREE.DoubleSide })),
    extGlass.mesh(nightMaterial({ roughness: 0.25, metalness: 0.3, envMap: env, envMapIntensity: 0.7 }), { cast: false }),
  ]
  const interior = new THREE.Group()
  interior.add(
    room.mesh(interiorMaterial(), { cast: false }),
    new THREE.Mesh(books.geometry(), interiorMaterial({ map: bookTexture(), gain: 1.15 })),
    new THREE.Mesh(floors.geometry(), interiorMaterial({ map: parquetTexture() })),
    new THREE.Mesh(marble.geometry(), interiorMaterial({ map: marbleTexture() })),
    new THREE.Mesh(lantern.geometry(), interiorMaterial({ map: lanternTexture(), gain: 1.9 })),
    roomGlass.mesh(new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true, opacity: 0.35, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true }), { cast: false }),
  )
  interior.traverse((m) => { m.castShadow = false; m.receiveShadow = false })
  return { statics, interior, copies: [] }
}
