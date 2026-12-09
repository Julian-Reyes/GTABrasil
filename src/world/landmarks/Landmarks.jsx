// The landmarks you can go up (landmarks.js): their static meshes, and the cabins and the train, moved every
// frame from `vehicles` (rides.js), which a ride drives and which otherwise runs on its own.
import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { game } from '../../game.js'
import { landmarks, cabinPose, trackAt, TRAIN } from './landmarks.js'
import { landmarkMeshes } from './landmarkMeshes.js'
import { fort } from './fort.js'
import { fortMeshes } from './fortMeshes.js'
import { port } from './port.js'
import { portMeshes } from './portMeshes.js'
import { historic } from './historic.js'
import { historicMeshes } from './historicMeshes.js'
import { lapa } from './lapa.js'
import { cinelandia } from './cinelandia.js'
import { flamengo } from './flamengo.js'
import { flamengoMeshes } from './flamengoMeshes.js'
import { airport, planePose, airToWorld, airYaw, AIR } from './airport.js'
import { airportMeshes, flyerMeshes } from './airportMeshes.js'
import { santaTeresa } from './santaTeresa.js'
import { santaTeresaMeshes, updateSantaTeresaDetail } from './santaTeresaMeshes.js'
import { cinelandiaMeshes } from './cinelandiaMeshes.js'
import { lapaMeshes, tramGeometry } from './lapaMeshes.js'
import { TRAM } from './bonde.js'
import Halls from './Halls.jsx'
import { vehicles, ambient } from './rides.js'

export default function Landmarks() {
  const lm = landmarks()
  const built = useMemo(() => {
    const m = landmarkMeshes(lm)
    const flat = m.flat(), glass = m.glass()
    const cabins = []
    for (let k = 0; k < 2; k++) for (const lane of [-1, 1]) {
      const g = new THREE.Group()
      const body = new THREE.Mesh(m.cabin[0], flat), pane = new THREE.Mesh(m.cabin[1], glass)
      body.castShadow = true
      g.add(body, pane)
      cabins.push({ group: g, span: k, lane })
    }
    const cars = []
    for (let i = 0; i < TRAIN.cars; i++) {
      const g = new THREE.Group()
      g.rotation.order = 'YXZ'
      const body = new THREE.Mesh(m.car[0], flat), pane = new THREE.Mesh(m.car[1], glass)
      body.castShadow = true
      g.add(body, pane)
      cars.push(g)
    }
    const tram = new THREE.Group()
    tram.rotation.order = 'YXZ'
    tram.add(tramGeometry())
    return { statics: [...m.statics, ...fortMeshes(fort()), ...portMeshes(port()), ...historicMeshes(historic()), ...lapaMeshes(lapa(), lm.bonde), ...cinelandiaMeshes(cinelandia()), ...flamengoMeshes(flamengo()), ...airportMeshes(airport()), ...santaTeresaMeshes(santaTeresa())], cabins, cars, tram, flyer: flyerMeshes() }
  }, [lm])
  const tmp = useRef({ a: {}, b: {}, c: {}, p: {}, m: new THREE.Object3D() }).current
  if (import.meta.env.DEV) window.__plane = tmp.p // the airliner's pose (airport.js planePose)

  useFrame((state, dt) => {
    ambient(Math.min(dt, 0.1), lm, game.pos)
    updateSantaTeresaDetail(state.camera) // Santa Teresa's houses in full near the camera, simple far off
    const t = state.clock.elapsedTime
    // the airliner landing at Santos Dumont, taxiing round and taking off again
    {
      const q = planePose(t, tmp.p), w = airToWorld(q.u, q.v), m = tmp.m
      m.position.set(w.x, AIR.y + q.y, w.z)
      m.rotation.set(-q.pitch, airYaw(q.a), 0, 'YXZ')
      m.updateMatrix()
      built.flyer.body.setMatrixAt(0, m.matrix)
      built.flyer.body.instanceMatrix.needsUpdate = true
      if (q.gear < 0.5) m.scale.set(0, 0, 0), m.updateMatrix()
      built.flyer.gear.setMatrixAt(0, m.matrix)
      built.flyer.gear.instanceMatrix.needsUpdate = true
      m.scale.set(1, 1, 1)
    }
    for (const c of built.cabins) {
      const span = lm.bondinho.spans[c.span]
      const u = vehicles.cabins[c.span].u
      cabinPose(span, c.lane, c.lane === lm.bondinho.lane ? u : 1 - u, tmp.c)
      c.group.position.set(tmp.c.x, tmp.c.y, tmp.c.z)
      c.group.rotation.set(0, tmp.c.heading, Math.sin(t * 0.9 + c.span * 2 + c.lane) * 0.012)
    }
    // the train: each car between its two bogies on the track, pitched with it
    const s = vehicles.train.s
    built.cars.forEach((g, i) => {
      const mid = s - TRAIN.car / 2 - i * (TRAIN.car + TRAIN.gap)
      trackAt(lm.trem, mid - TRAIN.car * 0.33, tmp.a)
      trackAt(lm.trem, mid + TRAIN.car * 0.33, tmp.b)
      const dx = tmp.b.x - tmp.a.x, dy = tmp.b.y - tmp.a.y, dz = tmp.b.z - tmp.a.z
      g.position.set((tmp.a.x + tmp.b.x) / 2, (tmp.a.y + tmp.b.y) / 2 + 0.55, (tmp.a.z + tmp.b.z) / 2)
      g.rotation.set(-Math.atan2(dy, Math.hypot(dx, dz)), Math.atan2(dx, dz), 0)
    })
    // the bonde: between its bogies on its track
    const mid = vehicles.tram.s - TRAM.car / 2
    trackAt(lm.bonde, mid - TRAM.car * 0.3, tmp.a)
    trackAt(lm.bonde, mid + TRAM.car * 0.3, tmp.b)
    {
      const dx = tmp.b.x - tmp.a.x, dy = tmp.b.y - tmp.a.y, dz = tmp.b.z - tmp.a.z
      built.tram.position.set((tmp.a.x + tmp.b.x) / 2, (tmp.a.y + tmp.b.y) / 2, (tmp.a.z + tmp.b.z) / 2)
      built.tram.rotation.set(-Math.atan2(dy, Math.hypot(dx, dz)), Math.atan2(dx, dz), 0)
    }
  })

  return (
    <group>
      {built.statics.map((o, i) => <primitive key={i} object={o} />)}
      {built.cabins.map((c, i) => <primitive key={`c${i}`} object={c.group} />)}
      {built.cars.map((g, i) => <primitive key={`t${i}`} object={g} />)}
      <primitive object={built.tram} />
      <primitive object={built.flyer.body} />
      <primitive object={built.flyer.gear} />
      <Halls />
    </group>
  )
}
