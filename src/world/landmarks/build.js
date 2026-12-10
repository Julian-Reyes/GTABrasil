// Shared pieces for drawing the downtown landmarks (portMeshes.js, historicMeshes.js, colomboMeshes.js,
// gabineteMeshes.js): a builder that collects triangles by material with vertex colours and a night glow, the
// material that lights that glow at night, and the old houses (sobrados) that fill their blocks.
import * as THREE from 'three'
import { NIGHT } from '../env.js'

const col = new THREE.Color(), lit = new THREE.Color()

/** Collects geometry for one material: each piece's triangles, its colour, and its colour when lit at night. */
export function builder() {
  const pos = [], cols = [], lits = []
  const self = {
    add(geom, color, light = null) {
      const g = geom.index ? geom.toNonIndexed() : geom
      const p = g.attributes.position
      col.set(color)
      if (light) lit.set(light)
      for (let i = 0; i < p.count; i++) {
        pos.push(p.getX(i), p.getY(i), p.getZ(i))
        cols.push(col.r, col.g, col.b)
        if (light) lits.push(lit.r, lit.g, lit.b)
        else lits.push(0, 0, 0)
      }
      return self
    },
    /** A box from y0 to y1, centred on (x, z), turned ry. */
    box(x, z, sx, sz, y0, y1, ry, color, light) {
      return self.add(new THREE.BoxGeometry(sx, y1 - y0, sz).translate(0, (y1 - y0) / 2, 0).rotateY(ry).translate(x, y0, z), color, light)
    },
    /** Triangles from flat [x, y, z, ...] (front faces counter-clockwise). */
    tris(flat, color, light) {
      const g = new THREE.BufferGeometry()
      g.setAttribute('position', new THREE.Float32BufferAttribute(flat, 3))
      return self.add(g, color, light)
    },
    get count() {
      return pos.length / 3
    },
    mesh(material, { cast = true } = {}) {
      const g = new THREE.BufferGeometry()
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
      g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3))
      g.setAttribute('aLit', new THREE.Float32BufferAttribute(lits, 3))
      g.computeVertexNormals()
      const m = new THREE.Mesh(g, material)
      m.castShadow = cast
      m.receiveShadow = true
      return m
    },
  }
  return self
}

/**
 * Weathers a flat-coloured material in place (call from onBeforeCompile): render and stone in world metres, a
 * broad blotchy tone and a fine grain (fading out once a pixel spans more than a few centimetres), and dirt streaking
 * down the walls. `lit`: the material has the `vLit` varying, whose glowing parts (windows) are left alone.
 */
export function weatherShader(shader, lit = false) {
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nvarying vec3 vLmW;\nvarying vec3 vLmN;')
    .replace('#include <begin_vertex>', /* glsl */ `#include <begin_vertex>
      vec4 lmW = vec4(transformed, 1.0);
      vec3 lmN = objectNormal;
      #ifdef USE_INSTANCING
        lmW = instanceMatrix * lmW;
        lmN = mat3(instanceMatrix) * lmN;
      #endif
      vLmW = (modelMatrix * lmW).xyz;
      vLmN = mat3(modelMatrix) * lmN;`)
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', /* glsl */ `#include <common>
      varying vec3 vLmW;
      varying vec3 vLmN;
      float lmHash(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
      // value noise, its cells wrapped every 1024 so the hash keeps its precision far from the origin
      float lmNoise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        vec2 a = mod(i, 1024.0), b = mod(i + 1.0, 1024.0);
        return mix(mix(lmHash(a), lmHash(vec2(b.x, a.y)), f.x), mix(lmHash(vec2(a.x, b.y)), lmHash(b), f.x), f.y);
      }`)
    .replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
      {
        vec3 N = normalize(vLmN);
        float wall = 1.0 - smoothstep(0.35, 0.6, abs(N.y));
        vec2 side = normalize(vec2(-N.z, N.x) + 1e-5);
        float u = dot(vLmW.xz, side);
        vec2 q = mix(vLmW.xz, vec2(u, vLmW.y), wall); // on a wall: along it and up; on the flat: the ground plan
        float px = length(fwidth(vLmW));
        float near = 1.0 - smoothstep(0.03, 0.25, px);
        float big = lmNoise(q * 0.3) * 0.6 + lmNoise(q * 1.2 + 17.0) * 0.4;
        float fine = lmNoise(q * 9.0) * 0.55 + lmNoise(q * 31.0 + 5.0) * 0.45;
        float tone = 1.0 + (big - 0.5) * 0.16 + (fine - 0.5) * 0.12 * near;
        // dirt run down from the tops of walls and sills: narrow along the wall, long down it
        float streak = lmNoise(vec2(u * 2.6, vLmW.y * 0.1)) * lmNoise(vec2(u * 0.37 + 3.0, vLmW.y * 0.045));
        tone -= wall * smoothstep(0.22, 0.55, streak) * 0.18;
        ${lit ? 'tone = mix(tone, 1.0, clamp(vLit.r + vLit.g + vLit.b, 0.0, 1.0));' : ''}
        diffuseColor.rgb *= tone;
      }`)
}

/** Flat-shaded, vertex-coloured; `aLit` glows at night (windows, floodlit stone), `always` by day too. */
export function nightMaterial(extra = {}, always = 0) {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.85, ...extra })
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uNight = NIGHT
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 aLit;\nvarying vec3 vLit;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLit = aLit;')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uNight;\nvarying vec3 vLit;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\ntotalEmissiveRadiance += vLit * max(uNight, ${always.toFixed(2)}) * 1.6;`)
    weatherShader(shader, true)
  }
  return mat
}

export const WHITE = '#f4f2ec', GLASS = '#2c3f4f', WARM = '#ffd9a0', COOL = '#cfe4ff', STONE = '#c9c1b2', TILE = '#b4532a', IRON = '#26292b'
export const HOUSE_PAINT = ['#e9c46a', '#f4a6a0', '#8ecae6', '#b7d9a8', '#f1ece0', '#e78f5c', '#c9b3e6', '#f6dd8a', '#a8d5d1', '#efb7c8']
export const SHUTTERS = ['#2f6b4f', '#24507a', '#6b4a2f', '#8a3b2c', '#2b5d7a']

/**
 * An old house: `{ x, z, y, w, d, ry, h, floors, paint, shutter, roof, faces, shop, balcony, seed }`. Local +z is its
 * front; `faces` lists the sides with windows (0 front, 1 right +x, 2 back, 3 left -x); `shop` opens its ground floor
 * front in arched doors (a bar or shop, lit inside at night), `balcony` gives the first floor's windows iron sacadas;
 * `simple` leaves out the windows' frames, shutters and balconies (a house seen from afar).
 */
export function sobrado(matte, glass, h) {
  const c = Math.cos(h.ry), s = Math.sin(h.ry)
  const at = (dx, dz) => [h.x + c * dx + s * dz, h.z - s * dx + c * dz]
  const seed = h.seed ?? Math.abs(Math.floor(h.x * 7 + h.z * 13))
  if (h.passage) {
    // an arched passage through the ground floor from front to back (local x a0..a1, up to `top`)
    const { a0, a1, top } = h.passage
    const L = a0 + h.w / 2, R = h.w / 2 - a1
    let [x, z] = at(-h.w / 2 + L / 2, 0)
    matte.box(x, z, L, h.d, h.y - 3, h.y + h.h, h.ry, h.paint)
    ;[x, z] = at(a1 + R / 2, 0)
    matte.box(x, z, R, h.d, h.y - 3, h.y + h.h, h.ry, h.paint)
    ;[x, z] = at((a0 + a1) / 2, 0)
    matte.box(x, z, a1 - a0, h.d, h.y + top, h.y + h.h, h.ry, h.paint)
    matte.box(x, z, a1 - a0, h.d - 0.2, h.y + top - 0.25, h.y + top, h.ry, '#7d7468') // the passage's ceiling
    // the arch: a semicircle of stone voussoirs on both faces, the spandrels filled
    const r = (a1 - a0) / 2, spring = top - r
    for (const side of [1, -1]) {
      for (let k = 0; k < 9; k++) {
        const tm = ((k + 0.5) / 9) * Math.PI
        const [vx, vz] = at((a0 + a1) / 2 + Math.cos(tm) * (r + 0.25), side * (h.d / 2 + 0.07))
        matte.add(new THREE.BoxGeometry(0.62, 0.5, 0.16).rotateZ(tm - Math.PI / 2).rotateY(h.ry).translate(vx, h.y + spring + Math.sin(tm) * (r + 0.25), vz), STONE)
      }
      for (const sx of [-1, 1]) {
        // the spandrel between the arch and the passage's square top
        const tri = []
        const p = (lx, ly) => { const [wx, wz] = at(lx, side * (h.d / 2 + 0.02)); return [wx, h.y + ly, wz] }
        const cx = (a0 + a1) / 2
        for (let k = 0; k < 6; k++) {
          const t0 = (sx > 0 ? 0 : Math.PI / 2) + (k / 6) * (Math.PI / 2), t1 = t0 + Math.PI / 12
          const q0 = p(cx + Math.cos(t0) * r, spring + Math.sin(t0) * r), q1 = p(cx + Math.cos(t1) * r, spring + Math.sin(t1) * r), corner = p(cx + sx * r, top)
          if (side > 0) tri.push(...q0, ...corner, ...q1)
          else tri.push(...q0, ...q1, ...corner)
        }
        matte.tris(tri, h.paint)
      }
      for (const sx of [-1, 1]) { const [jx, jz] = at((a0 + a1) / 2 + sx * (r + 0.25), side * (h.d / 2 + 0.06)); matte.box(jx, jz, 0.5, 0.16, h.y, h.y + spring, h.ry, STONE) }
    }
  } else matte.box(h.x, h.z, h.w, h.d, h.y - 3, h.y + h.h, h.ry, h.paint)
  matte.box(h.x, h.z, h.w + 0.36, h.d + 0.36, h.y + h.h - 0.55, h.y + h.h, h.ry, WHITE) // cornice
  matte.box(h.x, h.z, h.w + 0.12, h.d + 0.12, h.y - 3, h.y + 0.5, h.ry, '#9a9186') // stone plinth
  for (const k of [-1, 1]) { const [x, z] = at(k * (h.w / 2 - 0.15), h.d / 2 + 0.06); matte.box(x, z, 0.42, 0.14, h.y, h.y + h.h - 0.5, h.ry, STONE) } // corner quoins
  if (h.roof) matte.add(new THREE.ConeGeometry(Math.hypot(h.w, h.d) / 2 + 0.4, 2.4, 4, 1).rotateY(Math.PI / 4).scale(1, 1, h.d / h.w).rotateY(h.ry).translate(h.x, h.y + h.h + 1.2, h.z), TILE)
  else matte.box(h.x, h.z, h.w, h.d, h.y + h.h, h.y + h.h + 0.9, h.ry, h.paint) // a parapet hiding a flat roof
  const sides = h.faces || [0]
  for (const f of sides) {
    // the face's own frame: along it (ax, az), out of it (ox, oz), its width and the distance from the middle
    const len = f % 2 === 0 ? h.w : h.d, off = f % 2 === 0 ? h.d / 2 : h.w / 2
    const n = Math.max(1, Math.floor(len / 3.1)), step = len / n
    const place = (a, out) => (f === 0 ? at(a, out) : f === 2 ? at(-a, -out) : f === 1 ? at(out, -a) : at(-out, a))
    const ry = h.ry + [0, Math.PI / 2, Math.PI, -Math.PI / 2][f]
    for (let fl = 0; fl < h.floors; fl++) {
      for (let k = 0; k < n; k++) {
        const a = -len / 2 + (k + 0.5) * step
        const [x, z] = place(a, off + 0.06)
        const ground = fl === 0
        const y = h.y + fl * 3.6 + (ground ? 0 : 0.8)
        if (ground && f === 0 && h.shop) {
          // arched shop doors, lit within
          glass.box(x, z, Math.min(2.2, step - 0.6), 0.12, y + 0.05, y + 3.0, ry, '#3a2a1e', (seed + k) % 3 ? WARM : null)
          const [ax2, az2] = place(a, off + 0.1)
          matte.box(ax2, az2, Math.min(2.6, step - 0.3), 0.14, y + 3.0, y + 3.35, ry, STONE)
          continue
        }
        if (fl < 2 && h.passage && f % 2 === 0 && Math.abs((f === 0 ? a : -a) - (h.passage.a0 + h.passage.a1) / 2) < (h.passage.a1 - h.passage.a0) / 2 + 0.9) continue // nothing in the passage or the arch over it
        const door = ground && f === 0 && k === Math.floor(n / 2) && !h.passage
        const on = !door && (seed * 3 + fl * 7 + k * 5 + f) % 5 < 2
        glass.box(x, z, door ? 1.4 : 1.05, 0.12, y, y + (door ? 2.7 : 2.0), ry, door ? '#4a3527' : GLASS, on ? WARM : null)
        if (h.simple) continue // seen from afar: the glazing only, none of the frames, shutters or balconies
        matte.box(x, z, door ? 1.8 : 1.4, 0.16, y - 0.15, y, ry, STONE) // sill
        matte.box(x, z, door ? 1.8 : 1.4, 0.16, y + (door ? 2.7 : 2.0), y + (door ? 2.95 : 2.25), ry, STONE) // lintel
        if (!door && !(ground && h.shop)) for (const sd of [-1, 1]) { const [sx, sz] = place(a + sd * 0.82, off + 0.1); matte.box(sx, sz, 0.5, 0.08, y, y + 2.0, ry, h.shutter) }
        if (fl === 1 && h.balcony && f === 0) {
          const [bx, bz] = place(a, off + 0.45)
          matte.box(bx, bz, 1.6, 0.8, y - 0.2, y - 0.08, ry, STONE)
          const [rx, rz] = place(a, off + 0.82)
          matte.box(rx, rz, 1.6, 0.05, y - 0.08, y + 1.0, ry, IRON)
        }
      }
    }
  }
}

/** A plane of paving at height y, x0..x1 by z0..z1. */
export function paving(b, x0, x1, z0, z1, y, color) {
  b.add(new THREE.PlaneGeometry(x1 - x0, z1 - z0).rotateX(-Math.PI / 2).translate((x0 + x1) / 2, y, (z0 + z1) / 2), color)
}

/** A hip roof over x0..x1 by z0..z1 from eave height y, rising h to a ridge along the longer side (eaves out by `over`). */
export function hipRoof(b, x0, x1, z0, z1, y, h, color, over = 0.5, light = null) {
  x0 -= over; x1 += over; z0 -= over; z1 += over
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, alongX = x1 - x0 >= z1 - z0
  const r = alongX ? (z1 - z0) / 2 : (x1 - x0) / 2
  const [ra, rb] = alongX ? [[x0 + r, cz], [x1 - r, cz]] : [[cx, z0 + r], [cx, z1 - r]]
  const Y = y + h, t = []
  const tri = (a, b2, c) => t.push(...a, ...b2, ...c)
  const A = [x0, y, z0], B = [x1, y, z0], C = [x1, y, z1], D = [x0, y, z1]
  const R1 = [ra[0], Y, ra[1]], R2 = [rb[0], Y, rb[1]]
  if (alongX) {
    tri(A, R1, R2); tri(A, R2, B) // north (-z) slope
    tri(C, R2, R1); tri(C, R1, D) // south
    tri(D, R1, A) // west hip
    tri(B, R2, C) // east hip
  } else {
    tri(D, R2, R1); tri(D, R1, A) // west (-x)
    tri(B, R1, R2); tri(B, R2, C) // east
    tri(A, R1, B) // north hip
    tri(C, R2, D) // south hip
  }
  b.tris(t, color, light)
}

/**
 * Self-lit, for the halls' interiors (the Colombo, the Real Gabinete): lit the same by day and night by their own
 * lamps, a little brighter on faces looking up, never in the sun's shadow (the roof is over them). `map` optional,
 * multiplied with the vertex colours; `aLit` glows on top (lamp glass, the skylight). `gain` dims a mirrored copy.
 */
export function interiorMaterial({ map = null, gain = 1, side = THREE.DoubleSide, transparent = false } = {}) {
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, map, side, transparent, forceSinglePass: true })
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 aLit;\nvarying vec3 vLit;\nvarying float vHallY;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLit = aLit;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvHallY = (modelMatrix * vec4(transformed, 1.0)).y;')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vLit;\nvarying float vHallY;')
      .replace('#include <opaque_fragment>', `outgoingLight = diffuseColor.rgb * vec3(1.0, 0.95, 0.86) * (0.6 + 0.26 * normal.y + 0.07 * normal.x + 0.05 * normal.z) * ${gain.toFixed(3)} + vLit * 1.5;
        #include <opaque_fragment>`)
  }
  return mat
}

/** A canvas texture, `draw(ctx, w, h)` painting it, repeating. */
export function canvasTexture(w, h, draw, { repeat = true } = {}) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  draw(c.getContext('2d'), w, h)
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 8
  if (repeat) tex.wrapS = tex.wrapT = THREE.RepeatWrapping
  return tex
}

/** A quad with uvs (corners a, b, c, d counter-clockwise from the front; u along a→b repeating `ru` times, v along b→c `rv`). */
export function quad(a, b, c, d, ru = 1, rv = 1, u0 = 0, v0 = 0) {
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute([...a, ...b, ...c, ...a, ...c, ...d], 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute([u0, v0, u0 + ru, v0, u0 + ru, v0 + rv, u0, v0, u0 + ru, v0 + rv, u0, v0 + rv], 2))
  return g
}

/** Collects uv-mapped geometry for a textured material (with vertex colours and aLit like builder()). */
export function texBuilder() {
  const parts = []
  return {
    add(g, color = '#ffffff', light = null) {
      const n = g.attributes.position.count, c = new THREE.Color(color), l = new THREE.Color(light || '#000000')
      g.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: n }, () => [c.r, c.g, c.b]).flat(), 3))
      g.setAttribute('aLit', new THREE.Float32BufferAttribute(Array.from({ length: n }, () => (light ? [l.r, l.g, l.b] : [0, 0, 0])).flat(), 3))
      if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(n * 2), 2))
      parts.push(g.index ? g.toNonIndexed() : g)
    },
    get count() { return parts.length },
    geometry() {
      const pos = [], uv = [], col = [], lit = []
      for (const g of parts) {
        pos.push(...g.attributes.position.array); uv.push(...g.attributes.uv.array); col.push(...g.attributes.color.array); lit.push(...g.attributes.aLit.array)
      }
      const g = new THREE.BufferGeometry()
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
      g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
      g.setAttribute('aLit', new THREE.Float32BufferAttribute(lit, 3))
      g.computeVertexNormals()
      return g
    },
  }
}

/** A robed figure about `s` × 2 m tall (gilt or bronze). */
export function figure(b, x, y, z, s, color, light = null) {
  b.add(new THREE.LatheGeometry([[0, 0], [0.42, 0], [0.34, 0.6], [0.26, 1.3], [0.3, 1.5], [0.1, 1.62], [0, 1.64]].map(([r, h]) => new THREE.Vector2(r * s, h * s)), 7).translate(x, y, z), color, light)
  b.add(new THREE.SphereGeometry(0.16 * s, 6, 5).translate(x, y + 1.82 * s, z), color, light)
  b.add(new THREE.BoxGeometry(0.1 * s, 0.7 * s, 0.1 * s).rotateZ(0.9).translate(x + 0.32 * s, y + 1.65 * s, z), color, light)
}
