// Draws the old port (port.js): Praça Mauá's granite and Mauá on his column, the Museu do Amanhã on the pier, the MAR
// under its wave, the A Noite tower, the boulevard's warehouses and their mural, Pedra do Sal and its largo, the old
// houses round them. Merged geometry by material (matte, glass), vertex colours, windows that light up at night
// (`aLit`, times the shared NIGHT uniform); the benches, lamps, table and chairs are the city's own instanced props.
import * as THREE from 'three'
import { MAUA } from '../terrain.js'
import { terrainAt } from '../terrainGrid.js'
import { builder, nightMaterial, sobrado } from './build.js'
import { skyEnvironment } from '../skyEnvironment.js'
import { NIGHT } from '../env.js'
import { makeInstanced } from '../instancing.js'
import { propMaterial, tableGeo, chairGeo } from '../propParts.js'
import { benchGeo, parkLampGeo } from '../parkMeshes.js'
import { deckMaterial } from '../quayMeshes.js'
import { MUSEUM, MAR, A_NOITE, STATUE, PEDRA_DO_SAL, POOL, roofAt } from './port.js'

// ---- the museum's pools: water that reads from the deck (its own shader: blue-green, deeper toward the middle, the
// light rippling on the floor, a breeze over the surface reflecting the sky, aglow at night) ----
const POOL_VERT = /* glsl */ `attribute vec4 aPool; varying vec4 vPool; varying vec3 vWP;`
const POOL_FRAG = /* glsl */ `
  uniform float uTime; uniform float uNight; varying vec4 vPool; varying vec3 vWP;
  float ph12(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
  float pvn(vec2 p) { vec2 i = floor(p), u = fract(p); u = u * u * (3.0 - 2.0 * u);
    return mix(mix(ph12(i), ph12(i + vec2(1.0, 0.0)), u.x), mix(ph12(i + vec2(0.0, 1.0)), ph12(i + vec2(1.0, 1.0)), u.x), u.y); }
  // the water's surface: a slow breeze over it, small ripples on longer swells
  float poolH(vec2 p) {
    float t = uTime;
    return 0.6 * pvn(p * 0.9 + vec2(t * 0.35, t * 0.12)) + 0.3 * pvn(p * 2.3 - vec2(t * 0.5, -t * 0.4)) + 0.12 * pvn(p * 6.0 + vec2(t * 0.9, t * 0.7));
  }
`
function poolMesh(pools, Y) {
  const pos = [], attr = [], idx = []
  for (const p of pools) {
    const x0 = p.x0 + POOL.lip, x1 = p.x1 - POOL.lip, z0 = p.z0 + POOL.lip, z1 = p.z1 - POOL.lip
    const w = x1 - x0, d = z1 - z0, nx = Math.max(1, Math.round(w / 4)), nz = Math.max(1, Math.round(d / 4)), base = pos.length / 3
    for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
      pos.push(x0 + (w * i) / nx, Y + POOL.water, z0 + (d * j) / nz)
      attr.push((w * i) / nx, (d * j) / nz, w, d)
    }
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const a = base + j * (nx + 1) + i, b = a + 1, c = a + nx + 1, e = c + 1
      idx.push(a, c, b, b, c, e)
    }
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  geo.setAttribute('aPool', new THREE.Float32BufferAttribute(attr, 4))
  geo.setIndex(idx)
  geo.computeVertexNormals()
  const uniforms = { uTime: { value: 0 }, uNight: NIGHT }
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.16, metalness: 0.0, envMap: skyEnvironment(), envMapIntensity: 0.3 })
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms)
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\n' + POOL_VERT)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPool = aPool; vWP = (modelMatrix * vec4(position, 1.0)).xyz;')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\n' + POOL_FRAG)
      .replace('#include <color_fragment>', `#include <color_fragment>
        {
          // shallow and bright along the walls, deep blue-green toward the middle, the pool's floor of pale stone showing through
          float edge = min(min(vPool.x, vPool.z - vPool.x), min(vPool.y, vPool.w - vPool.y));
          float deep = smoothstep(0.2, 2.6, edge);
          vec3 c = mix(vec3(0.22, 0.66, 0.72), vec3(0.02, 0.30, 0.42), deep);
          // light caught by the ripples on the floor
          float k = poolH(vWP.xz * 1.7 + 3.0);
          c *= 0.9 + 0.35 * smoothstep(0.55, 0.85, k) * (1.0 - 0.6 * uNight);
          diffuseColor.rgb = c;
        }`)
      .replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>
        {
          float e = 0.08, h0 = poolH(vWP.xz), hx = poolH(vWP.xz + vec2(e, 0.0)), hz = poolH(vWP.xz + vec2(0.0, e));
          vec3 nW = normalize(vec3(-(hx - h0) / e * 0.06, 1.0, -(hz - h0) / e * 0.06));
          normal = normalize((viewMatrix * vec4(nW, 0.0)).xyz);
        }`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * 0.18 * uNight;')
  }
  mat.customProgramCacheKey = () => 'museum-pool'
  const mesh = new THREE.Mesh(geo, mat)
  mesh.receiveShadow = true
  mesh.onBeforeRender = () => { uniforms.uTime.value = performance.now() / 1000 }
  return mesh
}

// ---- the mural: big portraits made of coloured facets, in the spirit of the boulevard's (not a copy of it) ----
function muralTexture() {
  const W = 2048, H = 192 // the two walls' proportions, 88 m by 8.3, so the faces aren't stretched
  const c = document.createElement('canvas')
  c.width = W
  c.height = H
  const ctx = c.getContext('2d')
  let seed = 2016
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
  const PAL = ['#e63946', '#f4a261', '#e9c46a', '#2a9d8f', '#264653', '#8338ec', '#3a86ff', '#ff006e', '#fb5607', '#06d6a0', '#ffbe0b', '#118ab2']
  ctx.fillStyle = '#20314a'
  ctx.fillRect(0, 0, W, H)
  // a field of facets behind
  for (let i = 0; i < 900; i++) {
    const x = rnd() * W, y = rnd() * H, s = 8 + rnd() * 22
    ctx.fillStyle = PAL[Math.floor(rnd() * PAL.length)]
    ctx.globalAlpha = 0.55
    ctx.beginPath()
    ctx.moveTo(x, y)
    ctx.lineTo(x + s, y + (rnd() - 0.5) * s)
    ctx.lineTo(x + (rnd() - 0.5) * s, y + s)
    ctx.fill()
  }
  ctx.globalAlpha = 1
  // eight faces, each a mosaic of facets clipped to the head, then the features drawn over in dark lines
  for (let f = 0; f < 8; f++) {
    const cx = (f + 0.5) * (W / 8), cy = H * 0.53, ry = H * 0.45, rx = ry * 0.78
    ctx.save()
    ctx.beginPath()
    ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2)
    ctx.clip()
    for (let i = 0; i < 160; i++) {
      const x = cx - rx + rnd() * rx * 2, y = cy - ry + rnd() * ry * 2, s = 8 + rnd() * 18
      ctx.fillStyle = PAL[Math.floor(rnd() * PAL.length)]
      ctx.beginPath()
      ctx.moveTo(x, y)
      ctx.lineTo(x + s, y + (rnd() - 0.3) * s)
      ctx.lineTo(x + (rnd() - 0.7) * s, y + s)
      ctx.fill()
    }
    ctx.restore()
    ctx.strokeStyle = '#141414'
    ctx.lineWidth = 4
    ctx.beginPath()
    ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2)
    ctx.stroke()
    // eyes, brows, nose, mouth
    for (const s of [-1, 1]) {
      ctx.fillStyle = '#f7f3e8'
      ctx.beginPath()
      ctx.ellipse(cx + s * rx * 0.38, cy - ry * 0.12, rx * 0.17, ry * 0.07, 0, 0, Math.PI * 2)
      ctx.fill()
      ctx.stroke()
      ctx.fillStyle = '#141414'
      ctx.beginPath()
      ctx.arc(cx + s * rx * 0.38, cy - ry * 0.12, ry * 0.05, 0, Math.PI * 2)
      ctx.fill()
      ctx.beginPath()
      ctx.moveTo(cx + s * rx * 0.18, cy - ry * 0.26)
      ctx.quadraticCurveTo(cx + s * rx * 0.38, cy - ry * 0.34, cx + s * rx * 0.6, cy - ry * 0.25)
      ctx.stroke()
    }
    ctx.beginPath()
    ctx.moveTo(cx, cy - ry * 0.05)
    ctx.lineTo(cx - rx * 0.1, cy + ry * 0.22)
    ctx.lineTo(cx + rx * 0.08, cy + ry * 0.25)
    ctx.stroke()
    ctx.beginPath()
    ctx.moveTo(cx - rx * 0.3, cy + ry * 0.45)
    ctx.quadraticCurveTo(cx, cy + ry * (0.5 + rnd() * 0.12), cx + rx * 0.3, cy + ry * 0.45)
    ctx.stroke()
  }
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 4
  return tex
}

const WHITE = '#f4f2ec', OFFWHITE = '#e6e3da', GLASS = '#2c3f4f', WARM = '#ffd9a0', COOL = '#cfe4ff'

export function portMeshes(P) {
  const matte = builder(), glass = builder()
  const Y = P.Y

  // ---- Praça Mauá: the square's granite, a dark ring round the column ----
  const paving = new THREE.PlaneGeometry(MAUA.x1 - MAUA.x0, MAUA.z1 - MAUA.z0).rotateX(-Math.PI / 2).translate((MAUA.x0 + MAUA.x1) / 2, MAUA.y + 0.012, (MAUA.z0 + MAUA.z1) / 2)
  const plaza = builder().add(paving, '#d4cdc0')
  plaza.add(new THREE.RingGeometry(3, 9, 24).rotateX(-Math.PI / 2).translate(STATUE.x, MAUA.y + 0.02, STATUE.z), '#8f887d')
  // Mauá on his column
  matte.box(STATUE.x, STATUE.z, 3.6, 3.6, Y, Y + 2.2, 0, '#9a948a')
  matte.add(new THREE.CylinderGeometry(0.7, 0.85, STATUE.column, 10).translate(STATUE.x, Y + 2.2 + STATUE.column / 2, STATUE.z), '#b8b1a5')
  matte.box(STATUE.x, STATUE.z, 2, 2, Y + 2.2 + STATUE.column, Y + 2.8 + STATUE.column, 0, '#a39c90')
  const top = Y + 2.8 + STATUE.column
  matte.add(new THREE.CylinderGeometry(0.42, 0.55, 1.9, 8).translate(STATUE.x, top + 0.95, STATUE.z), '#4d5a48')
  matte.add(new THREE.SphereGeometry(0.3, 8, 6).translate(STATUE.x, top + 2.15, STATUE.z), '#4d5a48')

  // ---- the Museu do Amanhã ----
  const M = MUSEUM, R = M.roof
  // the body: glass walls leaning in under the roof, white fins down them
  {
    const sec = [[-M.half, 0], [-M.half - 0.6, 3], [-M.half + 2, M.H], [M.half - 2, M.H], [M.half + 0.6, 3], [M.half, 0]]
    const flat = [], gl = []
    for (let k = 0; k < sec.length - 1; k++) {
      const [v0, y0] = sec[k], [v1, y1] = sec[k + 1]
      const target = k === 2 ? flat : gl
      // a strip along x: front faces outward
      target.push(M.x0, Y + y0, M.z + v0, M.x1, Y + y0, M.z + v0, M.x1, Y + y1, M.z + v1, M.x0, Y + y0, M.z + v0, M.x1, Y + y1, M.z + v1, M.x0, Y + y1, M.z + v1)
    }
    matte.tris(flat, WHITE)
    glass.tris(gl, GLASS, WARM)
    // the ends
    for (const [x, s] of [[M.x0, -1], [M.x1, 1]]) {
      const e = []
      for (let k = 1; k < sec.length - 1; k++) {
        const a = sec[0], b = sec[k], c = sec[k + 1]
        if (s > 0) e.push(x, Y + a[1], M.z + a[0], x, Y + c[1], M.z + c[0], x, Y + b[1], M.z + b[0])
        else e.push(x, Y + a[1], M.z + a[0], x, Y + b[1], M.z + b[0], x, Y + c[1], M.z + c[0])
      }
      glass.tris(e, GLASS, WARM)
    }
    for (let x = M.x0 + 1.5; x < M.x1; x += 3) for (const s of [-1, 1]) matte.box(x, M.z + s * (M.half + 0.5), 0.35, 1.4, Y, Y + M.H, 0, WHITE)
    // a white ridge over the body up into the roof
    matte.box((M.x0 + M.x1) / 2, M.z, M.x1 - M.x0, M.half * 2 - 4, Y + M.H, Y + R.ridge - 1.2, 0, OFFWHITE)
  }
  // the roof: lofted along the pier, its ends reaching out to points, white over and under
  {
    const N = 48, A = 8, topT = [], under = [], rows = []
    for (let i = 0; i <= N; i++) {
      const u = i / N, x = R.x0 + (R.x1 - R.x0) * u, r = roofAt(u)
      const row = []
      for (let j = 0; j <= A; j++) {
        const v = (j / A) * 2 - 1
        row.push([x, Y + r.edge + (r.ridge - r.edge) * (1 - v * v), M.z + v * r.half, Y + r.edge - 0.25 + (r.ridge - r.edge - 1.4) * (1 - v * v) * 0.9])
      }
      rows.push(row)
    }
    for (let i = 0; i < N; i++) {
      for (let j = 0; j < A; j++) {
        const a = rows[i][j], b = rows[i + 1][j], c = rows[i + 1][j + 1], d = rows[i][j + 1]
        topT.push(a[0], a[1], a[2], d[0], d[1], d[2], c[0], c[1], c[2], a[0], a[1], a[2], c[0], c[1], c[2], b[0], b[1], b[2])
        under.push(a[0], a[3], a[2], b[0], b[3], b[2], c[0], c[3], c[2], a[0], a[3], a[2], c[0], c[3], c[2], d[0], d[3], d[2])
      }
      // the rims along both edges
      for (const j of [0, A]) {
        const a = rows[i][j], b = rows[i + 1][j]
        const f = j === 0 ? [a[0], a[1], a[2], b[0], b[3], b[2], b[0], b[1], b[2], a[0], a[1], a[2], a[0], a[3], a[2], b[0], b[3], b[2]]
          : [a[0], a[1], a[2], b[0], b[1], b[2], b[0], b[3], b[2], a[0], a[1], a[2], b[0], b[3], b[2], a[0], a[3], a[2]]
        topT.push(...f)
      }
    }
    matte.tris(topT, WHITE, '#3a3a40')
    matte.tris(under, '#dcd9d0', '#6a6458')
    // the spines: two rows of long fins down its back, tilted up like wings
    for (let u = 0.14; u <= 0.86; u += 0.032) {
      const x = R.x0 + (R.x1 - R.x0) * u, r = roofAt(u)
      for (const s of [-1, 1]) {
        const v = 0.5 * s, len = r.half * 0.62
        const y = Y + r.edge + (r.ridge - r.edge) * (1 - v * v) + 0.9
        matte.add(new THREE.BoxGeometry(1.1, 0.16, len).rotateX(s * 0.55).translate(x, y, M.z + v * r.half), '#566270')
      }
    }
  }
  // the pools round it: a pale granite coping, the inner walls wet and dark at the waterline, the water just under it
  for (const p of P.pools) {
    const L = POOL.lip
    for (const [x, z, sx, sz] of [[(p.x0 + p.x1) / 2, p.z0 + L / 2, p.x1 - p.x0, L], [(p.x0 + p.x1) / 2, p.z1 - L / 2, p.x1 - p.x0, L], [p.x0 + L / 2, (p.z0 + p.z1) / 2, L, p.z1 - p.z0 - 2 * L], [p.x1 - L / 2, (p.z0 + p.z1) / 2, L, p.z1 - p.z0 - 2 * L]]) {
      matte.box(x, z, sx, sz, Y, Y + POOL.coping - 0.08, 0, '#a9a397')
      matte.box(x, z, sx + 0.06, sz + 0.06, Y + POOL.coping - 0.08, Y + POOL.coping, 0, '#ddd8cc')
    }
    for (const [x, z, sx, sz] of [[(p.x0 + p.x1) / 2, p.z0 + L + 0.01, p.x1 - p.x0 - 2 * L, 0.02], [(p.x0 + p.x1) / 2, p.z1 - L - 0.01, p.x1 - p.x0 - 2 * L, 0.02], [p.x0 + L + 0.01, (p.z0 + p.z1) / 2, 0.02, p.z1 - p.z0 - 2 * L], [p.x1 - L - 0.01, (p.z0 + p.z1) / 2, 0.02, p.z1 - p.z0 - 2 * L]]) {
      matte.box(x, z, sx, sz, Y + POOL.water - 0.06, Y + POOL.water + 0.05, 0, '#3d4a48')
    }
  }
  // the garden between the square and the museum
  matte.add(new THREE.PlaneGeometry(34, 26).rotateX(-Math.PI / 2).translate(3029, Y + 0.03, M.z), '#5f8a45')

  // ---- the MAR ----
  {
    const { palacete: pa, modern: mo, canopy: ca } = MAR, y0 = P.marY
    // the palacete: cream, three storeys of arched windows between pilasters, cornices, a balustrade
    matte.box((pa.x0 + pa.x1) / 2, (pa.z0 + pa.z1) / 2, pa.x1 - pa.x0, pa.z1 - pa.z0, y0 - 2, y0 + pa.H, 0, '#efe0bd')
    matte.box((pa.x0 + pa.x1) / 2, (pa.z0 + pa.z1) / 2, pa.x1 - pa.x0 + 0.3, pa.z1 - pa.z0 + 0.3, y0 - 2, y0 + 4.6, 0, '#e2cfa6')
    for (const h of [4.6, 9.8, pa.H]) matte.box((pa.x0 + pa.x1) / 2, (pa.z0 + pa.z1) / 2, pa.x1 - pa.x0 + 0.9, pa.z1 - pa.z0 + 0.9, y0 + h - 0.35, y0 + h + 0.25, 0, WHITE)
    for (let z = pa.z0 + 2; z <= pa.z1 - 2; z += 4.4) {
      matte.box(pa.x1 + 0.2, z, 0.5, 0.8, y0, y0 + pa.H, 0, '#f6ead0')
      for (const [f, h] of [[0, 1.2], [1, 6.0], [2, 11.0]]) glass.box(pa.x1 + 0.08, z + 2.2, 0.2, 1.5, y0 + h, y0 + h + 2.7 - (f === 0 ? 0.3 : 0), 0, GLASS, (z * 7 + f) % 3 ? WARM : null)
    }
    for (let x = pa.x0 + 2.5; x <= pa.x1 - 2; x += 4.2) for (const z of [pa.z0 - 0.08, pa.z1 + 0.08]) for (const h of [1.2, 6.0, 11.0]) glass.box(x, z, 1.5, 0.2, y0 + h, y0 + h + 2.6, 0, GLASS, (x + h) % 2 > 1 ? WARM : null)
    for (let z = pa.z0 + 1; z <= pa.z1 - 1; z += 1.2) matte.box(pa.x1 - 0.2, z, 0.25, 0.25, y0 + pa.H + 0.25, y0 + pa.H + 1.2, 0, WHITE)
    // the modernist block on pilotis, its windows in bands
    for (let x = mo.x0 + 3; x <= mo.x1 - 2; x += 6) for (let z = mo.z0 + 3; z <= mo.z1 - 2; z += 6) matte.add(new THREE.CylinderGeometry(0.4, 0.4, mo.pilotis, 8).translate(x, y0 + mo.pilotis / 2, z), WHITE)
    matte.box((mo.x0 + mo.x1) / 2, (mo.z0 + mo.z1) / 2, mo.x1 - mo.x0 - 8, mo.z1 - mo.z0 - 8, y0 - 1, y0 + mo.pilotis, 0, '#3c4650')
    matte.box((mo.x0 + mo.x1) / 2, (mo.z0 + mo.z1) / 2, mo.x1 - mo.x0, mo.z1 - mo.z0, y0 + mo.pilotis, y0 + mo.H, 0, '#efeeea')
    for (let h = mo.pilotis + 1; h < mo.H - 1.5; h += 3.1) {
      glass.box((mo.x0 + mo.x1) / 2, (mo.z0 + mo.z1) / 2, mo.x1 - mo.x0 + 0.16, mo.z1 - mo.z0 + 0.16, y0 + h, y0 + h + 1.7, 0, '#33414c', h % 2 > 1 ? COOL : WARM)
    }
    // the wave: a white canopy over both, rippling along the square
    const NX = 22, NZ = 26, wave = (x, z) => y0 + ca.y - 2.4 + ca.wave * Math.sin((z - ca.z0) * 0.19) * (0.6 + 0.4 * Math.cos((x - ca.x0) * 0.08))
    const tt = []
    for (let i = 0; i < NX; i++) {
      for (let j = 0; j < NZ; j++) {
        const x0 = ca.x0 + ((ca.x1 - ca.x0) * i) / NX, x1 = ca.x0 + ((ca.x1 - ca.x0) * (i + 1)) / NX
        const z0 = ca.z0 + ((ca.z1 - ca.z0) * j) / NZ, z1 = ca.z0 + ((ca.z1 - ca.z0) * (j + 1)) / NZ
        const a = [x0, wave(x0, z0), z0], b = [x1, wave(x1, z0), z0], c = [x1, wave(x1, z1), z1], d = [x0, wave(x0, z1), z1]
        tt.push(...a, ...d, ...c, ...a, ...c, ...b) // up
        tt.push(a[0], a[1] - 0.45, a[2], c[0], c[1] - 0.45, c[2], d[0], d[1] - 0.45, d[2], a[0], a[1] - 0.45, a[2], b[0], b[1] - 0.45, b[2], c[0], c[1] - 0.45, c[2]) // under
      }
    }
    matte.tris(tt, WHITE, '#4a4a50')
    for (const [x, z] of [[pa.x0 + 3, pa.z0 + 3], [pa.x0 + 3, pa.z1 - 3], [pa.x1 - 3, pa.z0 + 3], [pa.x1 - 3, pa.z1 - 3]]) matte.box(x, z, 0.35, 0.35, y0 + pa.H, wave(x, z), 0, '#d8d6cf')
  }

  // ---- A Noite: stepping back to its crown, piers of pale stone, windows between ----
  {
    const N = A_NOITE, y0 = P.nY, cx = (N.x0 + N.x1) / 2, cz = (N.z0 + N.z1) / 2
    const tiers = [...N.tiers.map(([h, inset]) => ({ h, inset })), { h: N.top - 4 }]
    for (let t = 0; t < tiers.length - 1; t++) {
      const { h, inset } = tiers[t], h1 = tiers[t + 1].h
      const sx = N.x1 - N.x0 - inset * 2, sz = N.z1 - N.z0 - inset * 2
      matte.box(cx, cz, sx, sz, y0 + h - (t === 0 ? 2 : 0), y0 + h1, 0, '#e3d8c3')
      matte.box(cx, cz, sx + 0.6, sz + 0.6, y0 + h1 - 0.6, y0 + h1, 0, '#d2c6ae')
      // windows: storeys of 3.6 m, between piers every 2.4 m
      for (let y = h + (t === 0 ? 4.5 : 0.8); y + 2 < h1 - 0.6; y += 3.6) {
        for (const [ax, along, fx, fz] of [[sx, 'x', 0, sz / 2 + 0.05], [sx, 'x', 0, -sz / 2 - 0.05], [sz, 'z', sx / 2 + 0.05, 0], [sz, 'z', -sx / 2 - 0.05, 0]]) {
          for (let a = -ax / 2 + 1.6; a <= ax / 2 - 1.2; a += 2.4) {
            const x = along === 'x' ? cx + a : cx + fx, z = along === 'x' ? cz + fz : cz + a
            const on = (Math.floor(y) * 13 + Math.floor(a * 3) * 7 + t) % 5 < 2
            glass.box(x, z, along === 'x' ? 1.3 : 0.12, along === 'x' ? 0.12 : 1.3, y0 + y, y0 + y + 2.1, 0, '#3a4652', on ? WARM : null)
          }
        }
      }
      for (const [ax, along, fx, fz] of [[sx, 'x', 0, sz / 2 + 0.15], [sx, 'x', 0, -sz / 2 - 0.15], [sz, 'z', sx / 2 + 0.15, 0], [sz, 'z', -sx / 2 - 0.15, 0]]) {
        for (let a = -ax / 2 + 0.4; a <= ax / 2 - 0.3; a += 2.4) {
          const x = along === 'x' ? cx + a : cx + fx, z = along === 'x' ? cz + fz : cz + a
          matte.box(x, z, along === 'x' ? 0.5 : 0.3, along === 'x' ? 0.3 : 0.5, y0 + h, y0 + h1 - 0.6, 0, '#efe6d4')
        }
      }
    }
    matte.add(new THREE.CylinderGeometry(1.4, 2.4, 4, 4, 1).rotateY(Math.PI / 4).translate(cx, y0 + N.top - 2, cz), '#d2c6ae')
    matte.add(new THREE.CylinderGeometry(0.12, 0.2, 9, 6).translate(cx, y0 + N.top + 4.5, cz), '#6a6a6a', '#ff3b30')
  }

  // ---- the warehouses along the boulevard, the mural on the first two ----
  const mural = muralTexture()
  const muralQuads = []
  for (const w of P.warehouses) {
    const ex = (dx, dz) => [w.x + Math.cos(w.ry) * dx + Math.sin(w.ry) * dz, w.z - Math.sin(w.ry) * dx + Math.cos(w.ry) * dz]
    matte.box(w.x, w.z, w.L, w.D, w.y - 2, w.y + w.H, w.ry, w.mural ? '#cfc8ba' : '#b9674a')
    // a gabled roof of grey sheet along its length
    const r = []
    const [a1, a2] = [ex(-w.L / 2 - 0.4, -w.D / 2 - 0.4), ex(w.L / 2 + 0.4, -w.D / 2 - 0.4)], [b1, b2] = [ex(-w.L / 2 - 0.4, 0), ex(w.L / 2 + 0.4, 0)], [c1, c2] = [ex(-w.L / 2 - 0.4, w.D / 2 + 0.4), ex(w.L / 2 + 0.4, w.D / 2 + 0.4)]
    const yE = w.y + w.H, yR = w.y + w.H + 3.2
    r.push(a1[0], yE, a1[1], b2[0], yR, b2[1], a2[0], yE, a2[1], a1[0], yE, a1[1], b1[0], yR, b1[1], b2[0], yR, b2[1])
    r.push(c1[0], yE, c1[1], c2[0], yE, c2[1], b2[0], yR, b2[1], c1[0], yE, c1[1], b2[0], yR, b2[1], b1[0], yR, b1[1])
    // its gable ends
    const [g1, g2] = [ex(-w.L / 2, -w.D / 2), ex(-w.L / 2, w.D / 2)], [g3, g4] = [ex(w.L / 2, -w.D / 2), ex(w.L / 2, w.D / 2)], m1 = ex(-w.L / 2, 0), m2 = ex(w.L / 2, 0)
    r.push(g1[0], yE, g1[1], g2[0], yE, g2[1], m1[0], yR - 0.3, m1[1], g4[0], yE, g4[1], g3[0], yE, g3[1], m2[0], yR - 0.3, m2[1])
    matte.tris(r.slice(0, 36), '#8b8f93')
    matte.tris(r.slice(36), w.mural ? '#cfc8ba' : '#b9674a')
    if (w.mural) muralQuads.push(w)
    else for (let k = -2; k <= 2; k++) { const [x, z] = ex(k * 8, w.D / 2 + 0.06); matte.box(x, z, 4.2, 0.12, w.y, w.y + 5.2, w.ry, '#4a4d50') }
  }
  // the mural across the two warehouses' fronts to the water
  const mg = new THREE.BufferGeometry(), mp = [], mu = []
  muralQuads.forEach((w, k) => {
    const ex = (dx, dz) => [w.x + Math.cos(w.ry) * dx + Math.sin(w.ry) * dz, w.z - Math.sin(w.ry) * dx + Math.cos(w.ry) * dz]
    const a = ex(-w.L / 2, w.D / 2 + 0.08), b = ex(w.L / 2, w.D / 2 + 0.08)
    const u0 = k / muralQuads.length, u1 = (k + 1) / muralQuads.length, y0 = w.y + 0.4, y1 = w.y + w.H - 0.3
    mp.push(a[0], y0, a[1], b[0], y0, b[1], b[0], y1, b[1], a[0], y0, a[1], b[0], y1, b[1], a[0], y1, a[1])
    mu.push(u0, 0, u1, 0, u1, 1, u0, 0, u1, 1, u0, 1)
  })
  mg.setAttribute('position', new THREE.Float32BufferAttribute(mp, 3))
  mg.setAttribute('uv', new THREE.Float32BufferAttribute(mu, 2))
  mg.computeVertexNormals()
  const muralMesh = new THREE.Mesh(mg, new THREE.MeshStandardMaterial({ map: mural, roughness: 0.9, side: THREE.DoubleSide }))
  muralMesh.receiveShadow = true

  // ---- Pedra do Sal: the granite, its steps, the largo's cobbles ----
  {
    const S = PEDRA_DO_SAL, k = S.rock, step = 2.2, rows = []
    for (let z = k.z0; z <= k.z1 + 1e-6; z += step) {
      const row = []
      for (let x = k.x0; x <= k.x1 + 1e-6; x += step) {
        const e = Math.min(x - k.x0, k.x1 - x, z - k.z0, k.z1 - z)
        row.push([x, terrainAt(x, z) + Math.min(0.5, e * 0.25) - 0.15, z])
      }
      rows.push(row)
    }
    const rt = []
    for (let j = 0; j < rows.length - 1; j++) for (let i = 0; i < rows[j].length - 1; i++) {
      const a = rows[j][i], b = rows[j][i + 1], c = rows[j + 1][i + 1], d = rows[j + 1][i]
      rt.push(...a, ...d, ...c, ...a, ...c, ...b)
    }
    matte.tris(rt, '#8d877e')
    for (const s of P.steps) matte.box(s.x, s.z, s.run + 0.02, s.w, s.y - 0.8, s.y, 0, '#a8a196')
    for (const s of [-1, 1]) for (const st of P.steps) if (Math.round(st.x * 10) % 6 === 0) matte.box(st.x, S.steps.z + s * (S.steps.w / 2 + 0.25), st.run * 3, 0.3, st.y - 0.6, st.y + 0.35, 0, '#7f7a72')
    const L = S.largo, lt = [], N = 24
    for (let i = 0; i < N; i++) {
      const t0 = (i / N) * Math.PI * 2, t1 = ((i + 1) / N) * Math.PI * 2
      for (let r = 0; r < L.r; r += 3) {
        const r1 = Math.min(L.r, r + 3)
        const p = (rr, t) => { const x = L.x + Math.cos(t) * rr, z = L.z + Math.sin(t) * rr; return [x, terrainAt(x, z) + 0.05, z] }
        const a = p(r, t0), b = p(r1, t0), c = p(r1, t1), d = p(r, t1)
        lt.push(...a, ...d, ...c, ...a, ...c, ...b)
      }
    }
    matte.tris(lt, '#9e968a')
  }

  // ---- the old houses round the largo and up the hill ----
  for (const h of P.houses) sobrado(matte, glass, h)

  const env = skyEnvironment()
  const objects = [
    plaza.mesh(deckMaterial(), { cast: false }),
    matte.mesh(nightMaterial()),
    glass.mesh(nightMaterial({ roughness: 0.18, metalness: 0.45, envMap: env, envMapIntensity: 0.9 }), { cast: false }),
    poolMesh(P.pools, Y),
    muralMesh,
  ]
  const props = propMaterial()
  const one = (list, c) => list.map((it) => ({ ...it, sx: 1, sy: 1, sz: 1, c }))
  objects.push(
    makeInstanced(benchGeo(), props, one(P.benches, 0x6e5034), { cast: false }),
    makeInstanced(parkLampGeo(), props, one(P.lamps, 0x23352a), { cast: false }),
    makeInstanced(tableGeo(), props, one(P.tables, 0xc8261f), { cast: false }),
    makeInstanced(chairGeo(), props, one(P.chairs, 0xc8261f), { cast: false }),
  )
  return objects
}
