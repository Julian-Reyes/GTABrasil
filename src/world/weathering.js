// How a wall has aged, drawn in the fragment shader: one GLSL library shared by
// the city's buildings (buildingMeshes.js FACADE) and the favelas' houses
// (City.jsx FAVELA_FACADE), driven by one number, `wear`, 0 (kept up, the
// fancy end of Ipanema and Leblon) to 1 (a favela house nobody has painted in
// twenty years). Everything is in metres on the wall (p = along, up), so it
// sizes the same on every building, and fades to its average tone with
// distance (px, metres per pixel) so it never shimmers. It costs: each part is
// skipped where it can't show (too far, too clean, too high), and the callers
// skip peeling the same way, which keeps a street of facades within a frame
// budget.
//
//  - the paint fades and greys in the sun
//  - grime runs down in streaks from every ledge (slab edges, sills, the
//    parapet), the most Rio thing about a Rio building
//  - blotches of dirt; damp and mould rising from the pavement
//  - repainted patches, where someone painted over a tag in a slightly
//    different colour
//  - the paint and render flaking off (more at corners and low down), the
//    render showing, then the brick under it
//  - cracks, branching, from nowhere in particular
//  - pichação: rows of tall angular letters, along ground floors and, on the
//    worn tower blocks, right along the parapet

import * as THREE from 'three'

/** The grime's noise, baked: one tile covers WEAR_TILE metres of wall. */
export const WEAR_TILE = 32
const TEX = 512 // texels a side (16 a metre)
let wearTex = null
/**
 * The noises the grime reads, baked once into a tiling texture so a facade pixel makes one (mipmapped,
 * so distance fades it for free) lookup instead of a score of hashes: R the dirt blotches (2D), and
 * along the wall only, G where the streaks run, B how long they are, A the damp's tide line.
 */
export function wearTexture() {
  if (wearTex) return wearTex
  const hash = (i, j, k) => {
    let h = (i * 374761393 + j * 668265263 + k * 2147483647) | 0
    h = Math.imul(h ^ (h >>> 13), 1274126177)
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296
  }
  // value noise on a lattice of cx × cy cells over the tile, wrapping, so the tile repeats seamlessly
  const noise = (x, y, cx, cy, k) => {
    const fx = x * cx, fy = y * cy
    const i = Math.floor(fx), j = Math.floor(fy)
    let u = fx - i, v = fy - j
    u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v)
    const w = (a, n) => ((a % n) + n) % n
    const h = (a, b) => hash(w(a, cx), w(b, cy), k)
    return (h(i, j) * (1 - u) + h(i + 1, j) * u) * (1 - v) + (h(i, j + 1) * (1 - u) + h(i + 1, j + 1) * u) * v
  }
  const fbm = (x, y, cx, cy, k) => 0.55 * noise(x, y, cx, cy, k) + 0.3 * noise(x, y, cx * 2, cy * 2, k + 1) + 0.15 * noise(x, y, cx * 4, cy * 4, k + 2)
  const data = new Uint8Array(TEX * TEX * 4)
  const along = []
  for (let i = 0; i < TEX; i++) {
    const x = i / TEX
    along.push([
      noise(x, 0, 64, 1, 11) * 0.6 + noise(x, 0, 256, 1, 12) * 0.4, // streak lanes: 0.5 m runs, ragged at 12 cm
      noise(x, 0, 20, 1, 13), // their lengths, 1.6 m apart
      fbm(x, 0, 20, 1, 14), // the tide line
    ])
  }
  for (let j = 0; j < TEX; j++) {
    for (let i = 0; i < TEX; i++) {
      const o = (j * TEX + i) * 4, a = along[i]
      data[o] = fbm(i / TEX, j / TEX, 16, 10, 3) * 255 // blotches 2 m by 3.2 m
      data[o + 1] = a[0] * 255
      data[o + 2] = a[1] * 255
      data[o + 3] = a[2] * 255
    }
  }
  wearTex = new THREE.DataTexture(data, TEX, TEX, THREE.RGBAFormat)
  wearTex.wrapS = wearTex.wrapT = THREE.RepeatWrapping
  wearTex.magFilter = THREE.LinearFilter
  wearTex.minFilter = THREE.LinearMipmapLinearFilter
  wearTex.generateMipmaps = true
  wearTex.anisotropy = 4
  wearTex.needsUpdate = true
  return wearTex
}

export const WEAR_GLSL = /* glsl */ `
  uniform sampler2D uWearTex; // wearTexture()
  float wHash(vec2 p) { vec3 q = fract(p.xyx * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); } // no sin: cheaper
  float wNoise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(wHash(i), wHash(i + vec2(1.0, 0.0)), f.x), mix(wHash(i + vec2(0.0, 1.0)), wHash(i + vec2(1.0, 1.0)), f.x), f.y);
  }
  float wFbm(vec2 p) {
    return 0.55 * wNoise(p) + 0.3 * wNoise(p * 2.13 + 7.1) + 0.15 * wNoise(p * 4.37 + 3.3);
  }
  // Paint, sun-bleached and greyed.
  vec3 wFade(vec3 c, float wear) {
    float l = dot(c, vec3(0.3, 0.55, 0.15));
    return mix(c, vec3(l) * vec3(1.04, 1.0, 0.93) * 1.05 + 0.03, wear * 0.38);
  }
  // Dirt, streaks, damp and repainted patches over any wall colour. below: metres under the nearest ledge
  // above; h: metres above the pavement.
  vec3 wGrime(vec3 c, vec2 p, float below, float h, float wear, float px, float seed) {
    float near = 1.0 - smoothstep(0.04, 0.12, px);
    // repainted patches over tags, low down: a slightly different shade
    vec2 pc = floor(vec2(p.x / 1.7, (p.y - 0.3) / 1.1));
    float patchR = wHash(pc + seed * 3.0);
    vec2 pf = fract(vec2(p.x / 1.7, (p.y - 0.3) / 1.1));
    float inPatch = step(patchR, 0.18 * wear) * step(0.08, pf.x) * step(pf.x, 0.92) * step(0.1, pf.y) * step(pf.y, 0.85) * step(p.y, 3.2);
    c *= 1.0 + inPatch * (wHash(pc + 1.7) - 0.4) * 0.22;
    // big soft blotches of dirt
    vec3 dirt = c * 0.42 + vec3(0.035, 0.03, 0.022); // grime greys and browns a colour as it darkens it
    c = mix(c, dirt, wear * 0.16); // dingy all over
    vec4 g = texture2D(uWearTex, p / ${WEAR_TILE.toFixed(1)} + fract(seed * vec2(0.1731, 0.2917)));
    float blot = smoothstep(0.35, 0.75, g.r);
    c = mix(c, dirt, wear * 0.55 * blot);
    // streaks from the ledges, each run its own length (a few runs, ragged in width), softened far off to
    // their average
    float st = 0.3 * exp(-max(below, 0.0) / 1.2);
    if (near > 0.0 && below >= 0.0) st = mix(st, smoothstep(0.5, 0.6, g.g) * exp(-below / (0.3 + 2.8 * g.b)) + 0.3 * exp(-below / 0.15), near);
    c = mix(c, dirt, clamp((0.08 + wear * 0.95) * st, 0.0, 0.92));
    // damp and mould rising from the pavement, a ragged tide line
    if (h < 1.7 && wear > 0.15) {
      float tide = 0.25 + wear * (0.5 + 0.9 * g.a);
      float damp = (1.0 - smoothstep(tide - 0.15, tide, h)) * step(0.0, h);
      c = mix(c, c * vec3(0.5, 0.56, 0.46), damp * smoothstep(0.15, 0.5, wear) * 0.8);
    }
    return c;
  }
  // At street level the same baked channels give the splash band, tide line and runs below the shop head.
  // dpdx/dpdy come from continuous wall coordinates before the callers branch on material or distance.
  vec3 wStreetGrime(vec3 c, vec2 p, vec2 dpdx, vec2 dpdy, float below, float wear, float detail) {
    vec4 g = vec4(0.50, 0.43, 0.40, 0.50);
    if (detail > 0.0) {
      g = mix(g, textureGrad(uWearTex, p / ${WEAR_TILE.toFixed(1)}, dpdx / ${WEAR_TILE.toFixed(1)}, dpdy / ${WEAR_TILE.toFixed(1)}), detail);
    }
    float h = max(0.0, p.y);
    float splashTop = clamp(0.17 + 0.16 * wear + 0.24 * (g.a - 0.5) + 0.10 * (g.g - 0.43), 0.06, 0.40);
    float splash = 1.0 - smoothstep(splashTop - 0.13, splashTop + 0.03, h);
    float damp = 1.0 - smoothstep(0.07, 0.18 + wear * (0.40 + 0.65 * g.a), h);
    float runs = smoothstep(0.43, 0.69, g.g) * exp2(-max(below, 0.0) / (0.26 + 0.80 * g.b));
    runs += 0.22 * exp2(-max(below, 0.0) * 4.0);
    float amount = (0.16 + 0.42 * wear) * splash * (0.72 + 0.48 * g.r)
      + wear * (0.25 * damp + 0.75 * runs + 0.25 * smoothstep(0.40, 0.75, g.r));
    return mix(c, c * vec3(0.29, 0.34, 0.25), clamp(amount, 0.0, 0.87));
  }
  // Where the paint and render have come away: 0 sound, 1 the render shows, 2 the brick behind it.
  // edge: metres to the wall's nearest corner.
  float wPeel(vec2 p, float wear, float edge, float h, float seed) {
    // broad patches with ragged, flaky edges
    float n = wFbm(p * vec2(1.3, 1.1) + seed * 31.0) + 0.09 * (wNoise(p * 9.0 + seed) - 0.5) + 0.05 * (wNoise(p * 23.0 + seed * 2.0) - 0.5);
    float t = 1.0 - wear * 0.5 - wear * 0.28 * (1.0 - smoothstep(0.0, 0.9, edge)) - wear * 0.18 * (1.0 - smoothstep(0.0, 1.5, h));
    float render = smoothstep(t, t + 0.02, n);
    float brick = smoothstep(t + 0.09, t + 0.11, n);
    return render + brick;
  }
  // The colours under peeled paint: grey render with a pale flaking rim, then ceramic blocks in courses.
  vec3 wUnder(vec3 c, float peel, vec2 p, float px, float seed) {
    if (peel < 0.01) return c;
    float fine = 1.0 - smoothstep(0.02, 0.07, px);
    vec3 render = vec3(0.56, 0.54, 0.5) * (0.9 + 0.15 * wNoise(p * 9.0 + seed));
    vec2 bp = vec2(p.x / 0.39 + 0.5 * mod(floor(p.y / 0.2), 2.0), p.y / 0.2);
    vec2 bf = abs(fract(bp) - 0.5);
    vec3 brick = vec3(0.6, 0.31, 0.19) * (0.8 + 0.35 * wHash(floor(bp) + seed));
    brick = mix(brick, vec3(0.45, 0.42, 0.38), smoothstep(0.42, 0.47, max(bf.x * 0.95, bf.y)) * fine);
    vec3 under = mix(render, mix(render, brick, 0.85), clamp(peel - 1.0, 0.0, 1.0));
    // the flaking edge of the paint catches the light
    float rim = clamp(peel, 0.0, 1.0) * (1.0 - clamp(peel, 0.0, 1.0)) * 4.0;
    under = mix(under, c * 1.15 + 0.05, rim * 0.5 * fine);
    return mix(c, under, clamp(peel, 0.0, 1.0));
  }
  // Cracks: thin, wandering, branching, only on part of the wall.
  float wCrack(vec2 p, float wear, float px, float seed) {
    if (wear < 0.3 || px > 0.06) return 0.0;
    float zone = smoothstep(0.55, 0.72, wNoise(p * 0.22 + seed * 9.0)) * smoothstep(0.3, 0.6, wear);
    if (zone < 0.01) return 0.0;
    vec2 q = p * 0.8 + seed * 4.0;
    q += 0.7 * vec2(wNoise(q * 1.9), wNoise(q * 1.9 + 5.2)) - 0.35;
    float r = abs(wNoise(q * 1.6) - 0.5);
    float w = fwidth(r);
    float line = 1.0 - smoothstep(0.006, 0.006 + w * 1.2, r);
    return line * zone * (1.0 - smoothstep(0.02, 0.06, px));
  }
  // Pichação: rows of tall, angular letters (the strokes of each letter picked from its hash), in words with
  // gaps between. p in metres from the row's bottom-left; size: the letters' height. 0..1 coverage.
  float wTags(vec2 p, float size, float px, float seed) {
    if (p.y < 0.0 || p.y > size || px > size * 0.12) return 0.0;
    float cw = size * 0.42;
    float ci = floor(p.x / cw);
    float word = floor(ci / 7.0);
    float inWord = mod(ci, 7.0);
    float wordLen = 3.0 + floor(wHash(vec2(word, seed)) * 4.0);
    if (inWord >= wordLen || wHash(vec2(word, seed + 5.0)) > 0.55) return 0.0;
    vec2 f = vec2(fract(p.x / cw), p.y / size);
    float r = wHash(vec2(ci, seed * 7.0));
    float r2 = wHash(vec2(ci, seed * 3.0 + 1.0));
    float t = max(0.075, px * 1.2 / cw); // stroke width in letter units
    float s = 0.0;
    s = max(s, step(r, 0.8) * (1.0 - smoothstep(t * 0.5, t, abs(f.x - 0.12))));       // left upright
    s = max(s, step(0.35, r) * (1.0 - smoothstep(t * 0.5, t, abs(f.x - 0.72))));      // right upright
    s = max(s, step(r2, 0.6) * (1.0 - smoothstep(t * 0.3, t * 0.6, abs(f.y - 0.95))) * step(f.x, 0.8)); // top bar
    s = max(s, step(0.5, r2) * (1.0 - smoothstep(t * 0.5, t, abs((f.y - 0.1) * 0.6 - f.x + 0.12))) * step(f.x, 0.75)); // diagonal
    s = max(s, step(0.7, r) * (1.0 - smoothstep(t * 0.3, t * 0.6, abs(f.y - 0.5))) * step(0.1, f.x) * step(f.x, 0.75)); // middle bar
    s *= step(f.x, 0.82);
    return s * (1.0 - smoothstep(size * 0.06, size * 0.12, px));
  }
`
