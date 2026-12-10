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

// The people and their dogs as instanced low-poly figures, posed and animated
// in the vertex shader so a crowd costs one draw call each and no per-frame
// JavaScript for the ones sitting still. A person is a dozen boxes (torso,
// head, hair, two-piece arms and legs, a beer bottle) each tagged with `aPart`;
// the shader turns the limbs about the hip, knee, shoulder and elbow by angles
// worked out from the pose (`aPose`: kind, phase, pace, flags; POSE below) and
// one clock, and colours each part from the outfit (`aStyle`: trouser length,
// top, sleeves, shoes; the shirt is the instance colour, `aPants`, `aSkin`,
// `aHair`). Facing +z, origin at the feet, about 1.75 m tall before scaling.
// The rider's right is -x, so the bottle is in the right hand on -x and a dog's
// lead in the left on +x.

export { POSE, FLAG, TOP, SHOES } from './peoplePlan.js'

const P = { torso: 0, head: 1, hair: 2, lThigh: 3, lShin: 4, rThigh: 5, rShin: 6, lUpper: 7, lFore: 8, rUpper: 9, rFore: 10, bottle: 11 }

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
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d)

/**
 * A band of the torso, y0 to y1 (it runs 0.9 to 1.5): an ellipse in plan, narrowing from the shoulders to
 * the waist and out a little at the hips, rounded over at the top of the shoulders.
 */
const TORSO_PROFILE = [[0.9, 1.16, -0.016], [1.0, 1.1, -0.012], [1.12, 0.95, 0.004], [1.27, 1.1, 0.016], [1.4, 1.04, 0.006], [1.5, 0.86, -0.012]]
function torsoProfile(y) {
  const T = TORSO_PROFILE
  if (y <= T[0][0]) return [T[0][1], T[0][2]]
  for (let k = 1; k < T.length; k++) {
    if (y <= T[k][0]) {
      const f = (y - T[k - 1][0]) / (T[k][0] - T[k - 1][0])
      return [T[k - 1][1] + (T[k][1] - T[k - 1][1]) * f, T[k - 1][2] + (T[k][2] - T[k - 1][2]) * f]
    }
  }
  return [T[T.length - 1][1], T[T.length - 1][2]]
}

function torsoBand(y0, y1) {
  const g = limb(0.36, 0.21, y1 - y0, { open: y0 > 0.95 && y1 < 1.45 })
  const p = g.attributes.position
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i) + (y0 + y1) / 2
    const t = (y - 0.9) / 0.6
    const waist = 1 - 0.07 * Math.exp(-(((y - 1.05) / 0.09) ** 2)) // a waist above the hips
    const top = y > 1.47 ? 0.82 : 1 // the shoulders rounding over into the neck
    p.setX(i, p.getX(i) * (0.9 + t * 0.22) * waist * top)
    // in profile: the seat behind, the small of the back, the chest forward, the shoulders rounding over
    const [zs, zo] = torsoProfile(y)
    p.setZ(i, p.getZ(i) * zs + zo)
  }
  return g.translate(0, (y0 + y1) / 2, 0)
}
/** A limb box from y0 to y1 (bands of one limb, so trouser legs and sleeves end cleanly). */
// Rounded pieces (Rio-Revamp.md P6, until skinned figures): an elliptic cylinder w wide and d deep, tapering
// from `top` (a fraction) at its upper end, open where another piece covers its end.
const SIDES = 9
function limb(w, d, h, { top = 1, open = false } = {}) {
  return new THREE.CylinderGeometry(top * 0.5, 0.5, h, SIDES, 1, open).scale(w, 1, d)
}
const band = (w, d, y0, y1, top = 1) => limb(w, d, y1 - y0, { top, open: true }).translate(0, (y0 + y1) / 2, 0)

/** A shoe: a box rounded at the toe and heel. */
function roundedFoot() {
  const g = new THREE.CylinderGeometry(0.5, 0.5, 0.07, 10).scale(0.11, 1, 0.25)
  const p = g.attributes.position
  for (let i = 0; i < p.count; i++) {
    // squarer across, so it reads as a shoe rather than a disc
    const x = p.getX(i), z = p.getZ(i)
    p.setX(i, Math.sign(x) * Math.min(0.055, Math.abs(x) * 1.3))
    p.setZ(i, z)
  }
  return g
}

export function personGeometry() {
  const parts = [
    // hips (the waistband), belly, chest (a bikini top), shoulders
    ...[[0.9, 1.0], [1.0, 1.12], [1.12, 1.27], [1.27, 1.4], [1.4, 1.5]].map(([a, b]) => piece(torsoBand(a, b), P.torso)),
    piece(limb(0.1, 0.1, 0.09, { open: true }), P.head, { y: 1.535 }), // neck
    piece(new THREE.SphereGeometry(0.118, 10, 8).scale(0.84, 1.06, 0.98), P.head, { y: 1.665 }),
    // hair: a cap over the crown and down the back of the head
    piece(new THREE.SphereGeometry(0.124, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.52).scale(0.88, 0.9, 1.0).rotateX(-0.42), P.hair, { y: 1.68, z: -0.008 }),
  ]
  for (const side of [1, -1]) {
    const x = side * 0.09
    // the thigh in three bands: bikini, shorts, knee-length
    // (each band a little wider at its top: the thigh tapering to the knee)
    for (const [a, b, w0, w1] of [[0.81, 0.915, 0.15, 0.16], [0.69, 0.81, 0.138, 0.15], [0.465, 0.69, 0.115, 0.138]]) {
      parts.push(piece(band(w0, w0 * 1.12, a, b, w1 / w0), side > 0 ? P.lThigh : P.rThigh, { x }))
    }
    // the shin: the calf, narrowing to the ankle
    parts.push(piece(limb(0.08, 0.09, 0.2, { top: 1.45 }), side > 0 ? P.lShin : P.rShin, { x, y: 0.17 }))
    parts.push(piece(limb(0.116, 0.13, 0.26, { top: 0.95, open: true }), side > 0 ? P.lShin : P.rShin, { x, y: 0.4 }))
    parts.push(piece(roundedFoot(), side > 0 ? P.lShin : P.rShin, { x, y: 0.035, z: 0.05 })) // foot
    const ax = side * 0.235
    // the upper arm in two bands: short sleeve, long
    for (const [a, b, top] of [[1.29, 1.465, 1.12], [1.155, 1.29, 1.0]]) parts.push(piece(band(0.09, 0.098, a, b, top), side > 0 ? P.lUpper : P.rUpper, { x: ax }))
    parts.push(piece(limb(0.066, 0.07, 0.3, { top: 1.3 }), side > 0 ? P.lFore : P.rFore, { x: ax, y: 1.01 }))
    parts.push(piece(new THREE.SphereGeometry(0.045, 7, 5).scale(0.85, 1.15, 0.7), side > 0 ? P.lFore : P.rFore, { x: ax, y: 0.82 })) // hand
  }
  // a long-neck in the right hand (shown only with FLAG.bottle)
  parts.push(piece(new THREE.CylinderGeometry(0.028, 0.032, 0.15, 6), P.bottle, { x: -0.235, y: 0.8, z: 0.045 }))
  parts.push(piece(new THREE.CylinderGeometry(0.012, 0.02, 0.07, 6), P.bottle, { x: -0.235, y: 0.7, z: 0.045 }))
  return mergeGeometries(parts)
}

// The pose, as GLSL: limb angles about the x axis (negative swings a limb
// forward) from the pose kind, the clock and the instance's phase.
const PERSON_VERTEX = /* glsl */ `
  uniform float uTime;
  attribute float aPart;
  attribute vec4 aPose;
  attribute vec4 aStyle;
  attribute vec3 aPants;
  attribute vec3 aSkin;
  attribute vec3 aHair;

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
  float side = position.x > 0.0 ? 1.0 : -1.0; // left is +x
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

  vec3 p = position;
  vec3 nr = normal; // turned with the piece, so the figure can be smooth shaded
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

// The outfit, from the rest pose: which part, how far down the leg, how high up the arm
const PERSON_COLOR = /* glsl */ `
  {
    float pantsLen = aStyle.x, top = floor(aStyle.y + 0.5), sleeve = aStyle.z, shoes = floor(aStyle.w + 0.5);
    vec3 shirt = instanceColor.rgb;
    float y = (aPart - part) * 4.0; // the piece's height
    vec3 c = aSkin;
    if (part == 0.0) {
      c = top == 0.0 ? shirt : aSkin;
      if (top == 2.0 && y > 1.27 && y < 1.4) c = shirt; // a bikini top
      if (y < 0.99) c = aPants; // the waistband
    } else if (part == 2.0) {
      c = aHair;
    } else if (leg) {
      c = 0.91 - y < pantsLen ? aPants : aSkin;
      if (y < 0.075) c = shoes == 0.0 ? vec3(0.03) : shoes == 1.0 ? vec3(0.8) : aSkin * 0.9;
    } else if (part == 7.0 || part == 9.0) {
      c = top == 0.0 && y > 1.46 - sleeve ? shirt : aSkin;
    } else if (part == 11.0) {
      c = vec3(0.22, 0.09, 0.02); // amber glass
      if (mod(floor(aPose.w / 4.0), 2.0) > 0.5) c = normal.y > 0.5 ? vec3(0.9, 0.86, 0.78) : vec3(0.7, 0.36, 0.05); // beer, a head of foam
    }
    vColor = c;
  }
`

/**
 * The people's material. `indoor`: lit by a shop's strip lights (interiors/), the same by day and night, the
 * tops of things brightest, instead of by the sun or moon.
 */
export function personMaterial(clock, indoor = false) {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, envMapIntensity: 1.0 }) // (standard, so the sky lights the shaded side as it does everything else)
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = clock
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${PERSON_VERTEX}`)
      // color_vertex comes before begin_vertex: pose and colour there, then use the posed point
      .replace('#include <color_vertex>', PERSON_POSE + PERSON_COLOR)
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = personNrm;')
      .replace('#include <begin_vertex>', 'vec3 transformed = personPos;')
    if (indoor) {
      shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>',
        `outgoingLight = diffuseColor.rgb * vec3(1.0, 0.97, 0.92) * (0.72 + 0.28 * normal.y + 0.06 * normal.x);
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
      .replace('#include <common>', `#include <common>\n${PERSON_VERTEX}`)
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
