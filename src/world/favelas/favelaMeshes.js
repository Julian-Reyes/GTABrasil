// Draws the favelas' streets and ground (favelaPlan.js, favelaGround.js):
// - the finer ground patches, coloured like the terrain they replace
//   (terrainColor.js), with a concrete apron along the streets;
// - every road as a strip along its centreline, paved by kind in the shader:
//   asphalt (Avenida Niemeyer with its lines, the main roads worn and patched),
//   poured concrete slabs with joints and cracks (the terrace lanes), and
//   paralelepípedo cobbles (the ladeiras); each kind its own mesh, drawn over
//   the ones below it where they meet (polygon offset by rank);
// - a skirt down each edge, so no road floats over a dip in the ground;
// - a concrete guard wall along Niemeyer wherever the hill drops away from it.
import * as THREE from 'three'
import { terrainColor } from '../terrainColor.js'
import { SUB } from './favelaGround.js'
import { KINDS } from './favelaPlan.js'
import { TERRAIN_CELL } from '../terrainGrid.js'
import { patchGroundShader } from '../ground/groundShader.js'
import { patchHillShader } from '../hills/hillShader.js'
import { matchTerrainEdge } from '../hills/terrainAppearance.js'
import { wearTexture } from '../weathering.js'

const FINE = TERRAIN_CELL / SUB
const APRON = new THREE.Color('#8f8a80')
const SKIRT = new THREE.Color('#7d776d')

const ROAD_FRAG = /* glsl */ `
  float rh(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float rn(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(rh(i), rh(i + vec2(1, 0)), f.x), mix(rh(i + vec2(0, 1)), rh(i + vec2(1, 1)), f.x), f.y);
  }
  // antialiased line: 1 within w of 0
  float band(float x, float w) { float px = fwidth(x); return 1.0 - smoothstep(w - px, w + px, abs(x)); }
`

const PAVINGS = {
  // u: metres across from the centre line, v: metres along; vHalf: the road's half width
  asphalt: /* glsl */ `
    float g = rn(vRoad.xy * vec2(3.1, 3.1)) * 0.5 + rn(vRoad.xy * 0.4) * 0.5;
    vec3 c = vec3(0.13, 0.128, 0.135) * (0.85 + 0.3 * g);
    // patches of newer and older asphalt
    float patchy = step(0.72, rn(floor(vRoad.xy * vec2(0.5, 0.12)) + 3.0));
    c = mix(c, c * 1.35, patchy * 0.6);
    // worn to grey along the wheel tracks
    c = mix(c, vec3(0.2, 0.19, 0.18), 0.25 * band(abs(vRoad.x) - vRoad.z * 0.45, 0.35));
    #ifdef LINES
      // a double yellow down the middle, white at the edges
      float yel = max(band(vRoad.x - 0.12, 0.06), band(vRoad.x + 0.12, 0.06));
      c = mix(c, vec3(0.78, 0.55, 0.08), yel * 0.85);
      c = mix(c, vec3(0.75, 0.75, 0.72), band(abs(vRoad.x) - (vRoad.z - 0.35), 0.07) * 0.8);
    #endif
    diffuseColor.rgb = c;
  `,
  concrete: /* glsl */ `
    float g = rn(vRoad.xy * 2.3);
    vec3 c = vec3(0.56, 0.54, 0.50) * (0.88 + 0.18 * g) * (0.92 + 0.12 * rh(floor(vRoad.yy / 3.0)));
    // slab joints across every 3 m, and down the middle
    float joint = max(band(fract(vRoad.y / 3.0 + 0.5) - 0.5, 0.012) , band(vRoad.x, 0.015));
    c *= 1.0 - 0.45 * joint;
    // a crack now and then
    float crack = band(vRoad.x - (rn(vec2(vRoad.y * 0.7, floor(vRoad.y / 3.0))) - 0.5) * vRoad.z * 1.6, 0.02) * step(0.6, rh(vec2(floor(vRoad.y / 3.0), 7.0)));
    c *= 1.0 - 0.4 * crack;
    // grime at the edges
    c *= 0.8 + 0.2 * smoothstep(0.0, 0.5, vRoad.z - abs(vRoad.x));
    diffuseColor.rgb = c;
  `,
  cobble: /* glsl */ `
    // paralelepípedos: rows across the street, each stone offset from the row before
    vec2 q = vec2(vRoad.x / 0.22, vRoad.y / 0.14);
    q.x += 0.5 * mod(floor(q.y), 2.0);
    vec2 cell = floor(q), f = fract(q);
    float stone = rh(cell);
    vec3 c = mix(vec3(0.36, 0.34, 0.32), vec3(0.50, 0.47, 0.42), stone);
    float px = max(fwidth(q.x), fwidth(q.y));
    float mortar = 1.0 - smoothstep(0.06, 0.06 + px * 1.5, min(min(f.x, 1.0 - f.x) * 0.22 / 0.14, min(f.y, 1.0 - f.y)));
    c = mix(c, vec3(0.22, 0.21, 0.19), mortar * (1.0 - smoothstep(0.3, 0.7, px)));
    c *= 0.8 + 0.2 * smoothstep(0.0, 0.4, vRoad.z - abs(vRoad.x));
    diffuseColor.rgb = c;
  `,
}

function roadMaterial(paving, rank, lines = false) {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.92, metalness: 0, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 - rank * 2 })
  if (lines) m.defines = { LINES: '' }
  m.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 aRoad;\nvarying vec3 vRoad;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRoad = aRoad;')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vRoad;\n' + ROAD_FRAG)
      .replace('#include <color_fragment>', '#include <color_fragment>\n' + PAVINGS[paving])
  }
  m.customProgramCacheKey = () => `favela-road-${paving}-${lines}`
  return m
}

const PAVING_OF = { 0: 'asphalt', 1: 'concrete', 2: 'cobble' }

/** A strip along each road, with its skirts; pads as discs. */
function roadGeometry(roads, pads, ground) {
  const pos = [], road = [], idx = []
  const skirt = { pos: [], idx: [] }
  for (const r of roads) {
    const base = pos.length / 3
    const n = r.pts.length
    let v = 0
    for (let k = 0; k < n; k++) {
      const a = r.pts[Math.max(0, k - 1)], b = r.pts[Math.min(n - 1, k + 1)]
      const tx = b.x - a.x, tz = b.z - a.z, tl = Math.hypot(tx, tz) || 1
      const nx = -tz / tl, nz = tx / tl // the road's right
      const p = r.pts[k]
      if (k > 0) v += Math.hypot(p.x - r.pts[k - 1].x, p.z - r.pts[k - 1].z)
      for (const side of [-1, 1]) {
        pos.push(p.x + nx * r.half * side, p.y + 0.02, p.z + nz * r.half * side)
        road.push(r.half * side, v, r.half)
      }
      if (k > 0) {
        const i = base + k * 2
        idx.push(i - 2, i - 1, i, i - 1, i + 1, i)
      }
      // skirts down both edges to below the ground
      for (const side of [-1, 1]) {
        const ex = p.x + nx * r.half * side, ez = p.z + nz * r.half * side
        const g = ground.patchAt(ex, ez)
        const depth = Math.min(8, Math.max(0.6, (g === g ? p.y - g : 0) + 0.4))
        skirt.pos.push(ex, p.y + 0.02, ez, ex, p.y - depth, ez)
      }
    }
    // skirt quads, both sides (4 vertices per point: left top, left bottom, right top, right bottom)
    const sb = skirt.pos.length / 3 - n * 4
    for (let k = 1; k < n; k++) {
      for (const o of [0, 2]) {
        const a = sb + (k - 1) * 4 + o, b = sb + k * 4 + o
        skirt.idx.push(a, a + 1, b, b, a + 1, b + 1, a, b, a + 1, b, b + 1, a + 1)
      }
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('aRoad', new THREE.Float32BufferAttribute(road, 3))
  g.setIndex(idx)
  g.computeVertexNormals()
  const s = new THREE.BufferGeometry()
  s.setAttribute('position', new THREE.Float32BufferAttribute(skirt.pos, 3))
  s.setIndex(skirt.idx)
  s.computeVertexNormals()
  // pads: discs, paved across in world metres
  const pp = [], pr = [], pi = []
  for (const pad of pads) {
    const c = pp.length / 3
    pp.push(pad.x, pad.y + 0.015, pad.z)
    pr.push(0, 0, pad.r * 3)
    const N = 20
    for (let k = 0; k <= N; k++) {
      const a = (k / N) * Math.PI * 2
      pp.push(pad.x + Math.cos(a) * pad.r, pad.y + 0.015, pad.z + Math.sin(a) * pad.r)
      pr.push(Math.cos(a) * pad.r, Math.sin(a) * pad.r, pad.r * 3)
      if (k > 0) pi.push(c, c + k + 1, c + k)
    }
  }
  const pg = new THREE.BufferGeometry()
  pg.setAttribute('position', new THREE.Float32BufferAttribute(pp, 3))
  pg.setAttribute('aRoad', new THREE.Float32BufferAttribute(pr, 3))
  pg.setIndex(pi)
  pg.computeVertexNormals()
  return { strip: g, skirt: s, pads: pg }
}

/** One patch of the finer ground, vertex-coloured, only its own cells. */
function patchGeometry(p, ground, dressBanks) {
  const { fw, fh, x0, z0, heights } = p
  const pos = new Float32Array(fw * fh * 3)
  const col = new Float32Array(fw * fh * 3)
  const hills = new Float32Array(fw * fh * 3)
  const banks = dressBanks ? new Float32Array(fw * fh) : null
  const c = new THREE.Color()
  const surface = {}
  for (let j = 0; j < fh; j++) for (let i = 0; i < fw; i++) {
    const at = j * fw + i
    const h = heights[at]
    const x = x0 + i * FINE, z = z0 + j * FINE
    pos[at * 3] = x; pos[at * 3 + 1] = h === h ? h : 0; pos[at * 3 + 2] = z
    if (h !== h || p.edge[at]) continue
    const hl = heights[j * fw + Math.max(0, i - 1)], hr = heights[j * fw + Math.min(fw - 1, i + 1)]
    const hu = heights[Math.max(0, j - 1) * fw + i], hd = heights[Math.min(fh - 1, j + 1) * fw + i]
    const slope = Math.hypot((hr === hr ? hr : h) - (hl === hl ? hl : h), (hd === hd ? hd : h) - (hu === hu ? hu : h)) / (2 * FINE)
    terrainColor(x, z, h, slope, c, surface)
    // a concrete apron along the streets, out to the house fronts
    const clear = ground.clearance(x, z)
    const apron = 1 - THREE.MathUtils.clamp(clear / 2, 0, 1)
    c.lerp(APRON, 0.85 * apron)
    if (banks) banks[at] = 1 - THREE.MathUtils.smoothstep(clear, 4.5, 15)
    c.toArray(col, at * 3)
    hills[at * 3] = surface.hill * (1 - apron)
    hills[at * 3 + 1] = surface.canopy * (1 - apron)
    hills[at * 3 + 2] = surface.summit
  }
  const idx = []
  for (let cj = 0; cj < p.ch; cj++) for (let ci = 0; ci < p.cw; ci++) {
    if (!p.mask[cj * p.cw + ci]) continue
    for (let b = 0; b < SUB; b++) for (let a = 0; a < SUB; a++) {
      const i = ci * SUB + a, j = cj * SUB + b
      const A = j * fw + i, D = A + 1, B = A + fw, C = B + 1
      // split south-west to north-east, as the terrain mesh and patchAt() do
      idx.push(A, B, D, B, C, D)
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  g.setAttribute('color', new THREE.BufferAttribute(col, 3))
  g.setAttribute('aHill', new THREE.BufferAttribute(hills, 3))
  if (banks) g.setAttribute('aFavelaBank', new THREE.BufferAttribute(banks, 1))
  g.setIndex(idx)
  g.computeVertexNormals()
  const normals = g.attributes.normal.array
  for (let at = 0; at < p.edge.length; at++) {
    if (p.edge[at]) matchTerrainEdge(pos[at * 3], pos[at * 3 + 2], col, hills, normals, at * 3)
  }
  g.computeBoundingSphere()
  return g
}

function patchBankShader(shader) {
  shader.uniforms.uFavelaBankTex = { value: wearTexture() }
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nattribute float aFavelaBank;\nvarying float vFavelaBank;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFavelaBank = aFavelaBank;')
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', '#include <common>\nuniform sampler2D uFavelaBankTex;\nvarying float vFavelaBank;')
    .replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
      vec2 bankP = vGroundXZ;
      vec2 bankDx = dFdx(bankP), bankDy = dFdy(bankP);
      float bankPx = max(length(bankDx), length(bankDy));
      float bankBlend = vFavelaBank * (1.0 - smoothstep(0.18, 0.60, bankPx));
      if (bankBlend > 0.01) {
        vec2 grit = textureGrad(uFavelaBankTex, bankP * 1.63, bankDx * 1.63, bankDy * 1.63).rg;
        float broad = textureGrad(uFavelaBankTex, bankP * 0.18, bankDx * 0.18, bankDy * 0.18).r;
        vec3 fill = diffuseColor.rgb * (0.62 + 0.87 * broad + 0.46 * (grit.r - 0.5));
        float planted = smoothstep(0.49, 0.72, broad + grit.r * 0.18);
        fill = mix(fill, vec3(0.17, 0.18, 0.085) * (0.76 + 0.44 * grit.r), planted * 0.65);
        // Scattered pale concrete repairs bordered by crumbly aggregate.
        float repair = smoothstep(0.53, 0.61, broad + (grit.g - 0.5) * 0.12);
        fill = mix(fill, vec3(0.28, 0.24, 0.19) * (0.76 + 0.50 * grit.r), repair * 0.62);
        diffuseColor.rgb = mix(diffuseColor.rgb, fill, bankBlend);
      }`)
}

function patchMaterial(dressBanks) {
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0 })
  material.onBeforeCompile = (shader, renderer) => {
    patchGroundShader(shader, renderer, ['granite'])
    if (dressBanks) patchBankShader(shader)
    patchHillShader(shader)
  }
  material.customProgramCacheKey = () => dressBanks ? 'favela-ground-banks' : 'favela-ground'
  return material
}

export function favelaMeshes(world) {
  const { plan, ground } = world
  const out = []
  const groundMat = patchMaterial(false), banksMat = patchMaterial(true)
  for (const p of ground.patches) {
    const dressBanks = p.name === 'Vidigal' || p.name === 'Cantagalo'
    const m = new THREE.Mesh(patchGeometry(p, ground, dressBanks), dressBanks ? banksMat : groundMat)
    m.receiveShadow = true
    m.renderOrder = 1 // like the terrain: after the houses, so hidden ground is skipped
    out.push(m)
  }
  for (const [kind, spec] of Object.entries(KINDS)) {
    const roads = plan.roads.filter((r) => r.kind === kind)
    if (!roads.length) continue
    // the squares at the top of the main roads (and Niemeyer's) are asphalt, the dead ends' turning pads concrete,
    // a pad that says its kind (Santa Teresa's largos and lanes' ends) paved like it
    const pads = plan.pads.filter((p) => (p.kind ? p.kind === kind : kind === 'main' ? p.r >= 8 : kind === 'lane' && p.r < 8))
    const geo = roadGeometry(roads, pads, ground)
    const mat = roadMaterial(PAVING_OF[spec.surface], spec.rank, kind === 'avenue' || kind === 'edge')
    for (const g of [geo.strip, geo.pads]) {
      if (!g.index.count) continue
      const m = new THREE.Mesh(g, mat)
      m.receiveShadow = true
      out.push(m)
    }
    const sk = new THREE.Mesh(geo.skirt, new THREE.MeshStandardMaterial({ color: SKIRT, roughness: 0.95, flatShading: true, side: THREE.DoubleSide }))
    sk.receiveShadow = true
    out.push(sk)
  }
  return out
}
