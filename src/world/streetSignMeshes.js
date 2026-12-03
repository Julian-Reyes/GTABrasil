// Draws the traffic lights and street signs streetSigns.js plans, as kinds
// for StreamedProps: poles and arms in the props' material; signal heads
// whose lamps a shader switches from one clock (`signalClock`), each instance
// told its group and offset by `aSignal`, so nothing changes per frame on the
// CPU; signs and plates from a canvas atlas of Brazil's regulatory signs,
// picked per instance by `aTile`; and Rio's blue street-name plaques from a
// second atlas with every street's name.
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { part, propMaterial, WHITE } from './propParts.js'
import { SIGN, SIGNAL, streetNames } from './streetSigns.js'

// ---- the sign atlas -------------------------------------------------------------------------
const SIGN_TILES = 16, ST = 128 // one row of 128-pixel tiles
const METAL_TILE = 15

function signAtlas() {
  const canvas = document.createElement('canvas')
  canvas.width = SIGN_TILES * ST
  canvas.height = ST
  const ctx = canvas.getContext('2d')
  const RED = '#c8102e', BLACK = '#141414'
  const disc = (i) => {
    const cx = i * ST + ST / 2, cy = ST / 2
    ctx.fillStyle = RED
    ctx.beginPath()
    ctx.arc(cx, cy, 62, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = '#ffffff'
    ctx.beginPath()
    ctx.arc(cx, cy, 50, 0, Math.PI * 2)
    ctx.fill()
    return [cx, cy]
  }
  // an arrow along a path of points, a head at the last one
  const arrow = (pts, w = 9) => {
    ctx.strokeStyle = BLACK
    ctx.fillStyle = BLACK
    ctx.lineWidth = w
    ctx.lineJoin = 'round'
    ctx.beginPath()
    pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)))
    const [x1, y1] = pts[pts.length - 1], [x0, y0] = pts[pts.length - 2]
    const a = Math.atan2(y1 - y0, x1 - x0)
    // stop the shaft short of the head's tip
    ctx.stroke()
    ctx.beginPath()
    ctx.moveTo(x1 + Math.cos(a) * 8, y1 + Math.sin(a) * 8)
    ctx.lineTo(x1 + Math.cos(a + 2.4) * 15, y1 + Math.sin(a + 2.4) * 15)
    ctx.lineTo(x1 + Math.cos(a - 2.4) * 15, y1 + Math.sin(a - 2.4) * 15)
    ctx.closePath()
    ctx.fill()
  }
  const at = (cx, cy) => (dx, dy) => [cx + dx, cy + dy]
  {
    const p = at(...disc(SIGN.straight))
    arrow([p(0, 30), p(0, -24)])
  }
  {
    const p = at(...disc(SIGN.left))
    arrow([p(8, 30), p(8, -6), p(-22, -6)])
  }
  {
    const p = at(...disc(SIGN.right))
    arrow([p(-8, 30), p(-8, -6), p(22, -6)])
  }
  {
    const p = at(...disc(SIGN.straightLeft))
    arrow([p(6, 30), p(6, -24)])
    arrow([p(6, 8), p(-6, -4), p(-24, -4)])
  }
  {
    const p = at(...disc(SIGN.straightRight))
    arrow([p(-6, 30), p(-6, -24)])
    arrow([p(-6, 8), p(6, -4), p(24, -4)])
  }
  {
    const p = at(...disc(SIGN.leftRight))
    arrow([p(0, 30), p(0, 0), p(-24, 0)])
    arrow([p(0, 0), p(24, 0)])
  }
  {
    // no entry: a red disc with a white bar
    const cx = SIGN.noEntry * ST + ST / 2, cy = ST / 2
    ctx.fillStyle = '#ffffff'
    ctx.beginPath()
    ctx.arc(cx, cy, 63, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = RED
    ctx.beginPath()
    ctx.arc(cx, cy, 59, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(cx - 40, cy - 10, 80, 20)
  }
  // the plates: white, a black border, the middle band of the tile (2:1)
  const plate = (i) => {
    const x = i * ST
    ctx.fillStyle = BLACK
    ctx.fillRect(x + 2, 34, ST - 4, 60)
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(x + 6, 38, ST - 12, 52)
    return x
  }
  {
    const x = plate(SIGN.oneWay)
    arrow([[x + 18, 64], [x + 100, 64]], 12)
  }
  {
    const x = plate(SIGN.twoWay)
    arrow([[x + 24, 52], [x + 100, 52]], 8)
    arrow([[x + 104, 76], [x + 28, 76]], 8)
  }
  ctx.fillStyle = '#9aa0a5' // the backs: bare galvanised steel
  ctx.fillRect(METAL_TILE * ST, 0, ST, ST)
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 4
  return tex
}

// ---- the plaque atlas -----------------------------------------------------------------------
const PC = 8, PR = 16, PW = 256, PH = 64
const BLANK_PLAQUE = PC * PR - 1

function plaqueAtlas(streets) {
  const canvas = document.createElement('canvas')
  canvas.width = PC * PW
  canvas.height = PR * PH
  const ctx = canvas.getContext('2d')
  const names = streetNames(streets)
  const all = [...names.ns, ...names.ew]
  const BLUE = '#173a8a'
  ctx.fillStyle = BLUE
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  all.forEach((name, i) => {
    const x = (i % PC) * PW, y = Math.floor(i / PC) * PH
    ctx.strokeStyle = '#ffffff'
    ctx.lineWidth = 3
    ctx.strokeRect(x + 5, y + 5, PW - 10, PH - 10)
    ctx.fillStyle = '#ffffff'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.font = 'bold 26px sans-serif'
    ctx.fillText(name, x + PW / 2, y + PH / 2 - 4, PW - 26)
    ctx.font = '10px sans-serif'
    ctx.fillText(`CEP 22${String(100 + ((i * 37) % 900)).padStart(3, '0')}-0${String((i * 13) % 100).padStart(2, '0')}`, x + PW / 2, y + PH - 13)
  })
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 4
  return tex
}

// ---- geometry -------------------------------------------------------------------------------

/** A part for the sign shaders: non-indexed, keeping its uvs, `aFace` 1 where the atlas shows, 0 for bare metal. */
function face(geometry, f, uvMap = null) {
  const g = geometry.index ? geometry.toNonIndexed() : geometry
  const n = g.attributes.position.count
  if (uvMap) {
    const uv = g.attributes.uv
    for (let i = 0; i < n; i++) {
      const [u, v] = uvMap(uv.getX(i), uv.getY(i))
      uv.setXY(i, u, v)
    }
  }
  g.setAttribute('aFace', new THREE.BufferAttribute(new Float32Array(n).fill(f), 1))
  return g
}

/** A round sign 0.6 m across, facing +z, its back and rim bare metal, a clamp to the pole behind. */
function roundSignGeo() {
  return mergeGeometries([
    face(new THREE.CircleGeometry(0.3, 28).translate(0, 0, 0.006), 1),
    face(new THREE.CircleGeometry(0.3, 28).rotateY(Math.PI).translate(0, 0, -0.006), 0),
    face(new THREE.CylinderGeometry(0.3, 0.3, 0.012, 28, 1, true).rotateX(Math.PI / 2), 0),
    face(new THREE.BoxGeometry(0.05, 0.14, 0.09).translate(0, 0, -0.05), 0),
  ])
}

/** A rectangular plate 0.5 × 0.25 m in the plane x–y; both faces show it, the back mirrored so its arrow points the same way. */
function plateGeo() {
  const band = (u, v) => [u, 0.25 + v * 0.5]
  return mergeGeometries([
    face(new THREE.PlaneGeometry(0.5, 0.25).translate(0, 0, 0.005), 1, band),
    face(new THREE.PlaneGeometry(0.5, 0.25).rotateY(Math.PI).translate(0, 0, -0.005), 1, (u, v) => band(1 - u, v)),
    face(new THREE.BoxGeometry(0.5, 0.25, 0.008), 0),
  ])
}

/** A street-name plaque 0.64 × 0.16 m, readable from both sides. */
function plaqueGeo() {
  return mergeGeometries([
    face(new THREE.PlaneGeometry(0.64, 0.16).translate(0, 0, 0.007), 1),
    face(new THREE.PlaneGeometry(0.64, 0.16).rotateY(Math.PI).translate(0, 0, -0.007), 1),
    face(new THREE.BoxGeometry(0.64, 0.16, 0.012), 0),
  ])
}

const poleGeo = (r0, r1, sides) => mergeGeometries([part(new THREE.CylinderGeometry(r0, r1, 1, sides).translate(0, 0.5, 0), WHITE, 1)])
/** An arm along +z from the pole, one metre long (scaled to its reach), tapering to its end. */
const armGeo = () => mergeGeometries([part(new THREE.CylinderGeometry(0.045, 0.065, 1, 8).rotateX(Math.PI / 2).translate(0, 0, 0.5), WHITE, 1)])

/** A three-lamp signal head facing +z: black housing on a yellow-edged backboard, hooded lenses; `aLamp` 0 red, 1 amber, 2 green, -1 the rest. */
function signalHeadGeo() {
  const lamp = (g, k) => {
    const n = g.attributes.position.count
    g.setAttribute('aLamp', new THREE.BufferAttribute(new Float32Array(n).fill(k), 1))
    return g
  }
  const parts = [
    lamp(part(new THREE.BoxGeometry(0.34, 1.0, 0.24), 0x1c1e20, 0), -1),
    lamp(part(new THREE.BoxGeometry(0.54, 1.2, 0.02).translate(0, 0, -0.13), 0x121314, 0), -1),
    lamp(part(new THREE.BoxGeometry(0.58, 1.24, 0.01).translate(0, 0, -0.142), 0xd8b21c, 0), -1),
    lamp(part(new THREE.BoxGeometry(0.04, 0.16, 0.04).translate(0, 0.58, 0), 0x2a2c2e, 0), -1),
  ]
  const LENS = [0xff2a1a, 0xffaa1c, 0x1cff70]
  ;[0.31, 0, -0.31].forEach((y, k) => {
    parts.push(lamp(part(new THREE.CircleGeometry(0.1, 18).translate(0, y, 0.122), LENS[k], 0), k))
    parts.push(lamp(part(new THREE.CylinderGeometry(0.125, 0.125, 0.17, 12, 1, true, Math.PI / 2, Math.PI).rotateX(Math.PI / 2).translate(0, y, 0.205), 0x16181a, 0), -1))
  })
  return mergeGeometries(parts)
}

// ---- materials ------------------------------------------------------------------------------

/** Seconds on the signals' clock; StreetProps advances it every frame. */
export const signalClock = { value: 0 }

function signalMaterial() {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, side: THREE.DoubleSide })
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = signalClock
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aLamp;\nattribute vec2 aSignal;\nuniform float uTime;\nvarying float vLit;\nvarying float vIsLamp;')
      .replace('#include <begin_vertex>', /* glsl */ `#include <begin_vertex>
        // this head's place in the cycle: group 0 is green, then amber, then red while group 1 goes
        float cyc = mod(uTime + aSignal.y * ${SIGNAL.period.toFixed(1)}, ${SIGNAL.period.toFixed(1)});
        if (aSignal.x > 0.5) cyc = mod(cyc + ${(SIGNAL.period / 2).toFixed(1)}, ${SIGNAL.period.toFixed(1)});
        float lit = cyc < ${SIGNAL.green.toFixed(1)} ? 2.0 : (cyc < ${(SIGNAL.green + SIGNAL.amber).toFixed(1)} ? 1.0 : 0.0);
        vIsLamp = step(-0.5, aLamp);
        vLit = vIsLamp * (1.0 - step(0.5, abs(aLamp - lit)));`)
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vLit;\nvarying float vIsLamp;')
      .replace('#include <color_fragment>', '#include <color_fragment>\nif (vIsLamp > 0.5) diffuseColor.rgb *= mix(0.08, 0.5, vLit);')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vColor.rgb * vLit * 2.6;')
  }
  mat.customProgramCacheKey = () => 'traffic-signal'
  return mat
}

/** A material showing one tile of an atlas per instance (`aTile`); faces with `aFace` 0 show tile `blank`. */
function atlasMaterial(map, key, cols, rows, blank) {
  const mat = new THREE.MeshStandardMaterial({ map, roughness: 0.45, metalness: 0.15 })
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aTile;\nattribute float aFace;')
      .replace('#include <uv_vertex>', /* glsl */ `#include <uv_vertex>
        float tile = aFace > 0.5 ? aTile : ${blank.toFixed(1)};
        float col = mod(tile, ${cols.toFixed(1)}), row = floor(tile / ${cols.toFixed(1)});
        vMapUv = vec2((vMapUv.x + col) / ${cols.toFixed(1)}, (vMapUv.y + ${(rows - 1).toFixed(1)} - row) / ${rows.toFixed(1)});`)
  }
  mat.customProgramCacheKey = () => key
  return mat
}

/** StreamedProps kinds for the signs and lights in `props` (planStreetProps), the plaques named from `streets`. */
export function signKinds(props, streets) {
  if (!props.signPoles || !streets) return []
  const prop = propMaterial()
  const signs = atlasMaterial(signAtlas(), 'street-sign', SIGN_TILES, 1, METAL_TILE)
  const plaques = atlasMaterial(plaqueAtlas(streets), 'street-plaque', PC, PR, BLANK_PLAQUE)
  return [
    [poleGeo(0.035, 0.04, 8), prop, props.signPoles],
    [poleGeo(0.07, 0.095, 10), prop, props.lightPoles],
    [armGeo(), prop, props.arms],
    [signalHeadGeo(), signalMaterial(), props.heads, { aSignal: 2 }],
    [roundSignGeo(), signs, props.signs, { aTile: 1 }],
    [plateGeo(), signs, props.plates, { aTile: 1 }],
    [plaqueGeo(), plaques, props.plaques, { aTile: 1 }],
  ]
}
