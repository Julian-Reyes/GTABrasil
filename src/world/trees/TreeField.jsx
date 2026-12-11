// Every tree in the city, drawn by level of detail around the rider: close up
// the full tree with its leaf sprays (LOD 0), further out fewer, coarser
// foliage cards (LODs 1 and 2), and beyond that
// nothing (the buildings and the haze hide it). Each species comes in a few
// variants (different seeds: branching, crown, height); every variant at
// every level is one InstancedMesh per material, refilled from a spatial index
// whenever the rider has moved STEP metres. Instances are turned, scaled and
// tinted one by one, so no two neighbouring trees look alike.
import { useMemo } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { game } from '../../game.js'
import { buildTree } from './treeGen.js'
import { LOD_DISTANCE, LOD_FADE, treeLodOrigin, treeMaterials, updateTreeWind } from './treeMaterials.js'

export { LOD_DISTANCE }
const VARIANTS = 3
const STEP = 8
const CELL = 60
// Keep both levels resident throughout the fade, even when the rider has
// moved almost STEP metres since the last refill.
const minDistance2 = [0, LOD_DISTANCE[0] - LOD_FADE[0] - STEP, LOD_DISTANCE[1] - LOD_FADE[1] - STEP].map((d) => d * d)
const maxDistance2 = [LOD_DISTANCE[0] + LOD_FADE[0] + STEP, LOD_DISTANCE[1] + LOD_FADE[1] + STEP, LOD_DISTANCE[2] + STEP].map((d) => d * d)

const dummy = new THREE.Object3D()
const col = new THREE.Color()

function hash(x, z) {
  const s = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453
  return s - Math.floor(s)
}

class Field {
  constructor(trees) {
    this.group = new THREE.Group()
    this.group.name = 'Trees'
    const m = treeMaterials()
    this.trees = trees
    const n = trees.length
    this.matrices = new Float32Array(n * 16)
    this.colors = new Float32Array(n * 6) // wood and foliage
    this.bucketOf = []
    this.cells = new Map()
    const counts = new Map()
    trees.forEach((t, i) => {
      const h = hash(t.x, t.z)
      const variant = Math.floor(h * VARIANTS)
      const key = `${t.species}|${variant}`
      counts.set(key, (counts.get(key) || 0) + 1)
      const s = t.s ?? 1
      dummy.position.set(t.x, t.y, t.z)
      dummy.rotation.set(0, t.ry ?? h * Math.PI * 2, 0)
      const variedCrown = t.species !== 'oiti' && t.species !== 'palm'
      const width = variedCrown ? 0.92 + hash(t.z + 4, t.x + 9) * 0.16 : 1
      const height = hash(t.z, t.x) - 0.5
      dummy.scale.set(s * width, s * (1 + height * (variedCrown ? 0.24 : 0.20)), s * width)
      dummy.updateMatrix()
      dummy.matrix.toArray(this.matrices, i * 16)
      const j = hash(t.x + 1, t.z - 1) - 0.5
      const warmth = hash(t.x - 13, t.z + 7) - 0.5
      col.setScalar(0.9 + j * 0.2).toArray(this.colors, i * 6)
      col.setRGB(1 + warmth * 0.12, 1 + warmth * 0.035, 1 - warmth * 0.14)
        .multiplyScalar(0.99 + j * (variedCrown ? 0.16 : 0.08)).toArray(this.colors, i * 6 + 3)
      const k = `${Math.floor(t.x / CELL)},${Math.floor(t.z / CELL)}`
      if (!this.cells.has(k)) this.cells.set(k, [])
      this.cells.get(k).push(i)
      this.bucketOf[i] = key
    })
    // one set of meshes per species variant and level: [wood, foliage, cards]
    this.buckets = new Map()
    for (const [key, count] of counts) {
      const [species, variant] = key.split('|')
      const levels = []
      for (let lod = 0; lod < 3; lod++) {
        const g = buildTree(species, Number(variant) + 1, lod)
        const cluster = lod !== 0 && species !== 'palm'
        const parts = [
          [g.wood, m.wood, m.woodDepth, 0],
          [g.canopy, m.canopy, m.woodDepth, 3],
          [g.cards, cluster ? m.clusterCards : m.cards, cluster ? m.clusterDepth : m.cardDepth, 3],
        ].filter(([geo]) => geo).map(([geo, mat, depth, offset]) => {
          // All instances in this bucket share one LOD attribute value.
          geo.setAttribute('aTreeLod', new THREE.InstancedBufferAttribute(new Float32Array([lod]), 1, false, count))
          const mesh = new THREE.InstancedMesh(geo, mat, count)
          mesh.name = `${key}|LOD ${lod}`
          mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(count * 3), 3)
          mesh.count = 0
          mesh.frustumCulled = false
          mesh.castShadow = true
          mesh.receiveShadow = true
          mesh.customDepthMaterial = depth
          this.group.add(mesh)
          return { mesh, offset }
        })
        levels.push(parts)
      }
      this.buckets.set(key, levels)
    }
    this.last = { x: Infinity, z: Infinity }
  }

  update(x, z) {
    treeLodOrigin.set(x, z)
    if ((x - this.last.x) ** 2 + (z - this.last.z) ** 2 < STEP * STEP) return
    this.last.x = x
    this.last.z = z
    for (const levels of this.buckets.values()) for (const parts of levels) for (const p of parts) p.mesh.count = 0
    const reach = Math.ceil((LOD_DISTANCE[2] + STEP) / CELL)
    const ci = Math.floor(x / CELL), cj = Math.floor(z / CELL)
    for (let i = ci - reach; i <= ci + reach; i++) {
      for (let j = cj - reach; j <= cj + reach; j++) {
        const list = this.cells.get(`${i},${j}`)
        if (!list) continue
        for (const k of list) {
          const t = this.trees[k]
          const d2 = (t.x - x) ** 2 + (t.z - z) ** 2
          if (d2 >= maxDistance2[2]) continue
          const levels = this.buckets.get(this.bucketOf[k])
          for (let lod = 0; lod < levels.length; lod++) {
            if (d2 < minDistance2[lod] || d2 >= maxDistance2[lod]) continue
            for (const { mesh, offset } of levels[lod]) {
              const n = mesh.count++
              mesh.instanceMatrix.array.set(this.matrices.subarray(k * 16, k * 16 + 16), n * 16)
              mesh.instanceColor.array.set(this.colors.subarray(k * 6 + offset, k * 6 + offset + 3), n * 3)
            }
          }
        }
      }
    }
    for (const levels of this.buckets.values()) {
      for (const parts of levels) {
        for (const { mesh } of parts) {
          if (mesh.count === 0) continue
          mesh.instanceMatrix.needsUpdate = true
          mesh.instanceColor.needsUpdate = true
        }
      }
    }
  }
}

/** The trees: [{ x, y, z, species, s?, ry? }], drawn by distance around the rider, swaying in the wind. */
export default function TreeField({ trees }) {
  const field = useMemo(() => new Field(trees), [trees])
  useFrame(({ clock }) => {
    updateTreeWind(clock.elapsedTime)
    field.update(game.pos.x, game.pos.z)
  })
  return <primitive object={field.group} />
}
