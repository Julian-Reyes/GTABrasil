// Draws Cinelândia (cinelandia.js): Praça Floriano's pedra portuguesa and the Floriano Peixoto monument; the Theatro
// Municipal (podium and steps, the arcade, the loggia of paired columns round three tall arched windows, the attic and
// its gilded groups, the front pavilions under their copper cupolas, the green dome on its drum with the gilded eagle,
// the stage house behind); the Biblioteca Nacional (its grand stair, the Corinthian portico and pediment, the cupola);
// the Museu Nacional de Belas Artes (corner pavilions under mansards, the loggia, the arched portal); the Câmara under
// its dome. Merged geometry by material; the fronts floodlit at night and the windows lit (build.js `aLit`).
import * as THREE from 'three'
import { CINELANDIA, THEATRO_FORECOURT, CAMARA_FORECOURT } from '../terrain.js'
import { terrainAt } from '../terrainGrid.js'
import { makeInstanced } from '../instancing.js'
import { propMaterial, tableGeo, chairGeo } from '../propParts.js'
import { benchGeo, parkLampGeo } from '../parkMeshes.js'
import { builder, nightMaterial, hipRoof, canvasTexture, quad, texBuilder, GLASS, WARM, IRON } from './build.js'
import { THEATRO, BIBLIOTECA, BELAS_ARTES, CAMARA, FLORIANO } from './cinelandia.js'

const CREAM = '#ece4d2', TRIM = '#d6cbb3', GRANITE = '#9e978b', GOLD = '#c9a24a', COPPER = '#5f9e86', BRONZE = '#4f4c3c', SLATE = '#4b4f55'
const FLOOD = '#3a2c18' // the warm floodlight on the fronts at night (aLit)

/**
 * A façade: `axis` 'x' runs along x (its normal along z, `n` ±1), 'z' along z (normal along x). Its points are
 * (u along it, d out from it, y up); `box` takes u0..u1, d0..d1, y0..y1.
 */
function facade(b, axis, at, n) {
  const pos = (u, d) => (axis === 'x' ? [u, at + n * d] : [at + n * d, u])
  return {
    pos,
    box(u0, u1, d0, d1, y0, y1, color, light) {
      const [x, z] = pos((u0 + u1) / 2, (d0 + d1) / 2)
      const su = Math.abs(u1 - u0), sd = Math.abs(d1 - d0)
      b.box(x, z, axis === 'x' ? su : sd, axis === 'x' ? sd : su, y0, y1, 0, color, light)
    },
    add(geom, u, d, y, color, light) {
      const [x, z] = pos(u, d)
      b.add(geom.translate(x, y, z), color, light)
    },
    /** A shape drawn in (u, y) extruded `depth` outward from d0. */
    extrude(shape, d0, depth, color, light) {
      const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 10 })
      // shape x → u, y → y, extrusion z → d
      const m = new THREE.Matrix4()
      if (axis === 'x') m.set(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, n, at + n * d0, 0, 0, 0, 1)
      else m.set(0, 0, n, at + n * d0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0, 0, 1)
      b.add(oriented(g.applyMatrix4(m), m), color, light)
    },
  }
}

/** Non-indexed, with each triangle's winding flipped back if `m` mirrors (so front faces stay front faces). */
function oriented(g, m) {
  const out = g.index ? g.toNonIndexed() : g
  if (m.determinant() >= 0) return out
  const p = out.attributes.position.array
  for (let i = 0; i < p.length; i += 9) for (let k = 0; k < 3; k++) { const t = p[i + 3 + k]; p[i + 3 + k] = p[i + 6 + k]; p[i + 6 + k] = t }
  out.deleteAttribute('normal')
  out.deleteAttribute('uv')
  return out
}

/** The half disc over an arched window, in (u, y). */
function halfDisc(cu, y, r, n = 10) {
  const s = new THREE.Shape()
  s.moveTo(cu + r, y)
  for (let t = 1; t < n; t++) { const a = (t / n) * Math.PI; s.lineTo(cu + Math.cos(a) * r, y + Math.sin(a) * r) }
  s.lineTo(cu - r, y)
  s.closePath()
  return s
}

/** An arched opening's outline in (u, y): foot y0, width w, springing at y0 + spring. */
function archPath(path, cx, y0, w, spring, n = 10) {
  const r = w / 2
  path.moveTo(cx - r, y0)
  path.lineTo(cx + r, y0)
  path.lineTo(cx + r, y0 + spring)
  for (let t = 1; t < n; t++) { const a = (t / n) * Math.PI; path.lineTo(cx + Math.cos(a) * r, y0 + spring + Math.sin(a) * r) }
  path.lineTo(cx - r, y0 + spring)
  path.closePath()
  return path
}

/** A wall in (u, y) from u0..u1, y0..y1 with arched holes [{ cx, y0, w, spring }]. */
function archedWall(u0, u1, y0, y1, holes) {
  const s = new THREE.Shape()
  s.moveTo(u0, y0); s.lineTo(u1, y0); s.lineTo(u1, y1); s.lineTo(u0, y1); s.closePath()
  for (const h of holes) s.holes.push(archPath(new THREE.Path(), h.cx, h.y0, h.w, h.spring))
  return s
}

/** A column on a façade: base, fluted-looking shaft (12 sides), a capital; `gilt` its capital. */
function column(F, u, d, y0, y1, r, color = CREAM, light = null, capital = TRIM) {
  F.add(new THREE.BoxGeometry(r * 2.6, 0.45, r * 2.6), u, d, y0 + 0.22, TRIM, light)
  F.add(new THREE.CylinderGeometry(r * 0.88, r, y1 - y0 - 1.2, 12), u, d, y0 + 0.45 + (y1 - y0 - 1.2) / 2, color, light)
  F.add(new THREE.CylinderGeometry(r * 1.35, r * 0.9, 0.5, 12), u, d, y1 - 0.5, capital, light)
  F.add(new THREE.BoxGeometry(r * 2.8, 0.25, r * 2.8), u, d, y1 - 0.13, capital, light)
}

/** A robed figure about `s` × 2 m tall (gilt or bronze). */
function figure(b, x, y, z, s, color, light = null) {
  b.add(new THREE.LatheGeometry([[0, 0], [0.42, 0], [0.34, 0.6], [0.26, 1.3], [0.3, 1.5], [0.1, 1.62], [0, 1.64]].map(([r, h]) => new THREE.Vector2(r * s, h * s)), 7).translate(x, y, z), color, light)
  b.add(new THREE.SphereGeometry(0.16 * s, 6, 5).translate(x, y + 1.82 * s, z), color, light)
  b.add(new THREE.BoxGeometry(0.1 * s, 0.7 * s, 0.1 * s).rotateZ(0.9).translate(x + 0.32 * s, y + 1.65 * s, z), color, light)
}

/** A dome: half an ellipse of radius r rising h, with `ribs` gilded or stone ribs, on (x, y, z). */
function dome(b, x, y, z, r, h, color, ribs = 0, ribColor = GOLD) {
  const prof = []
  for (let k = 0; k <= 10; k++) { const a = (k / 10) * (Math.PI / 2); prof.push(new THREE.Vector2(Math.cos(a) * r, Math.sin(a) * h)) }
  b.add(new THREE.LatheGeometry(prof, 24).translate(x, y, z), color)
  for (let k = 0; k < ribs; k++) {
    const a = (k / ribs) * Math.PI * 2
    const pts = prof.map((p) => new THREE.Vector3(x + Math.cos(a) * (p.x + 0.04), y + p.y + 0.02, z + Math.sin(a) * (p.x + 0.04)))
    b.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 10, Math.max(0.06, r * 0.015), 4, false), ribColor)
  }
}

/** A balustrade along a façade from u0 to u1 at d, on y. */
function balustrade(F, u0, u1, d, y, color = TRIM, light = null) {
  F.box(u0, u1, d - 0.18, d + 0.18, y + 0.85, y + 1.0, color, light)
  F.box(u0, u1, d - 0.2, d + 0.2, y, y + 0.15, color, light)
  for (let u = u0 + 0.2; u < u1; u += 0.32) F.add(new THREE.CylinderGeometry(0.06, 0.09, 0.7, 6), u, d, y + 0.5, color, light)
}

function pavingTexture() {
  // Cinelândia's pedra portuguesa: black waves running diagonally over white
  return canvasTexture(512, 512, (ctx, w) => {
    ctx.fillStyle = '#e9e5dc'
    ctx.fillRect(0, 0, w, w)
    ctx.strokeStyle = '#2b2b2b'
    ctx.lineWidth = 34
    for (let k = -2; k < 4; k++) {
      ctx.beginPath()
      for (let t = 0; t <= 64; t++) {
        const x = (t / 64) * w, y = k * (w / 2) + Math.sin((t / 64) * Math.PI * 2) * (w / 8)
        t ? ctx.lineTo(x, y) : ctx.moveTo(x, y)
      }
      ctx.stroke()
    }
    // the stones
    ctx.fillStyle = 'rgba(0,0,0,0.06)'
    for (let i = 0; i < 64; i++) for (let j = 0; j < 64; j++) if ((i * 7 + j * 13) % 5 === 0) ctx.fillRect(i * 8, j * 8, 7, 7)
  })
}

/** Windows down a façade: arched or square, lit at night at random. */
function windows(F, glass, _matte, { from, to, step, y0, h, w = 1.4, arched = false, d = 0, lit = 0.45, frame = TRIM, light = null, skip = () => false }) {
  for (let u = from; u <= to + 1e-6; u += step) {
    if (skip(u)) continue
    const on = Math.abs(Math.sin(u * 12.9898 + y0 * 78.233) * 43758.5) % 1 < lit
    glass.box(u - w / 2, u + w / 2, d - 0.02, d + 0.06, y0, y0 + h, GLASS, on ? WARM : null)
    if (arched) glass.extrude(halfDisc(u, y0 + h, w / 2), d - 0.02, 0.08, GLASS, on ? WARM : null)
    F.box(u - w / 2 - 0.15, u + w / 2 + 0.15, d, d + 0.18, y0 - 0.25, y0, frame, light) // the sill
    F.box(u - w / 2 - 0.12, u + w / 2 + 0.12, d, d + 0.14, y0 + h + (arched ? w / 2 : 0), y0 + h + (arched ? w / 2 : 0) + 0.3, frame, light) // the lintel
  }
}

export function cinelandiaMeshes(P) {
  const matte = builder(), glass = builder(), copper = builder(), gilt = builder(), stone = texBuilder()
  const Y = P.Y

  // ---- the square's paving, the forecourts; the passage between the Biblioteca and the Belas Artes ----
  for (const S of [CINELANDIA, THEATRO_FORECOURT, CAMARA_FORECOURT]) {
    stone.add(quad([S.x0, Y + 0.012, S.z1], [S.x1, Y + 0.012, S.z1], [S.x1, Y + 0.012, S.z0], [S.x0, Y + 0.012, S.z0], (S.x1 - S.x0) / 9, (S.z1 - S.z0) / 9, S.x0 / 9, -S.z1 / 9))
  }
  {
    const x0 = 2751, x1 = 2781, z0 = BELAS_ARTES.z1, z1 = BIBLIOTECA.z0, y = terrainAt((x0 + x1) / 2, (z0 + z1) / 2) + 0.05
    matte.box((x0 + x1) / 2, (z0 + z1) / 2, x1 - x0, z1 - z0, y - 0.3, y, 0, '#c9c2b4')
  }

  // ---- the Floriano Peixoto monument ----
  {
    const F = FLORIANO
    matte.box(F.x, F.z, F.base, F.base, Y - 0.3, Y + 1, 0, GRANITE)
    matte.box(F.x, F.z, F.base - 1.6, F.base - 1.6, Y + 1, Y + 3, 0, GRANITE)
    matte.box(F.x, F.z, 3.6, 3.6, Y + 3, Y + F.H - 5, 0, '#b3ab9e')
    matte.box(F.x, F.z, 4.2, 4.2, Y + F.H - 5, Y + F.H - 4.4, 0, GRANITE)
    // the bronze groups round the shaft's foot, the figure on top
    for (let k = 0; k < 4; k++) {
      const a = (k * Math.PI) / 2, x = F.x + Math.sin(a) * 2.6, z = F.z + Math.cos(a) * 2.6
      figure(matte, x - Math.cos(a) * 0.6, Y + 3, z + Math.sin(a) * 0.6, 1.1, BRONZE)
      figure(matte, x + Math.cos(a) * 0.6, Y + 3, z - Math.sin(a) * 0.6, 0.95, BRONZE)
    }
    figure(matte, F.x, Y + F.H - 4.4, F.z, 2.1, BRONZE)
  }

  // ---- the Theatro Municipal ----
  {
    const T = THEATRO, tY = P.tY, W = T.x1 - T.x0, cx = (T.x0 + T.x1) / 2
    const F = facade(matte, 'x', T.z1, 1), G = facade(glass, 'x', T.z1, 1), C = facade(copper, 'x', T.z1, 1), Au = facade(gilt, 'x', T.z1, 1)
    // the podium, the steps up to it
    matte.box(cx, (T.z0 + T.z1) / 2, W, T.z1 - T.z0, Y - 0.6, tY, 0, GRANITE)
    for (const st of P.steps.filter((q) => q.of === 'theatro')) matte.box((st.x0 + st.x1) / 2, (st.z0 + st.z1) / 2, st.x1 - st.x0, st.z1 - st.z0, Y - 0.4, st.y, 0, '#b5ada0')
    // the body behind the front, the side windows on two floors
    matte.box(cx, (T.z0 + T.z1 - 6) / 2, W - 0.6, T.z1 - 6 - T.z0, tY, tY + T.H, 0, CREAM)
    for (const [x, n] of [[T.x1 - 0.3, 1], [T.x0 + 0.3, -1]]) {
      const S = facade(matte, 'z', x, n), Sg = facade(glass, 'z', x, n)
      windows(S, Sg, matte, { from: T.z0 + 3, to: T.z1 - 8, step: 3.4, y0: tY + 2, h: 3.2, arched: true })
      windows(S, Sg, matte, { from: T.z0 + 3, to: T.z1 - 8, step: 3.4, y0: tY + 8.5, h: 3.8, arched: true })
      S.box(T.z0, T.z1 - 6, 0, 0.35, tY + T.H - 1.2, tY + T.H - 0.6, TRIM)
      S.box(T.z0, T.z1 - 6, 0, 0.25, tY + 6.6, tY + 7.0, TRIM)
    }
    // the front pavilions, their arched windows and copper cupolas
    for (const [u0, u1] of [[T.x0, T.x0 + T.pav], [T.x1 - T.pav, T.x1]]) {
      const um = (u0 + u1) / 2
      matte.box(um, T.z1 - 3, T.pav, 6, tY, tY + T.pavH, 0, CREAM, FLOOD)
      windows(F, G, matte, { from: um, to: um, step: 1, y0: tY + 1.5, h: 3.4, w: 1.8, arched: true, light: FLOOD })
      windows(F, G, matte, { from: um, to: um, step: 1, y0: tY + 8, h: 4.6, w: 2.0, arched: true, light: FLOOD })
      windows(F, G, matte, { from: um, to: um, step: 1, y0: tY + 15.2, h: 2.4, w: 1.4, light: FLOOD })
      for (const s of [-1, 1]) column(F, um + s * (T.pav / 2 - 0.5), 0.35, tY + 6.8, tY + 14.6, 0.32, CREAM, FLOOD)
      F.box(u0 - 0.2, u1 + 0.2, -0.1, 0.5, tY + T.pavH - 1, tY + T.pavH, TRIM, FLOOD)
      matte.add(new THREE.CylinderGeometry(2.3, 2.5, 1.8, 16).translate(um, tY + T.pavH + 0.9, T.z1 - 3), CREAM, FLOOD)
      dome(copper, um, tY + T.pavH + 1.8, T.z1 - 3, 2.5, 3.4, COPPER, 8)
      gilt.add(new THREE.SphereGeometry(0.35, 8, 6).translate(um, tY + T.pavH + 5.5, T.z1 - 3), GOLD)
      gilt.add(new THREE.ConeGeometry(0.12, 1.2, 6).translate(um, tY + T.pavH + 6.4, T.z1 - 3), GOLD)
    }
    // the centre: the arcade at the ground, its three arches; the doors behind
    const u0 = T.x0 + T.pav, u1 = T.x1 - T.pav, um = cx, span = u1 - u0
    const arches = [-1, 0, 1].map((k) => ({ cx: um + k * span / 3.2, y0: tY, w: 2.8, spring: 3.6 }))
    F.extrude(archedWall(u0, u1, tY, tY + 6.6, arches), -0.6, 0.6, CREAM, FLOOD)
    matte.box(um, T.z1 - 4.1, span, 3.8, tY, tY + T.H, 0, CREAM) // the foyer block behind the front
    F.box(u0, u1, -2.2, -2.1, tY, tY + 6.6, '#5a3a24')
    F.box(u0, u1, -1.2, -0.3, tY + 6.6, tY + 7.3, CREAM, FLOOD) // the loggia's floor
    for (const a of arches) G.box(a.cx - 1.1, a.cx + 1.1, -2.1, -2.0, tY + 0.2, tY + 4.2, '#3d3020', WARM)
    F.box(u0 - 0.2, u1 + 0.2, -0.3, 0.6, tY + 6.6, tY + 7.3, TRIM, FLOOD) // the balcony over the arcade
    balustrade(F, u0, u1, 0.35, tY + 7.3, TRIM, FLOOD)
    // the loggia: three tall arched windows behind four pairs of columns
    F.box(u0, u1, -2.2, -1.2, tY + 6.6, tY + 15.2, CREAM, FLOOD)
    for (const k of [-1, 0, 1]) {
      const w = k === 0 ? 3.4 : 2.4, wc = um + k * span / 3.2
      G.box(wc - w / 2, wc + w / 2, -1.2, -1.1, tY + 8.2, tY + 13, GLASS, WARM)
      G.extrude(halfDisc(wc, tY + 13, w / 2), -1.2, 0.1, GLASS, WARM)
    }
    for (const k of [-1.5, -0.5, 0.5, 1.5]) for (const s of [-0.42, 0.42]) column(F, um + k * span / 3.2 * 0.95 + s, 0.0, tY + 7.4, tY + 14.6, 0.3, CREAM, FLOOD, GOLD)
    // the entablature, the attic with its name panel, the gilded groups on its ends
    F.box(u0 - 0.2, u1 + 0.2, -1.6, 0.5, tY + 14.6, tY + 15.8, TRIM, FLOOD)
    F.box(u0, u1, -1.6, -0.6, tY + 15.8, tY + 18.8, CREAM, FLOOD)
    F.box(um - 4, um + 4, -0.6, -0.5, tY + 16.3, tY + 18.0, '#d9cba8', FLOOD)
    for (const s of [-1, 1]) {
      const [gx, gz] = F.pos(um + s * (span / 2 - 1.4), -0.9)
      figure(gilt, gx, tY + 18.8, gz, 1.3, GOLD)
      figure(gilt, gx - s * 0.9, tY + 18.8, gz, 1.0, GOLD)
    }
    const [ex, ez] = F.pos(um, -1.0)
    gilt.add(new THREE.ConeGeometry(1.2, 2.2, 3).rotateX(Math.PI / 2).rotateY(Math.PI).translate(ex, tY + 19.6, ez), GOLD) // the lyre's frame over the attic
    // the dome over the auditorium: the drum and its oculi, the green dome, its gilded ribs, the lantern and the eagle
    const dz = T.dome.z, dy = tY + T.H
    matte.add(new THREE.CylinderGeometry(T.dome.r, T.dome.r + 0.3, T.dome.drum, 24).translate(cx, dy + T.dome.drum / 2, dz), CREAM)
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2
      glass.add(new THREE.CircleGeometry(0.6, 10).rotateY(-a + Math.PI / 2).translate(cx + Math.cos(a) * (T.dome.r + 0.05), dy + T.dome.drum / 2, dz + Math.sin(a) * (T.dome.r + 0.05)), GLASS, WARM)
    }
    dome(copper, cx, dy + T.dome.drum, dz, T.dome.r, T.dome.h, COPPER, 16)
    const lt = dy + T.dome.drum + T.dome.h
    matte.add(new THREE.CylinderGeometry(1.1, 1.3, 1.8, 10).translate(cx, lt + 0.8, dz), CREAM)
    dome(copper, cx, lt + 1.7, dz, 1.2, 1.2, COPPER)
    // the eagle, wings raised
    gilt.add(new THREE.SphereGeometry(0.45, 8, 6).scale(1, 1.3, 0.8).translate(cx, lt + 3.4, dz), GOLD)
    for (const s of [-1, 1]) gilt.add(new THREE.BoxGeometry(1.8, 0.7, 0.1).rotateZ(s * 0.6).translate(cx + s * 0.9, lt + 3.9, dz), GOLD)
    // the stage house behind, under its copper roof
    const st = T.stage
    matte.box(cx, (st.z0 + st.z1) / 2, W - 5, st.z1 - st.z0, tY, Y + st.H, 0, CREAM)
    hipRoof(copper, T.x0 + 2.5, T.x1 - 2.5, st.z0, st.z1, Y + st.H, 3.2, COPPER, 0.4)
    hipRoof(copper, T.x0 + 0.3, T.x1 - 0.3, T.z0 + 1, dz - T.dome.r, tY + T.H, 1.6, COPPER, 0.5)
  }

  // ---- the Biblioteca Nacional ----
  {
    const B = BIBLIOTECA, bY = P.bY, bG = P.bG, L = B.x1 - B.x0, cz = (B.z0 + B.z1) / 2, pz = (B.portico.z0 + B.portico.z1) / 2
    const F = facade(matte, 'z', B.x0, -1), G = facade(glass, 'z', B.x0, -1)
    // the podium either side of the stair, the stair
    matte.box((B.stair + B.x1) / 2, (B.z0 + B.portico.z0 - 1) / 2, B.x1 - B.stair, B.portico.z0 - 1 - B.z0, bG - 0.6, bY, 0, GRANITE)
    matte.box((B.stair + B.x1) / 2, (B.portico.z1 + 1 + B.z1) / 2, B.x1 - B.stair, B.z1 - B.portico.z1 - 1, bG - 0.6, bY, 0, GRANITE)
    const bs = P.steps.filter((q) => q.of === 'biblioteca'), top = bs.at(-1).x1
    for (const s of bs) matte.box((s.x0 + s.x1) / 2, (s.z0 + s.z1) / 2, s.x1 - s.x0, s.z1 - s.z0, bG - 0.6, s.y, 0, '#bdb5a8')
    matte.box((top + B.x0) / 2, pz, B.x0 - top, B.portico.z1 - B.portico.z0 + 2, bG - 0.6, bY, 0, '#bdb5a8')
    // the body; corner pavilions a storey higher
    matte.box((B.x0 + B.x1) / 2, cz, L, B.z1 - B.z0, bY, bY + B.H, 0, '#e4ddcf', FLOOD)
    for (const [z0, z1] of [[B.z0, B.z0 + 5.5], [B.z1 - 5.5, B.z1]]) {
      matte.box(B.x0 + L / 2 - 0.2, (z0 + z1) / 2, L + 0.4, z1 - z0, bY, bY + B.H + 2.5, 0, '#e4ddcf', FLOOD)
      F.box(z0 - 0.1, z1 + 0.1, 0.4, 1.0, bY + B.H + 1.8, bY + B.H + 2.6, TRIM, FLOOD)
      windows(F, G, matte, { from: (z0 + z1) / 2, to: (z0 + z1) / 2, step: 1, y0: bY + 2, h: 3.4, w: 1.8, arched: true, d: 0.42, light: FLOOD })
      windows(F, G, matte, { from: (z0 + z1) / 2, to: (z0 + z1) / 2, step: 1, y0: bY + 8, h: 4.4, w: 1.8, arched: true, d: 0.42, light: FLOOD })
    }
    for (const y0 of [bY + 2, bY + 8.5, bY + 14]) windows(F, G, matte, { from: B.z0 + 7.5, to: B.z1 - 7.5, step: 2.9, y0, h: y0 === bY + 14 ? 2.2 : 3.6, w: 1.5, arched: y0 === bY + 8.5, light: FLOOD, skip: (u) => u > B.portico.z0 - 1 && u < B.portico.z1 + 1 })
    for (const [x, n] of [[B.x1, 1]]) {
      const S = facade(matte, 'z', x, n), Sg = facade(glass, 'z', x, n)
      for (const y0 of [bY + 2, bY + 8.5]) windows(S, Sg, matte, { from: B.z0 + 3, to: B.z1 - 3, step: 3, y0, h: 3.4 })
    }
    for (const [z, n] of [[B.z0, -1], [B.z1, 1]]) {
      const S = facade(matte, 'x', z, n), Sg = facade(glass, 'x', z, n)
      for (const y0 of [bY + 2, bY + 8.5]) windows(S, Sg, matte, { from: B.x0 + 2.5, to: B.x1 - 2.5, step: 3, y0, h: 3.4 })
    }
    F.box(B.z0, B.z1, 0, 0.4, bY + B.H - 1, bY + B.H - 0.4, TRIM, FLOOD)
    balustrade(F, B.z0 + 5.5, B.z1 - 5.5, 0.1, bY + B.H)
    // the portico: six columns in pairs, the entablature, the pediment and its group
    const pd = 3.6 // how far it stands out
    for (const k of [-1, 0, 1]) for (const s of [-0.5, 0.5]) column(F, pz + k * 3.6 + s * 1.0, pd - 0.6, bY, bY + 11.5, 0.42, '#efe9dc', FLOOD)
    F.box(B.portico.z0 - 0.6, B.portico.z1 + 0.6, 0, pd, bY + 11.5, bY + 13, TRIM, FLOOD)
    {
      const s = new THREE.Shape()
      const a = B.portico.z0 - 0.6, b2 = B.portico.z1 + 0.6
      s.moveTo(a, bY + 13); s.lineTo(b2, bY + 13); s.lineTo((a + b2) / 2, bY + 16.2); s.closePath()
      F.extrude(s, pd - 0.9, 0.9, '#e9e2d4', FLOOD)
      for (const k of [-2, -1, 0, 1, 2]) {
        const [x, z] = F.pos(pz + k * 1.6, pd - 0.3)
        figure(matte, x, bY + 13, z, 0.7 + (k === 0 ? 0.35 : 0) - Math.abs(k) * 0.08, '#d9d1c1', FLOOD)
      }
    }
    G.box(pz - 1.4, pz + 1.4, -0.05, 0.05, bY, bY + 5.5, '#3d3020', WARM) // the door, lit within
    // the cupola over the middle
    matte.box(B.x0 + L / 2, cz, 8, 8, bY + B.H, bY + B.H + 3.2, 0, '#e4ddcf', FLOOD)
    dome(copper, B.x0 + L / 2, bY + B.H + 3.2, cz, 4.4, 4.2, COPPER, 8, TRIM)
    gilt.add(new THREE.ConeGeometry(0.25, 1.6, 6).translate(B.x0 + L / 2, bY + B.H + 8.2, cz), GOLD)
    hipRoof(copper, B.x0 + 0.5, B.x1 - 0.5, B.z0 + 5.8, B.z1 - 5.8, bY + B.H, 1.2, SLATE, 0)
  }

  // ---- the Museu Nacional de Belas Artes ----
  {
    const M = BELAS_ARTES, mY = P.mY, L = M.x1 - M.x0, cz = (M.z0 + M.z1) / 2
    const F = facade(matte, 'z', M.x0, -1), G = facade(glass, 'z', M.x0, -1)
    const PINK = '#e8d6c0'
    matte.box((M.x0 + M.x1) / 2, cz, L, M.z1 - M.z0, mY - 0.6, mY + M.H, 0, PINK, FLOOD)
    // the ground floor's rusticated arches, the loggia above
    F.box(M.z0 + M.pav, M.z1 - M.pav, 0, 0.3, mY, mY + 5.6, '#d8c4ab', FLOOD)
    windows(F, G, matte, { from: M.z0 + M.pav + 1.8, to: M.z1 - M.pav - 1.8, step: 2.85, y0: mY + 0.6, h: 3.4, w: 1.9, arched: true, d: 0.3, light: FLOOD, skip: (u) => Math.abs(u - cz) < 2 })
    F.box(M.z0 + M.pav, M.z1 - M.pav, 0, 0.6, mY + 5.6, mY + 6.2, TRIM, FLOOD)
    for (let u = M.z0 + M.pav + 0.6; u <= M.z1 - M.pav - 0.5; u += 2.85) column(F, u, 0.45, mY + 6.2, mY + 13, 0.26, PINK, FLOOD)
    windows(F, G, matte, { from: M.z0 + M.pav + 2.0, to: M.z1 - M.pav - 2, step: 2.85, y0: mY + 7.2, h: 3.6, w: 1.6, arched: true, light: FLOOD })
    F.box(M.z0, M.z1, 0, 0.6, mY + 13, mY + 14, TRIM, FLOOD)
    balustrade(F, M.z0 + M.pav, M.z1 - M.pav, 0.3, mY + M.H - 1)
    // the portal: a great arch through two storeys in the middle, a group over it
    F.extrude(archedWall(cz - 2.8, cz + 2.8, mY, mY + 13, [{ cx: cz, y0: mY, w: 3.6, spring: 6.4 }]), 0.3, 0.7, '#d8c4ab', FLOOD)
    G.box(cz - 1.6, cz + 1.6, 0.2, 0.3, mY, mY + 4.6, '#3d3020', WARM)
    { const [x, z] = F.pos(cz, 0.6); figure(matte, x, mY + 14, z, 1.2, '#d9d1c1', FLOOD) }
    // the corner pavilions under mansards
    for (const [z0, z1] of [[M.z0, M.z0 + M.pav], [M.z1 - M.pav, M.z1]]) {
      matte.box(M.x0 - 0.2 + L / 2, (z0 + z1) / 2, L + 0.4, z1 - z0, mY - 0.6, mY + M.H + 1, 0, PINK, FLOOD)
      for (const y0 of [mY + 1, mY + 7.2]) windows(F, G, matte, { from: (z0 + z1) / 2, to: (z0 + z1) / 2, step: 1, y0, h: 3.6, w: 2.0, arched: y0 > mY + 2, d: 0.42, light: FLOOD })
      hipRoof(copper, M.x0 - 0.4, M.x1, z0, z1, mY + M.H + 1, 3.6, SLATE, 0.3)
      for (let k = 0; k < 2; k++) {
        const [x, z] = F.pos(z0 + 1.5 + k * (M.pav - 3), 0.6)
        figure(matte, x, mY + M.H + 1, z, 0.8, '#d9d1c1', FLOOD)
      }
    }
    hipRoof(copper, M.x0, M.x1, M.z0 + M.pav, M.z1 - M.pav, mY + M.H, 1.4, SLATE, 0)
  }

  // ---- the Câmara Municipal ----
  {
    const C = CAMARA, cY = P.cY, W = C.x1 - C.x0, cx = (C.x0 + C.x1) / 2
    const F = facade(matte, 'x', C.z0 + 1.5, -1), G = facade(glass, 'x', C.z0 + 1.5, -1)
    for (const st of P.steps.filter((q) => q.of === 'camara')) matte.box((st.x0 + st.x1) / 2, (st.z0 + st.z1) / 2, st.x1 - st.x0, st.z1 - st.z0, Y - 0.4, st.y, 0, '#b5ada0')
    matte.box(cx, C.z0, W - 14, 3, Y - 0.4, cY + 0.9, 0, '#b5ada0') // the landing under the portico
    matte.box(cx, (C.z0 + 1.5 + C.z1) / 2, W, C.z1 - C.z0 - 1.5, cY - 0.6, cY + C.H, 0, '#efe6d2', FLOOD)
    for (const y0 of [cY + 1.6, cY + 7.4]) windows(F, G, matte, { from: C.x0 + 1.8, to: C.x1 - 1.8, step: 2.6, y0, h: 3.4, w: 1.4, arched: y0 > cY + 2, light: FLOOD, skip: (u) => Math.abs(u - cx) < 4.6 })
    F.box(C.x0, C.x1, 0, 0.5, cY + C.H - 1, cY + C.H - 0.3, TRIM, FLOOD)
    balustrade(F, C.x0, C.x1, 0.2, cY + C.H)
    // the portico of four columns and its pediment
    for (const k of [-1.5, -0.5, 0.5, 1.5]) column(F, cx + k * 2.4, 1.3, cY + 0.9, cY + 11.5, 0.38, '#f3ecdc', FLOOD)
    F.box(cx - 4.8, cx + 4.8, 0, 1.8, cY + 11.5, cY + 12.7, TRIM, FLOOD)
    {
      const s = new THREE.Shape()
      s.moveTo(cx - 4.8, cY + 12.7); s.lineTo(cx + 4.8, cY + 12.7); s.lineTo(cx, cY + 15.2); s.closePath()
      F.extrude(s, 1.0, 0.8, '#efe6d2', FLOOD)
    }
    G.box(cx - 1.2, cx + 1.2, -0.05, 0.05, cY + 0.9, cY + 5.2, '#3d3020', WARM)
    // the dome on its square drum
    const dz = C.z0 + 9
    matte.box(cx, dz, 9, 9, cY + C.H, cY + C.H + 4.5, 0, '#efe6d2', FLOOD)
    for (const n of [-1, 1]) for (const along of ['x', 'z']) {
      const S = facade(glass, along, along === 'x' ? dz + n * 4.5 : cx + n * 4.5, n), u = along === 'x' ? cx : dz
      S.box(u - 1, u + 1, 0, 0.05, cY + C.H + 1.2, cY + C.H + 3.6, GLASS, WARM)
    }
    dome(copper, cx, cY + C.H + 4.5, dz, C.dome.r, 6, COPPER, 12, TRIM)
    matte.add(new THREE.CylinderGeometry(0.9, 1.1, 1.6, 8).translate(cx, cY + C.H + 11.2, dz), '#efe6d2')
    matte.add(new THREE.CylinderGeometry(0.05, 0.05, 4, 4).translate(cx, cY + C.H + 14, dz), IRON)
    matte.box(cx + 0.75, dz, 1.4, 0.04, cY + C.H + 15, cY + C.H + 15.9, 0, '#2a7a3a') // the city's flag
    hipRoof(copper, C.x0 + 0.3, C.x1 - 0.3, C.z0 + 1.8, C.z1 - 0.3, cY + C.H, 1.5, '#a5573a', 0.4)
  }

  const objects = [
    new THREE.Mesh(stone.geometry(), new THREE.MeshLambertMaterial({ map: pavingTexture(), vertexColors: true })),
    matte.mesh(nightMaterial({ side: THREE.DoubleSide })),
    glass.mesh(nightMaterial({ roughness: 0.2, metalness: 0.45 }), { cast: false }),
    copper.mesh(nightMaterial({ roughness: 0.55, metalness: 0.35, side: THREE.DoubleSide })),
    gilt.mesh(nightMaterial({ roughness: 0.3, metalness: 0.85, emissive: '#2a1e08' })),
  ]
  objects[0].receiveShadow = true
  const props = propMaterial()
  const one = (list, c) => list.map((it) => ({ ...it, sx: 1, sy: 1, sz: 1, c }))
  objects.push(
    makeInstanced(benchGeo(), props, one(P.benches, 0x6e5034), { cast: false }),
    makeInstanced(parkLampGeo(), props, one(P.lamps, 0x23352a), { cast: false }),
    makeInstanced(tableGeo(), props, one(P.tables, 0xe8b818), { cast: false }),
    makeInstanced(chairGeo(), props, one(P.chairs, 0xe8b818), { cast: false }),
  )
  return objects
}
