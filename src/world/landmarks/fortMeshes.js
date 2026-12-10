// Draws Forte de Copacabana (planned in fort.js): the level lawns of the point and their sea walls, the parapet and
// the white north wall with its gate, the road and paths, the museum, the café and its terrace, cannons, the flag,
// the octagonal fortress with its steps, door, roof parapet and steel turrets, binoculars, the rocks round its foot,
// and the paved square outside the gate. Flat-shaded, vertex-coloured parts merged into a few meshes; the benches,
// lamps and café furniture instanced with the street props' material (the lamps glow at night).
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { part, propMaterial, tableGeo, chairGeo } from '../propParts.js'
import { benchGeo, parkLampGeo } from '../parkMeshes.js'
import { makeInstanced } from '../instancing.js'
import { fortDist, FORT } from '../terrain.js'
import { WALLS } from './fort.js'
import { weatherShader } from './build.js'

const C = {
  lawn: '#5f8a3e', road: '#d8d0bf', path: '#cbbf9f', apron: '#c9c2b2', plaza: '#ece6da', plazaBand: '#2c2c2c',
  seaWall: '#b3a68c', parapet: '#ddd2ba', north: '#efe9dc', cap: '#c9bfa8', concrete: '#b8ae98', concreteDark: '#8f8674',
  roof: '#a8a090', steel: '#56604f', steelDark: '#3d4539', museum: '#ead9ae', white: '#f6f3ea', tile: '#b25236',
  window: '#39424a', glass: '#a9d2e4', green: '#1f6b3a', iron: '#2b2f33', bronze: '#5b3a22', black: '#1e1e1e', rock: '#6f6a62',
  flagGreen: '#1a9a47', flagYellow: '#f5d327', flagBlue: '#1f3f99', booth: '#f1ede4', viewer: '#3a6f8f',
}

const flatMat = () => {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.88 })
  m.onBeforeCompile = (shader) => weatherShader(shader)
  return m
}

function mesh(list, material, shadow = true) {
  if (!list.length) return null
  const m = new THREE.Mesh(mergeGeometries(list), material)
  m.castShadow = shadow
  m.receiveShadow = true
  return m
}

/** A coloured BufferGeometry from triangles [[x,y,z]×3...], each wound to face away from `inside` (a point), or up. */
function tris(triangles, color, inside = null) {
  const pos = []
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3(), m = new THREE.Vector3()
  for (const [p, q, r] of triangles) {
    a.set(...p); b.set(...q); c.set(...r)
    n.subVectors(b, a).cross(m.subVectors(c, a))
    let flip
    if (inside) {
      m.set((a.x + b.x + c.x) / 3 - inside.x, 0, (a.z + b.z + c.z) / 3 - inside.z)
      flip = n.dot(m) < 0
    } else flip = n.y < 0
    if (flip) pos.push(...p, ...r, ...q)
    else pos.push(...p, ...q, ...r)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.computeVertexNormals()
  return part(g, color, 0)
}

/** A box `su` along the fort's axis, `h` high, `sv` across, standing on y0 at (u, v). */
function boxUV(list, F, su, h, sv, color, u, v, y0, extra = {}) {
  const p = F.at(u, v)
  list.push(part(new THREE.BoxGeometry(su, h, sv), color, 0, { x: p.x, y: y0 + h / 2, z: p.z, ry: F.RX, ...extra }))
}

/** A wall from a to b (world x, z), `t` thick, from y0 up to y1. */
function wallAB(list, a, b, t, y0, y1, color) {
  const len = Math.hypot(b.x - a.x, b.z - a.z)
  if (len < 0.05) return
  list.push(part(new THREE.BoxGeometry(len, y1 - y0, t), color, 0, { x: (a.x + b.x) / 2, y: (y0 + y1) / 2, z: (a.z + b.z) / 2, ry: Math.atan2(-(b.z - a.z), b.x - a.x) }))
}

/** A plane of painted letters (a canvas), `w` wide, facing along heading `ry`. */
function lettering(text, w, h, at, ry, { color = '#2b2b2b', bg = null, font = 700 } = {}) {
  const canvas = document.createElement('canvas')
  canvas.width = 1024
  canvas.height = Math.max(64, Math.round((1024 * h) / w))
  const ctx = canvas.getContext('2d')
  if (bg) { ctx.fillStyle = bg; ctx.fillRect(0, 0, canvas.width, canvas.height) }
  ctx.fillStyle = color
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  let size = canvas.height * 0.72
  ctx.font = `${font} ${size}px 'DM Sans', system-ui, sans-serif`
  while (ctx.measureText(text).width > canvas.width * 0.94 && size > 8) { size -= 2; ctx.font = `${font} ${size}px 'DM Sans', system-ui, sans-serif` }
  ctx.fillText(text, canvas.width / 2, canvas.height / 2 + size * 0.04)
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 4
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: tex, transparent: !bg, alphaTest: bg ? 0 : 0.4, roughness: 0.8 }))
  m.position.set(at.x, at.y, at.z)
  m.rotation.y = ry
  return m
}

/**
 * Pedra portuguesa: Copacabana's black waves on white, laid as stones about 6 cm across with dark joints, painted
 * once on a canvas `r` metres in radius about the square's centre.
 */
function plazaMesh(x, y, z, r) {
  const S = 2048, canvas = document.createElement('canvas')
  canvas.width = canvas.height = S
  const ctx = canvas.getContext('2d')
  const px = S / (2 * r) // pixels a metre
  const wave = (u, v) => Math.sin((u / 3.2) * Math.PI * 2 + Math.sin(v * 0.11) * 0.6) * 0.75 // the waves' line, in metres
  // the stones: jittered cells, each white or black by which band of the wave it sits in
  ctx.fillStyle = '#4a4741'
  ctx.fillRect(0, 0, S, S)
  const cell = 0.065, n = Math.ceil((2 * r) / cell)
  let seed = 1914
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 }
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const u = -r + (i + 0.5) * cell, v = -r + (j + 0.5) * cell
      if (u * u + v * v > r * r) continue
      const band = Math.floor((v - wave(u, v)) / 1.6)
      const black = band % 2 !== 0
      const tone = black ? 30 + rnd() * 22 : 214 + rnd() * 30
      const warm = black ? 0 : 6 * rnd()
      ctx.fillStyle = `rgb(${tone + warm},${tone + warm * 0.6},${tone - 4})`
      const w = cell * (0.78 + 0.14 * rnd()) * px, h = cell * (0.78 + 0.14 * rnd()) * px
      const cx = (u + r + (rnd() - 0.5) * cell * 0.2) * px, cy = (v + r + (rnd() - 0.5) * cell * 0.2) * px
      ctx.save()
      ctx.translate(cx, cy)
      ctx.rotate((rnd() - 0.5) * 0.5)
      ctx.fillRect(-w / 2, -h / 2, w, h)
      ctx.restore()
    }
  }
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 8
  const m = new THREE.Mesh(new THREE.CircleGeometry(r, 48).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.85 }))
  m.position.set(x, y, z)
  m.receiveShadow = true
  return m
}

export function fortMeshes(F) {
  const big = [], fine = [], Y = F.Y
  const fr = F.fortress

  // ---- the ground: the lawns, the sea walls under their edge, the road and paths, the square ---------------
  const shape = new THREE.Shape(F.outline.map(([x, z]) => new THREE.Vector2(x, -z)))
  const ground = new THREE.ShapeGeometry(shape).rotateX(-Math.PI / 2).translate(0, Y, 0)
  big.push(part(ground, C.lawn, 0))
  const mid = { x: F.at(55, 0).x, z: F.at(55, 0).z }
  for (const e of F.edges) {
    const bottom = e.sea ? -3 : Y - 2.4
    const A = [e.a.x, Y, e.a.z], B = [e.b.x, Y, e.b.z], A0 = [e.a.x, bottom, e.a.z], B0 = [e.b.x, bottom, e.b.z]
    big.push(tris([[A, B, B0], [A, B0, A0]], C.seaWall, mid))
  }
  for (const p of F.paths) {
    const su = p.u1 - p.u0, sv = p.v1 - p.v0
    boxUV(big, F, su, 0.05, sv, p.kind === 'road' ? C.road : C.path, (p.u0 + p.u1) / 2, (p.v0 + p.v1) / 2, Y)
  }
  // the paved apron round the fortress's foot
  const ap = fr.apron, apronTris = []
  for (let k = 0; k < 8; k++) apronTris.push([[fr.C.x, Y + 0.04, fr.C.z], [ap[k].x, Y + 0.04, ap[k].z], [ap[(k + 1) % 8].x, Y + 0.04, ap[(k + 1) % 8].z]])
  big.push(tris(apronTris, C.apron))
  // the square outside the gate: pale stone, a black band round it
  const P = F.plaza
  big.push(part(new THREE.CylinderGeometry(13.05, 13.05, 0.05, 48), '#3a3936', 0, { x: P.x, y: FORT.y + 0.02, z: P.z })) // its granite kerb
  const plaza = plazaMesh(P.x, FORT.y + 0.055, P.z, 12.9)

  // ---- the walls -------------------------------------------------------------------------------------------
  for (const w of F.walls) {
    if (w.kind === 'north') {
      wallAB(big, w.a, w.b, 0.8, Y - 0.6, w.top, C.north)
      wallAB(big, w.a, w.b, 1.0, w.top, w.top + 0.25, C.cap)
    } else {
      wallAB(big, w.a, w.b, 0.6, Y - 0.2, w.top, C.parapet)
      wallAB(big, w.a, w.b, 0.75, w.top, w.top + 0.12, C.cap)
    }
  }
  // the gate: two pillars, a lintel, the name on its outer face
  const g = F.gate
  const gn = { x: g.dir.z, z: -g.dir.x } // a normal to the north wall
  const out = gn.x * F.f.x + gn.z * F.f.z > 0 ? -1 : 1 // pointing out of the fort, onto the square
  for (const s of [-1, 1]) {
    const px = g.x + g.dir.x * s * (WALLS.gate + 0.75), pz = g.z + g.dir.z * s * (WALLS.gate + 0.75)
    fine.push(part(new THREE.BoxGeometry(1.5, 5.2, 1.5), C.north, 0, { x: px, y: Y + 2.6, z: pz, ry: g.ry }))
    fine.push(part(new THREE.BoxGeometry(1.8, 0.4, 1.8), C.cap, 0, { x: px, y: Y + 5.4, z: pz, ry: g.ry }))
  }
  fine.push(part(new THREE.BoxGeometry(WALLS.gate * 2 + 1.6, 1.1, 1.2), C.north, 0, { x: g.x, y: Y + 4.65, z: g.z, ry: g.ry }))
  const letters = lettering('FORTE DE COPACABANA', WALLS.gate * 2 + 1.2, 0.8, { x: g.x + gn.x * out * 0.62, y: Y + 4.65, z: g.z + gn.z * out * 0.62 }, Math.atan2(gn.x * out, gn.z * out), { color: '#3a3a3a' })
  // the guard's booth
  const b = F.booth
  fine.push(part(new THREE.BoxGeometry(b.w, b.h, b.d), C.booth, 0, { x: b.x, y: Y + b.h / 2, z: b.z, ry: b.ry }))
  fine.push(part(new THREE.BoxGeometry(b.w + 0.04, 0.7, b.d + 0.04), C.window, 0, { x: b.x, y: Y + 1.7, z: b.z, ry: b.ry }))
  fine.push(part(new THREE.BoxGeometry(b.w + 0.6, 0.18, b.d + 0.6), C.green, 0, { x: b.x, y: Y + b.h + 0.09, z: b.z, ry: b.ry }))
  // the flag, hanging off its pole toward the sea
  const fl = F.flag, fry = Math.atan2(-F.f.z, F.f.x)
  fine.push(part(new THREE.CylinderGeometry(0.07, 0.12, fl.h, 6), C.white, 0, { x: fl.x, y: Y + fl.h / 2, z: fl.z }))
  const flagAt = (along, y) => ({ x: fl.x + F.f.x * along, y: Y + y, z: fl.z + F.f.z * along })
  const fc = flagAt(1.75, fl.h - 1.3)
  fine.push(part(new THREE.BoxGeometry(3.2, 2.2, 0.04), C.flagGreen, 0, { ...fc, ry: fry }))
  fine.push(part(new THREE.BoxGeometry(1.4, 1.4, 0.06).rotateZ(Math.PI / 4).scale(1.35, 0.85, 1), C.flagYellow, 0, { ...fc, ry: fry }))
  fine.push(part(new THREE.CylinderGeometry(0.5, 0.5, 0.08, 12).rotateX(Math.PI / 2), C.flagBlue, 0, { ...fc, ry: fry }))

  // ---- the museum -----------------------------------------------------------------------------------------
  const M = F.museum
  boxUV(big, F, M.L, M.H, M.W, C.museum, M.u, M.v, Y)
  boxUV(big, F, M.L + 0.2, 0.9, M.W + 0.2, C.white, M.u, M.v, Y) // the plinth
  boxUV(big, F, M.L + 0.25, 0.3, M.W + 0.25, C.white, M.u, M.v, Y + 4.2) // the band between the floors
  boxUV(big, F, M.L + 0.5, 0.55, M.W + 0.5, C.white, M.u, M.v, Y + M.H - 0.55) // the cornice
  for (let k = 0; k < 6; k++) boxUV(big, F, 0.5, M.H, M.W + 0.12, C.white, M.u - M.L / 2 + 0.25 + (k * (M.L - 0.5)) / 5, M.v, Y) // pilasters
  const hip = new THREE.CylinderGeometry(0.28, 1, 1, 4, 1).rotateY(Math.PI / 4).scale((M.L + 1) / Math.SQRT2, M.roof, (M.W + 1) / Math.SQRT2)
  const mp = F.at(M.u, M.v)
  big.push(part(hip, C.tile, 0, { x: mp.x, y: Y + M.H + M.roof / 2, z: mp.z, ry: F.RX }))
  for (let row = 0; row < 2; row++) for (let k = 0; k < 10; k++) {
    const u = M.u - M.L / 2 + 1.6 + (k * (M.L - 3.2)) / 9
    if (row === 0 && Math.abs(u - M.u) < 2.5) continue // the door
    boxUV(fine, F, 1.1, 2.0, M.W + 0.1, C.window, u, M.v, Y + 1.5 + row * 3.6)
  }
  // its portico on the road side: columns, the beam, the name
  for (const du of [-3.3, -1.1, 1.1, 3.3]) {
    const p = F.at(M.u + du, M.v - M.W / 2 - 1.2)
    fine.push(part(new THREE.CylinderGeometry(0.3, 0.34, 5.4, 8), C.white, 0, { x: p.x, y: Y + 2.7, z: p.z }))
  }
  boxUV(fine, F, 8.4, 1.0, 2.0, C.white, M.u, M.v - M.W / 2 - 1.0, Y + 5.4)
  boxUV(fine, F, 2.4, 3.2, 0.2, C.window, M.u, M.v - M.W / 2 - 0.02, Y)
  const sideOut = Math.atan2(-F.lat.x, -F.lat.z)
  const mSign = F.at(M.u, M.v - M.W / 2 - 2.03, Y + 5.9)
  const museumSign = lettering('MUSEU HISTÓRICO DO EXÉRCITO', 7.8, 0.6, mSign, sideOut, { color: '#5a4630' })

  // ---- the café --------------------------------------------------------------------------------------------
  const K = F.cafe
  const kp = F.at(K.u, K.v)
  for (const su of [-1, 1]) for (const sv of [-1, 1]) boxUV(fine, F, 0.22, K.H, 0.22, C.white, K.u + su * (K.L / 2 - 0.11), K.v + sv * (K.W / 2 - 0.11), Y)
  boxUV(big, F, K.L + 1.8, 0.3, K.W + 1.8, C.white, K.u, K.v, Y + K.H)
  boxUV(big, F, K.L + 1.9, 0.45, K.W + 1.9, C.green, K.u, K.v, Y + K.H - 0.35)
  boxUV(fine, F, K.L - 1, 1.05, 0.7, '#7a5232', K.u, K.v - 1.4, Y) // the counter
  const cafeGlass = new THREE.Mesh(new THREE.BoxGeometry(K.L - 0.1, K.H - 0.05, K.W - 0.1),
    new THREE.MeshStandardMaterial({ color: C.glass, transparent: true, opacity: 0.3, roughness: 0.1, metalness: 0.2, depthWrite: false }))
  cafeGlass.position.set(kp.x, Y + K.H / 2, kp.z)
  cafeGlass.rotation.y = F.RX
  const cSign = F.at(K.u, K.v + K.W / 2 + 0.97, Y + K.H - 0.12)
  const cafeSign = lettering('CAFÉ DO FORTE', 5, 0.4, cSign, Math.atan2(F.lat.x, F.lat.z), { color: '#ffffff' })
  for (const p of F.parasols) {
    fine.push(part(new THREE.CylinderGeometry(0.03, 0.03, 2.3, 5), C.white, 0, { x: p.x, y: Y + 1.15, z: p.z }))
    fine.push(part(new THREE.CylinderGeometry(0.06, 1.35, 0.42, 8), C.white, 0, { x: p.x, y: Y + 2.3, z: p.z }))
  }

  // ---- cannons ---------------------------------------------------------------------------------------------
  for (const c of F.cannons) {
    const parts = [
      part(new THREE.CylinderGeometry(0.13, 0.21, 2.5, 8).rotateX(Math.PI / 2).rotateX(-0.12), C.black, 0, { y: 0.95, z: 0.35 }),
      part(new THREE.BoxGeometry(0.62, 0.45, 1.5), C.bronze, 0, { y: 0.55 }),
    ]
    for (const s of [-1, 1]) parts.push(part(new THREE.CylinderGeometry(0.42, 0.42, 0.1, 10).rotateZ(Math.PI / 2), C.bronze, 0, { x: s * 0.4, y: 0.42, z: 0.15 }))
    const g = mergeGeometries(parts)
    g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(c.x, Y, c.z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, c.ry, 0)), new THREE.Vector3(1, 1, 1)))
    fine.push(g)
  }

  // ---- the fortress ------------------------------------------------------------------------------------------
  const k8 = fr.corners, top = fr.top, inside = { x: fr.C.x, z: fr.C.z }
  const wallTris = [], bandTris = [], roofTris = []
  for (let k = 0; k < 8; k++) {
    const a = k8[k], b = k8[(k + 1) % 8]
    const q = (y0, y1, list) => list.push([[a.x, y0, a.z], [b.x, y0, b.z], [b.x, y1, b.z]], [[a.x, y0, a.z], [b.x, y1, b.z], [a.x, y1, a.z]])
    q(Y - 0.3, Y + 1.0, bandTris)
    q(Y + 1.0, top - 0.6, wallTris)
    q(top - 0.6, top, bandTris)
    roofTris.push([[fr.C.x, top, fr.C.z], [a.x, top, a.z], [b.x, top, b.z]])
  }
  big.push(tris(wallTris, C.concrete, inside), tris(bandTris, C.concreteDark, inside), tris(roofTris, C.roof))
  for (const { a, b } of fr.roofRails) wallAB(big, a, b, 0.5, top, top + 1.0, C.concrete)
  // the door in the landward face, its frame
  const d = fr.door
  fine.push(part(new THREE.BoxGeometry(0.3, d.h, d.w), C.window, 0, { x: d.x, y: Y + d.h / 2, z: d.z, ry: d.ry }))
  fine.push(part(new THREE.BoxGeometry(0.2, 0.5, d.w + 1), C.concreteDark, 0, { x: d.x, y: Y + d.h + 0.25, z: d.z, ry: d.ry }))
  // the steps up, each a block down to the ground, and the wall along their open side
  for (const s of fr.steps) fine.push(part(new THREE.BoxGeometry(fr.run, s.y - Y + 0.05, s.w), C.cap, 0, { x: s.x, y: (s.y + Y) / 2, z: s.z, ry: s.ry }))
  const n = fr.steps.length
  boxUV(fine, F, n * fr.run, fr.H + 1, 0.3, C.concrete, fr.face - (n * fr.run) / 2, fr.stairV - fr.stairW / 2 - 0.2, Y)
  // the turrets: steel domes on a ring, their guns trained down the axis
  for (const t of F.turrets) {
    const parts = [
      part(new THREE.CylinderGeometry(t.r * 1.08, t.r * 1.12, 0.45, 14), C.steelDark, 0, { y: 0.22 }),
      part(new THREE.SphereGeometry(t.r, 14, 6, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.5, 1), C.steel, 0, { y: 0.4 }),
    ]
    if (!t.guns) parts.push(part(new THREE.BoxGeometry(t.r * 1.2, 0.12, 0.1), C.black, 0, { y: 0.4 + t.r * 0.38, z: t.r * 0.62 }))
    for (let i = 0; i < t.guns; i++) {
      const x = t.guns === 2 ? (i ? 0.95 : -0.95) : 0
      parts.push(part(new THREE.CylinderGeometry(t.bore * 0.75, t.bore, t.len, 10).rotateX(Math.PI / 2).translate(0, 0, t.len / 2).rotateX(-0.07), C.steelDark, 0, { x, y: 0.4 + t.r * 0.22, z: t.r * 0.7 }))
      parts.push(part(new THREE.CylinderGeometry(t.bore * 1.6, t.bore * 1.6, 0.9, 10).rotateX(Math.PI / 2), C.steelDark, 0, { x, y: 0.4 + t.r * 0.22, z: t.r * 0.82 }))
    }
    const tg = mergeGeometries(parts)
    tg.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(t.x, top, t.z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, t.ry, 0)), new THREE.Vector3(1, 1, 1)))
    fine.push(tg)
  }
  for (const v of F.viewers) {
    fine.push(part(new THREE.BoxGeometry(0.12, 1.0, 0.12), C.viewer, 0, { x: v.x, y: v.y + 0.5, z: v.z }))
    fine.push(part(new THREE.BoxGeometry(0.32, 0.34, 0.55), C.viewer, 0, { x: v.x, y: v.y + 1.15, z: v.z, ry: v.ry }))
  }

  // ---- rocks round the foot of the sea walls --------------------------------------------------------------
  for (const r of F.rocks) {
    const shade = new THREE.Color(C.rock).offsetHSL(0, 0, (Math.sin(r.x * 12.9 + r.z * 7.3) * 0.5) * 0.08)
    big.push(part(new THREE.IcosahedronGeometry(1, 0).scale(r.s, r.s * 0.7, r.s * 0.9), shade.getHex(), 0, { x: r.x, y: r.y, z: r.z, rx: r.rx, ry: r.ry }))
  }

  // ---- everything ---------------------------------------------------------------------------------------------
  const mat = flatMat()
  const props = propMaterial()
  const objects = [
    mesh(big, mat), mesh(fine, mat), plaza, cafeGlass, letters, museumSign, cafeSign,
    makeInstanced(benchGeo(), props, F.benches, { cast: false }),
    makeInstanced(parkLampGeo(), props, F.lamps, { cast: false }),
    makeInstanced(tableGeo(), props, F.tables, { cast: false }),
    makeInstanced(chairGeo(), props, F.chairs, { cast: false }),
  ].filter(Boolean)
  return objects
}

/** True where the point's grounds are: for the maps. */
export const onFortGround = (x, z) => fortDist(x, z) < 0
