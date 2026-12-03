// Draws trees (any list, by species) and the furniture of the squares planned
// in parks.js: benches, park lamps, fountains, bandstands and playgrounds.
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { makeInstanced } from './instancing.js'
import { part, box, cyl, WHITE, propMaterial, TREE_SPECIES } from './propParts.js'

/** Every tree in the list, one instanced mesh per species. Trees cast shadows; they're static. */
export function treeMeshes(trees, material = propMaterial()) {
  const out = []
  for (const [species, { geo }] of Object.entries(TREE_SPECIES)) {
    const list = trees.filter((t) => t.species === species)
    if (list.length) out.push(makeInstanced(geo(), material, list))
  }
  return out
}

/** A Rio park bench, facing +z: concrete feet, wooden slats for the seat and back. */
function benchGeo() {
  const parts = []
  for (const x of [-0.7, 0.7]) {
    parts.push(part(box(0.1, 0.42, 0.5), 0xb9b3a8, 0, { x, y: 0.21, z: -0.02 }))
    parts.push(part(box(0.1, 0.45, 0.08), 0xb9b3a8, 0, { x, y: 0.62, z: -0.25, rx: -0.15 }))
  }
  for (let k = 0; k < 4; k++) parts.push(part(box(1.7, 0.035, 0.09), WHITE, 1, { y: 0.44, z: 0.17 - k * 0.11 }))
  for (let k = 0; k < 3; k++) parts.push(part(box(1.7, 0.08, 0.03), WHITE, 1, { y: 0.58 + k * 0.12, z: -0.27 - k * 0.018, rx: -0.15 }))
  return mergeGeometries(parts)
}

/** A cast-iron park lamp ("poste colonial"): a fluted post on a plinth, a four-paned lantern and its cap. */
function parkLampGeo() {
  const parts = [
    part(cyl(0.16, 0.35, 8), 0x1f2b23, 0, { y: 0.17 }),
    part(new THREE.CylinderGeometry(0.05, 0.08, 3.2, 8), WHITE, 1, { y: 1.9 }),
    part(new THREE.CylinderGeometry(0.11, 0.06, 0.12, 8), WHITE, 1, { y: 3.55 }),
    part(new THREE.CylinderGeometry(0.16, 0.11, 0.5, 4).rotateY(Math.PI / 4), 0xf4ead0, 0, { y: 3.85 }), // the glass, lit a warm white
    part(new THREE.ConeGeometry(0.24, 0.24, 4).rotateY(Math.PI / 4), WHITE, 1, { y: 4.22 }),
    part(new THREE.SphereGeometry(0.04, 6, 4), WHITE, 1, { y: 4.37 }),
  ]
  return mergeGeometries(parts)
}

/** A fountain: an octagonal stone basin of water, a column, a bowl and its spray. */
function fountainGeo() {
  const STONE = 0xc9c2b4
  return mergeGeometries([
    part(new THREE.CylinderGeometry(2.2, 2.3, 0.55, 8, 1, false).rotateY(Math.PI / 8), STONE, 0, { y: 0.27 }),
    part(new THREE.CylinderGeometry(2.0, 2.0, 0.04, 8).rotateY(Math.PI / 8), 0x3f8a9a, 0, { y: 0.47 }), // the water
    part(new THREE.CylinderGeometry(0.25, 0.35, 1.2, 8), STONE, 0, { y: 1.0 }),
    part(new THREE.CylinderGeometry(0.9, 0.3, 0.3, 10), STONE, 0, { y: 1.7 }),
    part(new THREE.CylinderGeometry(0.85, 0.85, 0.03, 10), 0x4f9aa8, 0, { y: 1.84 }),
    part(new THREE.ConeGeometry(0.12, 0.9, 6), 0xdff2f6, 0, { y: 2.3 }), // the jet
  ])
}

/** A coreto: an octagonal bandstand on a stone platform, iron columns and a railing, a pointed roof in the instance colour. */
function bandstandGeo() {
  const STONE = 0xbdb4a4, IRON = 0xf1efe8
  const parts = [
    part(new THREE.CylinderGeometry(3, 3.1, 0.7, 8), STONE, 0, { y: 0.35 }),
    part(new THREE.CylinderGeometry(3.05, 3.05, 0.05, 8), 0xd8d2c6, 0, { y: 0.72 }),
    part(new THREE.ConeGeometry(3.4, 1.6, 8), WHITE, 1, { y: 4.4 }),
    part(new THREE.CylinderGeometry(3.42, 3.42, 0.18, 8), IRON, 0, { y: 3.55 }),
    part(new THREE.SphereGeometry(0.12, 8, 6), 0xd9b23a, 0, { y: 5.3 }),
    part(cyl(0.05, 0.4, 6), 0xd9b23a, 0, { y: 5.15 }),
  ]
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2
    parts.push(part(cyl(0.06, 2.8, 6), IRON, 0, { x: Math.cos(a) * 2.8, y: 2.15, z: Math.sin(a) * 2.8 }))
    // the railing between the columns, but for the way up
    if (k === 0) continue
    const b = ((k + 0.5) / 8) * Math.PI * 2
    parts.push(part(box(2.1, 0.05, 0.05), IRON, 0, { x: Math.cos(b) * 2.75, y: 1.65, z: Math.sin(b) * 2.75, ry: -b + Math.PI / 2 }))
    parts.push(part(box(2.1, 0.6, 0.02), 0xe2ded4, 0, { x: Math.cos(b) * 2.75, y: 1.15, z: Math.sin(b) * 2.75, ry: -b + Math.PI / 2 }))
  }
  // steps up to the way in, in the railing's gap
  const gap = Math.PI / 8
  for (let k = 0; k < 3; k++) {
    const d = 3.1 + 0.3 * (2 - k)
    parts.push(part(box(0.35, 0.2, 1.6), STONE, 0, { x: Math.cos(gap) * d, y: 0.1 + 0.2 * k, z: Math.sin(gap) * d, ry: -gap }))
  }
  return mergeGeometries(parts)
}

/** A playground: swings on an A-frame, a slide with its ladder, on a patch of sand. */
function playgroundGeo() {
  const POST = 0x2f6fb0, SAND = 0xdcc49a
  const parts = [part(box(4.6, 0.06, 4.6), SAND, 0, { y: 0.03 })]
  // swings: two A-frames and a bar, two seats on chains
  for (const z of [-1.2, 1.2]) {
    for (const s of [-1, 1]) parts.push(part(cyl(0.05, 2.4, 6), POST, 0, { x: -1.6 + s * 0.45, y: 1.15, z, rz: s * 0.19 }))
  }
  parts.push(part(cyl(0.05, 2.6, 6), POST, 0, { x: -1.6, y: 2.3, rx: Math.PI / 2 }))
  for (const z of [-0.5, 0.5]) {
    parts.push(part(box(0.015, 1.7, 0.015), 0x999999, 0, { x: -1.72, y: 1.45, z }))
    parts.push(part(box(0.015, 1.7, 0.015), 0x999999, 0, { x: -1.48, y: 1.45, z }))
    parts.push(part(box(0.4, 0.04, 0.2), WHITE, 1, { x: -1.6, y: 0.6, z }))
  }
  // the slide: a platform on four posts, a ladder, the chute
  for (const [x, z] of [[1.0, -1.4], [1.8, -1.4], [1.0, -0.6], [1.8, -0.6]]) parts.push(part(cyl(0.05, 1.6, 6), POST, 0, { x, y: 0.8, z }))
  parts.push(part(box(0.9, 0.06, 0.9), WHITE, 1, { x: 1.4, y: 1.55, z: -1.0 }))
  for (let k = 0; k < 5; k++) parts.push(part(box(0.6, 0.04, 0.04), POST, 0, { x: 1.4, y: 0.3 + k * 0.3, z: -1.55 }))
  parts.push(part(box(0.55, 0.05, 2.2), 0xf2c230, 0, { x: 1.4, y: 0.85, z: 0.35, rx: 0.68 }))
  for (const x of [1.13, 1.67]) parts.push(part(box(0.04, 0.12, 2.2), 0xf2c230, 0, { x, y: 0.92, z: 0.35, rx: 0.68 }))
  return mergeGeometries(parts)
}

/** Every mesh of the squares, trees included. */
export function parkMeshes(parks) {
  const mat = propMaterial()
  return [
    ...treeMeshes(parks.trees, mat),
    makeInstanced(benchGeo(), mat, parks.benches, { cast: false }),
    makeInstanced(parkLampGeo(), mat, parks.lamps, { cast: false }),
    makeInstanced(fountainGeo(), mat, parks.fountains),
    makeInstanced(bandstandGeo(), mat, parks.bandstands),
    makeInstanced(playgroundGeo(), mat, parks.playgrounds, { cast: false }),
  ].filter((m) => m.count > 0)
}
