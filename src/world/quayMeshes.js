// Draws the bay's quays (quays.js): the deck of pale stone slabs with a granite coping along its edge, and the wall
// dropping into the water, stone above the tide line and dark and weedy below it.
import * as THREE from 'three'
import { planQuays, DECK_Y } from './quays.js'

const DECK = new THREE.Color('#d6cfc2'), COPING = new THREE.Color('#8f8b84'), WALL = new THREE.Color('#857f74'), WET = new THREE.Color('#3e463a')
const BOTTOM = -4

export function deckMaterial() {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.92 })
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vQuayW;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvQuayW = (modelMatrix * vec4(transformed, 1.0)).xyz;')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vQuayW;')
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        // slabs a metre and a half square on the deck (its top faces up), courses on the wall
        vec2 q = vQuayW.xz / 1.6;
        vec2 f = abs(fract(q) - 0.5);
        float px = max(fwidth(q.x), fwidth(q.y));
        float joint = 1.0 - smoothstep(0.47 - px, 0.5 - px * 0.5, max(f.x, f.y));
        float top = step(0.5, abs(normalize(cross(dFdx(vQuayW), dFdy(vQuayW))).y));
        float slab = fract(sin(dot(floor(q), vec2(12.9898, 78.233))) * 43758.5453);
        diffuseColor.rgb *= mix(1.0, (0.94 + 0.1 * slab) * mix(0.86, 1.0, joint), top * step(px, 0.4));
        float course = abs(fract(vQuayW.y / 0.6) - 0.5);
        diffuseColor.rgb *= mix(1.0, mix(0.78, 1.0, smoothstep(0.42, 0.47, 0.5 - course)), (1.0 - top) * step(0.3, vQuayW.y));`
      )
  }
  return mat
}

/** The quays' meshes: deck and coping, and the wall. */
export function quayMeshes(quays = planQuays()) {
  const pos = [], col = []
  const tri = (a, b, c, y, color) => {
    // wound to face up
    const cross = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
    const [p, q] = cross > 0 ? [c, b] : [b, c]
    pos.push(a[0], y, a[1], p[0], y, p[1], q[0], y, q[1])
    for (let k = 0; k < 3; k++) col.push(color.r, color.g, color.b)
  }
  const face = (a, b, y0, y1, color) => {
    // a vertical quad from a to b, its front to the right of a → b (the water's side)
    pos.push(a[0], y1, a[1], b[0], y0, b[1], b[0], y1, b[1], a[0], y1, a[1], a[0], y0, a[1], b[0], y0, b[1])
    for (let k = 0; k < 6; k++) col.push(color.r, color.g, color.b)
  }
  for (const q of quays) {
    for (const [a, b, c, d] of q.quads) {
      tri(a, b, c, DECK_Y, DECK)
      tri(a, c, d, DECK_Y, DECK)
    }
    for (const f of q.fans) for (let k = 0; k < f.pts.length - 1; k++) tri(f.c, f.pts[k], f.pts[k + 1], DECK_Y, DECK)
    // the coping: a granite band along the edge, a hair above the deck
    const w = q.wall
    for (let k = 0; k < w.length - 1; k++) {
      const [ax, az] = w[k], [bx, bz] = w[k + 1]
      const L = Math.hypot(bx - ax, bz - az)
      if (L < 1e-3) continue
      const nx = (bz - az) / L * 0.7, nz = -(bx - ax) / L * 0.7 // toward the land
      tri([ax, az], [bx, bz], [bx + nx, bz + nz], DECK_Y + 0.04, COPING)
      tri([ax, az], [bx + nx, bz + nz], [ax + nx, az + nz], DECK_Y + 0.04, COPING)
      face([ax, az], [bx, bz], 0.25, DECK_Y + 0.04, WALL)
      face([ax, az], [bx, bz], BOTTOM, 0.25, WET)
    }
    // the ends of the run: the deck's edge down to the water
    const first = q.quads[0], last = q.quads[q.quads.length - 1]
    face(first[3], first[0], BOTTOM, DECK_Y, WALL)
    face(last[1], last[2], BOTTOM, DECK_Y, WALL)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
  g.computeVertexNormals()
  const mesh = new THREE.Mesh(g, deckMaterial())
  mesh.receiveShadow = true
  return [mesh]
}
