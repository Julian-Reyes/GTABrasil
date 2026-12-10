// Every parked motorbike, in the city and up the favelas, drawn as the
// player's own bikes (parkedBikes.js): mostly CGs, now and then an RS 600,
// each in its own paint with its own box or accent colour, leaning on its
// stand. By distance from the rider, four levels of detail and nothing past
// the last; one InstancedMesh per bike, level and material, refilled from a
// spatial index whenever the rider has moved STEP metres, and a soft contact
// shadow under the nearer ones. Like the other props they don't cast into the
// sun's shadow map.
import { useMemo } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { game } from '../game.js'
import { PARKED_KINDS, PARKED_LODS, PARKED_GROUPS, PARKED_LEAN, parkedBikeGeometry, parkedMaterials } from '../bike/parkedBikes.js'
import { carShadow } from './cars/carMaterial.js'
import { castNear } from './nearShadow.js'

export const PARKED_LOD_DISTANCE = [14, 35, 70, 180]
const SHADOW_DISTANCE = 70
const STEP = 5
const CELL = 40

/** One in this many parked bikes is the sport bike. */
const SPORT_SHARE = 0.18
// the CG's delivery box: plain colours, no brands
const BOXES = [0x1aa89c, 0xc81e1e, 0xe8572a, 0x161616, 0xeeeeee, 0xd9b21c, 0x2a5fb0, 0x6a2c91]
// the sport bike: [paint, accents]
const SPORT_LIVERIES = [
  [0x131418, 0xc8141c], [0xf2f2f0, 0xc8141c], [0x1d4f91, 0xf2f2f0], [0xe2c21a, 0x131418],
  [0xc8141c, 0xf2f2f0], [0x2f8a3c, 0x131418], [0x6e7378, 0xe8572a], [0xf2f2f0, 0x1d4f91],
]

const hash = (x, z, k) => {
  const s = Math.sin(x * 12.9898 + z * 78.233 + k * 37.719) * 43758.5453
  return s - Math.floor(s)
}

const dummy = new THREE.Object3D()
const col = new THREE.Color()

class Field {
  constructor(bikes) {
    this.group = new THREE.Group()
    const n = bikes.length
    this.bikes = bikes
    this.kind = new Uint8Array(n)
    this.matrices = new Float32Array(n * 16)
    this.shadows = new Float32Array(n * 16)
    this.colors = new Float32Array(n * 3)
    this.trims = new Float32Array(n * 3)
    this.cells = new Map()
    const counts = PARKED_KINDS.map(() => 0)
    bikes.forEach((b, i) => {
      const sport = hash(b.x, b.z, 1) < SPORT_SHARE ? 1 : 0
      this.kind[i] = sport
      counts[sport]++
      const s = b.sx || 0.75
      dummy.position.set(b.x, b.y, b.z)
      dummy.rotation.set(0, b.ry || 0, -PARKED_LEAN) // onto the stand, the bike's left
      dummy.scale.setScalar(s)
      dummy.updateMatrix()
      dummy.matrix.toArray(this.matrices, i * 16)
      dummy.rotation.set(0, b.ry || 0, 0)
      dummy.position.y += 0.03
      dummy.scale.set(0.9 * s, 1, 2.3 * s)
      dummy.updateMatrix()
      dummy.matrix.toArray(this.shadows, i * 16)
      if (sport) {
        const [paint, trim] = SPORT_LIVERIES[Math.floor(hash(b.x, b.z, 2) * SPORT_LIVERIES.length)]
        col.set(paint).toArray(this.colors, i * 3)
        col.set(trim).toArray(this.trims, i * 3)
      } else {
        col.set(b.c).toArray(this.colors, i * 3)
        col.set(BOXES[Math.floor(hash(b.x, b.z, 3) * BOXES.length)]).toArray(this.trims, i * 3)
      }
      const k = `${Math.floor(b.x / CELL)},${Math.floor(b.z / CELL)}`
      if (!this.cells.has(k)) this.cells.set(k, [])
      this.cells.get(k).push(i)
    })
    const sh = carShadow()
    this.shadowMesh = new THREE.InstancedMesh(sh.geometry, sh.material, Math.max(1, n))
    this.shadowMesh.count = 0
    this.shadowMesh.frustumCulled = false
    this.shadowMesh.renderOrder = 2 // after the ground (1)
    this.group.add(this.shadowMesh)
    this.last = { x: Infinity, z: Infinity }
    this.mats = parkedMaterials()
    this.counts = counts
    // meshes[kind][lod]: an InstancedMesh per material, built a level a frame by build(), coarsest first
    this.meshes = PARKED_KINDS.map(() => PARKED_LODS.map(() => null))
    this.queue = []
    for (let lod = PARKED_LODS.length - 1; lod >= 0; lod--) for (let ki = 0; ki < PARKED_KINDS.length; ki++) this.queue.push([ki, lod])
  }

  /** Build the next level waiting (a tenth to four tenths of a second); false once all are built. */
  build() {
    const next = this.queue.shift()
    if (!next) return false
    const [ki, lod] = next
    const geos = parkedBikeGeometry(PARKED_KINDS[ki], lod)
    const cap = Math.max(1, this.counts[ki])
    const out = []
    for (const g of PARKED_GROUPS) {
      if (!geos[g]) continue
      const mesh = new THREE.InstancedMesh(geos[g], this.mats[g], cap)
      if (g === 'paint') {
        mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3)
        mesh.trim = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3)
        geos[g].setAttribute('aTrim', mesh.trim)
      }
      mesh.count = 0
      mesh.frustumCulled = false
      mesh.receiveShadow = true
      castNear(mesh) // only in the near cascade (world/nearShadow.js)
      this.group.add(mesh)
      out.push(mesh)
    }
    this.meshes[ki][lod] = out
    this.last.x = Infinity // refill, with this level in
    return true
  }

  update(x, z) {
    if ((x - this.last.x) ** 2 + (z - this.last.z) ** 2 < STEP * STEP) return
    this.last.x = x
    this.last.z = z
    for (const levels of this.meshes) for (const list of levels) for (const mesh of list || []) mesh.count = 0
    const D = PARKED_LOD_DISTANCE
    const far = D[D.length - 1]
    const reach = Math.ceil(far / CELL)
    const ci = Math.floor(x / CELL), cj = Math.floor(z / CELL)
    const sm = this.shadowMesh.instanceMatrix.array
    let shadows = 0
    for (let i = ci - reach; i <= ci + reach; i++) {
      for (let j = cj - reach; j <= cj + reach; j++) {
        const list = this.cells.get(`${i},${j}`)
        if (!list) continue
        for (const k of list) {
          const b = this.bikes[k]
          const d2 = (b.x - x) ** 2 + (b.z - z) ** 2
          if (d2 > far * far) continue
          let lod = 0
          while (d2 > D[lod] * D[lod]) lod++
          // until its own level is built, the nearest coarser one stands in
          const levels = this.meshes[this.kind[k]]
          while (lod < levels.length - 1 && !levels[lod]) lod++
          if (!levels[lod]) continue
          const n = levels[lod][0].count
          for (const mesh of levels[lod]) {
            mesh.instanceMatrix.array.set(this.matrices.subarray(k * 16, k * 16 + 16), n * 16)
            if (mesh.trim) {
              mesh.instanceColor.array.set(this.colors.subarray(k * 3, k * 3 + 3), n * 3)
              mesh.trim.array.set(this.trims.subarray(k * 3, k * 3 + 3), n * 3)
            }
            mesh.count = n + 1
          }
          if (d2 < SHADOW_DISTANCE * SHADOW_DISTANCE) sm.set(this.shadows.subarray(k * 16, k * 16 + 16), shadows++ * 16)
        }
      }
    }
    for (const levels of this.meshes) {
      for (const list of levels) {
        for (const mesh of list || []) {
          mesh.instanceMatrix.needsUpdate = true
          if (mesh.trim) {
            mesh.instanceColor.needsUpdate = true
            mesh.trim.needsUpdate = true
          }
        }
      }
    }
    this.shadowMesh.count = shadows
    this.shadowMesh.instanceMatrix.needsUpdate = true
  }
}

/** The parked motorbikes: [{ x, y, z, ry, sx, c }] from streetProps.js and favelaLife.js. */
export default function ParkedBikes({ bikes }) {
  const field = useMemo(() => new Field(bikes), [bikes])
  if (import.meta.env.DEV) window.__bikes = field
  useFrame(() => {
    field.build()
    field.update(game.pos.x, game.pos.z)
  })
  return <primitive object={field.group} />
}
