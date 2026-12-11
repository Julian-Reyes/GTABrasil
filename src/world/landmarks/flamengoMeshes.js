// Draws Flamengo and Botafogo (flamengo.js). The Aterro's ground is one mesh over its footprint, a 3 m lattice draped
// on the terrain, painted in the fragment shader from each point's place in the Aterro's frame (t along, s across, n in
// from the shore) by the same layout as aterroSurface(): the road with its lanes, the median and kerbs, Burle Marx's
// paths over mown lawns, the pitches, the forecourts, the calçadão and the red bike path; the park stops at the city's
// sidewalks (a per-vertex distance), at the beach's sand, Morro da Viúva's slope and the airport. Then the structures:
// the lamp towers, the footbridges, the MAM on its leaning frames, the Monumento aos Pracinhas, the Igreja da Glória
// with its terrace and stair, the marina's pontoons; instanced: the boats, goals, benches and lamps.
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { aterroLine, aterroAt, aterroReach, bayDist, bayShore, SHORE, runwayDist, heightAt, CITY, cityCols, cityRows } from '../terrain.js'
import { terrainAt } from '../terrainGrid.js'
import { blockSites } from '../buildings.js'
import { roadHalfNS, roadHalfEW, SIDEWALK } from '../streetGrid.js'
import { makeInstanced } from '../instancing.js'
import { propMaterial, part, box, cyl, WHITE } from '../propParts.js'
import { benchGeo, parkLampGeo } from '../parkMeshes.js'
import { TYRE_WEAR_GLSL } from '../ground/groundShader.js'
import { patchWetGround } from '../ground/wetGround.js'
import { builder, nightMaterial, figure, GLASS, WARM, IRON } from './build.js'
import { PATHS, BRIDGES, BRIDGE, bridgeBand, CROSSINGS, CROSSING, PITCHES, PLAZAS, PROMENADE, MAM, PRACINHAS, MARINA, TOWER } from './flamengo.js'

const CONCRETE = '#b8b2a6', WHITEWASH = '#f2efe6', GRANITE = '#9a948a', TILE = '#a8573a', DARK = '#2b2a28'
const f = (v) => (Number.isInteger(v) ? v.toFixed(1) : String(v))

// ---- the ground ----

/** Metres from (x, z) to the nearest city sidewalk's outer edge (negative on it or the blocks inside it). */
function cityGap(x, z, kind) {
  const c = Math.floor((x - CITY.x0) / CITY.cell), r = Math.floor((z - CITY.z0) / CITY.cell)
  let best = 60
  for (let rr = r - 2; rr <= r + 2; rr++) for (let cc = c - 2; cc <= c + 2; cc++) {
    if (cc < 0 || rr < 0 || cc >= cityCols || rr >= cityRows || !kind[rr * cityCols + cc]) continue
    const x0 = CITY.x0 + cc * CITY.cell, x1 = x0 + CITY.cell, z0 = CITY.z0 + rr * CITY.cell, z1 = z0 + CITY.cell
    const dx = Math.max(x0 - x, 0, x - x1), dz = Math.max(z0 - z, 0, z - z1)
    const hx = roadHalfNS(x < x0 ? cc : cc + 1) + SIDEWALK, hz = roadHalfEW(z < z0 ? rr : rr + 1) + SIDEWALK
    let d
    // past a corner: the junction's square is paved, and the street running on along either side
    if (dx > 0 && dz > 0) d = dx < hx && dz < hz ? -Math.min(hx - dx, hz - dz) : dx < hx ? dz - hz : dz < hz ? dx - hx : Math.hypot(dx - hx, dz - hz)
    else if (dx > 0) d = dx - hx
    else if (dz > 0) d = dz - hz
    else d = -Math.min(x - x0, x1 - x, z - z0, z1 - z) - Math.max(hx, hz)
    best = Math.min(best, d)
  }
  return best
}

const AREA_VERT = /* glsl */ `
  attribute vec3 aA; // t, s, n
  attribute vec3 aB; // road half width, park reach, city gap
  attribute vec3 aC; // quay, airport's side, Viúva's slope
  varying vec3 vA; varying vec3 vB; varying vec3 vC; varying vec2 vXZ;
`
const AREA_FUNCS = /* glsl */ `
  varying vec3 vA; varying vec3 vB; varying vec3 vC; varying vec2 vXZ;
  uniform vec4 uPlazas[${PLAZAS.length}];
  uniform vec4 uPitches[${PITCHES.length}];
  uniform float uBridges[${BRIDGES.length}];
  uniform float uCrossings[${CROSSINGS.length}];
  float h12(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
  float vn(vec2 p) { vec2 i = floor(p), u = fract(p); u = u * u * (3.0 - 2.0 * u);
    return mix(mix(h12(i), h12(i + vec2(1.0, 0.0)), u.x), mix(h12(i + vec2(0.0, 1.0)), h12(i + vec2(1.0, 1.0)), u.x), u.y); }
  float line(float x, float c, float w, float px) { float lw = max(w, px);
    return (1.0 - smoothstep(lw * 0.5 - px * 0.5, lw * 0.5 + px * 0.5, abs(x - c))) * min(1.0, w / px); }
  float dashes(float along, float period, float on, float px) { return mix(step(1.0 - on, fract(along / period)), on, smoothstep(period * 0.2, period * 0.5, px)); }
  float stones(vec2 p, float px) {
    float grain = 1.0 - smoothstep(0.012, 0.04, px);
    if (grain <= 0.0) return 1.0;
    vec2 sp = p / 0.11; sp.y += h12(vec2(floor(sp.x), 3.0));
    vec2 e = fract(sp); float edge = min(min(e.x, 1.0 - e.x), min(e.y, 1.0 - e.y));
    return 1.0 + (0.18 * (h12(floor(sp)) - 0.5) - 0.28 * (1.0 - smoothstep(0.0, 0.2, edge))) * grain;
  }
  vec3 asphalt(vec2 p, float px) {
    vec3 c = vec3(0.125, 0.123, 0.13) * (0.88 + 0.24 * vn(p * 0.15));
    return c * (1.0 + 0.22 * (h12(floor(p * 30.0)) - 0.5) * (1.0 - smoothstep(0.01, 0.04, px)));
  }
  vec3 lawn(vec2 w, vec2 ts, float px) {
    vec3 c = vec3(0.16, 0.30, 0.08) * (0.82 + 0.3 * vn(w * 0.05)) * (0.92 + 0.14 * vn(w * 0.6));
    c = mix(c, vec3(0.34, 0.33, 0.14), smoothstep(0.62, 0.8, vn(w * 0.021 + 7.0)) * 0.55); // dry patches
    c *= 1.0 + 0.05 * sign(sin(ts.x * 0.52)) * (1.0 - smoothstep(0.05, 0.3, px)); // the mower's stripes
    return c * (1.0 + 0.1 * (h12(floor(w * 14.0)) - 0.5) * (1.0 - smoothstep(0.02, 0.06, px)));
  }
  float pathS(float side, float base, float amp, float wave, float ph, float t, float hw) {
    return side * (hw + base + amp * sin(t / wave * 6.2831853 + ph));
  }
`
const AREA_FRAG = /* glsl */ `
  {
    float t = vA.x, s = vA.y, n = vA.z, hw = vB.x, park = vB.y, gap = vB.z;
    float as = abs(s);
    vec2 ts = vec2(t, s);
    float px = max(fwidth(t), fwidth(s));
    float pxS = length(vec2(dFdx(s), dFdy(s))), pxT = length(vec2(dFdx(t), dFdy(t)));
    float fine = 1.0 - smoothstep(4.0, 9.0, pxS);
    vec3 PAINT = vec3(0.74, 0.74, 0.70), YELLOW = vec3(0.78, 0.6, 0.12), STONE = vec3(0.64, 0.62, 0.57), BLACK = vec3(0.06, 0.06, 0.07);
    vec3 c;
    float paving = 0.0, fromKerb = 10.0, dryTracks = 0.0;
    // the crossings: how far along from the nearest, and which side of it the traffic comes from
    float xc = 1e5;
    for (int i = 0; i < ${CROSSINGS.length}; i++) { float d = t - uCrossings[i]; if (abs(d) < abs(xc)) xc = d; }
    if (as < hw) {
      if (as < 2.0 && hw > 9.0 && abs(xc) > ${f(CROSSING.half + 0.5)}) {
        // the median: a strip of grass between low kerbs
        c = lawn(vXZ, ts, px);
        c = mix(c, vec3(0.55, 0.54, 0.51), 1.0 - smoothstep(0.25, 0.3 + px, 2.0 - as));
      } else {
        c = asphalt(vXZ, px);
        paving = 1.0;
        fromKerb = hw - as;
        float m;
        if (hw > 9.0) {
          // a carriageway each way: solid lines at its edges, lanes dashed between
          float lv = as - 2.0, w = hw - 2.0, lane = (w - 0.8) / 3.0;
          if (uWet > 0.0) {
            if (lv > 0.0) fromKerb = min(fromKerb, lv);
            dryTracks = tyreWear(lv - 0.4, lane, pxS) * step(0.4, lv) * step(lv, w - 0.4);
          }
          m = max(line(lv, 0.35, 0.14, pxS), line(lv, w - 0.35, 0.14, pxS));
          m = max(m, max(line(lv, 0.4 + lane, 0.12, pxS), line(lv, 0.4 + lane * 2.0, 0.12, pxS)) * dashes(t, 8.0, 0.38, pxT));
          // at a crossing: no lane lines over it, the zebra across the whole road, the stop line before it
          float zone = abs(xc) < ${f(CROSSING.stop + 0.3)} ? 1.0 : 0.0;
          m *= 1.0 - zone * step(0.0, lv);
          float zebra = (1.0 - smoothstep(${f(CROSSING.half)} - px, ${f(CROSSING.half)}, abs(xc))) * step(0.5, fract(s / 1.0 + 0.25));
          float stopL = line(xc * sign(s), ${f(-CROSSING.stop)}, 0.4, pxT) * step(2.0, as) * step(as, hw - 0.3);
          m = max(m, max(zebra, stopL));
          c = mix(c, PAINT, m * fine);
        } else {
          if (uWet > 0.0) dryTracks = tyreWear(as, hw, pxS);
          // narrowing to a street at its ends: a lane each way, a double yellow line between
          m = max(line(as, 0.18, 0.1, pxS), line(as, hw - 0.35, 0.12, pxS) * 0.9);
          c = mix(c, as < 0.4 ? YELLOW : PAINT, m * fine);
        }
        paving *= 1.0 - 0.65 * m * fine;
      }
    } else if (as < hw + 0.4) {
      paving = 0.75;
      c = vec3(0.55, 0.54, 0.51) * (0.92 + 0.12 * h12(floor(vec2(t / 0.9, s))));
    } else {
      if (as > park + 6.0 || gap < 0.0 || (vC.y < 150.0 && s > 0.0)) discard;
      float c0 = vC.x > 0.5 ? ${f(PROMENADE.quay.c0)} : ${f(PROMENADE.beach.c0)};
      float c1 = vC.x > 0.5 ? ${f(PROMENADE.quay.c1)} : ${f(PROMENADE.beach.c1)};
      float b1 = vC.x > 0.5 ? ${f(PROMENADE.quay.b1)} : ${f(PROMENADE.beach.b1)};
      if (n < c0) discard;
      if (n < c1) {
        paving = 0.95;
        // the calçadão: white stone, a black band of Burle Marx's curves along it
        float w = n - c0 - (c1 - c0) * 0.5 + 1.2 * sin(t * 0.55);
        float ink = 1.0 - smoothstep(0.5, 0.5 + px * 2.0, abs(w));
        c = mix(STONE, BLACK, ink * (1.0 - smoothstep(0.2, 0.8, px))) * stones(ts, px);
      } else if (n < b1) {
        paving = 0.8;
        c = vec3(0.40, 0.11, 0.08) * (0.9 + 0.2 * vn(vXZ * 0.3));
        c = mix(c, PAINT, line(n, (c1 + b1) * 0.5, 0.1, pxS) * dashes(t, 2.0, 0.5, pxT) * fine);
      } else {
        if (vC.z > 0.5) discard;
        c = lawn(vXZ, ts, px);
        float done = 0.0;
        for (int i = 0; i < ${PLAZAS.length}; i++) {
          vec4 q = uPlazas[i];
          if (done < 0.5 && t > q.x && t < q.y && s > q.z && s < q.w) {
            done = 1.0;
            if (i == 1) {
              // the MAM's garden: Burle Marx's waves of lawn and stone
              float wv = sin(t * 0.32 + 1.6 * sin(s * 0.18));
              c = wv > 0.15 ? STONE * stones(ts, px) : wv > -0.25 ? vec3(0.12, 0.12, 0.13) * stones(ts, px) : c;
              paving = 0.8 * step(-0.25, wv);
            } else {
              paving = 0.8;
              vec2 g = fract(ts / 1.5);
              c = vec3(0.6, 0.58, 0.54) * (0.9 + 0.1 * h12(floor(ts / 1.5))) * (1.0 - 0.25 * (1.0 - smoothstep(0.0, 0.05, min(min(g.x, 1.0 - g.x), min(g.y, 1.0 - g.y)))) * (1.0 - smoothstep(0.03, 0.1, px)));
            }
          }
        }
        for (int i = 0; i < ${PITCHES.length}; i++) {
          vec4 q = uPitches[i];
          if (done < 0.5 && t > q.x && t < q.y && s > q.z && s < q.w) {
            done = 1.0;
            float u = t - q.x, v = s - q.z, L = q.y - q.x, W = q.w - q.z;
            c = vec3(0.13, 0.36, 0.12) * (1.0 + 0.07 * sign(sin(u * 0.75)));
            float m = max(max(line(u, 1.0, 0.12, pxT), line(u, L - 1.0, 0.12, pxT)), max(line(v, 1.0, 0.12, pxS), line(v, W - 1.0, 0.12, pxS)));
            m *= step(0.9, u) * step(u, L - 0.9) * step(0.9, v) * step(v, W - 0.9);
            m = max(m, line(u, L * 0.5, 0.12, pxT) * step(1.0, v) * step(v, W - 1.0));
            m = max(m, line(length(vec2(u - L * 0.5, v - W * 0.5)), 4.0, 0.12, px));
            float ga = step(abs(v - W * 0.5), 5.0) * (line(u, 5.5, 0.12, pxT) + line(u, L - 5.5, 0.12, pxT));
            ga += (line(v, W * 0.5 - 5.0, 0.12, pxS) + line(v, W * 0.5 + 5.0, 0.12, pxS)) * (step(u, 5.5) * step(1.0, u) + step(L - 5.5, u) * step(u, L - 1.0));
            c = mix(c, PAINT, min(1.0, m + ga) * fine);
          }
        }
        if (done < 0.5) {
          float path = 0.0, pw = 3.0;
          for (int i = 0; i < ${BRIDGES.length}; i++) {
            float bt = uBridges[i];
            path = max(path, 1.0 - smoothstep(1.6, 1.6 + px, abs(t - bt)));
            // under the ramp and on from its foot (bridgeBand())
            float e0 = hw + ${f(BRIDGE.margin)}, e1 = e0 + ${f(BRIDGE.w)};
            if (t > bt - ${f(bridgeBand(0).back)} && t < bt && as > e0 - 0.6 && as < e1 + 0.6) path = 1.0;
          }
          for (int i = 0; i < ${CROSSINGS.length}; i++) path = max(path, 1.0 - smoothstep(1.6, 1.6 + px, abs(t - uCrossings[i])));
          ${PATHS.map((p) => `if (${p.side > 0 ? `n > b1 + 6.0` : 'true'}) path = max(path, 1.0 - smoothstep(${f(p.w / 2)}, ${f(p.w / 2)} + px, abs(s - pathS(${f(p.side)}, ${f(p.base)}, ${f(p.amp)}, ${f(p.wave)}, ${f(p.ph)}, t, hw))));`).join('\n          ')}
          if (path > 0.0) {
            vec3 pv = STONE * stones(vXZ, px);
            c = mix(c, pv, path);
            paving = 0.8 * path;
          }
        }
      }
    }
    diffuseColor.rgb = c;
    if (uWet > 0.0 && paving > 0.0) {
      float dampPatch = wetPatch(vXZ, px);
      vec2 gutter = wetGutter(t + step(0.0, s) * 23.0, fromKerb, px, dampPatch);
      groundWetness = paving * min(1.0, dampPatch * (1.0 - 0.65 * dryTracks) + gutter.x);
      groundPuddle = paving * gutter.y;
    }
  }
`

function areaMaterial() {
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.93, metalness: 0, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 })
  const uniforms = {
    uPlazas: { value: PLAZAS.map((q) => new THREE.Vector4(q.t0, q.t1, q.s0, q.s1)) },
    uPitches: { value: PITCHES.map((q) => new THREE.Vector4(q.t0, q.t1, q.s0, q.s1)) },
    uBridges: { value: BRIDGES.slice() },
    uCrossings: { value: CROSSINGS.slice() },
  }
  mat.onBeforeCompile = (shader, renderer) => {
    Object.assign(shader.uniforms, uniforms)
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\n' + AREA_VERT)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvA = aA; vB = aB; vC = aC; vXZ = position.xz;')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\n' + AREA_FUNCS + TYRE_WEAR_GLSL)
      .replace('#include <color_fragment>', '#include <color_fragment>\n' + AREA_FRAG)
    patchWetGround(shader, renderer)
  }
  mat.customProgramCacheKey = () => 'aterro-ground'
  return mat
}

/** The ground mesh: a 3 m lattice over everything within the park's reach of the line. */
function aterroGround() {
  const A = aterroLine(), L = A.length, STEP = 3
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity
  for (const p of A.pts) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); z0 = Math.min(z0, p.z); z1 = Math.max(z1, p.z) }
  x0 = Math.floor((x0 - 90) / STEP) * STEP; z0 = Math.floor((z0 - 90) / STEP) * STEP; x1 += 90; z1 += 90
  const W = Math.ceil((x1 - x0) / STEP) + 1, H = Math.ceil((z1 - z0) / STEP) + 1
  const index = new Int32Array(W * H).fill(-1), inside = new Uint8Array(W * H)
  const pos = [], aA = [], aB = [], aC = [], idx = []
  const { kind } = blockSites(), f0 = {}
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const x = x0 + i * STEP, z = z0 + j * STEP
    const fr = aterroAt(x, z, 92, f0)
    if (!fr || fr.t < -6 || fr.t > L + 6) continue
    const { park, half } = aterroReach(Math.max(0, Math.min(L, fr.t)))
    if (Math.abs(fr.s) > park + 9) continue
    const n = bayDist(x, z), quay = bayShore(x, z) === SHORE.quay
    if (n < (quay ? 20 : 52) && Math.abs(fr.s) > half + 3) continue
    const gap = cityGap(x, z, kind)
    const rd = runwayDist(x, z), air = rd < 150, hill = heightAt(x, z) > 4.2 ? 1 : 0
    index[j * W + i] = pos.length / 3
    inside[j * W + i] = Math.abs(fr.s) < half + 1 || (gap > -3 && !(air && fr.s > 0) && !hill) ? 1 : 0
    pos.push(x, terrainAt(x, z) + 0.05, z)
    aA.push(fr.t, fr.s, n)
    aB.push(half, park, gap)
    aC.push(quay ? 1 : 0, Math.min(rd, 999), hill)
  }
  for (let j = 0; j < H - 1; j++) for (let i = 0; i < W - 1; i++) {
    const a = j * W + i, b = a + 1, c = a + W, d = c + 1
    if (index[a] < 0 || index[b] < 0 || index[c] < 0 || index[d] < 0) continue
    if (!(inside[a] || inside[b] || inside[c] || inside[d])) continue
    idx.push(index[a], index[c], index[b], index[b], index[c], index[d])
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  geo.setAttribute('aA', new THREE.Float32BufferAttribute(aA, 3))
  geo.setAttribute('aB', new THREE.Float32BufferAttribute(aB, 3))
  geo.setAttribute('aC', new THREE.Float32BufferAttribute(aC, 3))
  geo.setIndex(idx)
  geo.computeVertexNormals()
  const mesh = new THREE.Mesh(geo, areaMaterial())
  mesh.receiveShadow = true
  return mesh
}

// ---- helpers for the structures ----

/** A beam from point A to point B (each [x, y, z]), w wide and h deep. */
function beam(b, A, B, w, h, color, light = null) {
  const a = new THREE.Vector3(...A), c = new THREE.Vector3(...B), d = c.clone().sub(a), len = d.length()
  const g = new THREE.BoxGeometry(len, h, w)
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(1, 0, 0), d.normalize())
  g.applyQuaternion(q).translate((a.x + c.x) / 2, (a.y + c.y) / 2, (a.z + c.z) / 2)
  b.add(g, color, light)
}
/** A frame at (x, z) turned ry: (u, w) → world; `box` and `add` in its terms, `y` its floor. */
function frame(b, x, z, y, ry) {
  const cs = Math.cos(ry), sn = Math.sin(ry)
  const at = (u, w) => [x + u * cs + w * sn, z - u * sn + w * cs]
  return {
    at,
    box(u0, u1, w0, w1, y0, y1, color, light) {
      const [px, pz] = at((u0 + u1) / 2, (w0 + w1) / 2)
      b.box(px, pz, Math.abs(u1 - u0), Math.abs(w1 - w0), y + y0, y + y1, ry, color, light)
    },
    add(g, u, w, y0, color, light) {
      const [px, pz] = at(u, w)
      b.add(g.rotateY(ry).translate(px, y + y0, pz), color, light)
    },
    p(u, w, h) { const [px, pz] = at(u, w); return [px, y + h, pz] },
  }
}
/** An elongated octagon (half length a, half width b, corners cut by k) as a Shape in (u, -w). */
function octagon(a, b, k) {
  const s = new THREE.Shape()
  const pts = [[a, b - k], [a - k, b], [-a + k, b], [-a, b - k], [-a, -b + k], [-a + k, -b], [a - k, -b], [a, -b + k]]
  pts.forEach(([u, w], i) => (i ? s.lineTo(u, -w) : s.moveTo(u, -w)))
  s.closePath()
  return { shape: s, pts }
}

// ---- the boats ----
// The rows of a hull's sections, 0 at the keel and 1 at the sheer (both sides): the boot stripe and the bands
// between them follow the sheer as rows of the grid do.
const HULL_K = [0, 0.1, 0.22, 0.34, 0.42, 0.5, 0.62, 0.76, 0.88, 1]
/**
 * A lofted hull, bow toward +z, keel at y 0: a V bottom flaring into near-plumb topsides, the forefoot rising
 * and the sides closing in a fine entry to the stem, the sheer sweeping up to the bow, a flat transom and a
 * deck. `paint(k)` gives each row's [colour, tint] (tint 1: the instance colour); the deck takes `deck`.
 */
function hullGeo({ L = 10, B = 2.9, D = 1.15, rise = 0.35, deadrise = 0.5, paint, deck }) {
  const N = 18, K = HULL_K, M = K.length
  const stations = []
  for (let i = 0; i <= N; i++) {
    const t = i / N, f = Math.max(0, (t - 0.42) / 0.58) // 0 aft of the shoulder, 1 at the stem
    stations.push({
      z: -L / 2 + t * L,
      half: (B / 2) * (t < 0.42 ? 0.88 + 0.12 * Math.sin((t / 0.42) * Math.PI / 2) : Math.sqrt(Math.max(0, 1 - f * f))),
      sheer: D + rise * f * f + 0.06 * (1 - t),
      keel: 0.06 + 0.5 * f * f * f,
    })
  }
  // vertices: per station, the port side from the sheer down to the keel, then the starboard side back up
  const pos = []
  const vi = (i, side, r) => i * (2 * M) + (side < 0 ? M - 1 - r : M + r)
  for (const st of stations) {
    for (const side of [-1, 1]) {
      for (let r0 = 0; r0 < M; r0++) {
        const r = side < 0 ? M - 1 - r0 : r0
        const k = K[r]
        pos.push(side * st.half * Math.pow(k, deadrise), st.keel + (st.sheer - st.keel) * k, st.z)
      }
    }
  }
  const index = [], rowOf = []
  for (let i = 0; i < N; i++) {
    for (const side of [-1, 1]) {
      for (let r = 0; r < M - 1; r++) {
        const a = vi(i, side, r), b = vi(i + 1, side, r), c = vi(i + 1, side, r + 1), d = vi(i, side, r + 1)
        // outward: port faces -x, starboard +x
        if (side > 0) index.push(a, c, b, a, d, c); else index.push(a, b, c, a, c, d)
        rowOf.push(r, r)
      }
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setIndex(index)
  g.computeVertexNormals()
  const sides = g.toNonIndexed()
  const n = sides.attributes.position.count, col = new Float32Array(n * 3), tint = new Float32Array(n), c = new THREE.Color()
  for (let tri = 0; tri < n / 3; tri++) {
    const [hex, t] = paint((K[rowOf[tri]] + K[rowOf[tri] + 1]) / 2)
    c.set(hex)
    for (let v = tri * 3; v < tri * 3 + 3; v++) { col.set([c.r, c.g, c.b], v * 3); tint[v] = t }
  }
  sides.setAttribute('color', new THREE.BufferAttribute(col, 3))
  sides.setAttribute('aTint', new THREE.BufferAttribute(tint, 1))
  // the deck: from sheer to sheer at every station; the transom: the aft section closed flat
  const dk = [], tr = []
  for (let i = 0; i < N; i++) {
    const s0 = stations[i], s1 = stations[i + 1]
    dk.push(-s0.half, s0.sheer, s0.z, s0.half, s0.sheer, s0.z, s1.half, s1.sheer, s1.z, -s0.half, s0.sheer, s0.z, s1.half, s1.sheer, s1.z, -s1.half, s1.sheer, s1.z)
  }
  const s0 = stations[0], mid = (s0.keel + s0.sheer) / 2
  for (const side of [-1, 1]) {
    for (let r = 0; r < M - 1; r++) {
      const ka = K[r], kb = K[r + 1]
      const a = [side * s0.half * Math.pow(ka, deadrise), s0.keel + (s0.sheer - s0.keel) * ka, s0.z]
      const b = [side * s0.half * Math.pow(kb, deadrise), s0.keel + (s0.sheer - s0.keel) * kb, s0.z]
      if (side > 0) tr.push(0, mid, s0.z, ...b, ...a); else tr.push(0, mid, s0.z, ...a, ...b)
    }
  }
  const flat = (arr) => { const f = new THREE.BufferGeometry(); f.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3)); f.computeVertexNormals(); return f }
  return mergeGeometries([sides, part(flat(dk), deck, 0), part(flat(tr), WHITE, 1)])
}
// a stay from one point to another (y, z), a thin wire in the boat's middle plane
function stay(y0, z0, y1, z1, r = 0.025) {
  const dy = y1 - y0, dz = z1 - z0
  return part(cyl(r, Math.hypot(dy, dz), 4), 0xb9bec2, 0, { y: (y0 + y1) / 2, z: (z0 + z1) / 2, rx: Math.atan2(dz, dy) })
}
export function sailboatGeo() {
  const hull = hullGeo({
    B: 2.9, D: 1.2, rise: 0.4, deck: 0xcdb88f,
    paint: (k) => (k < 0.42 ? [0x5e2420, 0] : k < 0.5 ? [0x1b2126, 0] : k > 0.88 ? [0xf2f0ea, 0] : [WHITE, 1]),
  })
  return mergeGeometries([
    hull,
    part(box(1.8, 0.55, 3.4), 0xf4f2ec, 0, { y: 1.55, z: -0.4 }), // the cabin trunk
    part(box(1.84, 0.14, 2.6), 0x1e2a33, 0, { y: 1.6, z: -0.35 }), // its windows
    part(new THREE.CylinderGeometry(0.9, 0.9, 1.5, 8, 1, false, -Math.PI / 2, Math.PI), 0x24425e, 0, { y: 1.82, z: -2.05, rz: Math.PI / 2 }), // the sprayhood
    part(cyl(0.075, 12.5, 6), 0xcfd2d4, 0, { y: 7.4, z: 0.6 }), // the mast
    part(box(1.4, 0.06, 0.06), 0xcfd2d4, 0, { y: 8.6, z: 0.6 }), // the spreaders
    stay(13.4, 0.6, 1.55, 4.85), stay(13.4, 0.6, 1.3, -4.95), // forestay, backstay
    part(cyl(0.06, 4.4, 5), 0xcfd2d4, 0, { y: 2.45, z: -1.6, rx: Math.PI / 2 }), // the boom
    part(cyl(0.2, 3.9, 8), 0x24425e, 0, { y: 2.68, z: -1.6, rx: Math.PI / 2 }), // the sail furled under its cover
    part(box(0.04, 0.5, 6.6), 0xc4c8cb, 0, { x: 1.3, y: 1.55, z: -0.4 }), part(box(0.04, 0.5, 6.6), 0xc4c8cb, 0, { x: -1.3, y: 1.55, z: -0.4 }), // the guard rails
  ])
}
export function motorboatGeo() {
  const hull = hullGeo({
    B: 3.2, D: 1.5, rise: 0.45, deadrise: 0.35, deck: 0xd8c9a6,
    paint: (k) => (k < 0.42 ? [0x1d2a38, 0] : k < 0.5 ? [0xf4f2ec, 0] : k > 0.76 && k < 0.88 ? [WHITE, 1] : [0xf4f2ec, 0]),
  })
  return mergeGeometries([
    hull,
    part(box(2.4, 1.1, 4.2), 0xf4f2ec, 0, { y: 2.05, z: -0.9 }), // the saloon
    part(box(2.44, 0.55, 3.4), 0x1b2731, 0, { y: 2.2, z: -0.6 }), // its windows
    part(box(2.3, 0.55, 1.6), 0x1b2731, 0, { y: 2.25, z: 1.25, rx: -0.55 }), // the raked windscreen
    part(box(2.0, 0.12, 2.6), 0xf4f2ec, 0, { y: 2.66, z: -1.4 }), // the flybridge's deck
    part(box(1.9, 0.5, 0.08), 0x1b2731, 0, { y: 2.95, z: -0.2, rx: -0.4 }), // its screen
    part(box(2.2, 0.08, 1.6), 0xf4f2ec, 0, { y: 3.55, z: -1.9 }), // the hardtop
    part(cyl(0.04, 0.9, 4), 0xcfd2d4, 0, { x: 0.9, y: 3.1, z: -1.2 }), part(cyl(0.04, 0.9, 4), 0xcfd2d4, 0, { x: -0.9, y: 3.1, z: -1.2 }),
    part(cyl(0.04, 1.8, 4), 0xcfd2d4, 0, { y: 4.4, z: -1.9 }), // the radar mast
    part(box(0.04, 0.45, 3.4), 0xc4c8cb, 0, { x: 1.45, y: 1.85, z: 2.6 }), part(box(0.04, 0.45, 3.4), 0xc4c8cb, 0, { x: -1.45, y: 1.85, z: 2.6 }), // the bow rails
  ])
}
function goalGeo() {
  const W = 5, H = 2.2, D = 1.6
  return mergeGeometries([
    part(box(0.12, H, 0.12), WHITE, 0, { x: -W / 2, y: H / 2 }), part(box(0.12, H, 0.12), WHITE, 0, { x: W / 2, y: H / 2 }),
    part(box(W + 0.12, 0.12, 0.12), WHITE, 0, { y: H }),
    part(box(W, 0.06, 0.06), 0xd8d8d8, 0, { y: H * 0.6, z: -D }),
    part(box(0.06, 0.06, D), 0xd8d8d8, 0, { x: -W / 2, y: H, z: -D / 2 }), part(box(0.06, 0.06, D), 0xd8d8d8, 0, { x: W / 2, y: H, z: -D / 2 }),
  ])
}
const HULLS = [0xf4f2ec, 0x1f3a5f, 0xb7322c, 0x2b7a78, 0xe9e2d0]

export function flamengoMeshes(P) {
  const matte = builder(), glass = builder()

  // ---- the lamp towers: a slender mast, a crown of floodlights 40 m up ----
  for (const t of P.towers) {
    matte.add(new THREE.CylinderGeometry(0.32, 0.62, TOWER.H, 8).translate(t.x, t.y + TOWER.H / 2, t.z), CONCRETE)
    matte.add(new THREE.CylinderGeometry(2.0, 2.0, 0.35, 12, 1, true).translate(t.x, t.y + TOWER.H - 0.4, t.z), '#5a5d60')
    for (let k = 0; k < 10; k++) {
      const a = (k / 10) * Math.PI * 2
      matte.add(new THREE.BoxGeometry(0.7, 0.5, 0.45).rotateX(0.5).rotateY(-a).translate(t.x + Math.cos(a) * 2.1, t.y + TOWER.H - 0.2, t.z + Math.sin(a) * 2.1), '#e9e6dc', '#ffe0a8')
    }
  }

  // ---- the footbridges: the deck over the road, a landing at each end, a ramp from each down beside the road ----
  for (const br of P.bridges) {
    const ry = Math.atan2(-br.tz, br.tx), F = frame(matte, br.x, br.z, 0, ry)
    const ru = BRIDGE.w / 2, R = BRIDGE.ramp, rl = BRIDGE.rail, y = br.y, em = (br.e0 + br.e1) / 2, RAIL = '#dcd8ce'
    const ground = (u, w) => { const [x, z] = F.at(u, w); return terrainAt(x, z) }
    F.box(-ru, ru, -br.e1, br.e1, y - 0.6, y, WHITEWASH) // the deck and its landings, one slab
    for (const u of [-ru, ru - 0.12]) F.box(u, u + 0.12, -br.e0, br.e0, y, y + rl, RAIL)
    F.box(-0.45, 0.45, -0.6, 0.6, ground(0, 0) - 0.3, y - 0.6, CONCRETE) // the pier on the median
    ;[-1, 1].forEach((side, k) => {
      const lo = side < 0 ? -br.e1 : br.e0, hi = side < 0 ? -br.e0 : br.e1, out = side < 0 ? lo : hi - 0.12
      F.box(-ru, ru, out, out + 0.12, y, y + rl, RAIL)
      F.box(ru - 0.12, ru, lo, hi, y, y + rl, RAIL)
      F.box(-0.45, 0.45, side * em - 0.45, side * em + 0.45, ground(0, side * em) - 0.3, y - 0.6, CONCRETE)
      // the ramp: a slab from the ground at its foot up to the landing, rails both sides, piers under it
      const gy = br.feet[k], [fx, fz] = F.at(-ru - R, side * em), [tx, tz] = F.at(-ru, side * em)
      beam(matte, [fx, gy - 0.25, fz], [tx, y - 0.25, tz], BRIDGE.w, 0.5, WHITEWASH)
      for (const w of [lo + 0.06, hi - 0.06]) {
        const [ax, az] = F.at(-ru - R, w), [bx, bz] = F.at(-ru, w)
        beam(matte, [ax, gy + rl / 2, az], [bx, y + rl / 2, bz], 0.12, rl, RAIL)
      }
      for (let i = 1; i < 4; i++) {
        const u = -ru - (i / 4) * R, top = y - 0.5 - ((y - gy) * i) / 4
        F.box(u - 0.3, u + 0.3, side * em - 0.3, side * em + 0.3, ground(u, side * em) - 0.3, top, CONCRETE)
      }
    })
  }

  // ---- the MAM ----
  {
    const m = P.mam, F = frame(matte, m.x, m.z, m.y, m.ry), Gl = frame(glass, m.x, m.z, m.y, m.ry)
    const L = MAM.L, D = MAM.D, H = MAM.H
    // the open ground floor: the glazed lobby in the middle, the stair core
    Gl.box(-L * 0.21, L * 0.21, -(D / 2 - 3), D / 2 - 3, 0, 3.4, GLASS, WARM)
    F.box(L * 0.24, L * 0.3, -3, 3, 0, 3.4, CONCRETE)
    F.box(-L / 2 - 1, L / 2 + 1, -D / 2 - 2, D / 2 + 2, -0.3, 0.05, '#c9c2b4') // the paving under it
    // the exhibition floors: glass between concrete slabs, hung from the frames
    F.box(-L / 2, L / 2, -D / 2, D / 2, 3.4, 4.1, CONCRETE)
    Gl.box(-L / 2 + 0.2, L / 2 - 0.2, -D / 2 + 0.2, D / 2 - 0.2, 4.1, 8.4, '#33424c', WARM)
    F.box(-L / 2, L / 2, -D / 2, D / 2, 8.4, 9.0, CONCRETE)
    Gl.box(-L / 2 + 0.2, L / 2 - 0.2, -D / 2 + 0.2, D / 2 - 0.2, 9.0, H - 0.8, '#33424c', WARM)
    F.box(-L / 2 - 1, L / 2 + 1, -D / 2 - 4, D / 2 + 4, H - 0.8, H, CONCRETE) // the roof slab out over the frames
    // the frames: on each side a strut leaning out from its foot by the building to the roof beam's end, a tie back to the first floor
    const step = L / (MAM.frames - 1)
    for (let k = 0; k < MAM.frames; k++) {
      const u = -L / 2 + k * step
      for (const side of [-1, 1]) {
        beam(matte, F.p(u, side * (D / 2 - 1.6), 0), F.p(u, side * (D / 2 + 3.6), H - 0.4), 0.7, 0.9, CONCRETE)
        beam(matte, F.p(u, side * (D / 2 + 0.2), 3.8), F.p(u, side * (D / 2 + 1.6), 4.0), 0.5, 0.5, CONCRETE)
      }
      beam(matte, F.p(u, -(D / 2 + 3.8), H - 0.3), F.p(u, D / 2 + 3.8, H - 0.3), 0.6, 1.0, CONCRETE)
    }
    // the school block behind its west end, on round pilotis
    const S = MAM.school
    for (let u = S.u - S.L / 2 + 2; u <= S.u + S.L / 2 - 2; u += 5) for (const w of [S.w - S.D / 2 + 1.5, S.w + S.D / 2 - 1.5]) F.add(new THREE.CylinderGeometry(0.35, 0.35, 3.2, 8), u, w, 1.6, CONCRETE)
    F.box(S.u - S.L / 2, S.u + S.L / 2, S.w - S.D / 2, S.w + S.D / 2, 3.2, 3.8, CONCRETE)
    F.box(S.u - S.L / 2 + 0.3, S.u + S.L / 2 - 0.3, S.w - S.D / 2 + 0.3, S.w + S.D / 2 - 0.3, 3.8, S.H - 0.6, '#e6e1d6')
    for (let u = S.u - S.L / 2 + 2; u < S.u + S.L / 2 - 1; u += 3) Gl.box(u, u + 2, S.w - S.D / 2 - 0.02, S.w + S.D / 2 + 0.02, 4.6, 6.2, GLASS, WARM)
    F.box(S.u - S.L / 2, S.u + S.L / 2, S.w - S.D / 2, S.w + S.D / 2, S.H - 0.6, S.H, CONCRETE)
  }

  // ---- the Monumento aos Pracinhas ----
  {
    const pr = P.pracinhas, R = PRACINHAS, F = frame(matte, pr.x, pr.z, pr.y, pr.ry), top = R.plinth
    F.box(-R.L / 2, R.L / 2, -R.D / 2, R.D / 2, -0.5, top, GRANITE)
    for (const st of pr.steps) F.box(-R.L / 2 + 2, R.L / 2 - 2, st.w, st.w + 0.4, -0.5, st.y - pr.y, '#a8a196')
    // the two pillars, narrowing as they rise, and the curved slab between their tops
    for (const u of [-R.gap / 2, R.gap / 2]) {
      const g = new THREE.CylinderGeometry(0.62, 0.95, R.pillar, 4).rotateY(Math.PI / 4).scale(1, 1, 1.9)
      F.add(g, u, 2, top + R.pillar / 2, '#e8e3d8', '#7a756a')
    }
    const segs = 12
    for (let k = 0; k < segs; k++) {
      const u0 = -R.gap / 2 - 4 + (k / segs) * (R.gap + 8), u1 = -R.gap / 2 - 4 + ((k + 1) / segs) * (R.gap + 8)
      const y0 = top + R.pillar - 1.6 + 0.045 * (u0 * u0), y1 = top + R.pillar - 1.6 + 0.045 * (u1 * u1)
      beam(matte, F.p(u0, 2, y0), F.p(u1, 2, y1), 9, 0.5, '#e8e3d8', '#5e5a52')
    }
    // the tomb of the unknown soldier, its flame; the metal sculpture; the granite group of the three services
    F.box(-1.3, 1.3, 1.3, 2.7, top, top + 0.8, '#5b5850')
    F.add(new THREE.CylinderGeometry(0.35, 0.25, 0.5, 8), 0, 0.2, top + 0.25, '#4c4a44')
    F.add(new THREE.ConeGeometry(0.22, 0.7, 6), 0, 0.2, top + 0.85, '#ff9a3a', '#ff7a20')
    for (let k = 0; k < 5; k++) F.add(new THREE.BoxGeometry(0.5, 4 + k * 1.3, 2.0 - k * 0.25).rotateZ(0.12 * (k - 2)).rotateY(k * 0.7), -14 + (k - 2) * 0.35, 0, top + 2 + k * 0.65, '#7a4a32')
    for (let k = 0; k < 3; k++) { const [x, z] = F.at(13 + (k - 1) * 1.0, -4); figure(matte, x, pr.top + 0.6, z, 1.25, '#8f897d') }
    F.box(11.4, 14.6, -5, -3, top, top + 0.6, '#8f897d')
  }

  // ---- the Igreja da Glória, its terrace and stair ----
  {
    const G = P.gloria, F = frame(matte, G.x, G.z, G.y, G.ry), Gl = frame(glass, G.x, G.z, G.y, G.ry)
    // the terrace's paving and balustrade
    matte.add(new THREE.CircleGeometry(13, 24).rotateX(-Math.PI / 2).translate(G.x, G.y + 0.03, G.z), '#cfc8b8')
    for (const [x0, z0, x1, z1] of G.rails) {
      beam(matte, [x0, G.y + 0.95, z0], [x1, G.y + 0.95, z1], 0.25, 0.12, WHITEWASH)
      for (let k = 0; k <= 4; k++) { const x = x0 + ((x1 - x0) * k) / 4, z = z0 + ((z1 - z0) * k) / 4; matte.box(x, z, 0.14, 0.14, G.y, G.y + 0.9, 0, WHITEWASH) }
    }
    // the two octagons: the nave and the smaller chancel behind it
    const parts = [{ u: 2.0, a: 6.2, b: 5.0, k: 1.8, h: 9.5 }, { u: -7.5, a: 4.0, b: 3.7, k: 1.3, h: 8.2 }]
    for (const o of parts) {
      const { shape, pts } = octagon(o.a, o.b, o.k)
      F.add(new THREE.ExtrudeGeometry(shape, { depth: o.h, bevelEnabled: false }).rotateX(-Math.PI / 2).translate(o.u, 0, 0), 0, 0, 0, WHITEWASH, '#6e6a62')
      // granite pilasters at the corners, the cornice, the octagonal tiled roof
      for (const [u, w] of pts) F.box(o.u + u - 0.3, o.u + u + 0.3, w - 0.3, w + 0.3, 0, o.h, GRANITE)
      F.add(new THREE.ExtrudeGeometry(octagon(o.a + 0.35, o.b + 0.35, o.k + 0.1).shape, { depth: 0.5, bevelEnabled: false }).rotateX(-Math.PI / 2).translate(o.u, o.h, 0), 0, 0, 0, GRANITE)
      F.add(new THREE.ConeGeometry(1, 1, 8).rotateY(Math.PI / 8).scale(o.a + 0.6, 3.4, o.b + 0.6).translate(o.u, o.h + 0.5 + 1.7, 0), 0, 0, 0, TILE)
      // arched windows on the long faces
      for (const side of [-1, 1]) for (const du of [-o.a * 0.4, o.a * 0.4]) Gl.box(o.u + du - 0.6, o.u + du + 0.6, side * o.b - 0.05, side * o.b + 0.05, o.h * 0.45, o.h * 0.78, '#2a2a30', WARM)
    }
    // the bell tower on the front, its belfry, the onion cap and cross; the portal under it
    const tu = 10
    F.box(tu - 2.2, tu + 2.2, -2.2, 2.2, 0, 17, WHITEWASH, '#6e6a62')
    for (const [u, w] of [[-2.2, -2.2], [2.2, -2.2], [-2.2, 2.2], [2.2, 2.2]]) F.box(tu + u - 0.3, tu + u + 0.3, w - 0.3, w + 0.3, 0, 17, GRANITE)
    F.box(tu - 2.5, tu + 2.5, -2.5, 2.5, 13, 13.4, GRANITE)
    for (const [u, w] of [[2.25, 0], [-2.25, 0], [0, 2.25], [0, -2.25]]) F.box(tu + u - (u ? 0.05 : 0.7), tu + u + (u ? 0.05 : 0.7), w - (w ? 0.05 : 0.7), w + (w ? 0.05 : 0.7), 14, 16.2, DARK)
    F.box(tu - 2.5, tu + 2.5, -2.5, 2.5, 17, 17.4, GRANITE)
    F.add(new THREE.LatheGeometry([[0, 0], [2.0, 0], [2.0, 0.4], [1.6, 1.6], [0.6, 3.0], [0.15, 3.6], [0, 3.7]].map(([r, h]) => new THREE.Vector2(r, h)), 8), tu, 0, 17.4, TILE)
    F.box(tu - 0.06, tu + 0.06, -0.06, 0.06, 21.1, 23.2, IRON)
    F.box(tu - 0.06, tu + 0.06, -0.55, 0.55, 22.3, 22.42, IRON)
    F.box(tu + 2.15, tu + 2.35, -1.0, 1.0, 0, 3.2, '#4a3524')
    F.box(tu + 2.2, tu + 2.5, -1.4, 1.4, 3.2, 3.6, GRANITE)
    // the stair down the hill, between its walls
    for (const st of G.steps) matte.box((st.x0 + st.x1) / 2, G.z, st.x1 - st.x0 + 0.02, G.W, st.y - 0.6, st.y, 0, '#bdb5a8')
    for (const w of G.walls) matte.box((w.x0 + w.x1) / 2, w.z, w.x1 - w.x0, 0.3, w.y0, w.y1, 0, WHITEWASH)
  }

  // ---- the marina's pontoons, a gangway down to each from the quay ----
  for (const p of P.pontoons) {
    const dx = p.b.x - p.a.x, dz = p.b.z - p.a.z, len = Math.hypot(dx, dz), ry = Math.atan2(-dz / len, dx / len)
    matte.box((p.a.x + p.b.x) / 2, (p.a.z + p.b.z) / 2, len, MARINA.w, 0.15, 0.55, ry, '#8a7660')
    for (let k = 0; k <= len; k += 9) matte.box(p.a.x + (dx * k) / len, p.a.z + (dz * k) / len, 0.3, MARINA.w + 0.4, -0.6, 0.65, ry, '#d5d1c7')
    beam(matte, [p.a.x - (dx / len) * 6, 2.45, p.a.z - (dz / len) * 6], [p.a.x + (dx / len) * 1, 0.6, p.a.z + (dz / len) * 1], 1.4, 0.15, '#9aa0a3')
  }

  const objects = [aterroGround(), matte.mesh(nightMaterial({ side: THREE.DoubleSide })), glass.mesh(nightMaterial({ roughness: 0.2, metalness: 0.45 }), { cast: false })]
  const props = propMaterial()
  const boatMat = propMaterial()
  boatMat.flatShading = false // the lofted hulls are smooth
  boatMat.side = THREE.DoubleSide // (the deck and transom fans are wound either way)
  const one = (list, c) => list.map((it) => ({ ...it, sx: 1, sy: 1, sz: 1, c }))
  const boats = (sail) => P.boats.filter((b) => b.sail === sail).map((b) => ({ x: b.x, y: -0.6, z: b.z, ry: b.ry, sx: b.len / 10, sy: b.len / 10, sz: b.len / 10, c: HULLS[b.c] }))
  objects.push(
    makeInstanced(sailboatGeo(), boatMat, boats(true), { cast: false }),
    makeInstanced(motorboatGeo(), boatMat, boats(false), { cast: false }),
    makeInstanced(goalGeo(), props, one(P.goals, 0xffffff), { cast: false }),
    makeInstanced(benchGeo(), props, one(P.benches, 0x6e5034), { cast: false }),
    makeInstanced(parkLampGeo(), props, one(P.lamps, 0x23352a), { cast: false }),
  )
  return objects
}
