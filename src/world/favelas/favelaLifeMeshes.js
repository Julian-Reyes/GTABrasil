// Draws the street life planned in favelaLife.js. The small things (poles,
// motorbikes, air conditioners, washing, tables, crates, gas bottles...) are
// streamed near the rider like the city's sidewalk props (favelaStreamed(),
// into StreamedProps); what shapes the skyline from afar (roof parapets and
// half-built walls, awnings, painted signs) is static (favelaLifeMeshes()); the
// cables are one set of lines that fade out with distance.
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { part, box, cyl, WHITE, GLOW, tableGeo, chairGeo, propMaterial } from '../propParts.js'
import { makeInstanced } from '../instancing.js'
import { POLE, FAVELA_SIGNS, WALL_ADS, WALL_AD_ASPECT } from './favelaLife.js'
import { WEAR_GLSL } from '../weathering.js'

/** A concrete utility pole: tapered, a cross-arm with insulators, the low rack, a phone box and a coil of spare cable; `lamp` adds a street light reaching over the road (local +z). */
function poleGeo(lamp) {
  const H = POLE.height
  const parts = [
    part(new THREE.CylinderGeometry(0.085, 0.15, H + 0.6, 4).rotateY(Math.PI / 4), WHITE, 1, { y: H / 2 - 0.3 }),
    part(box(0.11, 0.11, POLE.armHalf * 2 + 0.3), 0x8a857c, 0, { y: POLE.arm }),
    part(box(0.05, 0.05, 0.9), 0x6f6b64, 0, { y: POLE.arm - 0.35, z: 0.3, rx: 0.75 }), // the brace
    part(box(0.07, 0.95, 0.05), 0x6d6f72, 0, { y: POLE.low - 0.3, z: 0.12 }),
    part(box(0.26, 0.36, 0.13), 0x3b3e42, 0, { y: POLE.tel - 0.45, z: 0.16 }), // a phone/fibre box
    part(new THREE.TorusGeometry(0.2, 0.018, 4, 10), 0x161616, 0, { x: -0.11, y: POLE.tel - 1.0, z: 0.05, ry: Math.PI / 2 }),
  ]
  for (const k of [-1, 0, 1]) parts.push(part(cyl(0.045, 0.16, 6), 0xe9e4d8, 0, { y: POLE.arm + 0.13, z: k * POLE.armHalf }))
  for (let k = 0; k < 3; k++) parts.push(part(cyl(0.05, 0.08, 6), 0xd8d4ca, 0, { y: POLE.low - k * 0.3, z: 0.17, rx: Math.PI / 2 }))
  if (lamp) {
    parts.push(
      part(new THREE.CylinderGeometry(0.035, 0.045, 1.9, 5), 0x8c9094, 0, { y: POLE.low + 0.45, z: 0.9, rx: Math.PI / 2 - 0.22 }),
      part(box(0.26, 0.13, 0.56), 0x9ea2a6, 0, { y: POLE.low + 0.66, z: 1.9 }),
      part(box(0.2, 0.03, 0.42), 0xfff0c8, GLOW, { y: POLE.low + 0.585, z: 1.9 }),
    )
  }
  return mergeGeometries(parts)
}
/** A pole-top transformer: a grey can on a bracket on the pole's far side, three bushings on its lid. */
function transformerGeo() {
  const parts = [
    part(box(0.12, 0.12, 0.5), 0x6d6f72, 0, { y: 0.55, z: -0.25 }),
    part(new THREE.CylinderGeometry(0.34, 0.34, 1.05, 10), WHITE, 1, { y: 0.52, z: -0.58 }),
    part(new THREE.CylinderGeometry(0.37, 0.37, 0.06, 10), 0x777b7f, 0, { y: 1.07, z: -0.58 }),
  ]
  for (const k of [-1, 0, 1]) parts.push(part(cyl(0.035, 0.22, 5), 0x6e5a48, 0, { x: k * 0.15, y: 1.2, z: -0.58 }))
  return mergeGeometries(parts)
}
/** A split air conditioner's outside unit on its brackets, its fan grille facing out (local +z). */
function acGeo() {
  return mergeGeometries([
    part(box(0.78, 0.5, 0.36), WHITE, 1, { z: 0.02 }),
    part(new THREE.CylinderGeometry(0.17, 0.17, 0.02, 10), 0x55585c, 0, { x: -0.12, z: 0.205, rx: Math.PI / 2 }),
    part(box(0.18, 0.36, 0.01), 0xb8b5ae, 0, { x: 0.26, z: 0.205 }),
    part(box(0.04, 0.04, 0.4), 0x5a5c60, 0, { x: -0.3, y: -0.27 }),
    part(box(0.04, 0.04, 0.4), 0x5a5c60, 0, { x: 0.3, y: -0.27 }),
  ])
}
/** A satellite dish on a short post, aimed up and out (local +z). */
function dishGeo() {
  return mergeGeometries([
    part(box(0.05, 0.75, 0.05), 0x77797c, 0, { y: 0.37 }),
    part(new THREE.CylinderGeometry(0.36, 0.08, 0.12, 12), WHITE, 1, { y: 0.8, z: 0.06, rx: 1.0 }),
    part(box(0.03, 0.03, 0.42), 0x77797c, 0, { y: 0.92, z: 0.2, rx: -0.5 }),
  ])
}
/** An awning over a door: a sloping sheet and its front flap, in the instance colour, a white stripe along the flap. */
export function awningGeo() {
  return mergeGeometries([
    part(box(1, 0.05, 1), WHITE, 1, { rx: 0.22 }),
    part(box(1, 0.24, 0.02), WHITE, 1, { y: -0.2, z: 0.49 }),
    part(box(1, 0.05, 0.022), 0xf4f1ea, 0, { y: -0.16, z: 0.49 }),
  ])
}
/** A crate of beer bottles: a plastic crate in the instance colour, the bottle caps showing. */
function crateGeo() {
  const parts = [part(box(0.4, 0.28, 0.3), WHITE, 1, { y: 0.14 })]
  for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) parts.push(part(box(0.05, 0.03, 0.05), 0x3a2410, 0, { x: -0.135 + i * 0.09, y: 0.29, z: -0.09 + j * 0.09 }))
  return mergeGeometries(parts)
}
/** A piece of washing on the line: a sheet hanging from its top edge. */
function clothGeo() {
  return part(new THREE.PlaneGeometry(1, 1), WHITE, 1)
}
/** A cooking-gas bottle (a botijão): a squat cylinder with a domed top, the valve and a ring handle. */
function gasGeo() {
  return mergeGeometries([
    part(new THREE.CylinderGeometry(0.17, 0.17, 0.34, 10), WHITE, 1, { y: 0.2 }),
    part(new THREE.SphereGeometry(0.17, 10, 4, 0, Math.PI * 2, 0, Math.PI / 2), WHITE, 1, { y: 0.37 }),
    part(new THREE.CylinderGeometry(0.15, 0.15, 0.03, 10), 0x55585c, 0, { y: 0.02 }),
    part(new THREE.TorusGeometry(0.1, 0.018, 4, 10), 0x8a8d90, 0, { y: 0.56, rx: Math.PI / 2 }),
    part(cyl(0.03, 0.08, 6), 0xc8a03a, 0, { y: 0.55 }),
  ])
}
/** A pot plant by a door: the pot in the instance colour, a mound of leaves. */
function potGeo() {
  return mergeGeometries([
    part(new THREE.CylinderGeometry(0.2, 0.15, 0.36, 8), WHITE, 1, { y: 0.18 }),
    part(new THREE.IcosahedronGeometry(0.3, 0), 0x3f7d34, 0, { y: 0.55 }),
    part(new THREE.IcosahedronGeometry(0.2, 0), 0x56963f, 0, { x: 0.1, y: 0.78, z: -0.05 }),
  ])
}
/** Rubbish bags heaped at the kerb. */
function bagsGeo() {
  return mergeGeometries([
    part(new THREE.IcosahedronGeometry(0.3, 0).scale(1, 0.8, 1), WHITE, 1, { y: 0.24 }),
    part(new THREE.IcosahedronGeometry(0.26, 0).scale(1, 0.85, 1), WHITE, 1, { x: 0.38, y: 0.21, z: 0.1 }),
    part(new THREE.IcosahedronGeometry(0.22, 0), 0x2b3a5c, 0, { x: 0.12, y: 0.5, z: -0.12 }),
  ])
}

/** The small things, as streamed prop kinds: [geometry, material, items] for StreamedProps. */
export function favelaStreamed(life) {
  const mat = propMaterial()
  const cloth = propMaterial()
  cloth.side = THREE.DoubleSide
  return [
    [poleGeo(false), mat, life.poles],
    [poleGeo(true), mat, life.lampPoles],
    [transformerGeo(), mat, life.transformers],
    [acGeo(), mat, life.acs],
    [dishGeo(), mat, life.dishes],
    [tableGeo(), mat, life.tables],
    [chairGeo(), mat, life.chairs],
    [crateGeo(), mat, life.crates],
    [clothGeo(), cloth, life.clothes],
    [gasGeo(), mat, life.gas],
    [potGeo(), mat, life.pots],
    [bagsGeo(), mat, life.bags],
  ]
}

// ---- the painted signs ------------------------------------------------------------
const COLS = 4
const ROWS = Math.ceil(FAVELA_SIGNS.length / COLS)
const SW = 256, SH = 64
const PAINT = [
  ['#f4efe4', '#c1272d'], ['#f7c600', '#1d1d1d'], ['#1d6fb8', '#ffffff'], ['#1f8a4c', '#ffe066'],
  ['#d62828', '#fff7e0'], ['#ffffff', '#1d4f91'], ['#ef7b22', '#ffffff'], ['#7a3fa0', '#fff7e0'],
]
/** Signs painted by hand on boards: a slightly uneven brush letter, a border, weathered. */
function signAtlas() {
  const canvas = document.createElement('canvas')
  canvas.width = COLS * SW
  canvas.height = ROWS * SH
  const ctx = canvas.getContext('2d')
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  FAVELA_SIGNS.forEach(([text], slot) => {
    const x = (slot % COLS) * SW, y = Math.floor(slot / COLS) * SH
    const [bg, fg] = PAINT[(slot * 3) % PAINT.length]
    ctx.fillStyle = bg
    ctx.fillRect(x, y, SW, SH)
    ctx.strokeStyle = fg
    ctx.lineWidth = 4
    ctx.strokeRect(x + 6, y + 6, SW - 12, SH - 12)
    ctx.fillStyle = fg
    let size = 34
    do {
      ctx.font = `italic 800 ${size}px "Trebuchet MS", "Arial Rounded MT Bold", Arial, sans-serif`
      size -= 2
    } while (ctx.measureText(text).width > SW - 30 && size > 10)
    ctx.save()
    ctx.translate(x + SW / 2, y + SH / 2 + 1)
    ctx.rotate(((slot % 3) - 1) * 0.015)
    ctx.fillText(text, 0, 0)
    ctx.restore()
    // weather: grime toward the bottom, a few flakes of paint gone
    const g = ctx.createLinearGradient(0, y, 0, y + SH)
    g.addColorStop(0, 'rgba(0,0,0,0)')
    g.addColorStop(1, 'rgba(40,30,20,0.28)')
    ctx.fillStyle = g
    ctx.fillRect(x, y, SW, SH)
    for (let k = 0; k < 14; k++) {
      ctx.fillStyle = `rgba(120,110,95,${0.25 + ((k * 37) % 10) / 30})`
      ctx.fillRect(x + ((k * 97 + slot * 31) % (SW - 8)), y + ((k * 53 + slot * 17) % (SH - 6)), 3 + (k % 4), 2 + (k % 3))
    }
  })
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 4
  return texture
}
function signMaterial() {
  const mat = new THREE.MeshStandardMaterial({ map: signAtlas(), roughness: 0.85, flatShading: true })
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aSlot;')
      .replace('#include <uv_vertex>', /* glsl */ `#include <uv_vertex>
        vec2 slot = vec2(mod(aSlot, ${COLS.toFixed(1)}), ${(ROWS - 1).toFixed(1)} - floor(aSlot / ${COLS.toFixed(1)}));
        vMapUv = (slot + mix(vec2(0.01), vec2(0.99), uv)) / vec2(${COLS.toFixed(1)}, ${ROWS.toFixed(1)});`)
  }
  mat.customProgramCacheKey = () => 'favela-sign'
  return mat
}

// ---- lettering painted on the walls ----------------------------------------------------
const AD_W = 512, AD_H = AD_W / WALL_AD_ASPECT
/**
 * Brush lettering on nothing (alpha), one row per text: bold condensed capitals, each letter a little off its
 * line and turned, as a sign painter's hand is; an outline under it on some; a short brush stroke under others.
 */
function wallAdAtlas() {
  const canvas = document.createElement('canvas')
  canvas.width = AD_W
  canvas.height = AD_H * WALL_ADS.length
  const ctx = canvas.getContext('2d')
  ctx.textBaseline = 'middle'
  WALL_ADS.forEach(([text, ink, outline], row) => {
    const y = row * AD_H + AD_H / 2
    let size = AD_H * 0.78
    const font = (s) => `900 ${s}px Impact, "Arial Narrow", "Arial Black", sans-serif`
    ctx.font = font(size)
    const spacing = size * 0.06
    const width = () => [...text].reduce((w, ch) => w + ctx.measureText(ch).width + spacing, 0)
    while (width() > AD_W - 24 && size > 12) { size -= 2; ctx.font = font(size) }
    let x = (AD_W - width()) / 2
    if (row % 3 === 1) {
      // a quick brush stroke underlining it
      ctx.fillStyle = ink
      ctx.fillRect(x, y + size * 0.42, width() - spacing, Math.max(2, size * 0.07))
    }
    ;[...text].forEach((ch, i) => {
      const jitter = Math.sin(i * 12.9898 + row * 4.1) * 43758.5453
      const r = jitter - Math.floor(jitter)
      ctx.save()
      ctx.translate(x, y + (r - 0.5) * size * 0.08)
      ctx.rotate((r - 0.5) * 0.08)
      if (outline) {
        ctx.lineWidth = Math.max(2, size * 0.12)
        ctx.strokeStyle = outline
        ctx.lineJoin = 'round'
        ctx.strokeText(ch, 0, 0)
      }
      ctx.fillStyle = ink
      ctx.fillText(ch, 0, 0)
      ctx.restore()
      x += ctx.measureText(ch).width + spacing
    })
  })
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 4
  return texture
}
/** The lettering, cut out of its atlas, faded by the sun and flaking off the wall (weathering.js) by its wear. */
function wallAdMaterial() {
  const mat = new THREE.MeshStandardMaterial({ map: wallAdAtlas(), roughness: 0.95, alphaTest: 0.5, polygonOffset: true, polygonOffsetFactor: -2 })
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aSlot;\nattribute float aWear;\nvarying float vWear;\nvarying vec2 vAdP;')
      .replace('#include <uv_vertex>', /* glsl */ `#include <uv_vertex>
        vMapUv = vec2(uv.x, (${(WALL_ADS.length - 1).toFixed(1)} - aSlot + mix(0.04, 0.96, uv.y)) / ${WALL_ADS.length.toFixed(1)});
        vWear = aWear;
        vAdP = vec2(uv.x * ${WALL_AD_ASPECT.toFixed(1)}, uv.y) * length(instanceMatrix[1].xyz) + instanceMatrix[3].xz * 0.37;`)
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vWear;\nvarying vec2 vAdP;\n' + WEAR_GLSL)
      .replace('#include <map_fragment>', /* glsl */ `#include <map_fragment>
        diffuseColor.rgb = wFade(diffuseColor.rgb, vWear * 1.2);
        // flaked off: the wall shows through
        float flake = wFbm(vAdP * 7.0) + 0.1 * (wNoise(vAdP * 30.0) - 0.5);
        if (flake > 0.86 - vWear * 0.3) discard;
        diffuseColor.rgb *= 1.0 - vWear * 0.3 * smoothstep(0.4, 0.8, wFbm(vAdP * 2.0 + 5.0));`)
  }
  mat.customProgramCacheKey = () => 'favela-wall-ad'
  return mat
}

/** Cables: one line set, dark, fading out past ~200 m so a hillside of them doesn't turn to noise. */
function wireMesh(wires) {
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(wires, 3))
  const mat = new THREE.LineBasicMaterial({ color: 0x1b1b1c, transparent: true, depthWrite: false })
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying float vDist;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvDist = -mvPosition.z;')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vDist;')
      .replace('#include <opaque_fragment>', '#include <opaque_fragment>\ngl_FragColor.a *= 0.9 * (1.0 - smoothstep(90.0, 230.0, vDist));')
  }
  mat.customProgramCacheKey = () => 'favela-wire'
  const lines = new THREE.LineSegments(g, mat)
  lines.frustumCulled = false
  lines.renderOrder = 2
  return lines
}

/** What stays in view from afar: roof walls, awnings, signs, and the cables. */
export function favelaLifeMeshes(life) {
  const wallMat = new THREE.MeshStandardMaterial({ flatShading: true, roughness: 0.95 })
  const boxGeo = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0)
  return [
    makeInstanced(boxGeo, wallMat, life.roofWalls, { cast: true }),
    makeInstanced(awningGeo(), propMaterial(), life.awnings, { cast: false }),
    makeInstanced(new THREE.BoxGeometry(1, 1, 1), signMaterial(), life.signs, { cast: false, attributes: { aSlot: [1, (s) => s.slot] } }),
    makeInstanced(new THREE.PlaneGeometry(1, 1), wallAdMaterial(), life.wallAds, { cast: false, attributes: { aSlot: [1, (s) => s.slot], aWear: [1, (s) => s.wear] } }),
    wireMesh(life.wires),
  ]
}
