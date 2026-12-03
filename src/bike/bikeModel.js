import * as THREE from 'three'
import { mergeGeometries, toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { ZENITH, HORIZON, SUN_COLOR } from '../world/env.js'

// The delivery rider and their bike: a Rio motoboy on the kind of 150–160 cc
// air-cooled single (no brand) that carries most of the city's deliveries.
// The bike has shaped tyres on alloy rims, a disc up front and a drum and
// sprocket at the back, a raked fork with chrome stanchions, a round headlight
// and speedo, swept bars with levers and mirrors, an engine with stacked fins
// and side covers, an exhaust sweeping under to an upswept silencer, the chain,
// a swingarm on twin coil-over shocks, a sculpted tank, a stepped seat, a tail
// with a Mercosul number plate, and the delivery box on the rack. The rider
// wears a full-face helmet, a courier's jacket with the reflective bands
// Brazilian motoboys wear, jeans, boots and gloves; the hands follow the bars
// and the feet sit on the pegs, drop to the ground when stopped, and paddle
// when backing up.
//
// Rigid parts are merged into one mesh per material per moving piece (frame,
// front end, each wheel, the rider's body and helmet); the arms and legs are
// rewritten into one mesh every frame. Lacquer, chrome and glass reflect a
// small painted sky (envMap) so they read as what they are; curved parts are
// smooth-shaded with creases kept sharp. The hero object is the one deliberate
// step up in detail from the low-poly world. It doesn't cast into the shadow
// map (that only redraws every 64 m, see Lights.jsx); Bike.jsx gives it a blob
// shadow instead.
//
// Local axes: +z forward, y up, origin on the ground between the wheels.

const { Vector3 } = THREE
const v = (x, y, z) => new Vector3(x, y, z)

const WHEEL_RADIUS = 0.3
const FRONT_AXLE = v(0, WHEEL_RADIUS, 0.66)
const REAR_AXLE = v(0, WHEEL_RADIUS, -0.64)
/** Top of the steering head; the fork rakes forward from here to the front axle. */
const STEERING_HEAD = v(0, 0.98, 0.38)
const SWINGARM_PIVOT = v(0, 0.4, -0.13)

const PAINT = 0xc21f26 // the bike's red
const PAINT_DARK = 0x7c1418
const BLACK = 0x18191b
const FRAME = 0x202124
const ALLOY = 0xb9bcc0
const ALLOY_DARK = 0x3a3c40
const CHROME = 0xe6e8ea
const RUBBER = 0x121212
const SEAT = 0x161616
const JACKET = 0x1aa89c
const JACKET_DARK = 0x13756d
const REFLECTIVE = 0xd9dee2
const JEANS = 0x2e4466
const GLOVES = 0x1a1a1a
const BOOTS = 0x2a221c
const SOLE = 0x0e0e0e
const SKIN = 0xb87a4b
const HELMET = 0xf3f1ec
const BOX = 0x1aa89c
const BOX_TRIM = 0xf3f1ec

/** Limb lengths, metres. */
const THIGH = 0.44
const SHIN = 0.45
const UPPER_ARM = 0.3
const FOREARM = 0.28

// ---- materials ----------------------------------------------------------------------

let envTexture = null
/** A small painted sky to reflect: blue overhead, the warm golden-hour horizon, sand below, the sun low in the west. */
function skyEnvironment() {
  if (envTexture) return envTexture
  const W = 256, H = 128
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d')
  const g = ctx.createLinearGradient(0, 0, 0, H)
  g.addColorStop(0, '#' + ZENITH.getHexString())
  g.addColorStop(0.47, '#' + HORIZON.getHexString())
  g.addColorStop(0.52, '#b49a7a')
  g.addColorStop(1, '#3d3a36')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, W, H)
  const sun = ctx.createRadialGradient(W * 0.72, H * 0.42, 1, W * 0.72, H * 0.42, 22)
  sun.addColorStop(0, '#ffffff')
  sun.addColorStop(0.3, '#' + SUN_COLOR.getHexString())
  sun.addColorStop(1, 'rgba(255,200,140,0)')
  ctx.fillStyle = sun
  ctx.fillRect(0, 0, W, H)
  envTexture = new THREE.CanvasTexture(canvas)
  envTexture.mapping = THREE.EquirectangularReflectionMapping
  envTexture.colorSpace = THREE.SRGBColorSpace
  return envTexture
}

let materials = null
function bikeMaterials() {
  if (materials) return materials
  const env = typeof document !== 'undefined' ? skyEnvironment() : null
  const make = (o) => new THREE.MeshStandardMaterial({ vertexColors: true, envMap: env, ...o })
  materials = {
    paint: make({ roughness: 0.28, metalness: 0.15, envMapIntensity: 0.9 }), // lacquer
    matte: make({ roughness: 0.85, metalness: 0, envMapIntensity: 0.25 }), // rubber, plastic, cloth, skin
    metal: make({ roughness: 0.22, metalness: 0.9, envMapIntensity: 1.1 }), // chrome and polished alloy
    satin: make({ roughness: 0.5, metalness: 0.6, envMapIntensity: 0.7 }), // cast alloy, frame, engine
    glass: make({ roughness: 0.06, metalness: 0.3, envMapIntensity: 1.3 }), // lenses, the visor, mirrors
    lamp: make({ roughness: 0.15, metalness: 0, emissive: 0xffffff, emissiveIntensity: 0.35, envMapIntensity: 1 }), // lit lenses
  }
  return materials
}

// ---- geometry helpers ----------------------------------------------------------------------

/** Paint a geometry one colour; non-indexed, uvs dropped, normals creased so curves are smooth and edges sharp. */
function paint(geometry, color, crease = 0.6) {
  let g = geometry.index ? geometry.toNonIndexed() : geometry
  if (g.attributes.uv) g.deleteAttribute('uv')
  if (g.attributes.uv1) g.deleteAttribute('uv1')
  if (crease) g = toCreasedNormals(g, crease)
  const c = new THREE.Color(color)
  const n = g.getAttribute('position').count
  const colors = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) colors.set([c.r, c.g, c.b], i * 3)
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  return g
}

/** Collects parts by material, then merges each material's parts into one mesh. */
class Parts {
  constructor() {
    this.by = {}
  }
  add(material, geometry, color, crease) {
    ;(this.by[material] ||= []).push(paint(geometry, color, crease))
    return this
  }
  group() {
    const group = new THREE.Group()
    const mats = bikeMaterials()
    for (const [key, list] of Object.entries(this.by)) {
      const geometry = mergeGeometries(list)
      if (!geometry) throw new Error('Could not merge bike geometry: ' + key)
      const mesh = new THREE.Mesh(geometry, mats[key])
      mesh.receiveShadow = true
      group.add(mesh)
    }
    return group
  }
}

const box = (w, h, d, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => {
  const g = new THREE.BoxGeometry(w, h, d)
  g.rotateX(rx).rotateY(ry).rotateZ(rz)
  return g.translate(x, y, z)
}

/** A box with rounded edges: a rounded rectangle (w × h, in y–z) extruded across x. */
function roundedBox(w, h, d, r, x = 0, y = 0, z = 0, rx = 0) {
  const s = new THREE.Shape()
  const hw = d / 2 - r, hh = h / 2 - r
  s.moveTo(-hw, -h / 2)
  s.lineTo(hw, -h / 2)
  s.quadraticCurveTo(d / 2, -h / 2, d / 2, -hh)
  s.lineTo(d / 2, hh)
  s.quadraticCurveTo(d / 2, h / 2, hw, h / 2)
  s.lineTo(-hw, h / 2)
  s.quadraticCurveTo(-d / 2, h / 2, -d / 2, hh)
  s.lineTo(-d / 2, -hh)
  s.quadraticCurveTo(-d / 2, -h / 2, -hw, -h / 2)
  const b = Math.min(r, w / 2) * 0.8
  const g = new THREE.ExtrudeGeometry(s, { depth: w - 2 * b, bevelEnabled: true, bevelThickness: b, bevelSize: b * 0.6, bevelSegments: 2, curveSegments: 3 })
  g.translate(0, 0, -(w - 2 * b) / 2)
  g.rotateY(Math.PI / 2) // extrusion along x; shape's x becomes -z
  g.rotateX(rx)
  return g.translate(x, y, z)
}

/** A side profile [[z, y], ...] extruded across x, `width` wide, with a generous rounded bevel. */
function profile(points, width, bevel, x = 0) {
  const s = new THREE.Shape(points.map(([z, y]) => new THREE.Vector2(z, y)))
  const depth = Math.max(0.001, width - 2 * bevel)
  const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel * 0.85, bevelSegments: 4, curveSegments: 8 })
  g.translate(0, 0, -depth / 2)
  // shape x is the bike's z; the extrusion becomes the bike's -x
  g.rotateY(-Math.PI / 2)
  return g.translate(x, 0, 0)
}

/** A round tube between two points. */
function tube(from, to, r, sides = 10, r2 = r) {
  const axis = new Vector3().subVectors(to, from)
  const g = new THREE.CylinderGeometry(r2, r, axis.length(), sides)
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(v(0, 1, 0), axis.clone().normalize()))
  const mid = new Vector3().addVectors(from, to).multiplyScalar(0.5)
  return g.translate(mid.x, mid.y, mid.z)
}

/** A tube bent along a smooth curve through the points. */
function bent(points, r, segments = 32, sides = 10) {
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), segments, r, sides, false)
}

/** A cylinder lying along x (a hub, a cover), centred at (x, y, z). */
function drum(r, width, x, y, z, segments = 24) {
  return new THREE.CylinderGeometry(r, r, width, segments).rotateZ(Math.PI / 2).translate(x, y, z)
}

/** A cylinder along z (a lamp, a silencer), centred at (x, y, z). */
function lamp(r, depth, x, y, z, segments = 20, r2 = r) {
  return new THREE.CylinderGeometry(r2, r, depth, segments).rotateX(Math.PI / 2).translate(x, y, z)
}

function ball(r, x, y, z, sx = 1, sy = 1, sz = 1, w = 16, h = 12) {
  return new THREE.SphereGeometry(r, w, h).scale(sx, sy, sz).translate(x, y, z)
}

/** A solid of revolution about x: profile [[radius, offset along x], ...]. */
function lathe(points, segments = 36) {
  return new THREE.LatheGeometry(points.map(([r, a]) => new THREE.Vector2(r, a)), segments).rotateZ(-Math.PI / 2)
}

/** A curved band round the x axis (a mudguard): radius r, width w, from angle a0 to a1 (0 = forward, up positive). */
function arcBand(r, w, thick, a0, a1, segments = 18) {
  const pos = []
  const P = (a, rr, x) => [x, Math.sin(a) * rr, Math.cos(a) * rr]
  for (let i = 0; i < segments; i++) {
    const a = a0 + ((a1 - a0) * i) / segments, b = a0 + ((a1 - a0) * (i + 1)) / segments
    for (const [rr, flip] of [[r + thick, false], [r, true]]) {
      // a gentle crown across the band
      const quad = [P(a, rr, -w / 2), P(b, rr, -w / 2), P(b, rr + 0.012, 0), P(a, rr + 0.012, 0), P(a, rr, w / 2), P(b, rr, w / 2)]
      const tris = [[0, 1, 2], [0, 2, 3], [3, 2, 5], [3, 5, 4]]
      for (const t of tris) for (const k of flip ? [t[0], t[2], t[1]] : t) pos.push(...quad[k])
    }
    for (const x of [-w / 2, w / 2]) {
      const q = [P(a, r, x), P(b, r, x), P(b, r + thick, x), P(a, r + thick, x)]
      const order = x < 0 ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3]
      for (const k of order) pos.push(...q[k])
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.computeVertexNormals()
  return g
}

/** A coil spring between two points: a helix of `turns` round a radius. */
function spring(from, to, radius, wire, turns) {
  const axis = new Vector3().subVectors(to, from)
  const len = axis.length()
  const q = new THREE.Quaternion().setFromUnitVectors(v(0, 1, 0), axis.normalize())
  const pts = []
  const N = turns * 12
  for (let i = 0; i <= N; i++) {
    const a = (i / 12) * Math.PI * 2
    pts.push(v(Math.cos(a) * radius, (i / N) * len, Math.sin(a) * radius).applyQuaternion(q).add(from))
  }
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), N * 2, wire, 5, false)
}

/** A toothed sprocket in the y–z plane, centred at (x, y, z). */
function sprocket(r, teeth, thick, x, y, z) {
  const s = new THREE.Shape()
  for (let i = 0; i < teeth * 2; i++) {
    const a = (i / (teeth * 2)) * Math.PI * 2
    const rr = i % 2 ? r : r - 0.012
    i === 0 ? s.moveTo(Math.cos(a) * rr, Math.sin(a) * rr) : s.lineTo(Math.cos(a) * rr, Math.sin(a) * rr)
  }
  const hole = new THREE.Path()
  hole.absarc(0, 0, r * 0.45, 0, Math.PI * 2, true)
  s.holes.push(hole)
  const g = new THREE.ExtrudeGeometry(s, { depth: thick, bevelEnabled: false, curveSegments: 8 })
  return g.translate(0, 0, -thick / 2).rotateY(Math.PI / 2).translate(x, y, z)
}

// ---- the bike ------------------------------------------------------------------------------------

function wheel(front) {
  const p = new Parts()
  const w = front ? 0.09 : 0.105 // tyre width
  const R = WHEEL_RADIUS
  // the tyre: a rounded profile with real shoulders, and a tread band
  p.add('matte', lathe([[0.232, -w * 0.42], [0.25, -w * 0.5], [0.272, -w * 0.5], [0.29, -w * 0.4], [R, -w * 0.18], [R, w * 0.18], [0.29, w * 0.4], [0.272, w * 0.5], [0.25, w * 0.5], [0.232, w * 0.42]], 40), RUBBER, 0.9)
  for (let i = 0; i < 28; i++) {
    const a = (i / 28) * Math.PI * 2
    for (const side of [-1, 1]) p.add('matte', box(0.014, 0.03, 0.005, side * w * 0.22, Math.sin(a) * (R + 0.001), Math.cos(a) * (R + 0.001), -a), 0x0a0a0a, 0) // tread blocks, lying along the tyre
  }
  // the rim: a shallow U of cast alloy with a polished lip
  p.add('satin', lathe([[0.232, -0.05], [0.226, -0.045], [0.216, -0.02], [0.214, 0.02], [0.226, 0.045], [0.232, 0.05]], 40), ALLOY_DARK)
  p.add('metal', lathe([[0.233, -0.051], [0.236, -0.048], [0.236, 0.048], [0.233, 0.051]], 40), CHROME)
  // six cast spokes from the hub, and the hub
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + (front ? 0 : 0.3)
    const tip = v(0, Math.sin(a) * 0.216, Math.cos(a) * 0.216)
    const root = v(0, Math.sin(a + 0.25) * 0.055, Math.cos(a + 0.25) * 0.055)
    p.add('satin', tube(root, tip, 0.016, 6, 0.01), ALLOY_DARK)
  }
  p.add('satin', lathe([[0.03, -0.065], [0.06, -0.06], [0.065, -0.03], [0.065, 0.03], [0.06, 0.06], [0.03, 0.065]], 20), ALLOY)
  p.add('metal', drum(0.016, 0.16, 0, 0, 0, 10), CHROME)
  if (front) {
    // the brake disc on the left (+x), on its carrier
    p.add('metal', lathe([[0.075, -0.069], [0.125, -0.069], [0.125, -0.064], [0.075, -0.064]], 40).rotateY(Math.PI), 0xcfd2d4)
    p.add('satin', drum(0.07, 0.006, 0.066, 0, 0, 20), ALLOY_DARK)
  } else {
    // the brake drum on the right (-x), the sprocket on the left
    p.add('satin', lathe([[0.065, 0.03], [0.1, 0.035], [0.105, 0.07], [0.06, 0.075]], 28).rotateY(Math.PI), ALLOY)
    p.add('satin', sprocket(0.1, 38, 0.006, 0.075, 0, 0), 0x5a5d61)
  }
  return p.group()
}

/** The frame, engine, exhaust, chain, swingarm and shocks, tank, seat, tail and the delivery box. */
function frame() {
  const p = new Parts()
  const head = STEERING_HEAD
  const rake = FRONT_AXLE.clone().sub(head).normalize()
  // the frame: steering head, a backbone under the tank, a down tube, the cradle and the rear subframe
  p.add('satin', tube(head.clone().addScaledVector(rake, -0.05), head.clone().addScaledVector(rake, 0.17), 0.035, 12), FRAME)
  p.add('satin', bent([head.clone().addScaledVector(rake, 0.02), v(0, 0.86, 0.22), v(0, 0.8, -0.05), v(0, 0.66, -0.16)], 0.026), FRAME)
  p.add('satin', bent([head.clone().addScaledVector(rake, 0.12), v(0, 0.66, 0.36), v(0, 0.36, 0.26), v(0, 0.2, 0.08), v(0, 0.22, -0.1), SWINGARM_PIVOT], 0.022), FRAME)
  for (const s of [-1, 1]) {
    p.add('satin', bent([v(s * 0.05, 0.8, -0.06), v(s * 0.1, 0.84, -0.4), v(s * 0.09, 0.86, -0.7)], 0.016), FRAME)
    p.add('satin', bent([v(s * 0.06, 0.48, -0.15), v(s * 0.1, 0.62, -0.38), v(s * 0.1, 0.84, -0.42)], 0.014), FRAME)
  }

  // the engine: a crankcase with round covers each side, a cylinder of stacked fins leaning forward, the head and rocker cover
  p.add('satin', roundedBox(0.22, 0.24, 0.36, 0.06, 0, 0.33, -0.01), ALLOY)
  p.add('metal', drum(0.105, 0.035, -0.125, 0.32, 0.02, 28), CHROME) // clutch cover, on the right
  p.add('satin', drum(0.085, 0.03, 0.122, 0.33, 0.03, 24), ALLOY_DARK) // stator cover, on the left
  p.add('satin', roundedBox(0.03, 0.12, 0.16, 0.03, 0.125, 0.34, -0.1), ALLOY_DARK) // front sprocket cover
  const tilt = 0.32 // the cylinder leans forward
  const cyl = (k) => v(0, 0.45 + k * Math.cos(tilt), 0.1 + k * Math.sin(tilt))
  for (let k = 0; k < 8; k++) {
    const c = cyl(0.02 + k * 0.024)
    const s = 1 - k * 0.025
    p.add('satin', box(0.2 * s, 0.011, 0.19 * s, c.x, c.y, c.z, tilt), k % 2 ? ALLOY : 0xa7aaae, 0)
  }
  p.add('satin', box(0.12, 0.2, 0.11, cyl(0.1).x, cyl(0.1).y, cyl(0.1).z, tilt), ALLOY_DARK, 0)
  p.add('satin', roundedBox(0.18, 0.07, 0.16, 0.03, cyl(0.225).x, cyl(0.225).y, cyl(0.225).z, tilt), ALLOY)
  p.add('matte', ball(0.018, 0.07, cyl(0.17).y, cyl(0.17).z + 0.02, 1, 1.6, 1, 8, 6), BLACK) // plug cap
  // carburettor and the air box behind the cylinder
  p.add('satin', lamp(0.03, 0.08, 0, 0.6, -0.04, 12), ALLOY_DARK)
  p.add('matte', roundedBox(0.16, 0.14, 0.14, 0.03, 0, 0.62, -0.16), BLACK)
  // the gear lever (left, +x: facing +z the rider's right is -x) and brake pedal (right), the pegs and their hangers, the side stand
  p.add('satin', tube(v(0.13, 0.33, -0.05), v(0.15, 0.3, 0.13), 0.009, 6), FRAME)
  p.add('satin', tube(v(-0.13, 0.32, -0.04), v(-0.15, 0.3, 0.14), 0.009, 6), FRAME)
  for (const s of [-1, 1]) {
    p.add('satin', box(0.03, 0.08, 0.05, s * 0.12, 0.38, -0.04), FRAME, 0)
    p.add('matte', drum(0.016, 0.1, s * 0.19, 0.36, -0.04, 10), RUBBER)
    p.add('satin', drum(0.012, 0.08, s * 0.19, 0.5, -0.4, 8), FRAME) // pillion pegs
  }
  p.add('satin', tube(v(0.11, 0.3, -0.12), v(0.2, 0.06, -0.2), 0.012, 6), FRAME)

  // the exhaust: down from the head, under the engine, out to an upswept silencer with a heat shield
  const exhaust = [cyl(0.2).add(v(-0.02, -0.02, 0.06)), v(-0.04, 0.42, 0.3), v(-0.08, 0.22, 0.2), v(-0.11, 0.18, 0.0), v(-0.14, 0.26, -0.22), v(-0.16, 0.34, -0.34)]
  p.add('metal', bent(exhaust, 0.021, 40), CHROME)
  const s0 = v(-0.16, 0.34, -0.34), s1 = v(-0.18, 0.5, -0.82)
  p.add('satin', tube(s0, s1, 0.05, 16, 0.058), 0x2b2c2e)
  p.add('metal', tube(s1, s1.clone().add(v(-0.003, 0.012, -0.03)), 0.058, 16, 0.045), CHROME)
  p.add('satin', tube(v(-0.215, 0.38, -0.4), v(-0.235, 0.5, -0.72), 0.03, 4), BLACK) // heat shield
  // the chain, its guard, and the swingarm with its adjusters
  const chain = []
  const fr = v(0.1, 0.33, -0.1), rr = v(0.1, REAR_AXLE.y, REAR_AXLE.z)
  for (let i = 0; i <= 12; i++) {
    const a = Math.PI / 2 - (i / 12) * Math.PI
    chain.push(v(0.1, fr.y + Math.sin(a) * 0.045, fr.z + Math.cos(a) * 0.045))
  }
  for (let i = 0; i <= 12; i++) {
    const a = -Math.PI / 2 - (i / 12) * Math.PI
    chain.push(v(0.1, rr.y + Math.sin(a) * 0.1, rr.z + Math.cos(a) * 0.1))
  }
  p.add('satin', new THREE.TubeGeometry(new THREE.CatmullRomCurve3(chain, true), 80, 0.007, 4, true), 0x3c3d40, 0)
  p.add('matte', box(0.03, 0.012, 0.42, 0.105, 0.42, -0.37, -0.12), BLACK, 0)
  for (const s of [-1, 1]) {
    p.add('satin', roundedBox(0.03, 0.05, 0.56, 0.015, s * 0.1, (SWINGARM_PIVOT.y + REAR_AXLE.y) / 2, (SWINGARM_PIVOT.z + REAR_AXLE.z) / 2 + 0.02, Math.atan2(SWINGARM_PIVOT.y - REAR_AXLE.y, SWINGARM_PIVOT.z - REAR_AXLE.z)), FRAME)
    // twin coil-over shocks
    const lo = v(s * 0.12, 0.36, -0.55), hi = v(s * 0.115, 0.86, -0.44)
    p.add('satin', tube(lo, hi, 0.016, 8), BLACK)
    p.add('paint', spring(lo.clone().lerp(hi, 0.12), lo.clone().lerp(hi, 0.82), 0.032, 0.0065, 9), PAINT, 0)
    p.add('metal', tube(lo.clone().lerp(hi, 0.78), hi, 0.024, 10), CHROME)
  }

  // the tank: a sculpted teardrop with knee recesses, its filler cap, and a stripe down each flank
  p.add('paint', profile([[0.3, 0.86], [0.26, 0.97], [0.12, 1.06], [-0.08, 1.06], [-0.2, 0.98], [-0.22, 0.86], [-0.05, 0.8], [0.18, 0.79]], 0.3, 0.07), PAINT)
  p.add('metal', new THREE.CylinderGeometry(0.035, 0.035, 0.012, 16).translate(0, 1.065, 0.04), CHROME) // filler cap
  for (const s of [-1, 1]) {
    p.add('paint', box(0.004, 0.025, 0.34, s * 0.151, 0.93, 0.06, 0.2), 0xf1efe8, 0)
    p.add('paint', box(0.004, 0.012, 0.3, s * 0.151, 0.9, 0.05, 0.2), 0x222222, 0)
  }
  // side covers under the seat
  for (const s of [-1, 1]) p.add('paint', profile([[-0.12, 0.66], [-0.15, 0.82], [-0.42, 0.86], [-0.46, 0.76], [-0.3, 0.64]], 0.04, 0.012, s * 0.12), PAINT)
  // the seat: stepped, rider's part lower, pillion higher, with a piped seam
  p.add('matte', profile([[-0.12, 0.88], [-0.16, 0.94], [-0.44, 0.95], [-0.5, 0.99], [-0.76, 0.99], [-0.8, 0.94], [-0.72, 0.88]], 0.26, 0.05), SEAT)
  p.add('matte', box(0.24, 0.006, 0.6, 0, 0.955, -0.45), 0x2c2c2c, 0)
  // the tail: a cowl, the tail light, the plate on its hugger, indicators
  p.add('paint', profile([[-0.64, 0.86], [-0.7, 0.96], [-0.9, 0.95], [-0.95, 0.88], [-0.86, 0.82]], 0.2, 0.04), PAINT)
  p.add('lamp', roundedBox(0.14, 0.05, 0.03, 0.012, 0, 0.9, -0.955), 0xd01810)
  p.add('matte', arcBand(0.33, 0.12, 0.006, Math.PI * 0.62, Math.PI * 1.06).translate(0, REAR_AXLE.y, REAR_AXLE.z), BLACK)
  p.add('matte', box(0.03, 0.2, 0.012, 0, 0.75, -0.95, 0.35), BLACK, 0)
  // the Mercosul plate: white, a blue band across the top
  p.add('matte', box(0.2, 0.12, 0.006, 0, 0.66, -0.99, 0.3), 0xf5f5f2, 0)
  p.add('matte', box(0.2, 0.028, 0.007, 0, 0.71, -1.006, 0.3), 0x1c3f94, 0)
  for (const s of [-1, 1]) {
    p.add('satin', tube(v(s * 0.06, 0.84, -0.9), v(s * 0.16, 0.85, -0.92), 0.008, 6), BLACK)
    p.add('lamp', ball(0.022, s * 0.17, 0.85, -0.925, 1.3, 0.8, 0.8, 10, 8), 0xff9a1a)
  }
  // the rack, and the delivery box on it: rounded corners, a lid seam, latches, reflectors and a reflective band
  p.add('satin', bent([v(-0.17, 0.98, -0.5), v(-0.18, 1.0, -0.86), v(0, 1.0, -0.9), v(0.18, 1.0, -0.86), v(0.17, 0.98, -0.5)], 0.012, 24, 6), BLACK)
  p.add('satin', box(0.36, 0.015, 0.32, 0, 1.0, -0.7), BLACK, 0)
  p.add('paint', roundedBox(0.48, 0.42, 0.46, 0.05, 0, 1.22, -0.7), BOX)
  p.add('paint', roundedBox(0.49, 0.03, 0.47, 0.012, 0, 1.33, -0.7), BOX_TRIM)
  p.add('matte', box(0.495, 0.035, 0.012, 0, 1.17, -0.935), REFLECTIVE, 0)
  for (const s of [-1, 1]) {
    p.add('lamp', box(0.06, 0.03, 0.008, s * 0.17, 1.1, -0.936), 0xc81414, 0)
    p.add('metal', box(0.04, 0.03, 0.012, s * 0.12, 1.33, -0.935), CHROME, 0)
  }
  return p.group()
}

/** Everything that turns with the bars, built about the steering head with -y running down the fork to the axle. */
function frontEnd(forkLength, rake) {
  const p = new Parts()
  // the fork rakes back, so lamps built here are tipped forward again to face the road
  const upright = (g, x, y, z) => g.rotateX(-rake).translate(x, y, z)
  // the fork: chrome stanchions into cast lower legs, the yokes
  for (const s of [-1, 1]) {
    p.add('metal', tube(v(s * 0.075, 0.06, 0), v(s * 0.075, -forkLength * 0.58, 0), 0.019, 14), CHROME)
    p.add('satin', tube(v(s * 0.075, -forkLength * 0.55, 0), v(s * 0.075, -forkLength - 0.02, 0.012), 0.026, 14, 0.028), ALLOY)
    p.add('satin', box(0.04, 0.045, 0.05, s * 0.075, -forkLength, 0.015), ALLOY, 0)
  }
  p.add('satin', roundedBox(0.22, 0.03, 0.08, 0.025, 0, 0.05, -0.01), ALLOY_DARK)
  p.add('satin', roundedBox(0.22, 0.035, 0.09, 0.025, 0, -0.13, 0), ALLOY_DARK)
  // the caliper on the left leg, over the disc
  p.add('satin', roundedBox(0.03, 0.09, 0.05, 0.012, 0.1, -forkLength + 0.09, -0.06), 0x2b2d30)
  // the bars: risers, a swept bar, grips with bar ends, levers, switchgear and the brake reservoir
  p.add('satin', box(0.03, 0.06, 0.03, 0.04, 0.09, -0.02), ALLOY_DARK, 0)
  p.add('satin', box(0.03, 0.06, 0.03, -0.04, 0.09, -0.02), ALLOY_DARK, 0)
  p.add('metal', bent([v(-0.36, 0.17, -0.12), v(-0.22, 0.14, -0.05), v(0, 0.13, -0.02), v(0.22, 0.14, -0.05), v(0.36, 0.17, -0.12)], 0.011, 32, 8), CHROME)
  for (const s of [-1, 1]) {
    const grip0 = v(s * 0.26, 0.152, -0.07), grip1 = v(s * 0.37, 0.172, -0.125)
    p.add('matte', tube(grip0, grip1, 0.017, 10), RUBBER)
    p.add('metal', tube(grip1, grip1.clone().add(v(s * 0.012, 0.002, -0.005)), 0.016, 10), CHROME)
    p.add('matte', roundedBox(0.05, 0.045, 0.04, 0.012, s * 0.235, 0.15, -0.06), BLACK)
    p.add('satin', bent([v(s * 0.23, 0.16, -0.03), v(s * 0.31, 0.16, -0.01), v(s * 0.37, 0.155, -0.06)], 0.006, 12, 5), ALLOY)
  }
  p.add('satin', roundedBox(0.04, 0.03, 0.04, 0.01, -0.19, 0.18, -0.04), BLACK) // front brake reservoir, right bar
  // the speedo: a round pod with its dial, angled up at the rider
  p.add('matte', new THREE.CylinderGeometry(0.055, 0.05, 0.05, 20).rotateX(-0.25).translate(0, 0.21, 0.0), BLACK)
  p.add('glass', new THREE.CircleGeometry(0.047, 20).rotateX(-Math.PI / 2 - 0.25).translate(0, 0.2355, -0.0065), 0x101418, 0)
  p.add('lamp', new THREE.RingGeometry(0.03, 0.044, 20, 1, Math.PI * 0.1, Math.PI * 1.3).rotateX(-Math.PI / 2 - 0.25).translate(0, 0.2365, -0.0068), 0xf2f0e6, 0)
  // the headlight: a round shell, a chrome ring, the lens, on brackets from the fork
  p.add('matte', upright(lamp(0.088, 0.1, 0, 0, 0, 24, 0.07), 0, -0.05, 0.12), BLACK)
  p.add('metal', upright(new THREE.TorusGeometry(0.086, 0.008, 6, 24).translate(0, 0, 0.052), 0, -0.05, 0.12), CHROME)
  p.add('lamp', upright(ball(0.082, 0, 0, 0.05, 1, 1, 0.3, 20, 10), 0, -0.05, 0.12), 0xfff6dc)
  for (const s of [-1, 1]) {
    p.add('satin', tube(v(s * 0.075, -0.03, 0.02), v(s * 0.09, -0.05, 0.11), 0.007, 6), BLACK)
    // indicators on stalks either side of the lamp
    p.add('satin', tube(v(s * 0.08, -0.02, 0.08), v(s * 0.16, -0.02, 0.09), 0.007, 6), BLACK)
    p.add('lamp', ball(0.022, s * 0.17, -0.02, 0.1, 0.8, 0.8, 1.3, 10, 8), 0xff9a1a)
    // round mirrors on long stalks
    // (leaning forward against the fork's rake, so they stand up straight)
    p.add('satin', bent([v(s * 0.22, 0.17, -0.05), v(s * 0.26, 0.25, 0.0), v(s * 0.3, 0.32, 0.05)], 0.006, 10, 5), BLACK)
    p.add('matte', upright(lamp(0.05, 0.02, 0, 0, 0, 18), s * 0.31, 0.345, 0.055), BLACK)
    p.add('glass', upright(new THREE.CircleGeometry(0.044, 18).rotateY(Math.PI).translate(0, 0, -0.011), s * 0.31, 0.345, 0.055), 0x9fb2c0, 0)
  }
  // the front mudguard, hugging the tyre
  p.add('paint', arcBand(0.33, 0.12, 0.006, -0.25, Math.PI * 0.62).translate(0, -forkLength, 0), PAINT)
  return p.group()
}

// ---- the rider ------------------------------------------------------------------------------------

/**
 * Elliptical cross-sections through a chain of points, joined into a smooth
 * body (torso, neck). `sections`: [[point, width, depth], ...].
 */
function loft(sections, sides = 14) {
  const pos = [], nrm = []
  const rings = sections.map(([c, w, d], i) => {
    const prev = sections[Math.max(0, i - 1)][0], next = sections[Math.min(sections.length - 1, i + 1)][0]
    const axis = new Vector3().subVectors(next, prev).normalize()
    const side = v(1, 0, 0).addScaledVector(axis, -axis.x).normalize()
    const front = new Vector3().crossVectors(side, axis).normalize()
    return Array.from({ length: sides }, (_, k) => {
      const a = (k / sides) * Math.PI * 2
      const cx = Math.cos(a), cz = Math.sin(a)
      const p = c.clone().addScaledVector(side, cx * w / 2).addScaledVector(front, cz * d / 2)
      const n = side.clone().multiplyScalar(cx / w).addScaledVector(front, cz / d).normalize()
      return [p, n]
    })
  })
  for (let i = 0; i < rings.length - 1; i++) {
    for (let k = 0; k < sides; k++) {
      const a = rings[i][k], b = rings[i][(k + 1) % sides], c = rings[i + 1][(k + 1) % sides], d = rings[i + 1][k]
      for (const q of [a, c, b, a, d, c]) {
        pos.push(q[0].x, q[0].y, q[0].z)
        nrm.push(q[1].x, q[1].y, q[1].z)
      }
    }
  }
  // close the ends
  for (const [ring, centre, flip] of [[rings[0], sections[0][0], true], [rings[rings.length - 1], sections[sections.length - 1][0], false]]) {
    const n = new Vector3().subVectors(centre, sections[flip ? 1 : sections.length - 2][0]).normalize()
    for (let k = 0; k < sides; k++) {
      const a = ring[k][0], b = ring[(k + 1) % sides][0]
      for (const q of flip ? [centre, a, b] : [centre, b, a]) {
        pos.push(q.x, q.y, q.z)
        nrm.push(n.x, n.y, n.z)
      }
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3))
  return g
}

/** The rider's body: jacket over a leaning torso, reflective bands, shoulders, the collar and neck. */
function riderBody() {
  const p = new Parts()
  const torso = [
    [v(0, 0.9, -0.25), 0.3, 0.2],
    [v(0, 0.98, -0.23), 0.35, 0.25],
    [v(0, 1.1, -0.19), 0.33, 0.23],
    [v(0, 1.22, -0.15), 0.35, 0.24],
    [v(0, 1.33, -0.11), 0.4, 0.25],
    [v(0, 1.42, -0.08), 0.42, 0.23],
    [v(0, 1.47, -0.06), 0.3, 0.17],
    [v(0, 1.5, -0.05), 0.15, 0.14],
  ]
  p.add('matte', loft(torso), JACKET, 0)
  // the jacket's hem, a reflective band round the chest and another round the waist, the zip
  p.add('matte', loft([[v(0, 0.97, -0.23), 0.362, 0.262], [v(0, 1.01, -0.22), 0.355, 0.255]]), JACKET_DARK, 0)
  p.add('matte', loft([[v(0, 1.27, -0.135), 0.37, 0.255], [v(0, 1.31, -0.12), 0.395, 0.262]]), REFLECTIVE, 0)
  p.add('matte', loft([[v(0, 1.08, -0.195), 0.338, 0.238], [v(0, 1.115, -0.185), 0.335, 0.236]]), REFLECTIVE, 0)
  p.add('matte', box(0.012, 0.42, 0.01, 0, 1.2, -0.02, -0.32), 0x222222, 0)
  // shoulders, and the collar and neck under the helmet
  for (const s of [-1, 1]) p.add('matte', ball(0.075, s * 0.2, 1.42, -0.075, 1, 0.9, 1), JACKET)
  p.add('matte', loft([[v(0, 1.48, -0.05), 0.17, 0.16], [v(0, 1.53, -0.04), 0.15, 0.145]]), JACKET_DARK, 0)
  p.add('matte', loft([[v(0, 1.52, -0.04), 0.1, 0.1], [v(0, 1.6, -0.02), 0.095, 0.1]]), SKIN, 0)
  return p.group()
}

/** A full-face helmet: shell with a teal stripe, a dark visor, the chin bar's vent, the neck roll. */
function helmet() {
  const p = new Parts()
  p.add('paint', ball(0.148, 0, 0, 0, 1, 1.05, 1.12, 24, 18), HELMET)
  p.add('paint', ball(0.149, 0, 0.0, 0, 0.22, 1.055, 1.125, 24, 18), JACKET)
  // the visor: a dark glossy band across the front of the shell
  p.add('glass', new THREE.SphereGeometry(0.152, 28, 8, Math.PI * 0.14, Math.PI * 0.72, Math.PI * 0.4, Math.PI * 0.21).scale(1, 1.05, 1.12), 0x14202a, 0)
  // the chin bar's vent, flush with the shell
  p.add('matte', new THREE.SphereGeometry(0.1505, 12, 4, Math.PI * 0.42, Math.PI * 0.16, Math.PI * 0.66, Math.PI * 0.06).scale(1, 1.05, 1.12), 0x222222, 0)
  p.add('matte', loft([[v(0, -0.15, -0.02), 0.2, 0.22], [v(0, -0.13, -0.01), 0.24, 0.27]]), 0x1a1a1a, 0)
  return p.group()
}

// ---- the limbs, rewritten every frame ---------------------------------------------------------------

const LIMB_SIDES = 9
const BALL = new THREE.IcosahedronGeometry(1, 1).toNonIndexed().getAttribute('position')

/**
 * Tapered, rounded limbs (elliptical cross-sections, joints capped with
 * balls) rewritten into one mesh every frame: the rider's arms and legs.
 */
class Limbs {
  constructor(triangles) {
    this.capacity = triangles * 3
    this.positions = new Float32Array(this.capacity * 3)
    this.normals = new Float32Array(this.capacity * 3)
    this.colors = new Float32Array(this.capacity * 3)
    this.geometry = new THREE.BufferGeometry()
    this.geometry.setAttribute('position', new THREE.BufferAttribute(this.positions, 3).setUsage(THREE.DynamicDrawUsage))
    this.geometry.setAttribute('normal', new THREE.BufferAttribute(this.normals, 3).setUsage(THREE.DynamicDrawUsage))
    this.geometry.setAttribute('color', new THREE.BufferAttribute(this.colors, 3).setUsage(THREE.DynamicDrawUsage))
    this.mesh = new THREE.Mesh(this.geometry, bikeMaterials().matte)
    this.mesh.receiveShadow = true
    // Rewritten every frame and always near the camera; no point culling it.
    this.mesh.frustumCulled = false
    this.n = 0
    this.color = new THREE.Color()
    this.axis = new Vector3()
    this.side = new Vector3()
    this.front = new Vector3()
    this.ringA = Array.from({ length: LIMB_SIDES }, () => [new Vector3(), new Vector3()])
    this.ringB = Array.from({ length: LIMB_SIDES }, () => [new Vector3(), new Vector3()])
  }

  begin() {
    this.n = 0
  }

  vertex(p, nrm) {
    if (this.n >= this.capacity) return
    const i = this.n * 3
    this.positions[i] = p.x
    this.positions[i + 1] = p.y
    this.positions[i + 2] = p.z
    this.normals[i] = nrm.x
    this.normals[i + 1] = nrm.y
    this.normals[i + 2] = nrm.z
    this.colors[i] = this.color.r
    this.colors[i + 1] = this.color.g
    this.colors[i + 2] = this.color.b
    this.n++
  }

  /** A tapered limb from a to b: (w0, d0) across at a, (w1, d1) at b; width across the rider, depth front to back. */
  segment(a, b, w0, d0, w1, d1, color) {
    this.color.setHex(color)
    const { axis, side, front } = this
    axis.subVectors(b, a)
    const len = axis.length() || 1e-6
    axis.divideScalar(len)
    // sideways stays as close to the rider's x as the limb allows
    side.set(1, 0, 0).addScaledVector(axis, -axis.x)
    if (side.lengthSq() < 1e-6) side.set(0, 0, 1)
    side.normalize()
    front.crossVectors(side, axis).normalize()
    for (let k = 0; k < LIMB_SIDES; k++) {
      const t = (k / LIMB_SIDES) * Math.PI * 2
      const cx = Math.cos(t), cz = Math.sin(t)
      for (const [ring, c, w, d] of [[this.ringA, a, w0, d0], [this.ringB, b, w1, d1]]) {
        ring[k][0].copy(c).addScaledVector(side, (cx * w) / 2).addScaledVector(front, (cz * d) / 2)
        ring[k][1].copy(side).multiplyScalar(cx / w).addScaledVector(front, cz / d).normalize()
      }
    }
    for (let k = 0; k < LIMB_SIDES; k++) {
      const k2 = (k + 1) % LIMB_SIDES
      const A = this.ringA[k], B = this.ringA[k2], C = this.ringB[k2], D = this.ringB[k]
      this.vertex(A[0], A[1]); this.vertex(C[0], C[1]); this.vertex(B[0], B[1])
      this.vertex(A[0], A[1]); this.vertex(D[0], D[1]); this.vertex(C[0], C[1])
    }
  }

  /** A rounded joint (knee, elbow, knuckles). */
  ball(c, r, color, sx = 1, sy = 1, sz = 1) {
    this.color.setHex(color)
    const p = this.axis, nrm = this.side
    for (let i = 0; i < BALL.count; i++) {
      nrm.set(BALL.getX(i), BALL.getY(i), BALL.getZ(i))
      p.set(c.x + nrm.x * r * sx, c.y + nrm.y * r * sy, c.z + nrm.z * r * sz)
      this.vertex(p, nrm)
    }
  }

  end() {
    this.geometry.setDrawRange(0, this.n)
    this.geometry.getAttribute('position').needsUpdate = true
    this.geometry.getAttribute('normal').needsUpdate = true
    this.geometry.getAttribute('color').needsUpdate = true
  }
}

/**
 * Where the middle joint of a two-bone limb goes: the knee or elbow, bent
 * towards `bend` (a direction), given the limb's two lengths. Writes into `out`.
 */
function joint(from, to, upper, lower, bend, out) {
  const reach = Math.min(upper + lower - 1e-4, Math.max(1e-4, from.distanceTo(to)))
  const along = (upper * upper - lower * lower + reach * reach) / (2 * reach)
  const off = Math.sqrt(Math.max(0, upper * upper - along * along))
  const dx = (to.x - from.x) / reach
  const dy = (to.y - from.y) / reach
  const dz = (to.z - from.z) / reach
  const dot = bend.x * dx + bend.y * dy + bend.z * dz
  let px = bend.x - dot * dx
  let py = bend.y - dot * dy
  let pz = bend.z - dot * dz
  const pl = Math.hypot(px, py, pz) || 1
  px /= pl
  py /= pl
  pz /= pl
  return out.set(from.x + dx * along + px * off, from.y + dy * along + py * off, from.z + dz * along + pz * off)
}

const SIDES = [1, -1]

export class BikeModel {
  constructor() {
    this.object = new THREE.Group()
    this.steering = new THREE.Group()
    this.limbs = new Limbs(1800)
    /**
     * The rider's eyes, for the first-person view: a camera placed here looks
     * where the rider looks, leaning and pitching with the bike. Cameras look
     * down their -z, so it is turned to face the bike's +z, tipped a little
     * down towards the road.
     */
    this.eye = new THREE.Object3D()

    // Scratch, so posing allocates nothing per frame.
    this.hip = new Vector3()
    this.knee = new Vector3()
    this.ankle = new Vector3()
    this.toe = new Vector3()
    this.heel = new Vector3()
    this.shoulder = new Vector3()
    this.elbow = new Vector3()
    this.wrist = new Vector3()
    this.grip = new Vector3()
    this.band0 = new Vector3()
    this.band1 = new Vector3()
    this.cuff = new Vector3()
    this.heelLow = new Vector3()
    this.toeLow = new Vector3()
    this.palm = new Vector3()
    this.kneeBend = new Vector3(0, 0.25, 1)
    this.elbowBend = new Vector3()
    this.reachDir = new Vector3()
    this.yAxis = new Vector3(0, 1, 0)
    this.xAxis = new Vector3(1, 0, 0)

    this.object.add(frame())

    // The front end pivots about the steering head, along the fork's rake.
    const fork = FRONT_AXLE.clone().sub(STEERING_HEAD)
    this.rake = -Math.atan2(fork.z, -fork.y)
    const head = new THREE.Group()
    head.position.copy(STEERING_HEAD)
    head.rotation.x = this.rake
    head.add(this.steering)
    this.steering.add(frontEnd(fork.length(), this.rake))
    this.frontWheel = wheel(true)
    this.frontWheel.position.set(0, -fork.length(), 0)
    this.steering.add(this.frontWheel)
    this.object.add(head)

    this.rearWheel = wheel(false)
    this.rearWheel.position.copy(REAR_AXLE)
    this.object.add(this.rearWheel)

    // The rider: body and helmet are rigid; the arms and legs are rewritten each frame.
    this.body = riderBody()
    this.helmet = helmet()
    this.helmet.position.set(0, 1.71, -0.01)
    this.helmet.rotation.x = 0.12
    this.eye.position.set(0, 1.69, 0.04)
    this.eye.rotation.set(-0.28, Math.PI, 0, 'YXZ')
    this.object.add(this.body, this.helmet, this.limbs.mesh, this.eye)
  }

  /** In first person the camera sits inside the helmet, so hide it. */
  setFirstPerson(firstPerson) {
    this.helmet.visible = !firstPerson
  }

  /** A point on the bars (in the steering frame) in the bike's frame, with the bars turned by `steer`. */
  barPoint(x, y, z, steer, out) {
    out.set(x, y, z).applyAxisAngle(this.yAxis, -steer).applyAxisAngle(this.xAxis, this.rake).add(STEERING_HEAD)
    return out
  }

  /**
   * `steer`: visual bar angle (radians, positive right); `wheel`: wheel
   * rotation; `feetDown`: 0 on the pegs .. 1 both feet down; `paddle`:
   * paddling phase while backing up, or null.
   */
  update(steer, wheel, feetDown, paddle) {
    this.steering.rotation.y = -steer
    this.frontWheel.rotation.x = wheel
    this.rearWheel.rotation.x = wheel

    const L = this.limbs
    L.begin()
    for (const side of SIDES) {
      // Legs: from the hip to the peg, or down to the ground, or paddling backwards.
      this.hip.set(side * 0.11, 0.95, -0.22)
      const pegX = side * 0.2, pegY = 0.39, pegZ = -0.03
      let downZ = 0.08
      if (paddle !== null) downZ = 0.06 + Math.sin(paddle + (side > 0 ? 0 : Math.PI)) * 0.28
      const t = feetDown
      this.ankle.set(pegX + (side * 0.34 - pegX) * t, pegY + 0.06 + (0.1 - pegY - 0.06) * t, pegZ + (downZ - pegZ) * t)
      joint(this.hip, this.ankle, THIGH, SHIN, this.kneeBend, this.knee)
      this.toe.set(this.ankle.x, this.ankle.y - 0.06, this.ankle.z + 0.17)
      this.heel.set(this.ankle.x, this.ankle.y - 0.07, this.ankle.z - 0.06)
      L.segment(this.hip, this.knee, 0.17, 0.18, 0.12, 0.13, JEANS)
      L.ball(this.knee, 0.066, JEANS)
      L.segment(this.knee, this.ankle, 0.12, 0.12, 0.085, 0.09, JEANS)
      // boots: an ankle cuff, the foot, a sole
      L.segment(this.cuff.copy(this.ankle).setY(this.ankle.y + 0.07), this.ankle, 0.1, 0.11, 0.1, 0.12, BOOTS)
      L.segment(this.heel, this.toe, 0.1, 0.11, 0.09, 0.07, BOOTS)
      L.segment(this.heelLow.copy(this.heel).setY(this.heel.y - 0.04), this.toeLow.copy(this.toe).setY(this.toe.y - 0.03), 0.105, 0.03, 0.095, 0.03, SOLE)
    }
    for (const side of SIDES) {
      // Arms: shoulder to the grip, which moves as the bars turn.
      this.shoulder.set(side * 0.2, 1.41, -0.07)
      this.barPoint(side * 0.315, 0.162, -0.095, steer, this.grip)
      // Elbows out and a little down, the way riders hold the bars.
      this.elbowBend.set(side * 0.75, -0.55, -0.25)
      this.reachDir.subVectors(this.grip, this.shoulder).normalize()
      this.wrist.copy(this.grip).addScaledVector(this.reachDir, -0.07)
      joint(this.shoulder, this.wrist, UPPER_ARM, FOREARM, this.elbowBend, this.elbow)
      L.segment(this.shoulder, this.elbow, 0.12, 0.12, 0.095, 0.095, JACKET)
      // a reflective band round each upper arm
      this.band0.lerpVectors(this.shoulder, this.elbow, 0.55)
      this.band1.lerpVectors(this.shoulder, this.elbow, 0.68)
      L.segment(this.band0, this.band1, 0.112, 0.112, 0.108, 0.108, REFLECTIVE)
      L.ball(this.elbow, 0.05, JACKET)
      L.segment(this.elbow, this.wrist, 0.095, 0.09, 0.07, 0.065, JACKET)
      // a glove wrapped round the grip: cuff, back of the hand, knuckles
      L.segment(this.wrist, this.palm.copy(this.wrist).addScaledVector(this.reachDir, 0.04), 0.08, 0.075, 0.08, 0.075, GLOVES)
      L.ball(this.grip, 0.045, GLOVES, 1.15, 0.95, 1.2)
    }
    L.end()
  }
}
