import * as THREE from 'three'
import { seg, Parts, bikeMaterials, box, roundedBox, profile, tube, bent, drum, lamp, ball, lathe, arcBand, spring, sprocket, loft } from './bikeGeometry.js'
import { sportFrame, sportFrontEnd, sportWheel, backpack, SPORT } from './sportBike.js'
import { makeGun } from '../combat/gunModels.js'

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
export const JACKET = 0x1aa89c
export const JACKET_DARK = 0x13756d
export const REFLECTIVE = 0xd9dee2
export const JEANS = 0x2e4466
export const GLOVES = 0x1a1a1a
export const BOOTS = 0x2a221c
export const SOLE = 0x0e0e0e
const SKIN = 0xb87a4b
const HELMET = 0xf3f1ec
export const BOX = 0x1aa89c
export const BOX_TRIM = 0xf3f1ec

/** Limb lengths, metres. */
export const THIGH = 0.44
export const SHIN = 0.45
export const UPPER_ARM = 0.3
export const FOREARM = 0.28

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
  p.add('satin', new THREE.TubeGeometry(new THREE.CatmullRomCurve3(chain, true), seg(80, 12), 0.007, seg(4, 3), true), 0x3c3d40, 0)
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
 * The rider's body: a courier's jacket over a torso leaning into the bars,
 * broad through the chest and shoulders (the arms grow out of them; there
 * are no separate shoulder pieces), the trapezius sloping up to a stand-up
 * collar, reflective bands round the chest and waist; jeans over the hips on
 * the seat; the neck under the helmet.
 */
export function riderBody() {
  const p = new Parts()
  const torso = [
    [v(0, 0.9, -0.25), 0.33, 0.21],
    [v(0, 0.98, -0.232), 0.345, 0.232],
    [v(0, 1.08, -0.2), 0.332, 0.222],
    [v(0, 1.18, -0.166), 0.352, 0.232],
    [v(0, 1.28, -0.132), 0.396, 0.246],
    [v(0, 1.36, -0.104), 0.43, 0.25],
    [v(0, 1.415, -0.086), 0.448, 0.238],
    [v(0, 1.45, -0.076), 0.43, 0.212],
    [v(0, 1.475, -0.068), 0.36, 0.18],
    [v(0, 1.497, -0.061), 0.262, 0.158],
    [v(0, 1.515, -0.055), 0.17, 0.14],
  ]
  p.add('matte', loft(torso, 24, 2.5), JACKET, 0)
  // the jacket's hem, a reflective band round the chest and another round the waist, the zip
  p.add('matte', loft([[v(0, 0.965, -0.235), 0.352, 0.24], [v(0, 1.005, -0.224), 0.352, 0.238]], 24, 2.5), JACKET_DARK, 0)
  p.add('matte', loft([[v(0, 1.265, -0.136), 0.397, 0.251], [v(0, 1.305, -0.122), 0.42, 0.256]], 24, 2.5), REFLECTIVE, 0)
  p.add('matte', loft([[v(0, 1.075, -0.201), 0.341, 0.231], [v(0, 1.11, -0.19), 0.344, 0.233]], 24, 2.5), REFLECTIVE, 0)
  p.add('matte', box(0.012, 0.44, 0.01, 0, 1.21, -0.036, 0.32), 0x222222, 0)
  // hips and seat in jeans, under the hem, where the thighs begin
  p.add('matte', ball(1, 0, 0.92, -0.225, 0.175, 0.08, 0.125, 20, 12), JEANS, 0)
  // the stand-up collar, and the neck under the helmet
  p.add('matte', loft([[v(0, 1.49, -0.06), 0.2, 0.172], [v(0, 1.525, -0.05), 0.172, 0.158], [v(0, 1.56, -0.042), 0.158, 0.15]], 18), JACKET_DARK, 0)
  p.add('matte', loft([[v(0, 1.54, -0.04), 0.1, 0.105], [v(0, 1.61, -0.02), 0.096, 0.104]], 14), SKIN, 0)
  return p.group()
}

/**
 * A full-face helmet: the shell open underneath, its opening leaning back so
 * the chin bar reaches lower than the nape, a rubber trim round the opening
 * and dark padding inside it; a teal stripe over the crown, the dark visor,
 * the chin bar's vent.
 */
export function helmet() {
  const p = new Parts()
  const S = [1, 1.05, 1.12]
  const CUT = Math.PI * 0.765 // the shell runs from the crown down to here
  const TILT = 0.3 // and the plane of its opening leans back by this much
  const shell = (r, w = 32, h = 20) => new THREE.SphereGeometry(r, w, h, 0, Math.PI * 2, 0, CUT).rotateX(TILT)
  p.add('paint', shell(0.148).scale(...S), HELMET)
  p.add('paint', shell(0.149, 24, 18).scale(0.22 * S[0], 1.055, 1.125), JACKET)
  // the opening: its rubber trim, and the padding inside
  const rimY = 0.148 * Math.cos(CUT), rimR = 0.148 * Math.sin(CUT)
  p.add('matte', new THREE.TorusGeometry(rimR, 0.014, 8, 32).rotateX(Math.PI / 2).translate(0, rimY, 0).rotateX(TILT).scale(...S), 0x1a1a1a, 0.9)
  p.add('matte', new THREE.CircleGeometry(rimR * 0.98, 24).rotateX(Math.PI / 2).translate(0, rimY + 0.004, 0).rotateX(TILT).scale(...S), 0x101010, 0)
  // the visor: a dark glossy band across the front of the shell
  p.add('glass', new THREE.SphereGeometry(0.152, 28, 8, Math.PI * 0.14, Math.PI * 0.72, Math.PI * 0.4, Math.PI * 0.21).scale(...S), 0x14202a, 0)
  // the chin bar's vent, flush with the shell
  p.add('matte', new THREE.SphereGeometry(0.1505, 12, 4, Math.PI * 0.42, Math.PI * 0.16, Math.PI * 0.66, Math.PI * 0.06).scale(...S), 0x222222, 0)
  return p.group()
}

// ---- the limbs, rewritten every frame ---------------------------------------------------------------

const LIMB_SIDES = 12
const BALL = new THREE.IcosahedronGeometry(1, 1).toNonIndexed().getAttribute('position')
const MAX_PATH = 48

/**
 * Cross-section profiles along a limb, by fraction of its length:
 * [t, width across, depth]. Loose denim and a padded sleeve, but with the
 * shapes under them: thigh, a narrower knee, the calf, the ankle; the
 * deltoid, biceps, elbow, forearm, wrist.
 */
export const LEG = [[0, 0.172, 0.18], [0.18, 0.162, 0.168], [0.38, 0.14, 0.146], [0.48, 0.118, 0.124], [0.53, 0.114, 0.12], [0.63, 0.118, 0.128], [0.86, 0.1, 0.104], [1, 0.1, 0.104]]
export const ARM = [[0, 0.132, 0.13], [0.14, 0.12, 0.118], [0.38, 0.104, 0.106], [0.5, 0.093, 0.097], [0.56, 0.093, 0.094], [0.68, 0.097, 0.092], [0.92, 0.08, 0.076], [1, 0.084, 0.08]]
export const BOOT_SHAFT = [[0, 0.096, 0.104], [1, 0.094, 0.108]]
export const FOOT = [[0, 0.088, 0.098], [0.4, 0.098, 0.088], [0.78, 0.094, 0.07], [1, 0.082, 0.056]]
export const HAND = [[0, 0.07, 0.052], [0.55, 0.088, 0.046], [1, 0.086, 0.042]]
const FINGERS = [[0, 0.086, 0.034], [0.6, 0.084, 0.032], [1, 0.08, 0.03]]

/** A rounded end: rings [scale, fraction of the cap's length] past the last one. */
const CAP = [[0.98, 0.25], [0.86, 0.55], [0.6, 0.82], [0.02, 1]]

function sampleProfile(profile, t, out) {
  let i = 1
  while (i < profile.length - 1 && profile[i][0] < t) i++
  const [t0, w0, d0] = profile[i - 1], [t1, w1, d1] = profile[i]
  let f = Math.min(1, Math.max(0, (t - t0) / (t1 - t0 || 1)))
  f = f * f * (3 - 2 * f)
  out[0] = w0 + (w1 - w0) * f
  out[1] = d0 + (d1 - d0) * f
  return out
}

/**
 * The rider's arms, legs, boots and gloves, rewritten into one mesh every
 * frame: smooth sleeves along paths bent through the joints (sleeve()), plus
 * plain tapered segments for bands and soles.
 */
export class Limbs {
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
    // a path for sleeve(): points, and per point the frame and the length so far
    this.path = Array.from({ length: MAX_PATH }, () => new Vector3())
    this.tangents = Array.from({ length: MAX_PATH }, () => new Vector3())
    this.lengths = new Float32Array(MAX_PATH)
    this.pathN = 0
    this.wd = [0, 0]
    this.tmp = new Vector3()
    this.tmp2 = new Vector3()
  }

  /** Start a new path for sleeve(). */
  pathStart() {
    this.pathN = 0
    return this
  }

  pathPoint(x, y, z) {
    if (this.pathN < MAX_PATH) this.path[this.pathN++].set(x, y, z)
    return this
  }

  /** Straight from a toward b, `steps` points, b itself left out unless `last`. */
  pathLine(a, b, steps, last = false) {
    for (let k = 0; k < steps + (last ? 1 : 0); k++) {
      const t = k / steps
      this.pathPoint(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, a.z + (b.z - a.z) * t)
    }
    return this
  }

  /**
   * Two bones a–j–b bent smoothly round the joint: straight along each bone
   * to `r` short of the joint, a curve round it (j is the curve's control
   * point), so a knee or an elbow is part of the limb, not a ball on it.
   */
  pathBones(a, j, b, r, steps = 6) {
    const { tmp, tmp2 } = this
    const l1 = a.distanceTo(j), l2 = j.distanceTo(b)
    const r1 = Math.min(r, l1 * 0.45), r2 = Math.min(r, l2 * 0.45)
    tmp.subVectors(a, j).multiplyScalar(r1 / l1).add(j) // where the curve starts
    tmp2.subVectors(b, j).multiplyScalar(r2 / l2).add(j) // and ends
    this.pathLine(a, tmp, steps)
    for (let k = 0; k < 5; k++) {
      const t = k / 5, u = 1 - t
      this.pathPoint(u * u * tmp.x + 2 * u * t * j.x + t * t * tmp2.x, u * u * tmp.y + 2 * u * t * j.y + t * t * tmp2.y, u * u * tmp.z + 2 * u * t * j.z + t * t * tmp2.z)
    }
    this.pathLine(tmp2, b, steps, true)
    return this
  }

  /**
   * A smooth limb along the current path: cross-sections from `profile`
   * (sampleProfile) by fraction of the path's length, carried along it
   * without twisting, starting square to `side0`; the ends rounded off when
   * `cap0` / `cap1` (a fingertip, a toe, a shoulder buried in the torso).
   */
  sleeve(profile, color, side0, cap0 = false, cap1 = false) {
    const n = this.pathN
    if (n < 2) return
    this.color.setHex(color)
    const { path, tangents, lengths, side, front, wd } = this
    lengths[0] = 0
    for (let i = 1; i < n; i++) lengths[i] = lengths[i - 1] + path[i].distanceTo(path[i - 1])
    const total = lengths[n - 1] || 1e-6
    for (let i = 0; i < n; i++) tangents[i].subVectors(path[Math.min(n - 1, i + 1)], path[Math.max(0, i - 1)]).normalize()
    side.copy(side0).addScaledVector(tangents[0], -side0.dot(tangents[0]))
    if (side.lengthSq() < 1e-8) side.set(0, 0, 1)
    side.normalize()
    let prev = null
    const ring = (c, axis, w, d, normalBias) => {
      const out = prev === this.ringA ? this.ringB : this.ringA
      for (let k = 0; k < LIMB_SIDES; k++) {
        const a = (k / LIMB_SIDES) * Math.PI * 2
        const cx = Math.cos(a), cz = Math.sin(a)
        out[k][0].copy(c).addScaledVector(side, (cx * w) / 2).addScaledVector(front, (cz * d) / 2)
        out[k][1].copy(side).multiplyScalar(cx / Math.max(w, 1e-4)).addScaledVector(front, cz / Math.max(d, 1e-4)).normalize()
        if (normalBias) out[k][1].addScaledVector(axis, normalBias).normalize()
      }
      if (prev) {
        for (let k = 0; k < LIMB_SIDES; k++) {
          const k2 = (k + 1) % LIMB_SIDES
          const A = prev[k], B = prev[k2], C = out[k2], D = out[k]
          this.vertex(A[0], A[1]); this.vertex(C[0], C[1]); this.vertex(B[0], B[1])
          this.vertex(A[0], A[1]); this.vertex(D[0], D[1]); this.vertex(C[0], C[1])
        }
      }
      prev = out
    }
    const tip = this.tmp
    for (let i = 0; i < n; i++) {
      const T = tangents[i]
      // carry the frame along: the side vector, kept square to the path
      side.addScaledVector(T, -side.dot(T)).normalize()
      front.crossVectors(side, T).normalize()
      sampleProfile(profile, lengths[i] / total, wd)
      if (i === 0 && cap0) {
        const len = Math.min(wd[0], wd[1]) * 0.5
        for (let k = CAP.length - 1; k >= 0; k--) {
          const [sc, f] = CAP[k]
          ring(tip.copy(path[0]).addScaledVector(T, -len * f), T, wd[0] * sc, wd[1] * sc, -f * 1.2)
        }
      }
      ring(path[i], T, wd[0], wd[1], 0)
      if (i === n - 1 && cap1) {
        const len = Math.min(wd[0], wd[1]) * 0.5
        for (const [sc, f] of CAP) ring(tip.copy(path[i]).addScaledVector(T, len * f), T, wd[0] * sc, wd[1] * sc, f * 1.2)
      }
    }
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
export function joint(from, to, upper, lower, bend, out) {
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

/**
 * Shooting from the saddle (src/combat/): a one-handed gun out at arm's length, the other hand on the bars. The
 * right hand holds it unless the aim swings well round to the left (`SWAP`: the yaws, left positive, past which
 * each hand gives it to the other; straight behind, whichever has it keeps it). The upper body turns toward the
 * aim by `twist` of its yaw (at most `maxTwist`), the head by `head` (at most `maxHead`). `reach`: the grip's
 * distance from the shoulder; `kick`: back (m) and up (rad) at a shot. `low`: the gun's turn as it comes up off
 * the grip (pointing forward and down).
 */
const SADDLE_GUN = {
  toLeft: [0.45, 2.75], toRight: [-2.75, 0.1],
  twist: 0.32, maxTwist: 0.85, head: 0.75, maxHead: 1.3,
  reach: 0.5, drop: 0.035, kick: [0.035, 0.3], low: [0.7, 0],
  elbow: [0.7, -0.7, -0.1],
  chest: [0, 1.35, -0.12],
}
const smoothstep = (t) => t * t * (3 - 2 * t)
const gq = new THREE.Quaternion(), gq2 = new THREE.Quaternion(), ge = new THREE.Euler(0, 0, 0, 'YXZ')
const gm = new THREE.Matrix4(), gm2 = new THREE.Matrix4(), gv = new Vector3(), gv2 = new Vector3(), GONE = new Vector3(1, 1, 1)

/**
 * How the rider sits on each bike. `seat`/`tilt`: where the body's pivot
 * (BODY_PIVOT, the base of the spine as riderBody() builds it) goes and how
 * far the whole upper body tips forward from the CG's upright posture; the
 * hips, shoulders, helmet and eyes follow. `peg` and `downZ`: feet on the pegs
 * and where they go down; `grip` / `barOut`: the hands, in the steering frame;
 * `kneeBend` / `elbowBend`: which way knees and elbows point (x mirrored per side);
 * `eye` (optional) places the first-person camera.
 */
export const BODY_PIVOT = v(0, 0.9, -0.23)
const POSES = {
  cg: { seat: BODY_PIVOT, tilt: 0, helmetTilt: 0.12, eyeTilt: -0.28, peg: [0.2, 0.39, -0.03], downZ: 0.08,
    grip: [0.315, 0.162, -0.095], barOut: [0.36, 0.162, -0.095], kneeBend: [0, 0.25, 1], elbowBend: [0.75, -0.55, -0.25] },
  sport: { seat: v(0, 0.875, -0.34), tilt: 0.58, helmetTilt: 0.2, eye: v(0, 1.44, 0.08), eyeTilt: -0.24, peg: [0.205, 0.42, -0.25], downZ: -0.02,
    grip: [0.3, 0.02, -0.05], barOut: [0.35, 0.015, -0.062], kneeBend: [0.55, 0.2, 1], elbowBend: [0.85, -0.5, -0.05] },
}

export class BikeModel {
  /** `kind`: 'cg' or 'sport'; `rider: false` for the bike alone (the selection screen). */
  constructor(kind = 'cg', { rider = true } = {}) {
    this.kind = kind === 'sport' ? 'sport' : 'cg'
    this.hasRider = rider
    const pose = this.pose = POSES[this.kind]
    this.object = new THREE.Group()
    this.steering = new THREE.Group()
    this.limbs = new Limbs(5200)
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
    this.shin = new Vector3()
    this.barOut = new Vector3()
    this.barAxis = new Vector3()
    this.up = new Vector3()
    this.fwd = new Vector3()
    this.kneeBend = new Vector3(0, 0.25, 1)
    this.elbowBend = new Vector3()
    this.reachDir = new Vector3()
    this.yAxis = new Vector3(0, 1, 0)
    this.xAxis = new Vector3(1, 0, 0)

    const sport = this.kind === 'sport'
    const steeringHead = this.steeringHead = sport ? SPORT.head : STEERING_HEAD
    const frontAxle = sport ? SPORT.frontAxle : FRONT_AXLE
    this.object.add(sport ? sportFrame() : frame())

    // The front end pivots about the steering head, along the fork's rake.
    const fork = frontAxle.clone().sub(steeringHead)
    this.rake = -Math.atan2(fork.z, -fork.y)
    const head = new THREE.Group()
    head.position.copy(steeringHead)
    head.rotation.x = this.rake
    head.add(this.steering)
    this.steering.add(sport ? sportFrontEnd(fork.length()) : frontEnd(fork.length(), this.rake))
    this.frontWheel = sport ? sportWheel(true) : wheel(true)
    this.frontWheel.position.set(0, -fork.length(), 0)
    this.steering.add(this.frontWheel)
    this.object.add(head)

    this.rearWheel = sport ? sportWheel(false) : wheel(false)
    this.rearWheel.position.copy(sport ? SPORT.rearAxle : REAR_AXLE)
    this.object.add(this.rearWheel)

    // The rider: body and helmet are rigid; the arms and legs are rewritten each frame.
    // The upper body sits in its own frame, tipped forward over the sport bike's tank.
    this.torso = new THREE.Group()
    this.torso.rotation.x = pose.tilt
    this.torso.position.copy(pose.seat).sub(BODY_PIVOT.clone().applyAxisAngle(this.xAxis, pose.tilt))
    this.torso.updateMatrix()
    this.torso.matrixAutoUpdate = false
    this.body = riderBody()
    this.torso.add(this.body)
    if (sport) this.torso.add(backpack(BOX, BOX_TRIM, REFLECTIVE)) // no box on this bike: the cargo rides on the courier's back
    this.helmet = helmet()
    this.torso.visible = this.helmet.visible = this.limbs.mesh.visible = rider
    this.helmet.position.set(0, 1.71, -0.01).applyMatrix4(this.torso.matrix)
    this.helmet.rotation.order = 'YXZ'
    this.helmet.rotation.x = pose.helmetTilt
    this.torsoBase = this.torso.matrix.clone()
    this.twist = 0
    // the gun in hand on the bike (built when first drawn); `gunPose` is set before each update() by Bike.jsx
    this.guns = {}
    this.gun = null
    this.gunId = null
    this.gunPose = null
    this.gunSide = -1 // the hand holding it: -1 right, 1 left
    this.gunT = 0 // how far it's up this update (0 on the grip .. 1 aimed)
    this.holder = new THREE.Group()
    this.holder.matrixAutoUpdate = false
    this.holder.visible = false
    this.object.add(this.holder)
    this.aimLocal = new Vector3()
    this.aimDir = new Vector3()
    this.gunWrist = new Vector3()
    this.gunPalm = new Vector3()
    this.gunRight = new Vector3()
    this.inverse = new THREE.Matrix4()
    // first person: where the eyes are, or (tucked over the tank) a little back and up, behind the screen
    if (pose.eye) this.eye.position.copy(pose.eye)
    else this.eye.position.set(0, 1.69, 0.04).applyMatrix4(this.torso.matrix)
    this.eye.rotation.set(pose.eyeTilt, Math.PI, 0, 'YXZ')
    this.object.add(this.torso, this.helmet, this.limbs.mesh, this.eye)
  }

  /** The gun in hand: 'pistol' | 'smg', or null (holstered). */
  setGun(id) {
    if (id === this.gunId) return
    if (this.gun) this.gun.mesh.visible = false
    this.gunId = id
    this.gun = null
    if (!id) return
    if (!this.guns[id]) {
      this.guns[id] = makeGun(id)
      this.holder.add(this.guns[id].mesh)
    }
    this.gun = this.guns[id]
    this.gun.mesh.visible = true
  }

  /** A point on the gun (its frame, metres) in the world: the muzzle, the ejection port. */
  gunPoint(name, out) {
    if (!this.gun || !this.holder.visible) return null
    this.object.updateWorldMatrix(true, true)
    return out.copy(this.gun.points[name]).applyMatrix4(this.holder.matrixWorld)
  }

  /** The gun's own right (out of the ejection port) and forward (down the barrel) in the world. */
  gunAxes(right, forward) {
    this.holder.matrixWorld.decompose(gv, gq, gv2)
    right.set(-1, 0, 0).applyQuaternion(gq)
    forward.set(0, 0, 1).applyQuaternion(gq)
  }

  /**
   * Where the gun goes this update, and which hand has it: the aim (`gunPose.target`, a point in the world) taken
   * into the bike's frame, the body turned toward it, the gun out from the shoulder along it. Sets `gunT`.
   */
  aimGun() {
    const G = this.gunPose, C = SADDLE_GUN
    const t = this.gun && G ? smoothstep(Math.max(0, Math.min(1, G.aim))) : 0
    this.gunT = t
    let yaw = 0
    if (t > 0) {
      this.object.updateWorldMatrix(true, false)
      this.aimLocal.copy(G.target).applyMatrix4(this.inverse.copy(this.object.matrixWorld).invert())
      this.aimDir.set(this.aimLocal.x - C.chest[0], this.aimLocal.y - C.chest[1], this.aimLocal.z - C.chest[2]).normalize()
      yaw = Math.atan2(this.aimDir.x, this.aimDir.z)
      if (this.gunSide < 0 && yaw > C.toLeft[0] && yaw < C.toLeft[1]) this.gunSide = 1
      else if (this.gunSide > 0 && yaw > C.toRight[0] && yaw < C.toRight[1]) this.gunSide = -1
    } else this.gunSide = -1
    // the upper body and the head turned toward it
    const twist = Math.max(-C.maxTwist, Math.min(C.maxTwist, yaw * C.twist)) * t
    if (Math.abs(twist - this.twist) > 1e-4) {
      this.twist = twist
      const seat = this.pose.seat
      gm.makeTranslation(seat.x, seat.y, seat.z).multiply(gm2.makeRotationY(twist))
      gm.multiply(gm2.makeTranslation(-seat.x, -seat.y, -seat.z)).multiply(this.torsoBase)
      this.torso.matrix.copy(gm)
      this.torso.matrixWorldNeedsUpdate = true
      this.helmet.position.set(0, 1.71, -0.01).applyMatrix4(this.torso.matrix)
    }
    this.helmet.rotation.y = Math.max(-C.maxHead, Math.min(C.maxHead, yaw * C.head)) * t
    this.holder.visible = t > 0.2
    if (t <= 0) return
    // out from the gun hand's shoulder, along the line to the aim
    const side = this.gunSide
    this.shoulder.set(side * 0.178, 1.395, -0.08).applyMatrix4(this.torso.matrix)
    const d = this.aimDir.subVectors(this.aimLocal, this.shoulder).normalize()
    const kick = G.kick || 0
    ge.set(-Math.asin(Math.max(-1, Math.min(1, d.y))) - C.kick[1] * kick, Math.atan2(d.x, d.z), 0, 'YXZ')
    gq.setFromEuler(ge)
    // coming up off the grip: pointing forward and down until it's aimed
    ge.set(C.low[0], C.low[1], 0, 'YXZ')
    gq2.setFromEuler(ge)
    gq2.slerp(gq, t)
    const pts = this.gun.points
    gv.copy(this.shoulder).addScaledVector(d, C.reach - C.kick[0] * kick)
    gv.y -= C.drop
    // the grip there (while it comes up, between the bar's grip and there: see update())
    gv2.copy(pts.grip).applyQuaternion(gq2)
    this.gunPalm.copy(gv)
    this.holder.matrix.compose(gv.sub(gv2), gq2, GONE)
    this.holder.matrixWorldNeedsUpdate = true
    this.gunWrist.set(0, -0.012, -0.06).add(pts.grip).applyQuaternion(gq2).add(this.holder.position.setFromMatrixPosition(this.holder.matrix))
    this.gunRight.set(-1, 0, 0).applyQuaternion(gq2)
  }

  /** In first person the camera sits inside the helmet, so hide it. */
  setFirstPerson(firstPerson) {
    this.firstPerson = firstPerson
    this.showRider()
  }

  /** The rider off the bike (walking about) or back on it. */
  setRiderOn(on) {
    this.riderOff = !on
    this.showRider()
  }

  showRider() {
    const shown = this.hasRider && !this.riderOff
    this.helmet.visible = shown && !this.firstPerson
    this.limbs.mesh.visible = shown
    // tucked over the tank, the eyes are behind the rider's own head and back: hide those too
    this.torso.visible = shown && !(this.pose.eye && this.firstPerson)
  }

  /** A point on the bars (in the steering frame) in the bike's frame, with the bars turned by `steer`. */
  barPoint(x, y, z, steer, out) {
    out.set(x, y, z).applyAxisAngle(this.yAxis, -steer).applyAxisAngle(this.xAxis, this.rake).add(this.steeringHead)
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
    if (!this.hasRider || this.riderOff) return

    this.aimGun()
    const L = this.limbs
    L.begin()
    for (const side of SIDES) {
      // Legs: from the hip to the peg, or down to the ground, or paddling backwards.
      const P = this.pose
      this.hip.set(side * 0.1, 0.935, -0.215).applyMatrix4(this.torso.matrix)
      const pegX = side * P.peg[0], pegY = P.peg[1], pegZ = P.peg[2]
      let downZ = P.downZ
      if (paddle !== null) downZ = P.downZ - 0.02 + Math.sin(paddle + (side > 0 ? 0 : Math.PI)) * 0.28
      const t = feetDown
      this.ankle.set(pegX + (side * 0.34 - pegX) * t, pegY + 0.06 + (0.1 - pegY - 0.06) * t, pegZ + (downZ - pegZ) * t)
      this.kneeBend.set(side * P.kneeBend[0], P.kneeBend[1], P.kneeBend[2])
      joint(this.hip, this.ankle, THIGH, SHIN, this.kneeBend, this.knee)
      // the jeans, thigh through knee to shin, down over the boot
      L.pathStart().pathBones(this.hip, this.knee, this.ankle, 0.09, 7)
      L.sleeve(LEG, JEANS, this.xAxis, true)
      // the boot: its shaft up the shin, the foot (heel to a rounded toe), the sole
      this.shin.subVectors(this.ankle, this.knee).normalize()
      L.pathStart().pathLine(this.cuff.copy(this.ankle).addScaledVector(this.shin, -0.1), this.ankle, 2, true)
      L.sleeve(BOOT_SHAFT, BOOTS, this.xAxis)
      this.heel.set(this.ankle.x, this.ankle.y - 0.035, this.ankle.z - 0.055)
      this.toe.set(this.ankle.x, this.ankle.y - 0.05, this.ankle.z + 0.17)
      L.pathStart().pathLine(this.heel, this.toe, 6, true)
      L.sleeve(FOOT, BOOTS, this.xAxis, true, true)
      this.heelLow.set(this.heel.x, this.heel.y - 0.045, this.heel.z - 0.005)
      this.toeLow.set(this.toe.x, this.toe.y - 0.028, this.toe.z + 0.02)
      L.segment(this.heelLow, this.toeLow, 0.098, 0.026, 0.088, 0.022, SOLE)
    }
    for (const side of SIDES) {
      // Arms: from inside the shoulder to the grip, which moves as the bars turn.
      const P = this.pose
      this.shoulder.set(side * 0.178, 1.395, -0.08).applyMatrix4(this.torso.matrix)
      this.barPoint(side * P.grip[0], P.grip[1], P.grip[2], steer, this.grip)
      // Elbows out and a little down, the way riders hold the bars.
      this.elbowBend.set(side * P.elbowBend[0], P.elbowBend[1], P.elbowBend[2])
      this.reachDir.subVectors(this.grip, this.shoulder).normalize()
      this.wrist.copy(this.grip).addScaledVector(this.reachDir, -0.085)
      const gunHand = side === this.gunSide && this.gunT > 0
      if (gunHand) {
        // the gun hand: off the grip and out toward the aim
        const t = this.gunT, E = SADDLE_GUN.elbow
        this.wrist.lerp(this.gunWrist, t)
        this.elbowBend.lerp(gv.set(side * E[0], E[1], E[2]), t)
      }
      joint(this.shoulder, this.wrist, UPPER_ARM, FOREARM, this.elbowBend, this.elbow)
      // the sleeve, its top rounded into the shoulder
      L.pathStart().pathBones(this.shoulder, this.elbow, this.wrist, 0.06, 6)
      L.sleeve(ARM, JACKET, this.xAxis, true)
      // a reflective band round each upper arm, and the sleeve's dark cuff
      this.band0.lerpVectors(this.shoulder, this.elbow, 0.5)
      this.band1.lerpVectors(this.shoulder, this.elbow, 0.62)
      L.segment(this.band0, this.band1, 0.106, 0.108, 0.103, 0.104, REFLECTIVE)
      this.band0.lerpVectors(this.elbow, this.wrist, 0.86)
      L.segment(this.band0, this.wrist, 0.084, 0.08, 0.088, 0.084, JACKET_DARK)
      if (gunHand) {
        // the glove closed round the gun's grip (or on its way there)
        this.palm.copy(this.grip).lerp(this.gunPalm, this.gunT)
        L.pathStart().pathLine(this.wrist, this.palm, 3, true)
        L.sleeve(HAND, GLOVES, this.gunRight)
        L.ball(this.palm, 0.045, GLOVES, 1, 1.1, 1.25)
        continue
      }
      // the glove: the back of the hand over the grip, the fingers wrapped round it
      this.barPoint(side * P.barOut[0], P.barOut[1], P.barOut[2], steer, this.barOut)
      this.barAxis.subVectors(this.barOut, this.grip).normalize()
      this.up.set(0, 1, 0).addScaledVector(this.barAxis, -this.barAxis.y).normalize()
      this.fwd.crossVectors(this.up, this.barAxis).normalize()
      if (this.fwd.z < 0) this.fwd.negate()
      this.palm.copy(this.grip).addScaledVector(this.up, 0.034).addScaledVector(this.fwd, -0.012)
      L.pathStart().pathLine(this.wrist, this.palm, 3, true)
      L.sleeve(HAND, GLOVES, this.barAxis)
      L.pathStart()
      for (let k = 0; k <= 8; k++) {
        const a = -0.35 + (k / 8) * 3.7 // from over the top, forward, round under the grip
        const r = 0.034
        L.pathPoint(
          this.grip.x + (this.up.x * Math.cos(a) + this.fwd.x * Math.sin(a)) * r,
          this.grip.y + (this.up.y * Math.cos(a) + this.fwd.y * Math.sin(a)) * r,
          this.grip.z + (this.up.z * Math.cos(a) + this.fwd.z * Math.sin(a)) * r,
        )
      }
      L.sleeve(FINGERS, GLOVES, this.barAxis, false, true)
    }
    L.end()
  }
}
