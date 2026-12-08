import { useMemo } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { timeOfDay } from '../env.js'
import { personGeometry, personMaterial } from '../../people/peopleMeshes.js'
import { colombo } from './colombo.js'
import { colomboMeshes, stencilled } from './colomboMeshes.js'
import { gabinete } from './gabinete.js'
import { gabineteMeshes } from './gabineteMeshes.js'

// The landmarks' halls you walk into (colombo.js, gabinete.js): their outsides always drawn, their insides while the
// camera is within NEAR of them, the reflected copies behind the Colombo's mirrors only while the camera is in the
// room (anywhere else they would stand in the street). Their people are drawn here, lit as indoors, the day's or the
// night's, and again in each mirror.

const NEAR = 150

const lin = new THREE.Color()
const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), s3 = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0)

/** People as one instanced mesh, in the world: reflected in the plane z = `mirror`, or moved `shift` along z. */
function peopleMesh(list, clock, { mirror = null, shift = 0 } = {}) {
  const n = Math.max(1, list.length)
  const geo = personGeometry()
  const mesh = new THREE.InstancedMesh(geo, personMaterial(clock, true), n)
  const attrs = { aPose: 4, aStyle: 4, aPants: 3, aSkin: 3, aHair: 3 }
  for (const [name, size] of Object.entries(attrs)) geo.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(n * size), size))
  mesh.setColorAt(0, lin.set(0xffffff))
  const put = (hex, a, i) => { lin.set(hex); a[i * 3] = lin.r; a[i * 3 + 1] = lin.g; a[i * 3 + 2] = lin.b }
  list.forEach((p, i) => {
    const z = mirror === null ? p.z + shift : 2 * mirror - p.z, ry = mirror === null ? p.ry : Math.PI - p.ry
    q.setFromAxisAngle(UP, ry)
    m4.compose(v.set(p.x, p.y, z), q, s3.set(p.look.sx, p.look.sy, p.look.sx))
    mesh.setMatrixAt(i, m4)
    put(p.look.shirt, mesh.instanceColor.array, i)
    put(p.look.pants, geo.attributes.aPants.array, i)
    put(p.look.skin, geo.attributes.aSkin.array, i)
    put(p.look.hair, geo.attributes.aHair.array, i)
    geo.attributes.aStyle.array.set(p.look.style, i * 4)
    geo.attributes.aPose.array.set(p.pose, i * 4)
  })
  mesh.count = list.length
  mesh.frustumCulled = false
  mesh.castShadow = mesh.receiveShadow = false
  return mesh
}

function makeHall(plan, meshes, clock) {
  const root = new THREE.Group()
  for (const o of meshes.statics) root.add(o)
  const inside = new THREE.Group()
  inside.add(meshes.interior)
  const crowd = (night) => plan.people.filter((p) => p.staff || (night ? p.night : p.day))
  const sets = {}
  for (const night of [false, true]) {
    const g = new THREE.Group()
    g.add(peopleMesh(crowd(night), clock))
    for (const c of meshes.copies || []) {
      // the people in the mirror and in the mirror's mirror, kept with the copy and shown at their time of day
      const { plane, shift, ref, ref2 } = c.userData
      for (const m of [stencilled(peopleMesh(crowd(night), clock, { mirror: plane }), ref, 102), stencilled(peopleMesh(crowd(night), clock, { shift }), ref2, 105)]) {
        m.userData.night = night
        c.add(m)
      }
    }
    sets[night ? 'night' : 'day'] = g
    inside.add(g)
  }
  // a copy holds both sets of reflected people: one of them hidden with its set below
  for (const c of meshes.copies || []) inside.add(c)
  root.add(inside)
  const h = plan.hall
  return { root, inside, sets, copies: meshes.copies || [], hall: h, x: h.x, z: h.z }
}

export default function Halls() {
  const clock = useMemo(() => ({ value: 0 }), [])
  const halls = useMemo(() => [makeHall(colombo(), colomboMeshes(colombo()), clock), makeHall(gabinete(), gabineteMeshes(gabinete()), clock)], [clock])
  if (import.meta.env.DEV) window.__halls = halls

  useFrame((state, dt) => {
    clock.value += Math.min(dt, 0.1)
    const cam = state.camera.position, night = timeOfDay === 'night'
    for (const H of halls) {
      const near = Math.hypot(cam.x - H.x, cam.z - H.z) < NEAR
      H.inside.visible = near
      if (!near) continue
      H.sets.day.visible = !night
      H.sets.night.visible = night
      const h = H.hall, dx = cam.x - h.x, dz = cam.z - h.z
      const inRoom = Math.abs(dx * h.c - dz * h.s) < h.hx + 0.2 && Math.abs(dx * h.s + dz * h.c) < h.hz + 0.2 && cam.y < h.roof
      for (const c of H.copies) {
        c.visible = inRoom
        // the reflected people of the right time of day
        for (const m of c.children) if (m.isInstancedMesh) m.visible = m.userData.night === night
      }
    }
  })

  return (
    <group>
      {halls.map((H, i) => <primitive key={i} object={H.root} />)}
    </group>
  )
}
