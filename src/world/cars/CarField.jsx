// Every parked car, drawn by level of detail around the rider: the full car
// close up (LOD 0), lighter ones further out (1, 2), nothing beyond the last
// distance. One InstancedMesh per model and level, all sharing one material
// (carMaterial.js), refilled from a spatial index whenever the rider has
// moved STEP metres; plus one InstancedMesh of contact shadows for the nearer
// cars. Parked cars don't move, but they come and go with the streaming, so
// like the other props they don't cast into the sun's shadow map: the soft
// patch under each stands in for it.
import { useMemo } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { game } from '../../game.js'
import { buildCar, LODS } from './carGen.js'
import { CAR_MODELS } from './carModels.js'
import { carMaterial, carShadow } from './carMaterial.js'
import { setParkedField } from '../../car/carWorld.js'
import { castNear } from '../nearShadow.js'

export const CAR_LOD_DISTANCE = [35, 120, 320]
const SHADOW_DISTANCE = 160
const STEP = 6
const CELL = 50

const dummy = new THREE.Object3D()
const col = new THREE.Color()

class Field {
  constructor(cars) {
    this.group = new THREE.Group()
    this.cars = cars
    const n = cars.length
    this.matrices = new Float32Array(n * 16)
    this.shadows = new Float32Array(n * 16)
    this.colors = new Float32Array(n * 3)
    this.cells = new Map()
    const counts = CAR_MODELS.map(() => 0)
    cars.forEach((c, i) => {
      const m = CAR_MODELS[c.model]
      counts[c.model]++
      dummy.position.set(c.x, c.y, c.z)
      dummy.rotation.set(0, c.ry, 0)
      dummy.scale.set(1, 1, 1)
      dummy.updateMatrix()
      dummy.matrix.toArray(this.matrices, i * 16)
      dummy.position.y += 0.03
      dummy.scale.set(m.width + 0.5, 1, m.length + 0.55)
      dummy.updateMatrix()
      dummy.matrix.toArray(this.shadows, i * 16)
      col.set(c.c).toArray(this.colors, i * 3)
      const k = `${Math.floor(c.x / CELL)},${Math.floor(c.z / CELL)}`
      if (!this.cells.has(k)) this.cells.set(k, [])
      this.cells.get(k).push(i)
    })
    const material = carMaterial()
    this.meshes = CAR_MODELS.map((_, model) =>
      LODS.map((_, lod) => {
        const mesh = new THREE.InstancedMesh(buildCar(model, lod).geometry, material, Math.max(1, counts[model]))
        mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(Math.max(1, counts[model]) * 3), 3)
        mesh.count = 0
        mesh.frustumCulled = false
        mesh.receiveShadow = true
        castNear(mesh) // only in the near cascade (world/nearShadow.js), never the static map
        this.group.add(mesh)
        return mesh
      }),
    )
    const sh = carShadow()
    this.shadowMesh = new THREE.InstancedMesh(sh.geometry, sh.material, Math.max(1, n))
    this.shadowMesh.count = 0
    this.shadowMesh.frustumCulled = false
    this.shadowMesh.renderOrder = 2 // after the ground (1)
    this.group.add(this.shadowMesh)
    this.last = { x: Infinity, z: Infinity }
  }

  update(x, z) {
    if ((x - this.last.x) ** 2 + (z - this.last.z) ** 2 < STEP * STEP) return
    this.last.x = x
    this.last.z = z
    for (const levels of this.meshes) for (const mesh of levels) mesh.count = 0
    let shadows = 0
    const far = CAR_LOD_DISTANCE[2]
    const reach = Math.ceil(far / CELL)
    const ci = Math.floor(x / CELL), cj = Math.floor(z / CELL)
    const sm = this.shadowMesh.instanceMatrix.array
    for (let i = ci - reach; i <= ci + reach; i++) {
      for (let j = cj - reach; j <= cj + reach; j++) {
        const list = this.cells.get(`${i},${j}`)
        if (!list) continue
        for (const k of list) {
          const c = this.cars[k]
          if (c.taken) continue // driven off (src/car/)
          const d2 = (c.x - x) ** 2 + (c.z - z) ** 2
          if (d2 > far * far) continue
          const lod = d2 < CAR_LOD_DISTANCE[0] ** 2 ? 0 : d2 < CAR_LOD_DISTANCE[1] ** 2 ? 1 : 2
          const mesh = this.meshes[c.model][lod]
          const n = mesh.count++
          mesh.instanceMatrix.array.set(this.matrices.subarray(k * 16, k * 16 + 16), n * 16)
          mesh.instanceColor.array.set(this.colors.subarray(k * 3, k * 3 + 3), n * 3)
          if (d2 < SHADOW_DISTANCE * SHADOW_DISTANCE) sm.set(this.shadows.subarray(k * 16, k * 16 + 16), shadows++ * 16)
        }
      }
    }
    for (const levels of this.meshes) {
      for (const mesh of levels) {
        mesh.instanceMatrix.needsUpdate = true
        mesh.instanceColor.needsUpdate = true
      }
    }
    this.shadowMesh.count = shadows
    this.shadowMesh.instanceMatrix.needsUpdate = true
  }
}

/** The parked cars: [{ x, y, z, ry, c, model }] (streetProps.js), drawn by distance around the rider. */
export default function CarField({ cars }) {
  const field = useMemo(() => new Field(cars), [cars])
  setParkedField(field)
  if (import.meta.env.DEV) window.__cars = field // for checking in the console: __cars.group.visible = false
  useFrame(() => field.update(game.pos.x, game.pos.z))
  return <primitive object={field.group} />
}
