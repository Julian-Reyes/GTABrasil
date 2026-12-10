import { useEffect, useMemo } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { game } from '../game.js'
import { timeOfDay } from '../world/env.js'
import { setRoom, makeSolid, findSolid, inRoom } from '../world/collide.js'
import { personGeometry, personMaterial } from '../people/peopleMeshes.js'
import { roomLayout, cutBuilding, roomToWorld, worldToRoom, roomBox, ROOM } from './interiorPlan.js'
import { roomGeometry, roomMaterial } from './interiorMeshes.js'
import { HOLE } from './hole.js'

// The shop you can walk into (interiorPlan.js), made real while the courier is
// near it on foot: its room built from the plan and placed in the building
// (interiorMeshes.js), the storefront that drew its fake room hidden and the
// facade opened where its opening is (hole.js), the building's solid swapped
// for the building with the room cut out plus the furniture (collide.js
// setRoom()), and the staff and customers in it. One room at a time; it never
// changes while the courier is inside it. A pharmacy's glass door slides open
// as the courier comes up to it; a boteco's fan turns.

const NEAR = 22 // metres from the courier to a shop's front: the nearest within this is built
const KEEP = 32 // and kept until the courier is this far away
const CELL = 32
const DOOR_OPEN = 2.2 // the glass door opens for a courier this close

const lin = new THREE.Color()
const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), s3 = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0)
const glassMaterial = () => new THREE.MeshBasicMaterial({ color: 0xa8c4cc, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true })

function peopleMesh(list, room, clock) {
  const n = Math.max(1, list.length)
  const geo = personGeometry()
  const mesh = new THREE.InstancedMesh(geo, personMaterial(clock, true), n)
  const attrs = { aPose: 4, aStyle: 4, aPants: 3, aSkin: 3, aHair: 3 }
  for (const [name, size] of Object.entries(attrs)) geo.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(n * size), size))
  mesh.setColorAt(0, lin.set(0xffffff))
  const put = (hex, a, i) => { lin.set(hex); a[i * 3] = lin.r; a[i * 3 + 1] = lin.g; a[i * 3 + 2] = lin.b }
  list.forEach((p, i) => {
    const w = roomToWorld(room, p.x, p.y, p.d)
    q.setFromAxisAngle(UP, room.ry + p.ry)
    m4.compose(v.set(w.x, w.y, w.z), q, s3.set(p.look.sx, p.look.sy, p.look.sx))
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
  return mesh
}

/** The room's meshes, people and solids, placed in the world. */
function buildRoom(room, clock) {
  const layout = roomLayout(room)
  const group = new THREE.Group()
  const o = roomToWorld(room, 0, 0, 0)
  group.position.set(o.x, o.y, o.z)
  group.rotation.y = room.ry
  const material = roomMaterial(room, layout, clock)
  const { shell, fan } = roomGeometry(room, layout)
  group.add(new THREE.Mesh(shell, material))
  let fanMesh = null
  if (fan) {
    fanMesh = new THREE.Mesh(fan, material)
    fanMesh.position.set(layout.fan.x, ROOM.height - 0.4, -layout.fan.d)
    group.add(fanMesh)
  }
  let door = null
  if (layout.glass) {
    const [a, b] = layout.glass.panes[0]
    const pane = new THREE.Mesh(new THREE.PlaneGeometry(b - a, 2.18), glassMaterial())
    pane.position.set((a + b) / 2, 0.12 + 1.09, -0.03)
    group.add(pane)
    const [c, d] = layout.glass.door
    door = new THREE.Mesh(new THREE.PlaneGeometry(d - c, 2.18), glassMaterial())
    door.position.set((c + d) / 2, 0.12 + 1.09, -0.045)
    door.userData.closedX = (c + d) / 2
    door.userData.width = d - c
    group.add(door)
  }
  const night = timeOfDay === 'night'
  const people = peopleMesh(layout.people.filter((p) => p.staff || (night ? p.night : p.day)), room, clock)
  // the room's meshes in its own frame, the people (placed in the world) beside them
  const root = new THREE.Group()
  root.add(group, people)
  root.traverse((m) => { m.castShadow = false; m.receiveShadow = false; m.frustumCulled = false })

  // collision: the building with the room cut out, the jambs either side of the opening, and the furniture
  const B = room.building
  const centre = roomToWorld(room, room.W / 2, 0, (room.D - 0.1) / 2)
  const solid = (box, top) => makeSolid(box.x, box.z, box.sx, box.sz, box.ry, top, 'building')
  const pieces = [
    ...cutBuilding(room).map((b) => solid(b, B.top)),
    solid(roomBox(room, -ROOM.wall / 2, 0.08, ROOM.wall, 0.36), B.top),
    solid(roomBox(room, room.W + ROOM.wall / 2, 0.08, ROOM.wall, 0.36), B.top),
    ...layout.solids.map((s) => solid(roomBox(room, s.x, s.d, s.sx, s.sd), room.floor + s.h)),
  ]
  const collision = {
    x: centre.x, z: centre.z, hx: room.W / 2 + ROOM.wall, hz: (room.D + 0.1) / 2, c: Math.cos(room.ry), s: Math.sin(room.ry),
    floor: room.floor, ceiling: room.floor + ROOM.height, cut: findSolid(B.x, B.z, B.top), pieces, reach: Math.hypot(B.sx, B.sz) + 2,
  }
  return { room, layout, root, group, material, people, fanMesh, door, collision, night }
}

function dispose(built) {
  built.root.traverse((m) => { if (m.geometry) m.geometry.dispose() })
  built.material.dispose()
  built.people.material.dispose()
  if (built.door) built.door.material.dispose()
}

export default function Interiors({ rooms }) {
  const clock = useMemo(() => ({ value: 0 }), [])
  const state = useMemo(() => {
    const cells = new Map()
    for (const r of rooms) {
      const k = `${Math.floor(r.x / CELL)},${Math.floor(r.z / CELL)}`
      if (!cells.has(k)) cells.set(k, [])
      cells.get(k).push(r)
    }
    const root = new THREE.Group()
    return { cells, root, active: null, forced: null }
  }, [rooms])

  const activate = (room) => {
    const s = state
    if (s.active) {
      s.root.remove(s.active.root)
      dispose(s.active)
      s.active = null
    }
    HOLE.hide.value.z = 0
    HOLE.at.value.w = 0
    setRoom(null)
    if (!room) { HOLE.cutTerrain?.(null); return }
    const built = buildRoom(room, clock)
    s.root.add(built.root)
    s.active = built
    HOLE.hide.value.set(room.x, room.z, 1, 0)
    const o = roomToWorld(room, 0, 0, 0)
    HOLE.at.value.set(o.x, o.y, o.z, 1)
    HOLE.axes.value.set(Math.cos(room.ry), -Math.sin(room.ry), room.W, 2.75)
    setRoom(built.collision)
    HOLE.cutTerrain?.(built.collision)
  }

  useEffect(() => {
    if (import.meta.env.DEV) {
      window.__interiors = {
        rooms, get active() { return state.active },
        /** Put the courier at the front of room `i` (an index into rooms, or a kind), facing in. */
        visit(which = 'boteco') {
          const room = typeof which === 'number' ? rooms[which] : rooms.find((r) => r.kind === which)
          const p = roomToWorld(room, room.W / 2, 0, -2.5)
          game.teleport?.(p.x, p.z, room.ry + Math.PI)
          return room
        },
      }
    }
    return () => { activate(null); if (import.meta.env.DEV) delete window.__interiors }
  }, [state]) // eslint-disable-line react-hooks/exhaustive-deps

  const local = {}
  useFrame((_, dt) => {
    dt = Math.min(dt, 0.1)
    clock.value += dt
    const s = state
    const onFoot = game.phase === 'riding' && game.onFoot
    const px = game.pos.x, pz = game.pos.z
    let want = null
    if (onFoot) {
      if (s.active && inRoom(px, pz)) want = s.active.room // never swap the room out from under the courier
      else {
        let best = NEAR * NEAR
        for (let i = Math.floor((px - NEAR) / CELL); i <= Math.floor((px + NEAR) / CELL); i++) {
          for (let j = Math.floor((pz - NEAR) / CELL); j <= Math.floor((pz + NEAR) / CELL); j++) {
            for (const r of s.cells.get(`${i},${j}`) || []) {
              const d2 = (r.x - px) ** 2 + (r.z - pz) ** 2
              if (d2 < best) { best = d2; want = r }
            }
          }
        }
        // keep the one that's built unless it's well out of reach or another is clearly nearer
        if (s.active && want !== s.active.room) {
          const cur = (s.active.room.x - px) ** 2 + (s.active.room.z - pz) ** 2
          if (cur < KEEP * KEEP && (!want || Math.sqrt(cur) < Math.sqrt(best) + 3)) want = s.active.room
        }
      }
    }
    if ((s.active?.room || null) !== want) activate(want)
    const a = s.active
    if (!a) return
    // night falls with the room built: build it again, with the night's customers
    if (a.night !== (timeOfDay === 'night')) { activate(a.room); return }
    a.material.uniforms.uTime.value = clock.value
    if (a.fanMesh) a.fanMesh.rotation.y += dt * 4.5
    if (a.door) {
      const at = worldToRoom(a.room, px, pz, local)
      const near = Math.hypot(at.x - a.door.userData.closedX, at.d) < DOOR_OPEN
      const u = a.door.userData
      u.open = Math.max(0, Math.min(1, (u.open || 0) + (near ? dt : -dt) * 2.5))
      a.door.position.x = u.closedX - u.width * 0.95 * (u.open * u.open * (3 - 2 * u.open))
    }
  })

  return <primitive object={state.root} />
}
