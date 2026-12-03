// Every tree in the city, drawn by level of detail around the rider: close up
// the full tree with its leaf cards (LOD 0), further out the foliage bodies
// alone (LOD 1), in the distance a few coarse masses (LOD 2), and beyond that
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
import { treeMaterials, updateTreeWind } from './treeMaterials.js'

export const LOD_DISTANCE = [55, 170, 480]
const VARIANTS = 3
const STEP = 8
const CELL = 60

/** The foliage bodies are painted the leaves' average colour (they sit inside the leaf cards close up). */
export const FOLIAGE = { sibipiruna: 0x5c8040, flamboyant: 0x617c3c, ipe: 0xb8901e, amendoeira: 0x4e7636, palm: 0x6e5a3a }

const dummy = new THREE.Object3D()
const col = new THREE.Color()

function hash(x, z) {
  const s = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453
  return s - Math.floor(s)
}

class Field {
  constructor(trees) {
    this.group = new THREE.Group()
    const m = treeMaterials()
    this.trees = trees
    const n = trees.length
    this.matrices = new Float32Array(n * 16)
    this.colors = new Float32Array(n * 9) // wood, foliage, cards
    this.bucketOf = new Int32Array(n)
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
      dummy.scale.set(s, s * (0.9 + hash(t.z, t.x) * 0.2), s)
      dummy.updateMatrix()
      dummy.matrix.toArray(this.matrices, i * 16)
      const j = hash(t.x + 1, t.z - 1) - 0.5
      col.setRGB(1, 1, 1).multiplyScalar(0.9 + j * 0.2).toArray(this.colors, i * 9)
      col.setHex(FOLIAGE[t.species]).offsetHSL(j * 0.03, j * 0.12, j * 0.06).toArray(this.colors, i * 9 + 3)
      col.setRGB(1, 1, 1).offsetHSL(0, 0, j * 0.08).toArray(this.colors, i * 9 + 6)
      const k = `${Math.floor(t.x / CELL)},${Math.floor(t.z / CELL)}`
      if (!this.cells.has(k)) this.cells.set(k, [])
      this.cells.get(k).push(i)
      t._key = key
    })
    // one set of meshes per species variant and level: [wood, foliage, cards]
    this.buckets = new Map()
    for (const [key, count] of counts) {
      const [species, variant] = key.split('|')
      const levels = []
      for (let lod = 0; lod < 3; lod++) {
        const g = buildTree(species, Number(variant) + 1, lod)
        const parts = [[g.wood, m.wood, 0], [g.canopy, m.canopy, 3], [g.cards, m.cards, 6]].filter(([geo]) => geo).map(([geo, mat, offset]) => {
          const mesh = new THREE.InstancedMesh(geo, mat, count)
          mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(count * 3), 3)
          mesh.count = 0
          mesh.frustumCulled = false
          mesh.castShadow = true
          mesh.receiveShadow = true
          if (mat === m.cards) mesh.customDepthMaterial = m.cardDepth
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
    if ((x - this.last.x) ** 2 + (z - this.last.z) ** 2 < STEP * STEP) return
    this.last.x = x
    this.last.z = z
    for (const levels of this.buckets.values()) for (const parts of levels) for (const p of parts) p.mesh.count = 0
    const reach = Math.ceil(LOD_DISTANCE[2] / CELL)
    const ci = Math.floor(x / CELL), cj = Math.floor(z / CELL)
    for (let i = ci - reach; i <= ci + reach; i++) {
      for (let j = cj - reach; j <= cj + reach; j++) {
        const list = this.cells.get(`${i},${j}`)
        if (!list) continue
        for (const k of list) {
          const t = this.trees[k]
          const d2 = (t.x - x) ** 2 + (t.z - z) ** 2
          const lod = d2 < LOD_DISTANCE[0] ** 2 ? 0 : d2 < LOD_DISTANCE[1] ** 2 ? 1 : d2 < LOD_DISTANCE[2] ** 2 ? 2 : -1
          if (lod < 0) continue
          for (const p of this.buckets.get(t._key)[lod]) {
            const n = p.mesh.count++
            p.mesh.instanceMatrix.array.set(this.matrices.subarray(k * 16, k * 16 + 16), n * 16)
            p.mesh.instanceColor.array.set(this.colors.subarray(k * 9 + p.offset, k * 9 + p.offset + 3), n * 3)
          }
        }
      }
    }
    for (const levels of this.buckets.values()) {
      for (const parts of levels) {
        for (const p of parts) {
          p.mesh.instanceMatrix.needsUpdate = true
          p.mesh.instanceColor.needsUpdate = true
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
