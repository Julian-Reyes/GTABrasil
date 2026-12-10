// Draws Santos Dumont (airport.js). The ground is one mesh over the landfill, a 3 m lattice in the runway's frame,
// painted in the fragment shader: the runway's grooved asphalt with its piano keys, the 02 and 20, aiming points,
// touchdown bars, centre line and edges, blast pads chevroned in yellow; the taxiway and its loops with their yellow
// lines; the aprons' concrete slabs with each stand's lead-in line, stop bar and red boundaries; airfield grass, and
// outside the fence the verge and the terminal's sidewalk. It leaves the quay's deck, the Aterro's road and the
// Aterro's own ground (more than 150 m from the runway) alone. Then the terminal, the tower, the hangars, the jet
// bridges, the fence, the lights (glowing at night), the airliners at the stands, and the one that flies (`flyer`).
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { bayDist, runwayDist, aterroAt, aterroReach, QUAY } from '../terrain.js'
import { terrainAt } from '../terrainGrid.js'
import { makeInstanced } from '../instancing.js'
import { propMaterial, part, box, cyl, WHITE, GLOW } from '../propParts.js'
import { builder, nightMaterial, canvasTexture, quad, GLASS, WARM } from './build.js'
import { AIR, airToWorld, airYaw, RUNWAY, TAXIWAY, APRONS, TERMINAL, STANDS, TOWER, HANGARS, FENCE, PLANE } from './airport.js'

const f = (v) => (Number.isInteger(v) ? v.toFixed(1) : String(v))
const CONCRETE = '#c4beb2', WHITEWASH = '#eeebe3'

// ---- the ground ----
const GROUND_FUNCS = /* glsl */ `
  varying vec2 vUV; varying vec3 vM; varying vec2 vXZ;
  float h12(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
  float vn(vec2 p) { vec2 i = floor(p), u = fract(p); u = u * u * (3.0 - 2.0 * u);
    return mix(mix(h12(i), h12(i + vec2(1.0, 0.0)), u.x), mix(h12(i + vec2(0.0, 1.0)), h12(i + vec2(1.0, 1.0)), u.x), u.y); }
  float line(float x, float c, float w, float px) { float lw = max(w, px);
    return (1.0 - smoothstep(lw * 0.5 - px * 0.5, lw * 0.5 + px * 0.5, abs(x - c))) * min(1.0, w / px); }
  float band(float x, float a, float b, float px) { return smoothstep(a - px * 0.5, a + px * 0.5, x) * (1.0 - smoothstep(b - px * 0.5, b + px * 0.5, x)); }
  float rect(vec2 p, vec2 a, vec2 b, vec2 px) { return band(p.x, a.x, b.x, px.x) * band(p.y, a.y, b.y, px.y); }
  // a digit (0 or 2) in a 1 × 2 box, strokes 0.22 wide, p from its lower left corner
  float digit(vec2 p, float d, float px) {
    float s = 0.22, m = 0.0;
    vec2 q = vec2(px);
    float top = rect(p, vec2(0.0, 2.0 - s), vec2(1.0, 2.0), q), bot = rect(p, vec2(0.0, 0.0), vec2(1.0, s), q), mid = rect(p, vec2(0.0, 1.0 - s * 0.5), vec2(1.0, 1.0 + s * 0.5), q);
    float ul = rect(p, vec2(0.0, 1.0), vec2(s, 2.0), q), ur = rect(p, vec2(1.0 - s, 1.0), vec2(1.0, 2.0), q);
    float ll = rect(p, vec2(0.0, 0.0), vec2(s, 1.0), q), lr = rect(p, vec2(1.0 - s, 0.0), vec2(1.0, 1.0), q);
    if (d < 0.5) m = max(max(max(top, bot), max(ul, ur)), max(ll, lr));
    else m = max(max(max(top, mid), bot), max(ur, ll));
    return m;
  }
`
const GROUND_FRAG = /* glsl */ `
  {
    float u = vUV.x, v = vUV.y, n = vM.x, rd = vM.y, rg = vM.z;
    if (n < ${f(QUAY.back - 0.3)} || rd >= 150.0 || rg < 0.4) discard;
    float pxU = max(length(vec2(dFdx(u), dFdy(u))), 1e-4), pxV = max(length(vec2(dFdx(v), dFdy(v))), 1e-4), px = max(pxU, pxV);
    vec2 pv = vec2(pxU, pxV);
    float fine = 1.0 - smoothstep(3.0, 8.0, px);
    vec3 PAINT = vec3(0.78, 0.78, 0.74), YEL = vec3(0.80, 0.62, 0.10), RED = vec3(0.62, 0.12, 0.10);
    float fenceV = u < 0.0 ? min(${f(FENCE.v)}, sqrt(max(0.0, 21025.0 - u * u))) : ${f(FENCE.v)};
    // airfield grass, mown in strips along the runway, dry in patches
    vec3 c = vec3(0.24, 0.31, 0.12) * (0.82 + 0.3 * vn(vXZ * 0.04)) * (1.0 + 0.05 * sign(sin(v * 0.45)) * (1.0 - smoothstep(0.1, 0.4, px)));
    c = mix(c, vec3(0.42, 0.40, 0.22), smoothstep(0.6, 0.85, vn(vXZ * 0.018 + 3.0)) * 0.6);
    if (v > fenceV - 0.3) {
      // outside the fence: the terminal's sidewalk, else a verge
      if (u > ${f(TERMINAL.u0 - 8)} && u < ${f(TERMINAL.u1 + 8)}) {
        vec2 g = fract(vec2(u, v) / 0.5);
        c = vec3(0.66, 0.64, 0.6) * (0.92 + 0.12 * h12(floor(vec2(u, v) / 0.5))) * (1.0 - 0.2 * (1.0 - smoothstep(0.0, 0.08, min(min(g.x, 1.0 - g.x), min(g.y, 1.0 - g.y)))) * (1.0 - smoothstep(0.02, 0.06, px)));
        c = mix(c, vec3(0.5, 0.49, 0.46), line(v, ${f(TERMINAL.v1 + 7.6)}, 0.35, pxV)); // the kerb
      }
    } else {
      // the aprons: concrete slabs
      ${APRONS.map((a) => `if (u > ${f(a.u0)} && u < ${f(a.u1)} && v > ${f(a.v0)} && v < ${f(a.v1)}) {
        vec2 g = fract(vec2(u, v) / 5.0);
        c = vec3(0.6, 0.59, 0.55) * (0.9 + 0.12 * h12(floor(vec2(u, v) / 5.0))) * (0.92 + 0.12 * vn(vXZ * 0.2));
        c *= 1.0 - 0.3 * (line(g.x, 0.0, 0.02, pxU / 5.0) + line(g.x, 1.0, 0.02, pxU / 5.0) + line(g.y, 0.0, 0.02, pxV / 5.0) + line(g.y, 1.0, 0.02, pxV / 5.0)) * fine;
      }`).join('\n      ')}
      // the stands: a lead-in line from the taxiway, the stop bar, red lines between them
      if (u > ${f(APRONS[0].u0)} && u < ${f(APRONS[0].u1)} && v > ${f(APRONS[0].v0)} && v < ${f(APRONS[0].v1)}) {
        float m = 0.0, r = 0.0;
        ${STANDS.u.map((s) => `m = max(m, line(u, ${f(s)}, 0.25, pxU) * step(v, ${f(STANDS.nose - 3)}));
        m = max(m, line(v, ${f(STANDS.nose - PLANE.L / 2 + 12 - 0.5)}, 0.5, pxV) * step(abs(u - ${f(s)}), 1.6));
        r = max(r, line(u, ${f(s + 22.5)}, 0.2, pxU) * step(${f(APRONS[0].v0 + 6)}, v));`).join('\n        ')}
        r = max(r, line(v, ${f(TERMINAL.v0 - 6)}, 0.2, pxV) * 0.85);
        c = mix(c, YEL, m * fine);
        c = mix(c, RED, r * fine);
      }
      // the taxiway and its loops round to the runway's ends
      float T0 = ${f(TAXIWAY.u0)}, T1 = ${f(TAXIWAY.u1)}, TR = ${f(TAXIWAY.r)};
      float dt = u > T1 ? abs(length(vec2(u - T1, v - TR)) - TR) : u < T0 ? abs(length(vec2(u - T0, v - TR)) - TR) : abs(v - ${f(TAXIWAY.v)});
      if (dt < ${f(TAXIWAY.half)}) {
        vec3 a = vec3(0.14, 0.14, 0.15) * (0.88 + 0.22 * vn(vXZ * 0.12)) * (1.0 + 0.16 * (h12(floor(vXZ * 25.0)) - 0.5) * (1.0 - smoothstep(0.01, 0.04, px)));
        bool apronSide = v > ${f(TAXIWAY.v)} && u > ${f(APRONS[0].u0)} && u < ${f(APRONS[0].u1)} || v > ${f(TAXIWAY.v)} && u > ${f(APRONS[1].u0)} && u < ${f(APRONS[1].u1)};
        c = a;
        float m = line(dt, 0.0, 0.3, px);
        if (!apronSide) m = max(m, max(line(dt, ${f(TAXIWAY.half - 0.4)}, 0.15, px), line(dt, ${f(TAXIWAY.half - 0.75)}, 0.15, px)));
        c = mix(c, YEL, m * fine);
      }
      // the runway, its shoulders and blast pads
      float av = abs(v), U0 = ${f(RUNWAY.u0)}, U1 = ${f(RUNWAY.u1)};
      if (av < ${f(RUNWAY.shoulder)} && u > U0 - ${f(RUNWAY.blast)} && u < U1 + ${f(RUNWAY.blast)}) {
        c = vec3(0.2, 0.2, 0.2) * (0.88 + 0.2 * vn(vXZ * 0.1));
        if (av < ${f(RUNWAY.half)}) {
          float from = min(u - U0, U1 - u); // metres in from the nearer threshold
          if (from < 0.0) {
            // the blast pads: yellow chevrons pointing at the runway
            c = vec3(0.17, 0.17, 0.18);
            float ch = fract((-from + av * 0.8) / 9.0);
            c = mix(c, YEL, band(ch, 0.0, 0.22, px / 9.0) * fine * step(av, ${f(RUNWAY.half - 2)}));
          } else {
            vec3 a = vec3(0.115, 0.115, 0.125) * (0.88 + 0.22 * vn(vXZ * 0.09));
            a *= 1.0 + 0.1 * line(fract(u / 0.6), 0.5, 0.15, pxU / 0.6) * (1.0 - smoothstep(0.03, 0.1, px)); // the grooves
            a *= 1.0 - 0.45 * smoothstep(0.35, 0.0, av / 9.0) * band(from, 50.0, 230.0, 30.0) * (0.6 + 0.4 * vn(vec2(u * 0.05, v * 0.6))); // rubber where they touch down
            c = a;
            float m = line(av, ${f(RUNWAY.half - 1)}, 0.9, pxV); // edge lines
            m = max(m, line(from, 1.5, 1.8, pxU) * step(av, ${f(RUNWAY.half - 1)})); // threshold bars
            // piano keys
            float k = (av - 1.5) / 3.0;
            m = max(m, band(from, 4.0, ${f(4 + RUNWAY.keys)}, pxU) * band(fract(k), 0.0, 0.6, pxV / 3.0) * step(0.0, k) * step(k, 6.0));
            // the numbers: 02 read landing northward (up +u, right -v), 20 read landing southward (up -u, right +v)
            float nb = ${f(4 + RUNWAY.keys + 6)};
            if (from > nb && from < nb + 12.0) {
              vec2 q = u - U0 < U1 - u ? vec2(-v, u - U0 - nb) : vec2(v, U1 - u - nb);
              bool south = u - U0 < U1 - u;
              vec2 p = q / 6.0; // characters 6 m wide, 12 tall
              float dl = digit(p - vec2(-7.0 / 6.0, 0.0), south ? 0.0 : 1.0, px / 6.0), dr = digit(p - vec2(1.0 / 6.0, 0.0), south ? 1.0 : 0.0, px / 6.0);
              m = max(m, max(dl, dr));
            }
            // aiming points and touchdown bars
            m = max(m, band(from, 75.0, 97.0, pxU) * band(av, 5.0, 9.0, pxV));
            m = max(m, band(from, 45.0, 56.0, pxU) * (band(av, 5.0, 5.9, pxV) + band(av, 6.6, 7.5, pxV) + band(av, 8.2, 9.1, pxV)));
            m = max(m, band(from, 120.0, 131.0, pxU) * (band(av, 5.0, 5.9, pxV) + band(av, 6.6, 7.5, pxV)));
            // the centre line, dashed, between the numbers
            m = max(m, line(v, 0.0, 0.9, pxV) * step(fract(u / 25.0), 0.6) * step(nb + 20.0, from));
            c = mix(c, PAINT, min(m, 1.0) * fine * (0.85 + 0.15 * vn(vXZ * 0.7)));
          }
        }
      }
    }
    diffuseColor.rgb = c;
  }
`

function groundMaterial() {
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.92, metalness: 0, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 })
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 aUV; attribute vec3 aM; varying vec2 vUV; varying vec3 vM; varying vec2 vXZ;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvUV = aUV; vM = aM; vXZ = position.xz;')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\n' + GROUND_FUNCS)
      .replace('#include <color_fragment>', '#include <color_fragment>\n' + GROUND_FRAG)
  }
  mat.customProgramCacheKey = () => 'airport-ground'
  return mat
}

function airportGround() {
  const STEP = 3, U0 = -170, U1 = 720, V0 = -60, V1 = 190
  const W = Math.round((U1 - U0) / STEP) + 1, H = Math.round((V1 - V0) / STEP) + 1
  const index = new Int32Array(W * H).fill(-1), keep = new Uint8Array(W * H)
  const pos = [], aUV = [], aM = [], idx = [], fr = {}
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const u = U0 + i * STEP, v = V0 + j * STEP, p = airToWorld(u, v)
    const rd = runwayDist(p.x, p.z)
    if (rd > 160) continue
    const n = bayDist(p.x, p.z)
    if (n < QUAY.back - 9) continue
    const a = aterroAt(p.x, p.z, 60, fr)
    const rg = a ? Math.abs(a.s) - aterroReach(Math.max(0, a.t)).half : 99
    index[j * W + i] = pos.length / 3
    keep[j * W + i] = rd < 150 && n > QUAY.back - 0.3 && rg > 0.4 ? 1 : 0
    pos.push(p.x, terrainAt(p.x, p.z) + 0.05, p.z)
    aUV.push(u, v)
    aM.push(n, rd, rg)
  }
  for (let j = 0; j < H - 1; j++) for (let i = 0; i < W - 1; i++) {
    const a = j * W + i, b = a + 1, c = a + W, d = c + 1
    if (index[a] < 0 || index[b] < 0 || index[c] < 0 || index[d] < 0) continue
    if (!(keep[a] || keep[b] || keep[c] || keep[d])) continue
    // the frame is mirrored relative to x / z (V = U turned clockwise), so wind the other way
    idx.push(index[a], index[b], index[c], index[b], index[d], index[c])
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  geo.setAttribute('aUV', new THREE.Float32BufferAttribute(aUV, 2))
  geo.setAttribute('aM', new THREE.Float32BufferAttribute(aM, 3))
  geo.setIndex(idx)
  geo.computeVertexNormals()
  const mesh = new THREE.Mesh(geo, groundMaterial())
  mesh.receiveShadow = true
  return mesh
}

// ---- the airliner ----
/** An airliner facing +z, its wheels on y 0: white, the airline's colour (instance colour) on the fin, the engines and a
 *  cheatline; window rows, nav and landing lights that glow at night. `gear` apart, for the one that retracts it. */
export function planeGeometry() {
  const P = PLANE, Y = P.axis
  const parts = []
  const prof = [[0, -17], [0.35, -16.6], [0.9, -15.2], [1.55, -12.5], [1.95, -9], [1.95, 10], [1.86, 12.4], [1.55, 14.6], [1.0, 16.2], [0.3, 16.9], [0, 17]]
  parts.push(part(new THREE.LatheGeometry(prof.map(([r, z]) => new THREE.Vector2(r, z)), 14).rotateX(Math.PI / 2), WHITE, 0, { y: Y }))
  for (const s of [-1, 1]) {
    parts.push(part(box(0.06, 0.32, 21), 0x6b5d45, GLOW, { x: s * 1.92, y: Y + 0.55, z: 1.2 })) // the windows
    parts.push(part(box(0.06, 0.26, 26), WHITE, 1, { x: s * 1.9, y: Y - 0.25, z: 0 })) // the cheatline
    parts.push(part(box(0.06, 1.3, 0.75), 0xdedede, 0, { x: s * 1.93, y: Y - 0.05, z: 11.6 })) // the front doors
  }
  parts.push(part(box(2.2, 0.45, 0.9), 0x1a2028, 0, { y: Y + 0.95, z: 15.3, rx: -0.5 })) // the cockpit windows
  // the wings: swept, a little dihedral, winglets in the airline's colour
  const wing = new THREE.Shape()
  wing.moveTo(0, 3.2); wing.lineTo(16, -5.4); wing.lineTo(16, -7.0); wing.lineTo(0, -3.4); wing.closePath()
  for (const s of [-1, 1]) {
    const g = new THREE.ExtrudeGeometry(wing, { depth: 0.32, bevelEnabled: false }).rotateX(Math.PI / 2).translate(0, 0.16, 0)
    if (s < 0) g.scale(-1, 1, 1)
    g.rotateZ(s * 0.08)
    parts.push(part(g, 0xdcdee0, 0, { y: Y - 1.35 }))
    parts.push(part(box(0.18, 1.6, 1.4), WHITE, 1, { x: s * 16.1, y: Y - 1.35 + 16 * 0.08 + 0.7, z: -6.4, rz: -s * 0.15 }))
    // the engine under it, on its pylon
    parts.push(part(new THREE.CylinderGeometry(0.95, 0.85, 4.2, 12).rotateX(Math.PI / 2), WHITE, 1, { x: s * 5.6, y: Y - 2.0, z: 1.8 }))
    parts.push(part(new THREE.CircleGeometry(0.8, 12), 0x23262a, 0, { x: s * 5.6, y: Y - 2.0, z: 3.92 }))
    parts.push(part(box(0.3, 0.9, 3.0), 0xdcdee0, 0, { x: s * 5.6, y: Y - 1.2, z: 0.6 }))
    // lights: nav (red to port, +x; green to starboard), landing lights at the roots
    parts.push(part(box(0.25, 0.25, 0.25), s > 0 ? 0xff3020 : 0x30ff60, GLOW, { x: s * 16.2, y: Y - 1.35 + 1.28, z: -5.6 }))
    parts.push(part(box(0.35, 0.2, 0.2), 0xfff4d8, GLOW, { x: s * 2.4, y: Y - 1.45, z: 2.8 }))
  }
  // the fin and the tailplane
  const fin = new THREE.Shape()
  fin.moveTo(-10.6, 0); fin.lineTo(-17.3, 0); fin.lineTo(-17.9, 6.4); fin.lineTo(-15.6, 6.4); fin.closePath()
  parts.push(part(new THREE.ExtrudeGeometry(fin, { depth: 0.34, bevelEnabled: false }).translate(0, 0, -0.17).rotateY(-Math.PI / 2), WHITE, 1, { y: Y + 1.2 }))
  const tp = new THREE.Shape()
  tp.moveTo(0, -12.6); tp.lineTo(6.2, -16.0); tp.lineTo(6.2, -17.2); tp.lineTo(0, -16.6); tp.closePath()
  for (const s of [-1, 1]) {
    const g = new THREE.ExtrudeGeometry(tp, { depth: 0.22, bevelEnabled: false }).rotateX(Math.PI / 2)
    if (s < 0) g.scale(-1, 1, 1)
    parts.push(part(g, 0xdcdee0, 0, { y: Y + 0.5 }))
  }
  parts.push(part(box(0.3, 0.3, 0.3), 0xff2a1a, GLOW, { y: Y + P.r + 0.1, z: -2 })) // the beacon
  // the belly fairing where the wings meet it
  parts.push(part(box(3.2, 1.0, 9), 0xe6e6e6, 0, { y: Y - 1.6, z: -0.2 }))
  const body = mergeGeometries(parts.map((g) => (g.index ? g.toNonIndexed() : g)))
  // the landing gear
  const gp = []
  gp.push(part(cyl(0.12, Y - 1.2, 6), 0x9a9ea2, 0, { y: (Y - 1.2) / 2, z: 12.2 }))
  for (const s of [-1, 1]) gp.push(part(cyl(0.38, 0.28, 10).rotateZ(Math.PI / 2), 0x1d1f21, 0, { x: s * 0.22, y: 0.38, z: 12.2 }))
  for (const s of [-1, 1]) {
    gp.push(part(cyl(0.16, Y - 1.4, 6), 0x9a9ea2, 0, { x: s * 3.8, y: (Y - 1.4) / 2 + 0.3, z: -1.2 }))
    for (const w of [-0.35, 0.35]) gp.push(part(cyl(0.58, 0.4, 12).rotateZ(Math.PI / 2), 0x1d1f21, 0, { x: s * 3.8 + w, y: 0.58, z: -1.2 }))
  }
  return { body, gear: mergeGeometries(gp) }
}

function sign() {
  const tex = canvasTexture(1024, 96, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h)
    ctx.fillStyle = '#ffffff'
    ctx.font = 'bold 64px Helvetica, Arial, sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText('AEROPORTO SANTOS DUMONT', w / 2, h / 2 + 4)
  }, { repeat: false })
  return new THREE.MeshBasicMaterial({ map: tex, transparent: true, alphaTest: 0.4, toneMapped: false, color: new THREE.Color(1.6, 1.6, 1.6), side: THREE.DoubleSide, forceSinglePass: true })
}

export function airportMeshes(P) {
  const matte = builder(), glass = builder(), lights = builder(), signs = []
  const Y = AIR.y
  const ryU = airYaw(Math.PI / 2) // a box's local x along u, z along v
  const at = (u, v) => { const p = airToWorld(u, v); return [p.x, p.z] }
  const bx = (b, u0, u1, v0, v1, y0, y1, color, light) => { const [x, z] = at((u0 + u1) / 2, (v0 + v1) / 2); b.box(x, z, Math.abs(u1 - u0), Math.abs(v1 - v0), Y + y0, Y + y1, ryU, color, light) }
  const add = (b, g, u, v, y, color, light) => { const [x, z] = at(u, v); b.add(g.rotateY(ryU).translate(x, Y + y, z), color, light) }

  // ---- the terminal: a long low block, glass all along the apron, a concrete band of brise-soleil above, the roof slab
  // out over both faces, a canopy over the landside sidewalk ----
  {
    const T = TERMINAL
    bx(matte, T.u0, T.u1, T.v0 + 0.6, T.v1 - 0.6, 0, 0.6, '#9c968a')
    bx(glass, T.u0 + 0.3, T.u1 - 0.3, T.v0 + 0.3, T.v1 - 0.3, 0.6, 5.4, '#5f7682', WARM)
    bx(matte, T.u0, T.u1, T.v0, T.v1, 5.4, 6.0, CONCRETE)
    bx(glass, T.u0 + 0.3, T.u1 - 0.3, T.v0 + 0.3, T.v1 - 0.3, 6.0, 10.8, '#3a4a55', WARM)
    for (let u = T.u0 + 1; u < T.u1; u += 2.2) for (const v of [T.v0, T.v1]) bx(matte, u - 0.15, u + 0.15, v - 0.9, v + 0.9, 6.0, 10.8, WHITEWASH) // fins
    for (let u = T.u0; u <= T.u1; u += 8) for (const v of [T.v0 + 0.4, T.v1 - 0.4]) bx(matte, u - 0.35, u + 0.35, v - 0.35, v + 0.35, 0, 5.4, CONCRETE)
    bx(matte, T.u0 - 2, T.u1 + 2, T.v0 - 2.5, T.v1 + 2.5, 10.8, T.H, WHITEWASH)
    // the landside canopy on slender columns
    bx(matte, T.u0, T.u1, T.v1, T.v1 + 6.4, 5.0, 5.4, WHITEWASH)
    for (let u = T.u0 + 6; u < T.u1; u += 12) add(matte, new THREE.CylinderGeometry(0.22, 0.22, 5.0, 8), u, T.v1 + 4.6, 2.5, '#d0ccc4')
    // the signs on the roof's landside edge, and the departures board glow
    for (const k of [0, 1]) {
      const [x0, z0] = at(T.u0 + 30 + k * 120, T.v1 + 2.62), [x1, z1] = at(T.u0 + 90 + k * 120, T.v1 + 2.62)
      const g = quad([x1, Y + T.H + 0.2, z1], [x0, Y + T.H + 0.2, z0], [x0, Y + T.H + 3.2, z0], [x1, Y + T.H + 3.2, z1])
      signs.push(g)
    }
  }
  // the jet bridges: a rotunda by the terminal, the tunnel sloping out to the airliner's front door
  STANDS.u.forEach((s, i) => {
    if (!STANDS.bridge[i]) return
    const T = TERMINAL, doorU = s - PLANE.r - 0.4, doorV = STANDS.nose - 5.6
    bx(matte, s - 11.5, s - 8.5, T.v0 - 3, T.v0, 0, 6.8, '#d8d4cc')
    add(matte, new THREE.CylinderGeometry(1.8, 1.8, 3.0, 10), s - 10, T.v0 - 4.5, 5.0, '#d8d4cc')
    const [ax, az] = at(s - 10, T.v0 - 4.5), [bx2, bz] = at(doorU - 1.3, doorV)
    const len = Math.hypot(bx2 - ax, bz - az), ry = Math.atan2(-(bz - az), bx2 - ax)
    matte.box((ax + bx2) / 2, (az + bz) / 2, len, 2.6, Y + 3.8, Y + 6.4, ry, '#cfcac0')
    glass.box((ax + bx2) / 2, (az + bz) / 2, len - 1, 2.64, Y + 5.2, Y + 5.8, ry, GLASS, WARM)
    const lx = ax + (bx2 - ax) * 0.7, lz = az + (bz - az) * 0.7
    matte.box(lx, lz, 0.4, 2.2, Y, Y + 3.8, ry, '#5d6064')
    matte.box(lx, lz, 1.2, 2.6, Y, Y + 0.7, ry, '#2a2c2e')
  })
  // the control tower
  {
    const [x, z] = at(TOWER.u, TOWER.v), H = TOWER.H
    matte.add(new THREE.CylinderGeometry(2.2, 2.8, H, 12).translate(x, Y + H / 2, z), CONCRETE)
    matte.add(new THREE.CylinderGeometry(4.6, 3.0, 1.6, 8).translate(x, Y + H + 0.8, z), WHITEWASH)
    glass.add(new THREE.CylinderGeometry(4.8, 4.3, 3.4, 8, 1, true).translate(x, Y + H + 3.3, z), '#2b4150', '#9fd0c8')
    matte.add(new THREE.CylinderGeometry(5.2, 5.2, 0.5, 8).translate(x, Y + H + 5.25, z), WHITEWASH)
    matte.add(new THREE.CylinderGeometry(0.1, 0.1, 5, 4).translate(x, Y + H + 8, z), '#d0d0d0')
    lights.add(new THREE.BoxGeometry(0.35, 0.35, 0.35).translate(x, Y + H + 10.6, z), '#ff3a2a', '#ff3a2a')
    matte.box(x, z + 0, 9, 7, Y, Y + 4.2, ryU, '#d9d4c8') // its base building
  }
  // the hangars: walls, a barrel roof, the doors facing the taxiway
  for (const h of HANGARS) {
    bx(matte, h.u - h.L / 2, h.u + h.L / 2, h.v - h.D / 2, h.v + h.D / 2, 0, h.H - 3, '#d8d6cf')
    const roof = new THREE.CylinderGeometry(h.L / 2 + 0.6, h.L / 2 + 0.6, h.D + 0.8, 16, 1, false, -Math.PI / 2, Math.PI).rotateX(Math.PI / 2).scale(1, 3 / (h.L / 2), 1)
    add(matte, roof, h.u, h.v, h.H - 3, '#9aa3a8')
    bx(matte, h.u - h.L / 2 + 2, h.u + h.L / 2 - 2, h.v - h.D / 2 - 0.1, h.v - h.D / 2, 0.2, h.H - 3.6, '#7e8a90')
    for (let u = h.u - h.L / 2 + 2 + (h.L - 4) / 6; u < h.u + h.L / 2 - 2.5; u += (h.L - 4) / 6) bx(matte, u - 0.1, u + 0.1, h.v - h.D / 2 - 0.2, h.v - h.D / 2, 0.2, h.H - 3.6, '#5d676c')
  }
  // a windsock by the runway
  {
    const [x, z] = at(470, 30)
    matte.add(new THREE.CylinderGeometry(0.08, 0.1, 6, 6).translate(x, Y + 3, z), '#e0e0e0')
    matte.add(new THREE.ConeGeometry(0.5, 3.4, 8, 1, true).rotateZ(Math.PI / 2).rotateY(0.8).translate(x + 1.2, Y + 5.6, z - 1.0), '#ff6a1a')
  }
  // the fence: posts, three wires, the barbed arms leaning out
  {
    const pts = P.fence.filter(([u]) => u < TERMINAL.u0 - 0.5 || u > TERMINAL.u1 + 0.5)
    for (let i = 0; i < pts.length; i++) {
      const [u, v] = pts[i], [x, z] = at(u, v), gy = terrainAt(x, z)
      if (i % 2 === 0) {
        matte.box(x, z, 0.08, 0.08, gy - 0.2, gy + FENCE.H, ryU, '#6b7074')
        matte.box(x, z, 0.06, 0.6, gy + FENCE.H - 0.1, gy + FENCE.H + 0.3, ryU, '#6b7074')
      }
      const nx = pts[i + 1]
      if (!nx || nx[0] - u > 2.5) continue
      const [x1, z1] = at(nx[0], nx[1]), len = Math.hypot(x1 - x, z1 - z), ry = Math.atan2(-(z1 - z), x1 - x), gy1 = terrainAt(x1, z1)
      for (const h of [0.15, 1.3, FENCE.H - 0.05]) matte.box((x + x1) / 2, (z + z1) / 2, len, 0.04, (gy + gy1) / 2 + h - 0.02, (gy + gy1) / 2 + h + 0.02, ry, '#7a7f83')
      // the chain link between, as a dark grey mesh panel
      glass.box((x + x1) / 2, (z + z1) / 2, len, 0.02, (gy + gy1) / 2 + 0.15, (gy + gy1) / 2 + FENCE.H - 0.05, ry, '#5c6266')
    }
  }
  // the floodlight masts over the apron
  for (const m of P.masts) {
    matte.add(new THREE.CylinderGeometry(0.25, 0.45, 24, 8).translate(m.x, Y + 12, m.z), '#9a9ea2')
    for (let k = 0; k < 4; k++) lights.add(new THREE.BoxGeometry(1.0, 0.5, 0.35).rotateY(ryU).translate(m.x + Math.cos(k) * 0.6, Y + 24, m.z + Math.sin(k) * 0.6), '#e8e6dc', '#ffe6b8')
  }

  // ---- the lights: runway edges, thresholds (green in, red out), taxiway edges in blue, approach lights over the water ----
  const lamp = (u, v, color, h = 0.35, s = 0.3) => { const [x, z] = at(u, v); lights.add(new THREE.BoxGeometry(s, s, s).translate(x, Y + h, z), color, color) }
  for (let u = RUNWAY.u0; u <= RUNWAY.u1; u += 30) for (const s of [-1, 1]) lamp(u, s * (RUNWAY.half + 1.5), '#fff2d0')
  for (let v = -RUNWAY.half + 1; v <= RUNWAY.half - 1; v += 3) { lamp(RUNWAY.u0 - 0.5, v, '#3dff6a'); lamp(RUNWAY.u1 + 0.5, v, '#ff3b2a') }
  for (let u = TAXIWAY.u0; u <= TAXIWAY.u1; u += 20) for (const s of [-1, 1]) {
    const v = TAXIWAY.v + s * (TAXIWAY.half + 0.8)
    if (v > TAXIWAY.v && u > APRONS[0].u0 && u < APRONS[0].u1) continue
    if (v > TAXIWAY.v && u > APRONS[1].u0 && u < APRONS[1].u1) continue
    lamp(u, v, '#3a6bff')
  }
  for (const [cu, dir] of [[TAXIWAY.u1, 1], [TAXIWAY.u0, -1]]) for (let k = 1; k < 8; k++) {
    const th = (k / 8) * Math.PI
    for (const r of [TAXIWAY.r + TAXIWAY.half + 0.8]) lamp(cu + dir * Math.sin(th) * r, TAXIWAY.r - Math.cos(th) * r, '#3a6bff')
  }
  for (const [u0, dir] of [[RUNWAY.u0 - RUNWAY.blast, -1], [RUNWAY.u1 + RUNWAY.blast, 1]]) {
    for (let k = 0; k < 6; k++) {
      const u = u0 + dir * (14 + k * 18), [x, z] = at(u, 0)
      const wet = bayDist(x, z) < -QUAY.wall
      if (wet) matte.add(new THREE.CylinderGeometry(0.2, 0.2, 6, 6).translate(x, Y - 2.6, z), '#8c8f92')
      matte.box(x, z, 0.25, k === 2 ? 22 : 9, Y + 0.25, Y + 0.45, ryU, '#8c8f92')
      for (let v = -(k === 2 ? 10 : 4); v <= (k === 2 ? 10 : 4); v += 1.6) lamp(u, v, '#fff4dc', 0.6, 0.32)
    }
  }

  // a tug and a train of baggage carts by each airliner
  for (const p of P.planes) {
    const s = STANDS.u[p.stand]
    bx(matte, s + 5, s + 7.2, STANDS.nose - 20, STANDS.nose - 16, 0, 1.6, '#f2c230')
    for (let k = 0; k < 3; k++) bx(matte, s + 6, s + 7.6, STANDS.nose - 26 - k * 3, STANDS.nose - 23.8 - k * 3, 0.3, 1.5, '#7f868a')
  }

  const objects = [airportGround(), matte.mesh(nightMaterial({ side: THREE.DoubleSide })), glass.mesh(nightMaterial({ roughness: 0.2, metalness: 0.45 }), { cast: false }), lights.mesh(nightMaterial({}, 0.15), { cast: false })]
  objects.push(new THREE.Mesh(mergeGeometries(signs), sign()))
  // the airliners at the stands
  const plane = planeGeometry(), props = propMaterial()
  const items = P.planes.map((p) => ({ x: p.x, y: p.y, z: p.z, ry: p.ry, sx: 1, sy: 1, sz: 1, c: p.c }))
  objects.push(makeInstanced(plane.body, props, items), makeInstanced(plane.gear, props, items, { cast: false }))
  return objects
}

/** The flying airliner: an instanced mesh of one each for the body and the gear, posed by Landmarks.jsx. */
export function flyerMeshes() {
  const plane = planeGeometry(), props = propMaterial()
  const one = [{ x: 0, y: -100, z: 0, ry: 0, sx: 1, sy: 1, sz: 1, c: 0xe0612a }]
  const body = makeInstanced(plane.body, props, one, { cast: false }), gear = makeInstanced(plane.gear, props, one, { cast: false })
  body.frustumCulled = false
  gear.frustumCulled = false
  return { body, gear }
}
