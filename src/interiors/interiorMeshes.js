import * as THREE from 'three'
import { ROOM_GLSL } from '../world/buildingMeshes.js'
import { SHOP_KIND } from '../world/buildings.js'
import { ROOM, OVEN_WIDTH } from './interiorPlan.js'
import { boardTexture, boardUv } from './roomBoards.js'

// A shop's room as meshes (interiorPlan.js roomLayout()), in the room's own
// frame: x across the opening from its left edge, y up, z out to the street
// (so z = -d). The walls, floor, ceiling and the counter's front are shaded by
// the storefront shader's own functions (buildingMeshes.js ROOM_GLSL), so the
// room you walk into is the one you saw through the glass; the furniture is
// flat-coloured boxes and cylinders lit the same way, from the ceiling: dimmer
// toward the back and the floor. Self-lit like the storefront's room, so the
// sun's shadow of the building above doesn't fall on it.

/** The storefront shader's kind number for each interior. */
export const KIND_NUMBER = { boteco: SHOP_KIND.bar, padaria: SHOP_KIND.bakery, farmacia: SHOP_KIND.pharmacy, pizzeria: 9 }

// surfaces
const S = { back: 0, right: 1, floor: 2, ceiling: 3, counter: 4, left: 5, front: 6, flat: 7, glow: 8, check: 9, fridge: 10, tv: 11, board: 12 }

const VERT = /* glsl */ `
  attribute float aSurf;
  attribute vec3 color;
  varying float vSurf;
  varying vec3 vColor;
  varying vec3 vLocal;
  varying vec3 vNormalL;
  varying vec2 vUv;
  #include <fog_pars_vertex>
  void main() {
    vSurf = aSurf;
    vUv = uv;
    vColor = color;
    vLocal = position;
    vNormalL = normal;
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }
`
const FRAG = /* glsl */ `
  uniform float uKind, uSeed, uW, uD, uCh, uTime;
  uniform sampler2D uBoards;
  varying vec2 vUv;
  varying float vSurf;
  varying vec3 vColor;
  varying vec3 vLocal;
  varying vec3 vNormalL;
  #include <fog_pars_fragment>
  ${ROOM_GLSL}
  void main() {
    float surf = floor(vSurf + 0.5);
    float d = -vLocal.z;
    vec3 q = vec3(vLocal.x, vLocal.y, d);
    vec3 light = shopLight(uKind);
    vec3 col;
    bool shade = true;
    if (surf == 0.0) col = shopWall(uKind, q.xy, 1.0, uSeed, uW);
    else if (surf == 1.0) col = shopWall(uKind, vec2(q.z, q.y), 0.0, uSeed, uW);
    else if (surf == 5.0) col = shopWall(uKind, vec2(q.z + 7.0, q.y), 0.0, uSeed, uW);
    else if (surf == 6.0) col = shopWall(uKind, vec2(q.x + 3.0, q.y), 0.0, uSeed, uW);
    else if (surf == 2.0) col = shopFloor(uKind, q, uW, 0.0);
    else if (surf == 3.0) { col = shopCeiling(q); shade = false; }
    else if (surf == 4.0) col = counterFront(uKind, abs(vNormalL.x) > 0.5 ? vec2(q.z, q.y) : q.xy, uCh, uSeed);
    else if (surf == 8.0) { col = vColor * 2.2; shade = false; light = vec3(1.0); }
    else if (surf == 9.0) {
      // a red and white checked tablecloth
      vec2 c = abs(vNormalL.y) > 0.5 ? q.xz : (abs(vNormalL.x) > 0.5 ? q.zy : q.xy);
      col = mod(floor(c.x / 0.09) + floor(c.y / 0.09), 2.0) < 0.5 ? vec3(0.72, 0.08, 0.06) : vec3(0.85, 0.84, 0.8);
    } else if (surf == 10.0) {
      // a fridge's glass door: rows of bottles and cans, lit from inside
      vec2 c = vec2(q.z, q.y);
      float row = floor(c.y / 0.36);
      float f = fract(c.y / 0.36);
      float id = floor(c.x / 0.085);
      float r = sHash(vec2(id, row + uSeed * 7.0));
      vec3 can = r < 0.35 ? vec3(0.75, 0.1, 0.05) : (r < 0.6 ? vec3(0.1, 0.35, 0.1) : (r < 0.8 ? vec3(0.85, 0.65, 0.1) : vec3(0.15, 0.2, 0.6)));
      float item = step(0.15, fract(c.x / 0.085)) * step(0.06, f) * step(f, 0.62 + 0.2 * step(0.6, r));
      col = mix(vec3(0.75, 0.9, 1.05) * 1.4, can * 1.6, item);
      col = mix(col, vec3(0.6), step(f, 0.04));
      shade = false; light = vec3(1.0);
    } else if (surf == 11.0) {
      // the TV: the football, a pitch with its lines, a flicker of play
      vec2 c = vec2(q.z, q.y);
      float stripe = step(0.5, fract(c.x * 4.0 + sin(uTime * 0.3) * 0.2));
      col = mix(vec3(0.12, 0.42, 0.12), vec3(0.15, 0.5, 0.15), stripe) * (0.9 + 0.1 * sin(uTime * 7.0));
      col = mix(col, vec3(0.9), (1.0 - smoothstep(0.004, 0.01, abs(fract(c.x * 1.6 + 0.3) - 0.5) * 0.4)) * 0.6);
      float dot1 = 1.0 - smoothstep(0.01, 0.018, length(c - vec2(fract(uTime * 0.05) * 0.8 + 0.1, 2.3 + 0.1 * sin(uTime))));
      col = mix(col, vec3(1.0), dot1);
      col *= 1.6;
      shade = false; light = vec3(1.0);
    } else if (surf == 12.0) {
      // a board, poster or sign from the atlas (roomBoards.js), cut out where it's clear
      vec4 t = texture2D(uBoards, vUv);
      if (t.a < 0.5) discard;
      col = t.rgb;
    } else {
      col = vColor;
      // flat-coloured furniture: lit from above
      col *= vNormalL.y > 0.5 ? 1.0 : (vNormalL.y < -0.5 ? 0.55 : 0.78 + 0.08 * vNormalL.x);
    }
    if (shade) col *= mix(1.0, 0.7, clamp(d / uD, 0.0, 1.0)) * mix(0.7, 1.0, smoothstep(0.0, 1.6, q.y));
    gl_FragColor = vec4(col * light, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #include <fog_fragment>
  }
`

export function roomMaterial(room, layout, clock) {
  const mat = new THREE.ShaderMaterial({
    vertexShader: VERT,
    fragmentShader: FRAG,
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
      uKind: { value: KIND_NUMBER[room.kind] }, uSeed: { value: room.seed }, uW: { value: room.W }, uD: { value: room.D },
      uCh: { value: layout.counter.h }, uTime: { value: 0 }, uBoards: { value: null },
    }]),
    fog: true,
  })
  mat.uniforms.uBoards.value = boardTexture() // (after the merge, which would clone the texture)
  return mat
}

/** Gathers quads into one geometry: position, normal, colour (linear) and surface. */
class Builder {
  constructor() { this.p = []; this.n = []; this.c = []; this.s = []; this.i = []; this.t = [] }
  // a quad from corner o along edges u and v (counter-clockwise seen from the side the normal faces)
  // (`uv`: [u0, v0, u1, v1], the texture's rectangle laid along u and v)
  quad(o, u, v, normal, surf, colour = [1, 1, 1], uv = [0, 0, 0, 0]) {
    const b = this.p.length / 3
    for (const [a, c] of [[0, 0], [1, 0], [1, 1], [0, 1]]) {
      this.p.push(o[0] + u[0] * a + v[0] * c, o[1] + u[1] * a + v[1] * c, o[2] + u[2] * a + v[2] * c)
      this.t.push(uv[0] + (uv[2] - uv[0]) * a, uv[1] + (uv[3] - uv[1]) * c)
      this.n.push(...normal)
      this.c.push(...colour)
      this.s.push(surf)
    }
    this.i.push(b, b + 1, b + 2, b, b + 2, b + 3)
  }
  // an axis-aligned box from x0, y0, z0 to x1, y1, z1, faces outward (`skip`: face names to leave out)
  box(x0, y0, z0, x1, y1, z1, surf, colour, skip = '', faceSurf = {}) {
    const f = (name) => faceSurf[name] ?? surf
    if (!skip.includes('top')) this.quad([x0, y1, z1], [x1 - x0, 0, 0], [0, 0, z0 - z1], [0, 1, 0], f('top'), colour)
    if (!skip.includes('bottom')) this.quad([x0, y0, z0], [x1 - x0, 0, 0], [0, 0, z1 - z0], [0, -1, 0], f('bottom'), colour)
    if (!skip.includes('front')) this.quad([x0, y0, z1], [x1 - x0, 0, 0], [0, y1 - y0, 0], [0, 0, 1], f('front'), colour)
    if (!skip.includes('back')) this.quad([x1, y0, z0], [x0 - x1, 0, 0], [0, y1 - y0, 0], [0, 0, -1], f('back'), colour)
    if (!skip.includes('right')) this.quad([x1, y0, z1], [0, 0, z0 - z1], [0, y1 - y0, 0], [1, 0, 0], f('right'), colour)
    if (!skip.includes('left')) this.quad([x0, y0, z0], [0, 0, z1 - z0], [0, y1 - y0, 0], [-1, 0, 0], f('left'), colour)
  }
  // a vertical cylinder (or with `dome`, a squashed half sphere) on its base at (x, y, z)
  round(x, y, z, rx, h, rz, surf, colour, dome = false, seg = 12) {
    const ring = dome ? 5 : 1
    for (let k = 0; k < seg; k++) {
      const a0 = (k / seg) * Math.PI * 2, a1 = ((k + 1) / seg) * Math.PI * 2
      for (let j = 0; j < ring; j++) {
        const e0 = dome ? (j / ring) * Math.PI / 2 : 0, e1 = dome ? ((j + 1) / ring) * Math.PI / 2 : 0
        const r0 = dome ? Math.cos(e0) : 1, r1 = dome ? Math.cos(e1) : 1
        const y0 = dome ? y + Math.sin(e0) * h : y, y1 = dome ? y + Math.sin(e1) * h : y + h
        const pt = (a, r, yy) => [x + Math.sin(a) * rx * r, yy, z + Math.cos(a) * rz * r]
        const p00 = pt(a0, r0, y0), p10 = pt(a1, r0, y0), p11 = pt(a1, r1, y1), p01 = pt(a0, r1, y1)
        const am = (a0 + a1) / 2, em = (e0 + e1) / 2
        const nrm = dome ? [Math.sin(am) * Math.cos(em), Math.sin(em), Math.cos(am) * Math.cos(em)] : [Math.sin(am), 0, Math.cos(am)]
        const b = this.p.length / 3
        for (const v of [p00, p10, p11, p01]) { this.p.push(...v); this.n.push(...nrm); this.c.push(...colour); this.s.push(surf); this.t.push(0, 0) }
        this.i.push(b, b + 1, b + 2, b, b + 2, b + 3)
      }
      if (!dome) {
        // the top
        const b = this.p.length / 3
        for (const v of [[x, y + h, z], [x + Math.sin(a0) * rx, y + h, z + Math.cos(a0) * rz], [x + Math.sin(a1) * rx, y + h, z + Math.cos(a1) * rz]]) {
          this.p.push(...v); this.n.push(0, 1, 0); this.c.push(...colour); this.s.push(surf); this.t.push(0, 0)
        }
        this.i.push(b, b + 1, b + 2)
      }
    }
  }
  // a triangle, both sides
  tri(a, b, c, surf, colour) {
    const e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], e2 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]
    const n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]]
    const l = Math.hypot(...n) || 1
    for (const [sgn, order] of [[1, [a, b, c]], [-1, [a, c, b]]]) {
      const base = this.p.length / 3
      for (const v of order) { this.p.push(...v); this.n.push(sgn * n[0] / l, sgn * n[1] / l, sgn * n[2] / l); this.c.push(...colour); this.s.push(surf); this.t.push(0, 0) }
      this.i.push(base, base + 1, base + 2)
    }
  }
  geometry() {
    while (this.t.length < (this.p.length / 3) * 2) this.t.push(0, 0) // (the fan's blades, added last, have none)
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3))
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3))
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3))
    g.setAttribute('aSurf', new THREE.Float32BufferAttribute(this.s, 1))
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.t, 2))
    g.setIndex(this.i)
    g.computeBoundingSphere()
    return g
  }
}

const lin = new THREE.Color()
const rgb = (hex) => { lin.set(hex); return [lin.r, lin.g, lin.b] }

/**
 * A board from the atlas: centred at x, y + h / 2, d, w by h, facing `face`: 'out' (toward the street: on the back
 * wall), '+x' (on the left wall), '-x' (on the right wall), or 'hang' (both ways, hung from the ceiling).
 */
function board(b, p) {
  const uv = boardUv(p.name), w = p.w, h = p.h, z = -p.d
  const out = (o) => b.quad([p.x - w / 2, p.y, z + o], [w, 0, 0], [0, h, 0], [0, 0, 1], S.board, [1, 1, 1], uv)
  if (p.face === 'out') out(0.012)
  else if (p.face === '+x') b.quad([p.x + 0.012, p.y, z + w / 2], [0, 0, -w], [0, h, 0], [1, 0, 0], S.board, [1, 1, 1], uv)
  else if (p.face === '-x') b.quad([p.x - 0.012, p.y, z - w / 2], [0, 0, w], [0, h, 0], [-1, 0, 0], S.board, [1, 1, 1], uv)
  else {
    out(0.006)
    b.quad([p.x + w / 2, p.y, z - 0.006], [-w, 0, 0], [0, h, 0], [0, 0, -1], S.board, [1, 1, 1], uv)
  }
}

/** The room's shell and furniture as one geometry, and the fan's blades as another. */
export function roomGeometry(room, layout) {
  const { W, D } = room
  const H = ROOM.height, w = ROOM.wall, open = 2.75
  const b = new Builder()
  const x0 = -w, x1 = W + w
  // floor, ceiling, back and side walls, facing in
  b.quad([x0, 0, 0], [x1 - x0, 0, 0], [0, 0, -D], [0, 1, 0], S.floor)
  b.quad([x0, H, -D], [x1 - x0, 0, 0], [0, 0, D], [0, -1, 0], S.ceiling)
  b.quad([x0, 0, -D], [x1 - x0, 0, 0], [0, H, 0], [0, 0, 1], S.back)
  b.quad([x0, 0, 0], [0, 0, -D], [0, H, 0], [1, 0, 0], S.left)
  b.quad([x1, 0, -D], [0, 0, D], [0, H, 0], [-1, 0, 0], S.right)
  // the front wall's inside round the opening
  b.quad([0, 0, 0], [x0, 0, 0], [0, H, 0], [0, 0, -1], S.front)
  b.quad([x1, 0, 0], [W - x1, 0, 0], [0, H, 0], [0, 0, -1], S.front)
  b.quad([W, open, 0], [-W, 0, 0], [0, H - open, 0], [0, 0, -1], S.front)
  // what closes the opening's top: the rolled-up shutter, or the glass front's frame
  const frame = rgb(room.frame ?? 0x888888)
  if (layout.glass) {
    const alu = rgb(0xb0b4b8)
    b.box(0, 0, -0.06, W, 0.12, 0, S.flat, alu)
    b.box(0, 2.3, -0.06, W, 2.36, 0, S.flat, alu)
    b.box(0, 2.36, -0.06, W, open, 0, S.flat, alu, 'front')
    for (const x of [0, W - 1.0, W - 0.07]) b.box(x, 0, -0.06, x + 0.07, 2.3, 0, S.flat, alu)
  } else {
    b.box(0, open - 0.3, -0.24, W, open, 0, S.flat, frame, 'front')
  }
  // the counter: front and end shaded like the shader's, the top in the furniture
  const c = layout.counter
  b.box(c.x0, 0, -c.d1, c.x1, c.h - 0.05, -c.d0, S.counter, [1, 1, 1], 'top bottom left', { back: S.flat })
  // the furniture
  for (const p of layout.parts) {
    const colour = rgb(p.c)
    const surf = p.glow ? (p.shelves ? S.fridge : S.glow) : p.check ? S.check : S.flat
    if (p.s === 'box') b.box(p.x - p.sx / 2, p.y, -p.d - p.sd / 2, p.x + p.sx / 2, p.y + p.sy, -p.d + p.sd / 2, surf, colour, p.y < 0.01 ? 'bottom' : '')
    else if (p.s === 'board') board(b, p)
    else if (p.s === 'flag') b.tri([p.x - p.sx / 2, p.y, -p.d], [p.x + p.sx / 2, p.y, -p.d], [p.x, p.y - p.sy, -p.d], S.flat, colour)
    else b.round(p.x, p.y, -p.d, p.sx / 2, p.sy, p.sd / 2, surf, colour, p.s === 'dome')
  }
  if (layout.tv) {
    const t = layout.tv
    b.box(t.x - 0.05, t.y - 0.03, -t.d - t.w / 2 - 0.03, t.x + 0.05, t.y + t.h + 0.03, -t.d + t.w / 2 + 0.03, S.flat, rgb(0x111111))
    b.quad([t.x - 0.051, t.y, -t.d - t.w / 2], [0, 0, t.w], [0, t.h, 0], [-1, 0, 0], S.tv)
    b.box(t.x, t.y + t.h, -t.d - 0.04, t.x + 0.06, H, -t.d + 0.04, S.flat, rgb(0x222222))
  }
  let fan = null
  if (layout.fan) {
    b.round(layout.fan.x, H - 0.4, -layout.fan.d, 0.02, 0.4, 0.02, S.flat, rgb(0xdddddd), false, 6)
    const f = new Builder()
    f.round(0, -0.12, 0, 0.1, 0.12, 0.1, S.flat, rgb(0xe8e8e8), false, 10)
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * Math.PI * 2, cs = Math.cos(a), sn = Math.sin(a)
      // a blade 0.5 m long from the hub, turned by a
      const pts = [[0.1, -0.03], [0.65, -0.08], [0.65, 0.08], [0.1, 0.03]].map(([r, t]) => [r * cs - t * sn, -0.08, r * sn + t * cs])
      const base = f.p.length / 3
      for (const v of pts) { f.p.push(...v); f.n.push(0, -1, 0); f.c.push(...rgb(0x8a6040)); f.s.push(S.flat) }
      f.i.push(base, base + 2, base + 1, base, base + 3, base + 2, base, base + 1, base + 2, base, base + 2, base + 3)
    }
    fan = f.geometry()
  }
  return { shell: b.geometry(), fan }
}

export { OVEN_WIDTH }
