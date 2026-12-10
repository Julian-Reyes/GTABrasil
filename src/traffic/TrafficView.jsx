// Draws the moving traffic (traffic.js): the cars as the parked cars' own
// models (carGen.js) at three levels of detail by distance, with brake lights
// that come on as they slow and a soft contact shadow; the motoboys as the
// parked motorbike with a rider on it, leaning into the turns. One
// InstancedMesh per model and level, rewritten every frame from the vehicles'
// last two fixed steps, interpolated (game.simAlpha). Like the parked cars
// they don't cast into the sun's shadow map.
//
// Also drives the traffic lights' lamps from the traffic's own clock, so a
// lamp shows red exactly when the cars stop for it.
import { useMemo } from 'react'
import { useFrame } from '@react-three/fiber'
import { castNear } from '../world/nearShadow.js'
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { game } from '../game.js'
import { buildCar, LODS } from '../world/cars/carGen.js'
import { CAR_MODELS } from '../world/cars/carModels.js'
import { carMaterial, carShadow } from '../world/cars/carMaterial.js'
import { CAR_LOD_DISTANCE } from '../world/cars/CarField.jsx'
import { motoGeo } from '../world/StreetProps.jsx'
import { part, box, WHITE, propMaterial } from '../world/propParts.js'
import { signalClock } from '../world/streetSignMeshes.js'
import { BIKE_SCALE } from '../bike/tuning.js'
import { NIGHT } from '../world/env.js'
import { playerCars } from '../car/playerCar.js'

const carPose = { x: 0, y: 0, z: 0, heading: 0 }
import { currentTraffic } from './trafficWorld.js'
import { TRAFFIC, POLICE_CAR } from './traffic.js'

const BRAKE_DISTANCE = 140
const BIKE_DISTANCE = 260

// ---- the motoboy ------------------------------------------------------------------
// In the parked bike's frame (facing +z, full size: the instance scales both to the rider's BIKE_SCALE).

/** A box from a to b, `w` wide and `d` deep. */
function limb(a, b, w, d, hex, tint) {
  const dir = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2])
  const len = dir.length()
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize())
  const e = new THREE.Euler().setFromQuaternion(q)
  return part(box(w, len, d), hex, tint, { x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2, z: (a[2] + b[2]) / 2, rx: e.x, ry: e.y, rz: e.z })
}

/** The rider: jacket in the instance colour, jeans, boots and gloves; the helmet is its own mesh. */
function riderGeo() {
  const JEANS = 0x2b3a55, BOOT = 0x1a1a1a, GLOVE = 0x202020
  const parts = []
  for (const s of [-1, 1]) {
    const hip = [s * 0.13, 1.0, -0.32], knee = [s * 0.21, 0.98, 0.12], foot = [s * 0.21, 0.46, 0.02]
    parts.push(limb(hip, knee, 0.15, 0.17, JEANS, 0))
    parts.push(limb(knee, foot, 0.12, 0.13, JEANS, 0))
    parts.push(part(box(0.11, 0.1, 0.26), BOOT, 0, { x: foot[0], y: foot[1] - 0.02, z: foot[2] + 0.06 }))
    const shoulder = [s * 0.21, 1.45, -0.1], elbow = [s * 0.29, 1.2, 0.16], hand = [s * 0.32, 1.06, 0.48]
    parts.push(limb(shoulder, elbow, 0.11, 0.11, WHITE, 1))
    parts.push(limb(elbow, hand, 0.09, 0.09, WHITE, 1))
    parts.push(part(box(0.09, 0.08, 0.11), GLOVE, 0, { x: hand[0], y: hand[1], z: hand[2] }))
  }
  parts.push(limb([0, 0.98, -0.34], [0, 1.5, -0.12], 0.4, 0.24, WHITE, 1)) // torso, leaning over the tank
  parts.push(part(box(0.42, 0.05, 0.25), 0xd8d8d0, 0, { y: 1.18, z: -0.24, rx: 0.4 })) // the jacket's reflective band
  parts.push(part(box(0.12, 0.08, 0.1), 0x2a2a2a, 0, { y: 1.55, z: -0.06 })) // neck
  return mergeGeometries(parts)
}
function helmetGeo() {
  return mergeGeometries([
    part(new THREE.IcosahedronGeometry(0.155, 1), WHITE, 1, { y: 1.7, z: -0.04 }),
    part(box(0.2, 0.08, 0.06), 0x10161c, 0, { y: 1.71, z: 0.1 }), // visor
  ])
}

/** Two brake lights at the back of a car model. */
function brakeGeo(m) {
  const z = -m.length / 2 + 0.02
  const y = m.belt[0][1] - 0.12
  const x = m.width / 2 - 0.22
  return mergeGeometries([box(0.26, 0.1, 0.06).translate(-x, y, z), box(0.26, 0.1, 0.06).translate(x, y, z)])
}

/** Two headlights at the front of a car model (at night). */
function headGeo(m) {
  const z = m.length / 2 - 0.03
  const y = m.belt[m.belt.length - 1][1] - 0.14
  const x = m.width / 2 - 0.24
  return mergeGeometries([box(0.3, 0.09, 0.06).translate(-x, y, z), box(0.3, 0.09, 0.06).translate(x, y, z)])
}

/** A police car's light bar (two halves, lit by turns while the siren's on) and the blue band down its sides. */
const POLICE_MODEL = CAR_MODELS[POLICE_CAR.model]
const BAR = { y: POLICE_MODEL.height + 0.035, z: -0.25 }
function barBase() {
  return box(1.12, 0.07, 0.3).translate(0, BAR.y, BAR.z)
}
function barHalf(side) {
  return box(0.5, 0.11, 0.24).translate(side * 0.28, BAR.y + 0.08, BAR.z)
}
function policeBand() {
  const m = POLICE_MODEL, y = m.belt[Math.floor(m.belt.length / 2)][1] - 0.2, len = m.length * 0.78
  return mergeGeometries([box(0.02, 0.13, len).translate(m.width / 2 + 0.004, y, 0), box(0.02, 0.13, len).translate(-m.width / 2 - 0.004, y, 0)])
}

// ---- drawing -----------------------------------------------------------------------

const dummy = new THREE.Object3D()
dummy.rotation.order = 'YXZ' // heading, then pitch, then lean
const col = new THREE.Color()
const lerpAngle = (a, b, t) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * t

class View {
  constructor() {
    this.group = new THREE.Group()
    const cars = TRAFFIC.cars + 10, bikes = TRAFFIC.bikes + 10
    const instanced = (geometry, material, n, colored = true) => {
      const mesh = new THREE.InstancedMesh(geometry, material, n)
      if (colored) mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3)
      mesh.count = 0
      mesh.frustumCulled = false
      mesh.castShadow = false
      mesh.receiveShadow = true
      this.group.add(mesh)
      return mesh
    }
    const material = carMaterial()
    this.cars = CAR_MODELS.map((_, model) => LODS.map((_, lod) => castNear(instanced(buildCar(model, lod).geometry, material, cars))))
    const brake = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 0.12, 0.06), toneMapped: false })
    this.brakes = CAR_MODELS.map((m) => instanced(brakeGeo(m), brake, cars, false))
    // at night: tail lights (dimmer than the brakes), headlights, and the motoboys' lamps
    const tail = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.9, 0.03, 0.02), toneMapped: false })
    this.tails = CAR_MODELS.map((m) => instanced(brakeGeo(m), tail, cars, false))
    const lamp = new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 3.0, 2.6), toneMapped: false })
    this.heads = CAR_MODELS.map((m) => instanced(headGeo(m), lamp, cars, false))
    this.motoLamps = instanced(new THREE.BoxGeometry(0.2, 0.17, 0.04).translate(0, 0.95, 0.67), lamp, bikes, false)
    const prop = propMaterial()
    this.motos = instanced(motoGeo(), prop, bikes)
    this.riders = instanced(riderGeo(), prop, bikes)
    this.helmets = instanced(helmetGeo(), prop, bikes)
    const sh = carShadow()
    this.shadows = instanced(sh.geometry, sh.material, cars + bikes, false)
    this.shadows.receiveShadow = false
    this.shadows.renderOrder = 2 // after the ground (1)
    // the police cars' light bars and bands
    const police = 12
    this.barBases = instanced(barBase(), new THREE.MeshStandardMaterial({ color: 0x1c1d20, roughness: 0.5 }), police, false)
    const lens = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false })
    this.barRed = instanced(barHalf(1), lens, police)
    this.barBlue = instanced(barHalf(-1), lens, police)
    this.bands = instanced(policeBand(), new THREE.MeshStandardMaterial({ color: 0x1f3f8f, roughness: 0.4, metalness: 0.2 }), police, false)
    this.all = [...this.cars.flat(), ...this.brakes, ...this.tails, ...this.heads, this.motoLamps, this.motos, this.riders, this.helmets, this.shadows,
      this.barBases, this.barRed, this.barBlue, this.bands]
  }

  put(mesh, color) {
    const n = mesh.count++
    dummy.updateMatrix()
    dummy.matrix.toArray(mesh.instanceMatrix.array, n * 16)
    if (color != null) col.set(color).toArray(mesh.instanceColor.array, n * 3)
  }

  /** Like put(), with a colour that can be brighter than white (lamps that bloom). */
  putBright(mesh, r, g, b) {
    const n = mesh.count++
    dummy.updateMatrix()
    dummy.matrix.toArray(mesh.instanceMatrix.array, n * 16)
    mesh.instanceColor.array[n * 3] = r
    mesh.instanceColor.array[n * 3 + 1] = g
    mesh.instanceColor.array[n * 3 + 2] = b
  }

  update(traffic, a, camera) {
    for (const mesh of this.all) mesh.count = 0
    const cx = game.pos.x, cz = game.pos.z
    const night = NIGHT.value > 0
    // the cars that are yours (src/car/): the one you drive and the ones you've left, drawn as the traffic's
    for (const car of playerCars) {
      const p = car.render(a, carPose)
      const d2 = (p.x - cx) ** 2 + (p.z - cz) ** 2
      if (d2 > CAR_LOD_DISTANCE[2] ** 2) continue
      dummy.position.set(p.x, p.y, p.z)
      dummy.rotation.set(car.slope + car.pitch, p.heading, car.roll)
      dummy.scale.set(1, 1, 1)
      const lod = d2 < CAR_LOD_DISTANCE[0] ** 2 ? 0 : d2 < CAR_LOD_DISTANCE[1] ** 2 ? 1 : 2
      this.put(this.cars[car.model][lod], car.paint)
      const lit = car.alive && car === game.car
      if (lit && (car.braking || car.speed < -0.3)) this.put(this.brakes[car.model])
      else if (lit && night) this.put(this.tails[car.model])
      if (lit && night) this.put(this.heads[car.model])
      const m = CAR_MODELS[car.model]
      dummy.position.y = p.y + 0.03
      dummy.rotation.set(0, p.heading, 0)
      dummy.scale.set(m.width + 0.5, 1, m.length + 0.55)
      this.put(this.shadows)
    }
    for (const v of traffic.vehicles) {
      const x = v.px + (v.x - v.px) * a, z = v.pz + (v.z - v.pz) * a
      const d2 = (x - cx) ** 2 + (z - cz) ** 2
      if (d2 > CAR_LOD_DISTANCE[2] ** 2) continue
      const y = v.py + (v.y - v.py) * a
      const heading = lerpAngle(v.ph, v.heading, a)
      const fx = Math.sin(heading), fz = Math.cos(heading)
      if (v.kind === 'car') {
        // never draw a car the camera is inside (it can drift into one waiting behind the rider)
        const cdx = camera.position.x - x, cdz = camera.position.z - z
        if (Math.abs(cdx * fx + cdz * fz) < v.hl + 0.3 && Math.abs(-cdx * fz + cdz * fx) < v.hw + 0.3 && camera.position.y < y + v.height + 0.3) continue
        // pitched to the slope under its wheels
        dummy.position.set(x, y, z)
        dummy.rotation.set(v.pitch, heading, 0)
        dummy.scale.set(1, 1, 1)
        const lod = d2 < CAR_LOD_DISTANCE[0] ** 2 ? 0 : d2 < CAR_LOD_DISTANCE[1] ** 2 ? 1 : 2
        this.put(this.cars[v.model][lod], v.paint)
        // brake lights while it slows or waits
        if (d2 < BRAKE_DISTANCE ** 2) {
          const braking = v.speed < 0.3 || v.braking
          if (braking) this.put(this.brakes[v.model])
          else if (night) this.put(this.tails[v.model])
        }
        if (night) this.put(this.heads[v.model])
        if (v.police && this.bands.count < 12) {
          this.put(this.bands)
          this.put(this.barBases)
          // the siren's lights: red and blue by turns, each a quick double flash
          const t = traffic.time * 2.4 + v.id * 0.37, on = v.police.siren
          const flash = (p) => (on && p % 1 < 0.42 && (p % 1 < 0.16 || p % 1 > 0.26) ? 1 : 0)
          const r = flash(t), b = flash(t + 0.5)
          this.putBright(this.barRed, 0.35 + 4.5 * r, 0.04, 0.04)
          this.putBright(this.barBlue, 0.04, 0.08 + 1.2 * b, 0.4 + 5 * b)
        }
        const m = CAR_MODELS[v.model]
        dummy.position.y = y + 0.03
        dummy.rotation.set(0, heading, 0)
        dummy.scale.set(m.width + 0.5, 1, m.length + 0.55)
        this.put(this.shadows)
      } else {
        if (d2 > BIKE_DISTANCE ** 2) continue
        dummy.position.set(x, y, z)
        dummy.rotation.set(0, heading, v.pl + (v.lean - v.pl) * a)
        dummy.scale.setScalar(BIKE_SCALE)
        this.put(this.motos, v.paint)
        this.put(this.riders, v.jacket)
        this.put(this.helmets, v.helmet)
        if (night) this.put(this.motoLamps)
        dummy.position.y = y + 0.03
        dummy.rotation.set(0, heading, 0)
        dummy.scale.set(0.75, 1, 1.7)
        this.put(this.shadows)
      }
    }
    for (const mesh of this.all) {
      mesh.instanceMatrix.needsUpdate = true
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
    }
  }
}

export default function TrafficView() {
  const view = useMemo(() => new View(), [])
  useFrame(({ camera }, dt) => {
    const traffic = currentTraffic()
    if (!traffic) return
    // on the title screen the traffic waits, but the lights keep changing
    if (game.phase !== 'riding') traffic.time += Math.min(dt, 0.1)
    signalClock.value = traffic.time
    view.update(traffic, game.phase === 'riding' ? game.simAlpha ?? 1 : 1, camera)
  })
  return <primitive object={view.group} />
}
