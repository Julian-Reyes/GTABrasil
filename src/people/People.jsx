import { useEffect, useMemo } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { game } from '../game.js'
import { timeOfDay } from '../world/env.js'
import { castNear } from '../world/nearShadow.js'
import { personGeometry, personMaterial, personDepthMaterial, dogGeometry, dogMaterial, dogDepthMaterial, blobGeometry, blobMaterial, sleevedBottleGeometry, beerGlassGeometry } from './peopleMeshes.js'
import { propMaterial } from '../world/propParts.js'
import { POSE, FLAG } from './peoplePlan.js'
import { Crowd, PANIC } from './crowd.js'
import { slideRider } from '../world/collide.js'
import { addTargets, rayCylinder } from '../combat/ballistics.js'
import { fx } from '../combat/fx.js'
import { makeGun } from '../combat/gunModels.js'
import { setCrowd } from './crowdWorld.js'
import { SWASH_TIME } from '../world/coast.js'
import { beachFootprints } from '../world/ground/beachFootprints.js'

// Draws the people: the ones who stay put (planStaticPeople: at the tables,
// on the benches, the towels, in the beach chairs, at the nets), streamed
// from a spatial index within STATIC_RADIUS of the rider and refilled when
// the rider has moved or night has fallen, then the walkers (crowd.js), every
// frame. One InstancedMesh of people, one of dogs, one of soft shadows under
// them, and the dogs' leads as lines. Their limbs move in the shader
// (peopleMeshes.js), so a still crowd costs no JavaScript a frame.

const MAX_PEOPLE = 1400
const MAX_DOGS = 120
const MAX_GUNS = 16 // the police's pistols
const GUN_AIM = new THREE.Vector3(-0.235, 1.38, 0.66) // where an officer's right hand is, aiming (POSE.aim), and lowered
const GUN_LOW = new THREE.Vector3(-0.27, 0.86, 0.1)
const gq = new THREE.Quaternion(), gv = new THREE.Vector3(), ge = new THREE.Euler(0, 0, 0, 'YXZ')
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

const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), q2 = new THREE.Quaternion(), v = new THREE.Vector3(), s3 = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), XAXIS = new THREE.Vector3(1, 0, 0)

/** Gunfire (src/combat/): how far the sitting people hear it and get up and run, and how big they are to a bullet. */
const STILL_ALARM = 0.8 // of a shot's alarm radius
const BODY = { r: 0.3, stand: 1.72, sit: 1.3, lie: 0.35, head: 0.86 }
/** A seat emptied by gunfire is taken again once the player is this far away. */
const RESEAT = 260
const lying = (kind) => kind === POSE.lieBack || kind === POSE.lieFront

export default function People({ statics, tableware = [], world }) {
  const clock = useMemo(() => ({ value: 0 }), [])
  const built = useMemo(() => {
    const people = instanced(personGeometry(), personMaterial(clock), MAX_PEOPLE, [['aPose', 4], ['aStyle', 4], ['aPants', 3], ['aSkin', 3], ['aHair', 3]])
    people.receiveShadow = true
    const dogs = instanced(dogGeometry(), dogMaterial(clock), MAX_DOGS, [['aPose', 4]])
    // into the near shadow cascade (world/nearShadow.js), posed in the shadow pass too, and in the shade
    people.customDepthMaterial = personDepthMaterial(clock)
    dogs.customDepthMaterial = dogDepthMaterial(clock)
    for (const m of [people, dogs]) { castNear(m); m.receiveShadow = true }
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
    // the police's pistols, in the officers' right hands
    const pistol = makeGun('pistol')
    const guns = new THREE.InstancedMesh(pistol.mesh.geometry, pistol.mesh.material, MAX_GUNS)
    guns.frustumCulled = false
    guns.count = 0
    guns.userData.grip = pistol.points.grip
    const crowd = new Crowd(world, { seed: 31, slide: slideRider })
    setCrowd(crowd)
    if (import.meta.env.DEV) window.__people = { crowd, statics, people, dogs }
    return { people, dogs, blobs, leads, cells, wareCells, ware, crowd, guns, at: { x: Infinity, z: Infinity, night: null }, nStatic: 0, nStaticBlob: 0, drawn: [], gone: new Set() }
  }, [statics, tableware, world, clock])

  // to a bullet (combat/ballistics.js), the walkers and the people sitting, lying and standing about are upright
  // cylinders; one shot or hurt among the still ones gets up (a walker now, off their way) and takes it from there
  useEffect(() => {
    const { crowd, at } = built
    const cyl = { t: 0 }
    const test = (x, y, z, r, h, ox, oy, oz, dx, dy, dz, max, ref, o) => {
      const t = rayCylinder(x, z, r, y, y + h, ox, oy, oz, dx, dy, dz, max)
      if (t >= max) return max
      o.t = t
      o.ref = ref
      o.head = h > 1 && oy + dy * t > y + h * BODY.head
      return t
    }
    // one of the still ones into a walker, where they were (their seat left empty until the player has gone)
    const rise = (p) => {
      p.gone = true
      built.gone.add(p)
      at.x = Infinity // gather the still ones again without them
      return crowd.addFree(p.look, p.x, p.y, p.z, p.ry)
    }
    const provider = ({
      hit(ox, oy, oz, dx, dy, dz, max, o) {
        let best = max
        for (const w of crowd.walkers) {
          if (w.dead != null) continue
          const sx = w.look.sx || 1, sy = w.look.sy || 1
          best = test(w.x, w.y, w.z, BODY.r * sx, BODY.stand * sy, ox, oy, oz, dx, dy, dz, best, { w }, o)
        }
        for (const p of built.drawn) {
          if (p.gone) continue
          const kind = p.pose[0], sx = p.look.sx || 1, sy = p.look.sy || 1
          if (lying(kind)) {
            // the body lies along their heading from the feet: the middle of it
            const d = kind === POSE.lieBack ? -0.88 : 0.88
            best = test(p.x + Math.sin(p.ry) * d, p.y, p.z + Math.cos(p.ry) * d, 0.5 * sx, BODY.lie, ox, oy, oz, dx, dy, dz, best, { p }, o)
          } else {
            const h = (kind === POSE.sit || kind === POSE.recline ? BODY.sit : BODY.stand) * sy
            best = test(p.x, p.y, p.z, BODY.r * sx, h, ox, oy, oz, dx, dy, dz, best, { p }, o)
          }
        }
        return best < max
      },
      damage(ref, amount, info) {
        const w = ref.w || rise(ref.p)
        info.cop = !!w.cop
        if (!crowd.hurt(w, amount, info)) return
        // down: a pool of blood spreading under them once they've fallen, and everyone round them running
        const d = w.deadKind === POSE.lieBack ? -0.85 : 0.85
        fx.bloodPool(w.x + Math.sin(w.heading) * d, w.y, w.z + Math.cos(w.heading) * d, PANIC.fall)
        info.killed = true
        this.alarm(w.x, w.z, 22, info.fromX ?? w.x, info.fromZ ?? w.z)
      },
      alarm(x, z, radius, fromX, fromZ) {
        crowd.alarm(x, z, radius, fromX, fromZ)
        const r = radius * STILL_ALARM
        for (const p of built.drawn) {
          if (p.gone || (p.x - x) ** 2 + (p.z - z) ** 2 > r * r) continue
          crowd.flee(rise(p), fromX, fromZ)
        }
      },
    })
    crowd.targets = provider // for a car running someone down (src/car/)
    return addTargets(provider)
  }, [built])

  useEffect(() => () => {
    beachFootprints.reset()
    for (const o of [built.people, built.dogs, built.blobs, built.leads, built.ware.bottle, built.ware.glass]) { o.geometry.dispose(); o.material.dispose() }
  }, [built])

  // one figure into slot i of the people mesh (`tip`: toppling over about the feet, radians, forward positive)
  const putPerson = (i, x, y, z, ry, look, kind, phase, pace, flags, tip = 0) => {
    const { people } = built
    const g = people.geometry.attributes
    q.setFromAxisAngle(UP, ry)
    if (tip) q.multiply(q2.setFromAxisAngle(XAXIS, tip))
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
      // the seats emptied by gunfire are taken again once the player is well away
      for (const p of built.gone) if ((p.x - px) ** 2 + (p.z - pz) ** 2 > RESEAT * RESEAT) { p.gone = false; built.gone.delete(p) }
      built.drawn.length = 0
      const r = STATIC_RADIUS
      for (let i = Math.floor((px - r) / CELL); i <= Math.floor((px + r) / CELL); i++) {
        for (let j = Math.floor((pz - r) / CELL); j <= Math.floor((pz + r) / CELL); j++) {
          const list = cells.get(`${i},${j}`)
          if (!list) continue
          for (const p of list) {
            if (n >= MAX_PEOPLE - 300) break
            if (p.gone || !(night ? p.night : p.day) || (p.x - px) ** 2 + (p.z - pz) ** 2 > r * r) continue
            built.drawn.push(p)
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
    let n = built.nStatic, d = 0, ng = 0
    const guns = built.guns
    const lead = leads.geometry.attributes.position.array
    for (const w of crowd.walkers) {
      if (n >= MAX_PEOPLE) break
      beachFootprints.record(w, SWASH_TIME.value)
      let kind = w.aiming ? POSE.aim : w.moving ? w.kind : POSE.stand, tip = 0, pace = w.moving ? 0 : 0.8
      if (w.dead != null) {
        // shot: toppling over, then lying where they fell
        if (w.dead < PANIC.fall) {
          const k = w.dead / PANIC.fall
          kind = POSE.stand
          pace = 0
          tip = k * k * (Math.PI / 2) * (w.deadKind === POSE.lieBack ? -1 : 1)
        } else kind = w.deadKind
      }
      putPerson(n, w.x, w.y, w.z, w.heading, w.look, kind, w.moving ? w.gait : w.id * 1.7, pace, w.dog ? FLAG.lead : 0, tip)
      if (w.cop && w.dead == null && ng < MAX_GUNS) {
        // the officer's pistol: held out in front aiming, else down by the right leg
        const aim = kind === POSE.aim
        ge.set(aim ? 0 : 1.15, w.heading, 0, 'YXZ')
        gq.setFromEuler(ge)
        gv.copy(aim ? GUN_AIM : GUN_LOW).multiply(s3.set(w.look.sx, w.look.sy, w.look.sx)).applyAxisAngle(UP, w.heading)
        gv.x += w.x; gv.y += w.y; gv.z += w.z
        v.copy(guns.userData.grip).applyQuaternion(gq)
        m4.compose(gv.sub(v), gq, s3.set(1, 1, 1))
        guns.setMatrixAt(ng++, m4)
      }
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
    guns.count = ng
    guns.instanceMatrix.needsUpdate = true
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
    <primitive object={built.guns} />
    <primitive object={built.blobs} />
    <primitive object={built.leads} />
    <primitive object={built.ware.bottle} />
    <primitive object={built.ware.glass} />
  </>
}
