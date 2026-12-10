// Draws the Jardim Botânico planned in jardim.js: the imperial palms, the
// cast-iron fountain, the lake with its vitória-régia leaves, the glass
// orchid house, the garden wall and its gate. (Its other trees go to
// trees/TreeField.jsx with the rest.)
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { makeInstanced } from './instancing.js'
import { part, box, cyl, WHITE, propMaterial } from './propParts.js'
import { GARDEN } from './jardim.js'

/**
 * An imperial palm (Roystonea oleracea): a tall, smooth grey column swelling a
 * little near the base and toward the top, a glossy green crownshaft, and a
 * small crown of long arching fronds high above everything else (about 24 m).
 */
function imperialPalmGeo() {
  const parts = []
  const H = 21
  // the column, in stacked tapering drums
  const prof = [[0, 0.42], [0.6, 0.36], [3, 0.3], [9, 0.27], [15, 0.3], [19, 0.29], [H, 0.25]]
  for (let k = 0; k < prof.length - 1; k++) {
    const [y0, r0] = prof[k], [y1, r1] = prof[k + 1]
    const g = new THREE.CylinderGeometry(r1, r0, y1 - y0, 9, 1, true)
    parts.push(part(g, k % 2 ? 0xa9a59c : 0xb3afa6, 0, { y: (y0 + y1) / 2 }))
  }
  // the crownshaft
  parts.push(part(new THREE.CylinderGeometry(0.2, 0.27, 2.4, 9), 0x5d7f3a, 0, { y: H + 1.2 }))
  // the fronds: long arching blades in two rings, drooping at the tips
  const frond = (len, droop) => {
    const pos = []
    const segs = 4
    const pts = []
    for (let i = 0; i <= segs; i++) {
      const t = i / segs
      pts.push([0, Math.sin(t * Math.PI * 0.55) * len * 0.35 - droop * t * t * len, t * len])
    }
    for (let i = 0; i < segs; i++) {
      const [, ya, za] = pts[i], [, yb, zb] = pts[i + 1]
      const wa = 0.9 * Math.sin(((i + 0.5) / segs) * Math.PI) + 0.15, wb = 0.9 * Math.sin(((i + 1.5) / segs) * Math.PI) + 0.1
      // a shallow V across the blade
      for (const s of [-1, 1]) {
        pos.push(0, ya, za, s * wa, ya - 0.18, za, 0, yb, zb)
        pos.push(s * wa, ya - 0.18, za, s * wb, yb - 0.18, zb, 0, yb, zb)
      }
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    g.computeVertexNormals()
    return g
  }
  const top = H + 2.3
  for (let k = 0; k < 13; k++) {
    const ring = k % 2, a = (k / 13) * Math.PI * 2
    const g = frond(ring ? 4.6 : 5.2, ring ? 0.75 : 0.95)
    g.rotateX(ring ? -0.55 : -0.25)
    g.rotateY(a)
    parts.push(part(g, ring ? 0x4a7a2c : 0x3f6c27, 0, { y: top }))
  }
  // the spear of the new leaf, straight up
  parts.push(part(new THREE.ConeGeometry(0.12, 2.2, 5), 0x6d8f3c, 0, { y: top + 1.1 }))
  const g = mergeGeometries(parts)
  // the fronds are thin sheets: show both sides
  return g
}

/** The cast-iron fountain: a round stone basin of radius r, a fluted pedestal and two tiers of bowls, painted dark green-grey, with water. */
function fountainGeo(r) {
  const IRON = 0x3b463f, STONE = 0xc4bdb0, WATER = 0x3d6e72
  const parts = [
    part(new THREE.CylinderGeometry(r, r + 0.1, 0.6, 32, 1, true), STONE, 0, { y: 0.3 }),
    part(new THREE.CylinderGeometry(r + 0.25, r + 0.25, 0.14, 32, 1, true), STONE, 0, { y: 0.62 }),
    part(new THREE.RingGeometry(r - 0.05, r + 0.25, 32).rotateX(-Math.PI / 2), STONE, 0, { y: 0.69 }),
    part(new THREE.CircleGeometry(r, 32).rotateX(-Math.PI / 2), WATER, 0, { y: 0.45 }),
    // the pedestal rising out of the water, the lower bowl, the upper bowl, the finial
    part(new THREE.CylinderGeometry(0.5, 0.8, 0.5, 10), IRON, 0, { y: 0.6 }),
    part(new THREE.CylinderGeometry(0.28, 0.4, 1.4, 10), IRON, 0, { y: 1.5 }),
    part(new THREE.CylinderGeometry(1.9, 0.35, 0.45, 16), IRON, 0, { y: 2.35 }),
    part(new THREE.CircleGeometry(1.75, 16).rotateX(-Math.PI / 2), WATER, 0, { y: 2.55 }),
    part(new THREE.CylinderGeometry(0.16, 0.22, 1.1, 8), IRON, 0, { y: 3.1 }),
    part(new THREE.CylinderGeometry(0.95, 0.18, 0.3, 12), IRON, 0, { y: 3.75 }),
    part(new THREE.CircleGeometry(0.85, 12).rotateX(-Math.PI / 2), WATER, 0, { y: 3.88 }),
    part(new THREE.CylinderGeometry(0.08, 0.12, 0.6, 8), IRON, 0, { y: 4.2 }),
    part(new THREE.SphereGeometry(0.2, 8, 6), IRON, 0, { y: 4.6 }),
  ]
  // four figures round the pedestal (the muses), as simple draped columns
  for (let k = 0; k < 4; k++) {
    const a = (k / 4) * Math.PI * 2 + Math.PI / 4
    parts.push(part(new THREE.CylinderGeometry(0.16, 0.3, 1.3, 7), IRON, 0, { x: Math.cos(a) * 1.0, y: 1.25, z: Math.sin(a) * 1.0 }))
    parts.push(part(new THREE.SphereGeometry(0.15, 7, 5), IRON, 0, { x: Math.cos(a) * 1.0, y: 2.0, z: Math.sin(a) * 1.0 }))
  }
  return mergeGeometries(parts)
}

/** A vitória-régia leaf: a flat round pad with a turned-up rim, 1 m across. */
function padGeo() {
  const parts = [
    part(new THREE.CylinderGeometry(0.5, 0.5, 0.02, 14), 0x5f9a34, 0, { y: 0.01 }),
    part(new THREE.CylinderGeometry(0.515, 0.5, 0.05, 14, 1, true), 0x7a6a34, 0, { y: 0.035 }),
  ]
  return mergeGeometries(parts)
}

/** The glass orchid house: a white steel frame and its glazing, an arched roof along x, 1 × 1 × 1 scaled to its size. */
function orchidFrameGeo(lu, lv) {
  const parts = []
  const H = 3, R = lv / 2
  // corner and intermediate posts along both long sides, and arches over them
  const bays = Math.round(lu / 3)
  for (let i = 0; i <= bays; i++) {
    const x = -lu / 2 + (i / bays) * lu
    for (const s of [-1, 1]) parts.push(part(box(0.12, H, 0.12), WHITE, 0, { x, y: H / 2, z: s * R }))
    for (let k = 0; k < 6; k++) {
      const a0 = (k / 6) * Math.PI, a1 = ((k + 1) / 6) * Math.PI
      const am = (a0 + a1) / 2
      const len = R * (a1 - a0) + 0.05
      parts.push(part(box(0.1, 0.1, len), WHITE, 0, { x, y: H + Math.sin(am) * R * 0.55, z: Math.cos(am) * R, rx: -Math.atan2(Math.cos(am) * 0.55, Math.sin(am)) }))
    }
  }
  for (const s of [-1, 1]) {
    parts.push(part(box(lu, 0.14, 0.14), WHITE, 0, { y: H, z: s * R }))
    parts.push(part(box(lu, 0.5, 0.2), 0xd8d2c4, 0, { y: 0.25, z: s * R })) // the low wall it stands on
  }
  parts.push(part(box(lu, 0.14, 0.14), WHITE, 0, { y: H + R * 0.55 }))
  return mergeGeometries(parts)
}
function orchidGlassGeo(lu, lv) {
  const H = 3, R = lv / 2
  const g = new THREE.CylinderGeometry(R, R, lu, 12, 1, false, 0, Math.PI)
  g.rotateZ(Math.PI / 2)
  g.scale(1, 0.55, 1)
  g.translate(0, H, 0)
  const sides = new THREE.BoxGeometry(lu, H - 0.5, lv)
  sides.translate(0, 0.5 + (H - 0.5) / 2, 0)
  return mergeGeometries([g.toNonIndexed(), sides.toNonIndexed()])
}

/** A stretch of the garden's wall, 1 m long (scaled along x): rendered cream, a tile coping. */
function wallGeo() {
  const W = GARDEN.wall
  return mergeGeometries([
    part(box(1, W.h, W.t), 0xe6dccb, 0, { y: W.h / 2 }),
    part(box(1, 0.12, W.t + 0.16), 0xa35a3a, 0, { y: W.h + 0.06 }),
  ])
}

/** The gate: two rendered pillars with urns, an iron gate standing open, a lettered arch. */
function gateGeo(half) {
  const parts = []
  for (const s of [-1, 1]) {
    const z = s * (half + 0.4)
    parts.push(part(box(1.2, 4.2, 1.2), 0xf0e8d8, 0, { y: 2.1, z }))
    parts.push(part(box(1.4, 0.25, 1.4), 0xd8cfbe, 0, { y: 4.3, z }))
    parts.push(part(new THREE.SphereGeometry(0.35, 8, 6), 0xd8cfbe, 0, { y: 4.75, z }))
    // the gate leaves folded back against the wall
    for (let k = 0; k < 10; k++) parts.push(part(box(0.04, 2.6, 0.04), 0x24302a, 0, { x: 0.3 + k * 0.32, y: 1.3, z: s * (half - 0.2) }))
    parts.push(part(box(3.3, 0.06, 0.06), 0x24302a, 0, { x: 1.75, y: 2.5, z: s * (half - 0.2) }))
    parts.push(part(box(3.3, 0.06, 0.06), 0x24302a, 0, { x: 1.75, y: 0.3, z: s * (half - 0.2) }))
  }
  // the iron arch over the way in
  for (let k = 0; k < 12; k++) {
    const a0 = (k / 12) * Math.PI, a1 = ((k + 1) / 12) * Math.PI, am = (a0 + a1) / 2
    const r = half + 0.4
    parts.push(part(box(0.1, 0.12, r * (a1 - a0) + 0.04), 0x24302a, 0, { y: 4.4 + Math.sin(am) * 1.4, z: Math.cos(am) * r, rx: -Math.atan2(Math.cos(am) * 1.4, Math.sin(am) * r) }))
  }
  parts.push(part(box(0.12, 0.7, half * 1.2), 0x24302a, 0, { y: 5.4 }))
  return mergeGeometries(parts)
}

/** The garden's meshes from planJardim()'s plan. */
export function jardimMeshes(plan) {
  const mat = propMaterial()
  mat.side = THREE.DoubleSide // the palms' fronds are single sheets
  const one = (it) => ({ x: it.x, y: it.y, z: it.z, ry: it.ry || 0, sx: 1, sy: 1, sz: 1, c: 0xffffff })
  const meshes = [
    makeInstanced(imperialPalmGeo(), mat, plan.palms.map((p) => ({ x: p.x, y: p.y - 0.2, z: p.z, ry: p.turn, sx: p.s, sy: p.s, sz: p.s, c: 0xffffff }))),
    makeInstanced(fountainGeo(plan.fountain.r), mat, [one(plan.fountain)]),
    makeInstanced(wallGeo(), mat, plan.walls.map((w) => ({ ...one(w), y: w.y - 0.3, sx: w.len }))),
    makeInstanced(gateGeo(plan.gate.half), mat, [{ ...one(plan.gate), y: plan.gate.y - 0.2 }]),
    makeInstanced(orchidFrameGeo(plan.orchid.lu, plan.orchid.lv), mat, [{ ...one(plan.orchid), y: plan.orchid.y - 0.1 }]),
    makeInstanced(padGeo(), mat, plan.lake.pads.map((p) => ({ x: p.x, y: p.y + 0.12, z: p.z, ry: p.turn, sx: p.s * 1.6, sy: 1, sz: p.s * 1.6, c: 0xffffff })).map((p) => ({ ...p, y: p.y + 0.02 })), { cast: false }),
  ]
  // the orchid house's glass
  const glass = new THREE.Mesh(orchidGlassGeo(plan.orchid.lu, plan.orchid.lv), new THREE.MeshStandardMaterial({ color: 0xcfe6e0, roughness: 0.08, metalness: 0.1, transparent: true, opacity: 0.32, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true }))
  glass.position.set(plan.orchid.x, plan.orchid.y - 0.1, plan.orchid.z)
  glass.rotation.y = plan.orchid.ry
  meshes.push(glass)
  // the lake's water: a dark, still ellipse a little below its stone rim, under the leaves
  const L = plan.lake
  const water = new THREE.Mesh(new THREE.CircleGeometry(1, 40).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x35584a, roughness: 0.18, metalness: 0.1 }))
  water.position.set(L.x, L.y + 0.12, L.z)
  water.rotation.y = L.ry
  water.scale.set(L.ru, 1, L.rv)
  water.receiveShadow = true
  meshes.push(water)
  // the stone rim round it, standing a little proud of the lawn
  const rimShape = new THREE.Shape().absellipse(0, 0, L.ru + 0.55, L.rv + 0.55, 0, Math.PI * 2)
  rimShape.holes.push(new THREE.Path().absellipse(0, 0, L.ru, L.rv, 0, Math.PI * 2))
  const rim = new THREE.Mesh(new THREE.ExtrudeGeometry(rimShape, { depth: 0.75, bevelEnabled: false, curveSegments: 40 }).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xb8b1a4, roughness: 0.85, flatShading: true }))
  rim.position.set(L.x, L.y - 0.4, L.z)
  rim.rotation.y = L.ry
  rim.castShadow = rim.receiveShadow = true
  meshes.push(rim)
  return meshes
}
