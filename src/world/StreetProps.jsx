import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { game } from '../game.js'
import { part, box, cyl, WHITE, tableGeo, chairGeo, propMaterial } from './propParts.js'

// Draws the sidewalk props planned in streetProps.js, streamed: the whole
// city's worth (tens of thousands of chairs, crates and bikes) would be
// millions of triangles, so each kind is one InstancedMesh holding only the
// items within RADIUS of a point AHEAD metres in front of the rider (so they
// reach well up the road and not far behind), refilled from a spatial index
// whenever that point has moved STEP metres. Props are small and many, so they don't cast
// shadows (the sun's shadow map only holds the big static shapes).

const RADIUS = 260
const AHEAD = 110
const STEP = 14
const CELL = 40

/** A crate, open at the top: in the instance colour (wood, or plastic). */
function crateGeo() {
  return mergeGeometries([
    part(box(0.5, 0.04, 0.36), WHITE, 1, { y: 0.02 }),
    part(box(0.5, 0.26, 0.03), WHITE, 1, { y: 0.15, z: 0.165 }),
    part(box(0.5, 0.26, 0.03), WHITE, 1, { y: 0.15, z: -0.165 }),
    part(box(0.03, 0.26, 0.36), WHITE, 1, { x: 0.235, y: 0.15 }),
    part(box(0.03, 0.26, 0.36), WHITE, 1, { x: -0.235, y: 0.15 }),
  ])
}
/** The fruit heaped in a crate: a bed and a few round heads, in the instance colour. */
function fruitGeo() {
  const parts = [part(box(0.44, 0.06, 0.3), WHITE, 1, { y: -0.08 })]
  for (const [x, z] of [[-0.14, -0.07], [0.0, 0.06], [0.14, -0.05], [-0.08, 0.08], [0.1, 0.08]]) {
    parts.push(part(new THREE.IcosahedronGeometry(0.07, 0), WHITE, 1, { x, y: -0.03, z }))
  }
  return mergeGeometries(parts)
}
/** An A-frame chalkboard: two dark boards in a wooden frame, a few lines of chalk. */
function boardGeo() {
  const parts = []
  const LEAN = 0.2
  for (const side of [-1, 1]) {
    // each board leans in so the two meet at the top; z follows that lean with height
    const rx = -side * LEAN
    const zAt = (y, out) => side * out - side * Math.sin(LEAN) * (y - 0.44)
    parts.push(part(box(0.56, 0.86, 0.025), 0x5b3d22, 0, { y: 0.44, z: zAt(0.44, 0.09), rx }))
    parts.push(part(box(0.46, 0.7, 0.01), 0x101a14, 0, { y: 0.47, z: zAt(0.47, 0.104), rx }))
    for (let k = 0; k < 4; k++) {
      const y = 0.7 - k * 0.12
      parts.push(part(box(0.3 - (k % 2) * 0.1, 0.02, 0.01), 0xd8d4c8, 0, { y, z: zAt(y, 0.11), rx }))
    }
  }
  return mergeGeometries(parts)
}
/** A small commuter motorbike facing +z at full size (the instances scale it to the rider's bike). */
function motoGeo() {
  const parts = []
  for (const z of [0.66, -0.64]) {
    parts.push(part(cyl(0.3, 0.1, 10), 0x141414, 0, { y: 0.3, z, rz: Math.PI / 2 }))
    parts.push(part(cyl(0.16, 0.11, 8), 0x8a8d90, 0, { y: 0.3, z, rz: Math.PI / 2 }))
  }
  parts.push(
    part(box(0.24, 0.3, 0.72), WHITE, 1, { y: 0.6 }), // frame and side covers
    part(box(0.3, 0.2, 0.42), WHITE, 1, { y: 0.84, z: 0.18 }), // tank
    part(box(0.27, 0.09, 0.62), 0x161616, 0, { y: 0.9, z: -0.28 }), // seat
    part(box(0.06, 0.62, 0.06), 0x8a8d90, 0, { y: 0.66, z: 0.6, rx: -0.35 }), // fork
    part(box(0.68, 0.04, 0.04), 0x222222, 0, { y: 1.04, z: 0.5 }), // bars
    part(box(0.16, 0.13, 0.08), 0xd8d8d0, 0, { y: 0.95, z: 0.62 }), // headlight
    part(box(0.12, 0.1, 0.62), WHITE, 1, { y: 0.62, z: -0.62 }), // rear mudguard
    part(cyl(0.04, 0.5, 6), 0x9a9da0, 0, { x: 0.15, y: 0.36, z: -0.35, rx: Math.PI / 2 }), // exhaust
    part(box(0.44, 0.4, 0.4), 0xb3241c, 0, { y: 1.12, z: -0.6 }), // delivery box on the rack
  )
  return mergeGeometries(parts)
}
/** Rio's orange street bin (a "laranjinha") on its post. */
function binGeo() {
  return mergeGeometries([
    part(cyl(0.035, 1.05, 6), 0x6d7175, 0, { y: 0.52 }),
    part(new THREE.CylinderGeometry(0.17, 0.15, 0.4, 10), 0xf26a0f, 0, { y: 0.92, z: 0.18 }),
    part(new THREE.CylinderGeometry(0.18, 0.18, 0.04, 10), 0xd95a08, 0, { y: 1.13, z: 0.18 }),
  ])
}
/** A banca de jornal: a green kiosk with a roof, magazines across the front. */
/** A small hatchback, the kind that fills Rio's kerbs, facing +z: body in the instance colour, dark glass, wheels, lights. */
function carGeo() {
  const GLASS = 0x1b2329, TYRE = 0x111111, TRIM = 0x2a2c2e
  const parts = [
    part(box(1.7, 0.62, 3.9), WHITE, 1, { y: 0.56 }),
    part(box(1.66, 0.12, 3.6), WHITE, 1, { y: 0.92, z: -0.1 }),
    part(box(1.5, 0.5, 2.0), GLASS, 0, { y: 1.18, z: -0.35 }),
    part(box(1.46, 0.06, 1.8), WHITE, 1, { y: 1.45, z: -0.45 }),
    part(box(1.52, 0.42, 0.06), WHITE, 1, { y: 1.18, z: 0.6, rx: -0.55 }), // a pillar line round the windscreen
    part(box(1.72, 0.18, 0.12), TRIM, 0, { y: 0.4, z: 1.96 }),
    part(box(1.72, 0.18, 0.12), TRIM, 0, { y: 0.4, z: -1.96 }),
  ]
  for (const x of [-0.62, 0.62]) {
    parts.push(part(box(0.3, 0.12, 0.04), 0xf4f0dc, 0, { x, y: 0.72, z: 1.96 })) // headlights
    parts.push(part(box(0.3, 0.12, 0.04), 0xb01c14, 0, { x, y: 0.75, z: -1.96 })) // tail lights
  }
  for (const [x, z] of [[-0.78, 1.25], [0.78, 1.25], [-0.78, -1.25], [0.78, -1.25]]) parts.push(part(cyl(0.31, 0.2, 10), TYRE, 0, { x, y: 0.31, z, rz: Math.PI / 2 }))
  return mergeGeometries(parts)
}
/** A street light on a galvanised pole, its arm reaching out over the road (local +z). */
function streetLightGeo() {
  return mergeGeometries([
    part(new THREE.CylinderGeometry(0.07, 0.11, 7, 7), WHITE, 1, { y: 3.5 }),
    part(new THREE.CylinderGeometry(0.04, 0.05, 1.9, 6), WHITE, 1, { y: 7.1, z: 0.85, rx: Math.PI / 2 - 0.25 }),
    part(box(0.28, 0.12, 0.6), WHITE, 1, { y: 7.3, z: 1.85 }),
    part(box(0.22, 0.03, 0.5), 0xf4efd8, 0, { y: 7.23, z: 1.85 }),
  ])
}
function kioskGeo() {
  const parts = [
    part(box(2.2, 2.2, 1.3), WHITE, 1, { y: 1.1 }),
    part(box(2.6, 0.12, 1.9), WHITE, 1, { y: 2.26, z: 0.15 }),
    part(box(2.2, 0.06, 0.32), 0x8a8d90, 0, { y: 0.9, z: 0.8 }),
  ]
  const covers = [0xd62828, 0xf2c200, 0x1d6fb8, 0xeeeeee, 0x1f8a4c, 0xef7b22, 0xe05aa0, 0x161616]
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 5; c++) {
      parts.push(part(box(0.32, 0.26, 0.02), covers[(r * 5 + c * 3) % covers.length], 0, { x: -0.8 + c * 0.4, y: 1.15 + r * 0.32, z: 0.66 }))
    }
  }
  return mergeGeometries(parts)
}

// ---- streaming ----------------------------------------------------------------

const dummy = new THREE.Object3D()
const col = new THREE.Color()

/** One kind of prop: all its instances precomputed, the nearby ones copied into the mesh. */
class Streamed {
  constructor(geometry, material, items) {
    const n = items.length
    this.mesh = new THREE.InstancedMesh(geometry, material, Math.max(1, n))
    this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(Math.max(1, n) * 3), 3)
    this.mesh.count = 0
    this.mesh.frustumCulled = false // the visible set changes as the rider moves
    this.mesh.castShadow = false
    this.mesh.receiveShadow = true
    this.matrices = new Float32Array(n * 16)
    this.colors = new Float32Array(n * 3)
    this.xz = new Float32Array(n * 2)
    this.cells = new Map()
    items.forEach((it, i) => {
      dummy.position.set(it.x, it.y, it.z)
      dummy.rotation.set(it.rx || 0, it.ry || 0, it.rz || 0)
      dummy.scale.set(it.sx, it.sy, it.sz)
      dummy.updateMatrix()
      dummy.matrix.toArray(this.matrices, i * 16)
      col.set(it.c).toArray(this.colors, i * 3)
      this.xz[i * 2] = it.x
      this.xz[i * 2 + 1] = it.z
      const k = `${Math.floor(it.x / CELL)},${Math.floor(it.z / CELL)}`
      if (!this.cells.has(k)) this.cells.set(k, [])
      this.cells.get(k).push(i)
    })
  }

  update(x, z) {
    const m = this.mesh.instanceMatrix.array
    const c = this.mesh.instanceColor.array
    const reach = Math.ceil(RADIUS / CELL)
    const ci = Math.floor(x / CELL), cj = Math.floor(z / CELL)
    let n = 0
    for (let i = ci - reach; i <= ci + reach; i++) {
      for (let j = cj - reach; j <= cj + reach; j++) {
        const list = this.cells.get(`${i},${j}`)
        if (!list) continue
        for (const k of list) {
          const dx = this.xz[k * 2] - x, dz = this.xz[k * 2 + 1] - z
          if (dx * dx + dz * dz > RADIUS * RADIUS) continue
          m.set(this.matrices.subarray(k * 16, k * 16 + 16), n * 16)
          c.set(this.colors.subarray(k * 3, k * 3 + 3), n * 3)
          n++
        }
      }
    }
    this.mesh.count = n
    this.mesh.instanceMatrix.needsUpdate = true
    this.mesh.instanceColor.needsUpdate = true
  }
}

/** The sidewalk props from planStreetProps(), drawn around the rider. */
export default function StreetProps({ props }) {
  const kinds = useMemo(() => {
    const mat = propMaterial()
    return [
      [tableGeo(), mat, props.tables],
      [chairGeo(), mat, props.chairs],
      [crateGeo(), mat, props.crates],
      [fruitGeo(), mat, props.fruit],
      [boardGeo(), mat, props.boards],
      [motoGeo(), mat, props.motos],
      [binGeo(), mat, props.bins],
      [kioskGeo(), mat, props.kiosks],
      [carGeo(), mat, props.cars || []],
      [streetLightGeo(), mat, props.lights || []],
    ]
  }, [props])
  return <StreamedProps kinds={kinds} />
}

/** Any props, as [geometry, material, items] per kind, drawn only near the rider. */
export function StreamedProps({ kinds }) {
  const streams = useMemo(() => kinds.map(([geometry, material, items]) => new Streamed(geometry, material, items)), [kinds])
  const last = useRef({ x: Infinity, z: Infinity })

  useFrame(() => {
    const x = game.pos.x + Math.sin(game.heading) * AHEAD
    const z = game.pos.z + Math.cos(game.heading) * AHEAD
    const l = last.current
    if ((x - l.x) ** 2 + (z - l.z) ** 2 < STEP * STEP) return
    l.x = x
    l.z = z
    for (const s of streams) s.update(x, z)
  })

  return streams.map((s, i) => <primitive key={i} object={s.mesh} />)
}
