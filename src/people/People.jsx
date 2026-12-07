import { useEffect, useMemo } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { game } from '../game.js'
import { timeOfDay } from '../world/env.js'
import { personGeometry, personMaterial, dogGeometry, dogMaterial, blobGeometry, blobMaterial, sleevedBottleGeometry, beerGlassGeometry } from './peopleMeshes.js'
import { propMaterial } from '../world/propParts.js'
import { POSE, FLAG } from './peoplePlan.js'
import { Crowd } from './crowd.js'

// Draws the people: the ones who stay put (planStaticPeople: at the tables,
// on the benches, the towels, in the beach chairs, at the nets), streamed
// from a spatial index within STATIC_RADIUS of the rider and refilled when
// the rider has moved or night has fallen, then the walkers (crowd.js), every
// frame. One InstancedMesh of people, one of dogs, one of soft shadows under
// them, and the dogs' leads as lines. Their limbs move in the shader
// (peopleMeshes.js), so a still crowd costs no JavaScript a frame.

const MAX_PEOPLE = 1400
const MAX_DOGS = 120
const MAX_WARE = 1600 // bottles and glasses on the tables near the rider
const STATIC_RADIUS = 150
const REFILL = 10 // metres moved before the still ones are gathered again
const CELL = 40

const lin = new THREE.Color()
function linear(hex, out, o) {
  lin.set(hex)
  out[o] = lin.r; out[o + 1] = lin.g; out[o + 2] = lin.b
}

function instanced(geometry, material, max, attrs) {
  const mesh = new THREE.InstancedMesh(geometry, material, max)
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  for (const [name, size] of attrs) {
    const a = new THREE.InstancedBufferAttribute(new Float32Array(max * size), size)
    a.setUsage(THREE.DynamicDrawUsage)
    geometry.setAttribute(name, a)
  }
  mesh.setColorAt(0, lin.set(0xffffff))
  mesh.instanceColor.setUsage(THREE.DynamicDrawUsage)
  mesh.frustumCulled = false
  mesh.count = 0
  return mesh
}

const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), s3 = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0)

export default function People({ statics, tableware = [], world }) {
  const clock = useMemo(() => ({ value: 0 }), [])
  const built = useMemo(() => {
    const people = instanced(personGeometry(), personMaterial(clock), MAX_PEOPLE, [['aPose', 4], ['aStyle', 4], ['aPants', 3], ['aSkin', 3], ['aHair', 3]])
    people.receiveShadow = true
    const dogs = instanced(dogGeometry(), dogMaterial(clock), MAX_DOGS, [['aPose', 4]])
    dogs.receiveShadow = true
    const blobs = new THREE.InstancedMesh(blobGeometry(), blobMaterial(), MAX_PEOPLE + MAX_DOGS)
    blobs.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    blobs.frustumCulled = false
    blobs.count = 0
    blobs.renderOrder = 2
    const leadGeo = new THREE.BufferGeometry()
    leadGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(MAX_DOGS * 6), 3).setUsage(THREE.DynamicDrawUsage))
    const leads = new THREE.LineSegments(leadGeo, new THREE.LineBasicMaterial({ color: 0x1a1a1a }))
    leads.frustumCulled = false
    // the still ones, by cell
    const cells = new Map()
    for (const p of statics) {
      const k = `${Math.floor(p.x / CELL)},${Math.floor(p.z / CELL)}`
      if (!cells.has(k)) cells.set(k, [])
      cells.get(k).push(p)
    }
    // the bottles and glasses on the tables, by cell, drawn with the still ones
    const wareCells = new Map()
    for (const w of tableware) {
      const k = `${Math.floor(w.x / CELL)},${Math.floor(w.z / CELL)}`
      if (!wareCells.has(k)) wareCells.set(k, [])
      wareCells.get(k).push(w)
    }
    const wareMat = propMaterial()
    const ware = { bottle: new THREE.InstancedMesh(sleevedBottleGeometry(), wareMat, MAX_WARE), glass: new THREE.InstancedMesh(beerGlassGeometry(), wareMat, MAX_WARE) }
    for (const m of Object.values(ware)) {
      m.setColorAt(0, lin.set(0xffffff))
      m.frustumCulled = false
      m.count = 0
      m.receiveShadow = true
    }
    const crowd = new Crowd(world, { seed: 31 })
    if (import.meta.env.DEV) window.__people = { crowd, statics, people, dogs }
    return { people, dogs, blobs, leads, cells, wareCells, ware, crowd, at: { x: Infinity, z: Infinity, night: null }, nStatic: 0, nStaticBlob: 0 }
  }, [statics, tableware, world, clock])

  useEffect(() => () => {
    for (const o of [built.people, built.dogs, built.blobs, built.leads, built.ware.bottle, built.ware.glass]) { o.geometry.dispose(); o.material.dispose() }
  }, [built])

  // one figure into slot i of the people mesh
  const putPerson = (i, x, y, z, ry, look, kind, phase, pace, flags) => {
    const { people } = built
    const g = people.geometry.attributes
    q.setFromAxisAngle(UP, ry)
    m4.compose(v.set(x, y, z), q, s3.set(look.sx, look.sy, look.sx))
    people.setMatrixAt(i, m4)
    if (!look.lin) {
      look.lin = new Float32Array(12)
      linear(look.shirt, look.lin, 0); linear(look.pants, look.lin, 3); linear(look.skin, look.lin, 6); linear(look.hair, look.lin, 9)
    }
    const L = look.lin
    people.instanceColor.array.set(L.subarray(0, 3), i * 3)
    g.aPants.array.set(L.subarray(3, 6), i * 3)
    g.aSkin.array.set(L.subarray(6, 9), i * 3)
    g.aHair.array.set(L.subarray(9, 12), i * 3)
    g.aStyle.array.set(look.style, i * 4)
    const a = g.aPose.array
    a[i * 4] = kind; a[i * 4 + 1] = phase; a[i * 4 + 2] = pace; a[i * 4 + 3] = flags
  }
  // a soft shadow: long under someone lying down, the length of the body from the feet
  const putBlob = (i, x, y, z, ry, kind, size) => {
    let cx = x, cz = z, w = 0.62 * size, l = 0.62 * size
    if (kind === POSE.lieBack || kind === POSE.lieFront) {
      const d = kind === POSE.lieBack ? -0.88 : 0.88
      cx += Math.sin(ry) * d
      cz += Math.cos(ry) * d
      l = 1.9
    } else if (kind === POSE.sit || kind === POSE.recline) l = 0.85
    q.setFromAxisAngle(UP, ry)
    m4.compose(v.set(cx, y + 0.03, cz), q, s3.set(w, 1, l))
    built.blobs.setMatrixAt(i, m4)
  }

  useFrame((_, dt) => {
    dt = Math.min(dt, 0.1)
    clock.value += dt
    const { people, dogs, blobs, leads, cells, crowd, at } = built
    const night = timeOfDay === 'night'
    const px = game.pos.x, pz = game.pos.z
    let full = false

    // the still ones near the rider
    if (night !== at.night || (px - at.x) ** 2 + (pz - at.z) ** 2 > REFILL * REFILL) {
      at.x = px; at.z = pz; at.night = night
      full = true
      let n = 0
      const r = STATIC_RADIUS
      for (let i = Math.floor((px - r) / CELL); i <= Math.floor((px + r) / CELL); i++) {
        for (let j = Math.floor((pz - r) / CELL); j <= Math.floor((pz + r) / CELL); j++) {
          const list = cells.get(`${i},${j}`)
          if (!list) continue
          for (const p of list) {
            if (n >= MAX_PEOPLE - 300) break
            if (!(night ? p.night : p.day) || (p.x - px) ** 2 + (p.z - pz) ** 2 > r * r) continue
            putPerson(n, p.x, p.y, p.z, p.ry, p.look, p.pose[0], p.pose[1], p.pose[2], p.pose[3])
            putBlob(n, p.x, p.y, p.z, p.ry, p.pose[0], p.look.sx)
            n++
          }
        }
      }
      built.nStatic = n
      // and what's on their tables
      const count = { bottle: 0, glass: 0 }
      for (let i = Math.floor((px - r) / CELL); i <= Math.floor((px + r) / CELL); i++) {
        for (let j = Math.floor((pz - r) / CELL); j <= Math.floor((pz + r) / CELL); j++) {
          for (const w of built.wareCells.get(`${i},${j}`) || []) {
            if (!(night ? w.night : w.day) || (w.x - px) ** 2 + (w.z - pz) ** 2 > r * r || count[w.kind] >= MAX_WARE) continue
            const mesh = built.ware[w.kind], k = count[w.kind]++
            q.setFromAxisAngle(UP, w.ry)
            m4.compose(v.set(w.x, w.y, w.z), q, s3.set(1, 1, 1))
            mesh.setMatrixAt(k, m4)
            if (w.c != null) mesh.setColorAt(k, lin.set(w.c))
          }
        }
      }
      for (const kind of ['bottle', 'glass']) {
        const mesh = built.ware[kind]
        mesh.count = count[kind]
        mesh.instanceMatrix.needsUpdate = true
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
      }
    }

    // the walkers
    crowd.night = night
    const sp = game.phase === 'riding' ? game.speed : 0
    crowd.update(dt, { x: px, z: pz, vx: Math.sin(game.heading) * sp, vz: Math.cos(game.heading) * sp })
    let n = built.nStatic, d = 0
    const lead = leads.geometry.attributes.position.array
    for (const w of crowd.walkers) {
      if (n >= MAX_PEOPLE) break
      const kind = w.moving ? w.kind : POSE.stand
      putPerson(n, w.x, w.y, w.z, w.heading, w.look, kind, w.moving ? w.gait : w.id * 1.7, w.moving ? 0 : 0.8, w.dog ? FLAG.lead : 0)
      putBlob(n, w.x, w.y, w.z, w.heading, kind, w.look.sx)
      n++
      if (w.dog && d < MAX_DOGS) {
        const g = w.dog
        q.setFromAxisAngle(UP, g.heading)
        m4.compose(v.set(g.x, g.y, g.z), q, s3.set(g.size, g.size, g.size))
        dogs.setMatrixAt(d, m4)
        dogs.setColorAt(d, lin.set(g.coat))
        const a = dogs.geometry.attributes.aPose.array
        a[d * 4] = g.moving ? 0 : 1; a[d * 4 + 1] = g.moving ? g.gait : w.id; a[d * 4 + 2] = g.moving ? 0 : 1
        // the lead, from the left hand to the collar
        const hs = Math.sin(w.heading), hc = Math.cos(w.heading), ds = Math.sin(g.heading), dc = Math.cos(g.heading)
        const sx = w.look.sx, sy = w.look.sy
        lead.set([w.x + hc * 0.25 * sx + hs * 0.3, w.y + 0.95 * sy, w.z - hs * 0.25 * sx + hc * 0.3,
          g.x + ds * 0.27 * g.size, g.y + 0.5 * g.size, g.z + dc * 0.27 * g.size], d * 6)
        d++
      }
    }
    people.count = n
    dogs.count = d
    leads.geometry.setDrawRange(0, d * 2)
    leads.geometry.attributes.position.needsUpdate = true
    // the dogs' shadows after the people's
    for (let k = 0; k < d; k++) {
      dogs.getMatrixAt(k, m4)
      v.setFromMatrixPosition(m4)
      const size = m4.elements[0] ** 2 + m4.elements[2] ** 2
      putBlob(n + k, v.x, v.y, v.z, 0, POSE.stand, Math.sqrt(size) * 0.8)
    }
    blobs.count = n + d

    // upload: everything after a refill, else only the walkers' slots
    const ns = built.nStatic
    const mark = (attr, size, from, to) => {
      if (full) attr.clearUpdateRanges()
      else { attr.clearUpdateRanges(); attr.addUpdateRange(from * size, Math.max(0, to - from) * size) }
      attr.needsUpdate = true
    }
    const ga = people.geometry.attributes
    mark(people.instanceMatrix, 16, ns, n)
    mark(people.instanceColor, 3, ns, n)
    for (const [k, size] of [['aPose', 4], ['aStyle', 4], ['aPants', 3], ['aSkin', 3], ['aHair', 3]]) mark(ga[k], size, ns, n)
    mark(blobs.instanceMatrix, 16, ns, n + d)
    dogs.instanceMatrix.needsUpdate = true
    if (dogs.instanceColor) dogs.instanceColor.needsUpdate = true
    dogs.geometry.attributes.aPose.needsUpdate = true
  })

  return <>
    <primitive object={built.people} />
    <primitive object={built.dogs} />
    <primitive object={built.blobs} />
    <primitive object={built.leads} />
    <primitive object={built.ware.bottle} />
    <primitive object={built.ware.glass} />
  </>
}
