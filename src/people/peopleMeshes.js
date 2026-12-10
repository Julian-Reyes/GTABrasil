import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { part } from '../world/propParts.js'

/** A 600 ml bottle standing in its insulating sleeve (the instance colour), the brown shoulder and neck out of the top. */
export function sleevedBottleGeometry() {
  const c = (r0, r1, h, seg) => new THREE.CylinderGeometry(r0, r1, h, seg)
  return mergeGeometries([
    part(c(0.047, 0.047, 0.2, 10), 0xffffff, 1, { y: 0.1 }),
    part(c(0.049, 0.049, 0.022, 10), 0xe8e8e2, 0, { y: 0.19 }),
    part(c(0.016, 0.034, 0.05, 8), 0x4a2208, 0, { y: 0.225 }),
    part(c(0.014, 0.015, 0.06, 6), 0x4a2208, 0, { y: 0.28 }),
    part(c(0.016, 0.016, 0.012, 6), 0xc8a030, 0, { y: 0.316 }),
  ])
}
/** A copo americano: a short faceted glass of beer with a head of foam. */
export function beerGlassGeometry() {
  return mergeGeometries([
    part(new THREE.CylinderGeometry(0.034, 0.028, 0.08, 8), 0xd89a28, 0, { y: 0.04 }),
    part(new THREE.CylinderGeometry(0.035, 0.034, 0.016, 8), 0xf4efe0, 0, { y: 0.088 }),
  ])
}

// Facing +z, with the origin at the feet. Each piece follows its existing joint in
// PERSON_POSE. The person's right is -x (drink), left is +x (dog lead).
export { POSE, FLAG, TOP, SHOES } from './peoplePlan.js'

const P = { torso: 0, head: 1, hair: 2, lThigh: 3, lShin: 4, rThigh: 5, rShin: 6, lUpper: 7, lFore: 8, rUpper: 9, rFore: 10, bottle: 11 }
const SURFACE = { torso: 0, face: 1, hair: 2, leg: 3, arm: 4, foot: 5, strap: 6, drink: 7, skin: 8 }
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d)

function piece(geo, part, { x = 0, y = 0, z = 0, rx = 0 } = {}) {
  const g = geo.index ? geo.toNonIndexed() : geo
  if (rx) g.rotateX(rx)
  g.translate(x, y, z)
  g.deleteAttribute('uv')
  // the part, and in its fraction the piece's height (/4), so the outfit colours each piece flat by where it is
  g.computeBoundingBox()
  const cy = (g.boundingBox.min.y + g.boundingBox.max.y) / 2
  const tag = part + Math.min(Math.max(cy, 0), 1.96) / 4
  g.setAttribute('aPart', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count).fill(tag), 1))
  return g
}

// An indexed loft with shared normals around each ring. A zero-width row is a
// single pole. Profiles give [height, half-width, front depth, back depth, centre z].
function loft(rows, sides, sculpt = (point) => point) {
  const positions = [], indices = []
  let prev
  for (const [y, width, front, back = front, centre = 0] of rows) {
    const ring = []
    for (let j = 0; j < (width === 0 ? 1 : sides); j++) {
      const angle = j * Math.PI * 2 / sides
      const u = Math.sin(angle), v = Math.cos(angle)
      ring.push(positions.length / 3)
      positions.push(...sculpt([width * u, y, centre + v * (v > 0 ? front : back)], u, v, angle))
    }
    if (prev) {
      for (let j = 0; j < sides; j++) {
        const k = (j + 1) % sides
        const a = prev[j % prev.length], b = prev[k % prev.length]
        const c = ring[j % ring.length], d = ring[k % ring.length]
        if (a !== b) indices.push(a, b, c)
        if (c !== d) indices.push(b, d, c)
      }
    }
    prev = ring
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  return geo
}

const bump = (x, centre, width) => Math.exp(-(((x - centre) / width) ** 2))
const oval = (x, y, z, sides = 8, rows = 5) => new THREE.SphereGeometry(1, sides, rows).scale(x, y, z)

// Octahedral encoding fits the target normal alongside its position offset in
// one attribute, within WebGL2's minimum of 16 attribute slots.
function packShapeNormal(x, y, z) {
  const scale = Math.abs(x) + Math.abs(y) + Math.abs(z)
  let u = x / scale, v = y / scale
  if (z < 0) [u, v] = [(1 - Math.abs(v)) * (u < 0 ? -1 : 1), (1 - Math.abs(u)) * (v < 0 ? -1 : 1)]
  return Math.round((u + 1) * 127.5) * 256 + Math.round((v + 1) * 127.5)
}

function personPiece(geo, part, surface, { ao = () => 1, roughness = 0.56, variant = 0, shape } = {}) {
  geo.deleteAttribute('uv')
  geo.computeBoundingBox()
  const { min, max } = geo.boundingBox
  // Retain the part tag's fractional height, used to distinguish the drink's neck.
  const tag = part + (min.y + max.y) / 8
  const { position } = geo.attributes
  const target = shape?.attributes ?? geo.attributes
  const targetNormal = target.normal
  const details = [], morph = []
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i), y = position.getY(i), z = position.getZ(i)
    details.push(surface, ao(x, y, z), roughness, variant)
    morph.push(target.position.getX(i) - x, target.position.getY(i) - y, target.position.getZ(i) - z,
      shape ? packShapeNormal(targetNormal.getX(i), targetNormal.getY(i), targetNormal.getZ(i)) : 0)
  }
  geo.setAttribute('aPart', new THREE.Float32BufferAttribute(new Float32Array(position.count).fill(tag), 1))
  geo.setAttribute('aSurface', new THREE.Float32BufferAttribute(details, 4))
  geo.setAttribute('aShape', new THREE.Float32BufferAttribute(morph, 4))
  return geo
}

const TORSO = [
  [0.855, 0, 0, 0, -0.025],
  [0.878, 0.126, 0.071, 0.092, -0.015],
  [0.935, 0.177, 0.095, 0.124, -0.012],
  [0.997, 0.174, 0.091, 0.111, -0.009],
  [1.067, 0.151, 0.090, 0.072, -0.003],
  [1.152, 0.150, 0.096, 0.083],
  [1.248, 0.169, 0.102, 0.099],
  [1.332, 0.182, 0.113, 0.107],
  [1.406, 0.195, 0.105, 0.103],
  [1.472, 0.190, 0.080, 0.074],
  [1.513, 0.107, 0.057, 0.056, -0.005],
  [1.532, 0.054, 0.051, 0.049, -0.005],
]
function torso(curved = false) {
  return loft(TORSO, 14, ([x, y, z], u, v) => {
    const front = Math.max(0, v), back = Math.max(0, -v)
    const chest = bump(y, 1.342, 0.074) * bump(Math.abs(u), 0.43, 0.28) * front
    // Pectorals and shoulder blades, with the spine and small of the back recessed.
    z += 0.014 * chest - 0.012 * bump(y, 1.375, 0.082) * Math.abs(u) * back
    z += 0.009 * bump(y, 1.25, 0.18) * bump(u, 0, 0.24) * back
    // The two sides of the seat round out, with a slight crease in the middle.
    z -= 0.023 * bump(y, 0.934, 0.065) * bump(Math.abs(u), 0.49, 0.32) * back
    if (curved) {
      x *= 1 + 0.11 * bump(y, 0.95, 0.10) - 0.09 * bump(y, 1.14, 0.13) - 0.065 * bump(y, 1.44, 0.12)
      z += 0.047 * chest - 0.013 * bump(y, 0.94, 0.078) * back
    }
    return [x, y - 0.024 * u * u * bump(y, 1.473, 0.057), z]
  })
}

const HEAD = [
  [1.559, 0, 0, 0, 0.015],
  [1.575, 0.045, 0.066, 0.041, 0.012],
  [1.600, 0.068, 0.078, 0.062, 0.009],
  [1.620, 0.081, 0.083, 0.080, 0.002],
  [1.642, 0.091, 0.088, 0.092],
  [1.659, 0.095, 0.090, 0.098],
  [1.678, 0.096, 0.092, 0.101],
  [1.701, 0.097, 0.098, 0.103],
  [1.731, 0.091, 0.092, 0.097],
  [1.762, 0.069, 0.073, 0.077, -0.003],
  [1.786, 0, 0, 0, -0.004],
]
function head() {
  return loft(HEAD, 16, ([x, y, z], u, v) => {
    const front = Math.max(0, v)
    const nose = bump(u, 0, 0.24) * (0.036 * bump(y, 1.646, 0.014) + 0.017 * bump(y, 1.667, 0.025))
    const socket = 0.014 * bump(Math.abs(u), 0.45, 0.22) * bump(y, 1.671, 0.014)
    const cheek = 0.013 * bump(Math.abs(u), 0.63, 0.24) * bump(y, 1.637, 0.023)
    return [x, y, z + front * (nose - socket + cheek)]
  })
}

function hairCap(curly = false) {
  // Same topology for close-cropped and curly hair, with a higher hairline at
  // the forehead and more coverage behind the ears.
  return loft([[1, 1, 1], [0.82, 1, 1], [0.64, 1, 1], [0.44, 1, 1], [0.24, 1, 1], [0, 0, 0]], 16,
    ([, row], u, v, angle) => {
      const polar = row * (1.68 - 0.60 * v)
      const wave = curly ? 0.06 * Math.sin(angle * 5 + row * 7) * Math.sin(row * Math.PI) : 0
      const r = Math.sin(polar) * (1 + wave)
      const x = (curly ? 0.128 : 0.103) * r * u
      const y = 1.684 + (curly ? 0.155 : 0.112) * Math.cos(polar) + wave * 0.07
      const z = -0.003 + (curly ? 0.134 : 0.114) * r * v
      return [x, y, z]
    })
}

function hairCurtain() {
  return loft([
    [1.401, 0, 0, 0, -0.103],
    [1.431, 0.111, 0.033, 0.038, -0.094],
    [1.513, 0.109, 0.042, 0.042, -0.085],
    [1.625, 0.102, 0.049, 0.057, -0.061],
    [1.709, 0.085, 0.039, 0.035, -0.060],
    [1.742, 0, 0, 0, -0.060],
  ], 12, ([x, y, z], u, v) => [x, y + 0.025 * u * u * bump(y, 1.43, 0.06), z + 0.024 * u * u + 0.005 * Math.cos(u * 16) * Math.max(0, -v)])
}

const THIGH = [
  [0.408, 0, 0, 0],
  [0.450, 0.052, 0.058, 0.045, 0.005],
  [0.501, 0.058, 0.068, 0.052, 0.009],
  [0.606, 0.065, 0.077, 0.060, 0.006],
  [0.733, 0.078, 0.093, 0.073],
  [0.845, 0.088, 0.096, 0.087, -0.010],
  [0.927, 0.081, 0.079, 0.094, -0.014],
  [0.997, 0, 0, 0, -0.018],
]
const SHIN = [
  [0.037, 0, 0, 0],
  [0.067, 0.038, 0.038, 0.042],
  [0.112, 0.035, 0.038, 0.046],
  [0.225, 0.043, 0.041, 0.058, -0.005],
  [0.321, 0.059, 0.048, 0.079, -0.009],
  [0.397, 0.058, 0.053, 0.069, -0.007],
  [0.469, 0.052, 0.060, 0.052, 0.005],
  [0.517, 0, 0, 0, 0.004],
]
const UPPER_ARM = [
  [1.109, 0, 0, 0],
  [1.158, 0.038, 0.043, 0.041, -0.005],
  [1.235, 0.042, 0.048, 0.047],
  [1.329, 0.051, 0.056, 0.049, 0.003],
  [1.411, 0.055, 0.054, 0.050],
  [1.465, 0.052, 0.044, 0.044],
  [1.508, 0, 0, 0],
]
const FOREARM = [
  [0.855, 0, 0, 0],
  [0.885, 0.025, 0.029, 0.023],
  [0.956, 0.030, 0.033, 0.027],
  [1.048, 0.039, 0.044, 0.035],
  [1.133, 0.039, 0.041, 0.039, -0.004],
  [1.191, 0, 0, 0, -0.005],
]
const FOOT = [
  [0.003, 0, 0, 0, 0.050],
  [0.003, 0.047, 0.118, 0.111, 0.050],
  [0.019, 0.052, 0.125, 0.113, 0.050],
  [0.038, 0.051, 0.122, 0.108, 0.050],
  [0.059, 0.042, 0.100, 0.098, 0.044],
  [0.083, 0.035, 0.038, 0.056, 0.007],
  [0.104, 0, 0, 0],
]

export function personGeometry() {
  const parts = []
  const add = (geo, part, surface, options) => parts.push(personPiece(geo, part, surface, options))
  add(torso(), P.torso, SURFACE.torso, {
    shape: torso(true),
    ao: (x, y, z) => 1 - 0.18 * bump(Math.abs(x), 0.176, 0.042) * bump(y, 1.363, 0.079)
      - 0.11 * bump(x, 0, 0.07) * bump(y, 1.471, 0.062) * Number(z > 0),
  })
  add(loft([[1.463, 0, 0], [1.505, 0.068, 0.063], [1.549, 0.049, 0.046], [1.599, 0.055, 0.050], [1.619, 0, 0]], 10), P.head, SURFACE.skin, {
    ao: (x, y, z) => 1 - 0.22 * bump(y, 1.561, 0.042) * (z > 0 ? 1 : 0.5),
  })
  add(head(), P.head, SURFACE.face, {
    ao: (x, y, z) => 1 - 0.17 * bump(y, 1.574, 0.029) - 0.11 * bump(y, 1.667, 0.018) * bump(Math.abs(x), 0.045, 0.028) * Number(z > 0.04),
  })
  add(hairCap(), P.hair, SURFACE.hair, { shape: hairCap(true), roughness: 0.76, ao: (x, y) => 0.86 + 0.14 * bump(y, 1.783, 0.058) })
  add(hairCurtain(), P.hair, SURFACE.hair, { variant: 1, roughness: 0.78, ao: (x, y) => 0.80 + 0.18 * bump(y, 1.68, 0.14) })
  add(oval(0.059, 0.052, 0.053, 9, 5).translate(0, 1.758, -0.101), P.hair, SURFACE.hair, { variant: 2, roughness: 0.78 })

  for (const side of [1, -1]) {
    const [thigh, shin, upper, fore] = side > 0 ? [P.lThigh, P.lShin, P.lUpper, P.lFore] : [P.rThigh, P.rShin, P.rUpper, P.rFore]
    const x = side * 0.09, ax = side * 0.235
    add(oval(0.020, 0.034, 0.021, 6, 5).rotateX(-0.24).translate(side * 0.094, 1.650, -0.008), P.head, SURFACE.skin, {
      ao: (ex, y, z) => 0.90 - 0.12 * bump(y, 1.654, 0.017) * bump(z, 0.006, 0.015),
    })
    const thighProfile = (curved) => loft(THIGH, 10, ([tx, y, z]) => [
      tx + x + (curved ? 0.012 * side * bump(y, 0.897, 0.112) : 0), y, z,
    ])
    add(thighProfile(false), thigh, SURFACE.leg, {
      shape: thighProfile(true),
      ao: (tx, y) => 1 - 0.23 * bump(tx, 0, 0.065) * bump(y, 0.858, 0.115),
    })
    add(loft(SHIN, 10).translate(x, 0, 0), shin, SURFACE.leg, {
      ao: (sx, y, z) => 1 - 0.11 * bump(y, 0.461, 0.049) * Number(z < 0),
    })
    add(loft(FOOT, 10, ([fx, y, z]) => [x + fx + side * 0.009 * bump(z, -0.041, 0.077) - side * 0.007 * bump(z, 0.136, 0.072), y, z]), shin, SURFACE.foot)
    for (const edge of [1, -1]) {
      const strap = new THREE.CatmullRomCurve3([
        new THREE.Vector3(x + edge * 0.045, 0.023, 0.024),
        new THREE.Vector3(x + edge * 0.032, 0.074, 0.055),
        new THREE.Vector3(x - side * 0.013, 0.057, 0.126),
      ])
      add(new THREE.TubeGeometry(strap, 3, 0.008, 4, false), shin, SURFACE.strap, { roughness: 0.67 })
    }

    add(loft(UPPER_ARM, 9, ([ux, y, z]) => [ax + ux - side * 0.042 * bump(y, 1.475, 0.086), y, z]), upper, SURFACE.arm, {
      ao: (ux, y) => 1 - 0.19 * bump(ux, side * 0.150, 0.064) * bump(y, 1.387, 0.112),
    })
    add(loft(FOREARM, 9).translate(ax, 0, 0), fore, SURFACE.arm)
    add(oval(0.034, 0.055, 0.028, 7).rotateX(-0.22).translate(ax, 0.833, 0.005), fore, SURFACE.skin)
    add(oval(0.016, 0.031, 0.017, 6, 4).rotateX(0.37).rotateZ(side * -0.35).translate(ax - side * 0.023, 0.846, 0.025), fore, SURFACE.skin, {
      ao: () => 0.92,
    })
  }
  // A long-neck in the right hand, also used for a glass of beer.
  add(new THREE.CylinderGeometry(0.028, 0.032, 0.15, 6).translate(-0.235, 0.8, 0.045), P.bottle, SURFACE.drink, { roughness: 0.34 })
  add(new THREE.CylinderGeometry(0.012, 0.02, 0.07, 6).translate(-0.235, 0.7, 0.045), P.bottle, SURFACE.drink, { roughness: 0.34 })
  return mergeGeometries(parts)
}

// The pose, as GLSL: limb angles about the x axis (negative swings a limb
// forward) from the pose kind, the clock and the instance's phase.
const PERSON_SURFACES = Object.entries(SURFACE).map(([k, v]) => `const float PERSON_${k.toUpperCase()} = ${v}.0;`).join('\n')

const PERSON_VERTEX = /* glsl */ `
  uniform float uTime;
  attribute float aPart;
  attribute vec4 aSurface;
  attribute vec4 aShape;
  attribute vec4 aPose;
  attribute vec4 aStyle;
  attribute vec3 aPants;
  attribute vec3 aSkin;
  attribute vec3 aHair;

  vec3 shapeNormal(float packedNormal) {
    vec2 uv = vec2(floor(packedNormal / 256.0), mod(packedNormal, 256.0)) / 127.5 - 1.0;
    vec3 n = vec3(uv, 1.0 - abs(uv.x) - abs(uv.y));
    n.xy -= max(0.0, -n.z) * sign(n.xy);
    return normalize(n);
  }

  vec3 turnX(vec3 p, vec3 c, float a) {
    p -= c;
    float s = sin(a), k = cos(a);
    return c + vec3(p.x, p.y * k - p.z * s, p.y * s + p.z * k);
  }
  // 0 → 1 → 0 over a short stretch of a long cycle: a sip, a gesture
  float pulse(float t, float period, float at, float len) {
    float f = fract(t / period);
    return smoothstep(at, at + len * 0.3, f) * (1.0 - smoothstep(at + len * 0.7, at + len, f));
  }
`

const PERSON_POSE = /* glsl */ `
  float kind = floor(aPose.x + 0.5);
  float t = uTime * aPose.z + aPose.y;
  float flags = aPose.w;
  bool hasGlass = mod(floor(flags / 4.0), 2.0) > 0.5; // a small glass instead of a bottle
  bool hasBottle = mod(flags, 2.0) > 0.5 || hasGlass;
  bool hasLead = mod(floor(flags / 2.0), 2.0) > 0.5;
  float part = floor(aPart + 0.5);
  // Use the joint's side even where a thigh reaches across the centreline.
  float side = part == 3.0 || part == 4.0 || part == 7.0 || part == 8.0 ? 1.0 : -1.0;
  bool leg = part >= 3.0 && part <= 6.0;
  bool shin = part == 4.0 || part == 6.0;
  bool arm = part >= 7.0;
  bool fore = part == 8.0 || part == 10.0 || part == 11.0;
  bool upper = part <= 2.0 || arm;

  float hipA = 0.0, kneeA = 0.0, shA = 0.0, elA = -0.12, lean = 0.0, lift = 0.0;
  float leg_ = t + (side > 0.0 ? 0.0 : 3.14159);
  if (kind == 0.0 || kind == 6.0) {
    // walking (or jogging, bigger and with bent arms): legs and arms in opposition, a bob each step
    float big = kind == 6.0 ? 1.45 : 1.0;
    float s = sin(leg_);
    hipA = -0.4 * big * s;
    kneeA = 0.12 + 0.6 * big * max(0.0, sin(leg_ + 1.9));
    shA = 0.34 * big * s;
    elA = kind == 6.0 ? -1.45 : -0.22 - 0.18 * max(0.0, -s);
    lift = (kind == 6.0 ? 0.06 : 0.025) * abs(cos(t));
    lean = kind == 6.0 ? 0.14 : 0.03;
  } else if (kind == 1.0) {
    // on a chair or bench: thighs forward, shins down, forearms out on the table or the lap
    hipA = -1.52; kneeA = 1.47; lift = -0.43; lean = -0.06;
    shA = -0.42; elA = -1.0;
  } else if (kind == 2.0) {
    // a low beach chair, leaning back with the legs out
    hipA = -1.72; kneeA = 1.0; lift = -0.63; lean = -0.55;
    shA = -0.25; elA = -0.55;
  } else if (kind == 3.0 || kind == 4.0) {
    // lying on a towel, on the back with an arm up now and then, or face down with the arms under the head
    kneeA = kind == 3.0 ? 0.0 : 0.15 * (0.5 + 0.5 * sin(t * 0.3));
    if (kind == 3.0) { shA = side > 0.0 ? -2.9 * pulse(t, 23.0, 0.2, 0.5) : 0.0; elA = side > 0.0 ? -1.6 * pulse(t, 23.0, 0.2, 0.5) : 0.0; }
    else { shA = -2.85; elA = -1.7; }
  } else if (kind == 5.0) {
    // standing about: a little sway, now and then a gesture
    hipA = 0.04 * sin(t * 0.7) * side;
    float g = pulse(t, 7.0, 0.3, 0.35);
    shA = side < 0.0 ? -0.5 * g : 0.0;
    elA = side < 0.0 ? -0.15 - 1.1 * g : -0.15;
  } else if (kind == 8.0) {
    // aiming a pistol two-handed (the police): both arms out in front, the left a little bent, feet apart
    shA = side < 0.0 ? -1.5 : -1.36;
    elA = side < 0.0 ? -0.04 : -0.32;
    hipA = 0.1 * side; kneeA = 0.1; lean = 0.05;
  } else if (kind == 7.0) {
    // footvolley: hopping, arms up for balance on the jump
    float h = max(0.0, sin(t));
    lift = 0.32 * h * h;
    hipA = -0.35 * h; kneeA = 0.7 * h;
    shA = -0.5 - 1.6 * h * (side > 0.0 ? 1.0 : 0.8); elA = -0.3;
  }
  // a sip: the right arm brings the bottle up to the mouth
  if (hasBottle && side < 0.0 && kind <= 2.0) {
    float d = pulse(t, 9.0 + 3.0 * fract(aPose.y * 0.37), 0.15, 0.2);
    shA = mix(shA, -1.15, d);
    elA = mix(elA, -2.3, d);
  }
  // holding a dog's lead in the left hand, a little forward
  if (hasLead && side > 0.0 && (kind == 0.0 || kind == 5.0)) { shA = -0.35; elA = -0.55; }

  float surface = aSurface.x;
  float topStyle = floor(aStyle.y + 0.5);
  // Outfits already scale the figures by build. A softer transition covers the
  // overlap in heights, and the bikini outfit always takes the curvier profile.
  float heightScale = 1.0;
  #ifdef USE_INSTANCING
    heightScale = length(instanceMatrix[1].xyz);
  #endif
  float build = topStyle == 2.0 ? 1.0 : 1.0 - smoothstep(0.975, 1.004, heightScale);

  // Hash the outfit, which is seeded by place and stays fixed as the gait,
  // pose, heading and instance slot change. Both render passes use it.
  float lookHash = fract(dot(aHair, vec3(29.43, 83.17, 119.61))
                       + dot(aSkin, vec3(17.17, 57.31, 37.11))
                       + dot(aPants, vec3(67.71, 45.13, 31.49)));
  bool sandals = aStyle.w > 1.5 && fract(lookHash * 9.61) > (topStyle == 0.0 ? 0.15 : 0.56);

  vec3 p = position;
  vec3 nr = normal;
  if (part == 0.0 || (leg && !shin)) {
    p += aShape.xyz * build;
    nr = mix(nr, shapeNormal(aShape.w), build);
  }
  if (surface == PERSON_HAIR) {
    bool longHair = lookHash < mix(0.09, 0.28, build);
    bool curly = lookHash > 0.60 && lookHash < 0.83;
    bool bald = lookHash > mix(0.93, 0.985, build);
    bool bun = lookHash >= 0.83 && !bald;
    bool hidden = bald || (aSurface.w == 1.0 && !longHair) || (aSurface.w == 2.0 && !bun);
    if (hidden) p = vec3(0.0, 1.69, -0.022);
    else if (curly) { p += aShape.xyz; nr = shapeNormal(aShape.w); }
  }
  if (surface == PERSON_STRAP && !sandals) p = vec3(side * 0.09, 0.034, 0.0);
  if (part == 11.0 && !hasBottle) p = vec3(-0.235, 1.1, 0.0); // no bottle: folded away inside the arm
  if (part == 11.0 && hasGlass) {
    // the glass: the bottle's neck folded away, its body squat and a little wider
    if ((aPart - part) * 4.0 < 0.75) p = vec3(-0.235, 1.1, 0.0);
    else p = vec3(-0.235 + (p.x + 0.235) * 1.15, 0.8 + (p.y - 0.8) * 0.6, 0.045 + (p.z - 0.045) * 1.15);
  }
  if (shin) { p = turnX(p, vec3(p.x, 0.47, 0.0), kneeA); nr = turnX(nr, vec3(0.0), kneeA); }
  if (leg) { p = turnX(p, vec3(p.x, 0.91, 0.0), hipA); nr = turnX(nr, vec3(0.0), hipA); }
  if (fore) { p = turnX(p, vec3(p.x, 1.16, 0.0), elA); nr = turnX(nr, vec3(0.0), elA); }
  if (arm) { p = turnX(p, vec3(p.x, 1.46, 0.0), shA); nr = turnX(nr, vec3(0.0), shA); }
  if (upper) { p = turnX(p, vec3(0.0, 0.91, 0.0), lean); nr = turnX(nr, vec3(0.0), lean); }
  p.y += lift;
  if (kind == 3.0) { p = turnX(p, vec3(0.0), -1.5708); p.y += 0.11; nr = turnX(nr, vec3(0.0), -1.5708); }
  if (kind == 4.0) { p = turnX(p, vec3(0.0), 1.5708); p.y += 0.11; nr = turnX(nr, vec3(0.0), 1.5708); }
  vec3 personPos = p;
  vec3 personNrm = nr;
`

// Colour in bind space, so hems, straps and facial shading move with their piece.
const PERSON_VARYINGS = /* glsl */ `
  varying vec3 vPersonRest;
  varying vec3 vPersonCloth;
  varying vec3 vPersonPants;
  varying vec4 vPersonStyle;
  varying vec4 vPersonSurface;
`

const PERSON_COLOR = /* glsl */ `
  vPersonRest = position;
  vPersonStyle = aStyle;
  vPersonSurface = vec4(aSurface.xyz, sandals ? 1.0 : 0.0);
  vPersonCloth = instanceColor.rgb;
  vPersonPants = aPants;
  vColor = aSkin;
  if (surface == PERSON_HAIR) vColor = aHair;
  if (surface == PERSON_DRINK) {
    vColor = hasGlass ? (normal.y > 0.5 ? vec3(0.9, 0.86, 0.78) : vec3(0.7, 0.36, 0.05)) : vec3(0.22, 0.09, 0.02);
  }
`

const PERSON_FRAGMENT = /* glsl */ `
  // A softened boundary in metres. The footprint keeps fine hems readable as
  // the figure recedes.
  float personEdge(float distanceToEdge, float width) {
    return smoothstep(-width, width, distanceToEdge);
  }
  float personOval(vec2 p, vec2 radius) {
    return 1.0 - smoothstep(0.10, 1.0, dot(p / radius, p / radius));
  }
`

const PERSON_FINISH = /* glsl */ `
  #include <color_fragment>
  float surface = floor(vPersonSurface.x + 0.5);
  vec3 rest = vPersonRest;
  float x = abs(rest.x), y = rest.y, z = rest.z;
  vec2 footprint = fwidth(rest.xy);
  float edge = clamp(max(footprint.x, footprint.y) * 0.63, 0.0018, 0.028);
  float top = floor(vPersonStyle.y + 0.5), shoes = floor(vPersonStyle.w + 0.5);
  float front = smoothstep(0.015, 0.079, z);
  vec3 colour = diffuseColor.rgb;
  vec3 cloth = vPersonCloth;
  float personRoughness = vPersonSurface.z;
  float coverage = 0.0;
  float hem = 0.0;
  float waistband = 0.0;
  float waistHem = 0.0;

  if (surface == PERSON_TORSO) {
    float waist = 0.994 - 0.009 * front;
    if (top == 2.0) waist += 0.035 * smoothstep(0.035, 0.165, x);
    // The lower band sits over the hips, with a darker stitched upper edge.
    float legOpening = 0.823 + 0.065 * smoothstep(0.035, 0.174, x) + 0.012 * front;
    waistband = personEdge(waist - y, edge) * (top == 2.0 ? personEdge(y - legOpening, edge) : 1.0);
    waistHem = personEdge(y - waist + 0.020, edge);
    if (top == 0.0) {
      float neckline = 1.438 + 0.083 * smoothstep(0.030, 0.139, x) + 0.045 * (1.0 - front);
      coverage = personEdge(neckline - y, edge);
      hem = personEdge(y - neckline + 0.014, edge);
    } else if (top == 2.0) {
      float band = min(y - 1.287, 1.315 - y);
      float cupTop = 1.421 - 0.92 * abs(x - 0.078);
      float cup = min(min(y - 1.301, cupTop - y), min(x - 0.013, 0.150 - x));
      float strapX = mix(0.078, 0.105, smoothstep(1.400, 1.508, y));
      float strap = min(0.010 - abs(x - strapX), y - mix(1.302, 1.401, front));
      coverage = max(max(personEdge(band, edge), personEdge(cup, edge) * front), personEdge(strap, edge));
      hem = personEdge(1.305 - y, edge);
    }
  } else if (surface == PERSON_LEG) {
    cloth = vPersonPants;
    float cut = 0.91 - vPersonStyle.x;
    if (top == 2.0) cut = 0.823 + 0.065 * smoothstep(0.035, 0.174, x) + 0.012 * front;
    coverage = personEdge(y - cut, edge);
    hem = personEdge(cut + 0.017 - y, edge);
    // A soft fold across the lap and behind the knee.
    float fold = 1.0 - smoothstep(0.0, 0.030, abs(y - 0.863 - 0.17 * x));
    float knee = 1.0 - smoothstep(0.0, 0.044, abs(y - 0.471 + 0.12 * x));
    cloth *= 1.0 - 0.085 * fold * front - 0.065 * knee * (1.0 - front);
  } else if (surface == PERSON_ARM && top == 0.0 && vPersonStyle.z > 0.0) {
    float cut = 1.46 - vPersonStyle.z + 0.045 * (0.24 - x) + 0.013 * (1.0 - front);
    coverage = personEdge(y - cut, edge);
    hem = personEdge(cut + 0.014 - y, edge);
  } else if (surface == PERSON_FOOT) {
    float sole = personEdge(0.021 - y, edge);
    if (shoes < 1.5) {
      vec3 upper = shoes == 0.0 ? vec3(0.026, 0.024, 0.022) : vec3(0.78, 0.77, 0.74);
      float vamp = (1.0 - smoothstep(0.031, 0.048, abs(z - 0.058))) * smoothstep(0.04, 0.072, y);
      colour = mix(upper * (1.0 - 0.17 * vamp), shoes == 0.0 ? vec3(0.012) : vec3(0.33, 0.34, 0.34), sole);
      personRoughness = mix(0.79, 0.92, sole);
    } else if (vPersonSurface.w > 0.5) {
      colour = mix(colour, mix(vPersonPants, vec3(0.029), 0.66), sole);
      personRoughness = mix(personRoughness, 0.91, sole);
    }
  } else if (surface == PERSON_STRAP) {
    colour = mix(vPersonPants, vec3(0.035), 0.47);
  } else if (surface == PERSON_FACE) {
    float face = smoothstep(0.044, 0.088, z);
    float brow = personOval(vec2(x - 0.041, y - 1.686 + 0.09 * (x - 0.041)), vec2(0.025, 0.008));
    float lid = personOval(vec2(x - 0.041, y - 1.670), vec2(0.018, 0.007));
    float cheek = personOval(vec2(x - 0.058, y - 1.638), vec2(0.032, 0.024));
    float lips = personOval(vec2(x, y - 1.611), vec2(0.028, 0.008));
    float mouth = personOval(vec2(x, y - 1.613), vec2(0.024, 0.0038));
    colour *= mix(vec3(1.0), vec3(1.05, 0.90, 0.86), face * cheek * 0.41);
    colour *= mix(vec3(1.0), vec3(0.92, 0.68, 0.66), face * lips * 0.70);
    colour *= 1.0 - face * (0.35 * brow + 0.46 * lid + 0.24 * mouth);
    personRoughness -= 0.05 * face * personOval(vec2(x, y - 1.651), vec2(0.041, 0.039));
  }

  colour = mix(colour, cloth * (1.0 - 0.17 * hem), coverage);
  colour = mix(colour, vPersonPants * (1.0 - 0.17 * waistHem), waistband);
  diffuseColor.rgb = colour * vPersonSurface.y;
  personRoughness = mix(personRoughness, 0.89, max(coverage, waistband));
`

/**
 * The people's material. `indoor`: lit by a shop's strip lights (interiors/), the same by day and night, the
 * tops of things brightest, instead of by the sun or moon.
 */
export function personMaterial(clock, indoor = false) {
  // Instancing already enables vColor. Leave the unused colour attribute out.
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.85, envMapIntensity: 1.0 })
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = clock
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${PERSON_VERTEX}\n${PERSON_SURFACES}\n${PERSON_VARYINGS}`)
      // color_vertex comes before begin_vertex: pose and colour there, then use the posed point
      .replace('#include <color_vertex>', PERSON_POSE + PERSON_COLOR)
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = personNrm;')
      .replace('#include <begin_vertex>', 'vec3 transformed = personPos;')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${PERSON_VARYINGS}\n${PERSON_SURFACES}\n${PERSON_FRAGMENT}`)
      .replace('#include <color_fragment>', PERSON_FINISH)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = personRoughness;')
    if (indoor) {
      shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>',
        `outgoingLight = diffuseColor.rgb * vec3(1.0, 0.97, 0.92) * (0.72 + 0.28 * normal.y + 0.06 * normal.x);
        outgoingLight += vec3(0.04 * (1.0 - personRoughness) * pow(max(0.0, normal.y), 4.0));
        #include <opaque_fragment>`)
    }
  }
  mat.customProgramCacheKey = () => (indoor ? 'person-indoor' : 'person')
  return mat
}

/**
 * The shadow pass's material for the people (as the mesh's customDepthMaterial): the same pose, so the
 * shadow walks, sits and gestures with the figure (the near shadow cascade, world/nearShadow.js).
 */
export function personDepthMaterial(clock) {
  const mat = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking })
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = clock
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${PERSON_VERTEX}\n${PERSON_SURFACES}`)
      .replace('#include <begin_vertex>', PERSON_POSE + 'vec3 transformed = personPos;')
  }
  mat.customProgramCacheKey = () => 'person-depth'
  return mat
}

// ---- dogs ----------------------------------------------------------------------

const D = { body: 0, head: 1, fl: 2, fr: 3, bl: 4, br: 5, tail: 6 }

export function dogGeometry() {
  const parts = [
    piece(box(0.2, 0.2, 0.5), D.body, { y: 0.38 }),
    piece(box(0.15, 0.15, 0.17), D.head, { y: 0.53, z: 0.31 }),
    piece(box(0.09, 0.08, 0.12), D.head, { y: 0.49, z: 0.43 }), // muzzle
    piece(box(0.04, 0.08, 0.04), D.head, { x: 0.055, y: 0.63, z: 0.27 }), // ears
    piece(box(0.04, 0.08, 0.04), D.head, { x: -0.055, y: 0.63, z: 0.27 }),
    piece(box(0.035, 0.035, 0.2), D.tail, { y: 0.5, z: -0.32, rx: 0.6 }),
  ]
  for (const [x, z, k] of [[0.065, 0.18, D.fl], [-0.065, 0.18, D.fr], [0.065, -0.19, D.bl], [-0.065, -0.19, D.br]]) {
    parts.push(piece(box(0.055, 0.3, 0.055), k, { x, y: 0.15, z }))
  }
  return mergeGeometries(parts)
}

export function dogMaterial(clock) {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.9 })
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = clock
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${DOG_VERTEX}`)
      .replace('#include <color_vertex>', DOG_POSE + /* glsl */ `
        vColor = instanceColor.rgb * ((part == 1.0 && position.z > 0.37) || (part == 1.0 && position.y > 0.6) ? 0.55 : 1.0);`)
      .replace('#include <begin_vertex>', 'vec3 transformed = dogPos;')
  }
  mat.customProgramCacheKey = () => 'dog'
  return mat
}

/** The dogs' shadow-pass material, posed the same (see personDepthMaterial). */
export function dogDepthMaterial(clock) {
  const mat = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking })
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = clock
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${DOG_VERTEX}`)
      .replace('#include <begin_vertex>', DOG_POSE + 'vec3 transformed = dogPos;')
  }
  mat.customProgramCacheKey = () => 'dog-depth'
  return mat
}

const DOG_VERTEX = /* glsl */ `uniform float uTime;\nattribute float aPart;\nattribute vec4 aPose;\n
        vec3 turnX(vec3 p, vec3 c, float a) { p -= c; float s = sin(a), k = cos(a); return c + vec3(p.x, p.y * k - p.z * s, p.y * s + p.z * k); }`
const DOG_POSE = /* glsl */ `
        float part = floor(aPart + 0.5);
        float t = uTime * aPose.z + aPose.y;
        bool moving = aPose.x < 0.5;
        vec3 p = position;
        // a trot: diagonal pairs of legs together
        if (part >= 2.0 && part <= 5.0) {
          float ph = (part == 2.0 || part == 5.0) ? 0.0 : 3.14159;
          p = turnX(p, vec3(p.x, 0.3, position.z > 0.0 ? 0.18 : -0.19), moving ? 0.55 * sin(t + ph) : 0.0);
        }
        if (part == 6.0) {
          // the tail wags, faster when walking
          float a = 0.6 * sin(uTime * (moving ? 11.0 : 7.0) + aPose.y);
          vec3 q = p - vec3(0.0, 0.47, -0.24);
          p = vec3(0.0, 0.47, -0.24) + vec3(q.x * cos(a) + q.z * sin(a), q.y, -q.x * sin(a) + q.z * cos(a));
        }
        if (moving) p.y += 0.015 * abs(sin(t));
        vec3 dogPos = p;`

/** A soft dark disc on the ground under each figure. */
export function blobMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() { vUv = uv * 2.0 - 1.0; gl_Position = projectionMatrix * viewMatrix * modelMatrix * instanceMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      void main() { float d = length(vUv); gl_FragColor = vec4(0.0, 0.0, 0.0, 0.32 * (1.0 - smoothstep(0.35, 1.0, d))); }`,
  })
}
export const blobGeometry = () => new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2)
