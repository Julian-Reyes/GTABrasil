import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

// The guns in the courier's hands, built from boxes in code (flat shaded,
// coloured per vertex, one mesh each), life size in metres. Each gun's frame:
// +z down the barrel, +y up, its right side (the ejection port) toward -x, as
// the courier faces +z with their right toward -x. `points` are where it's
// held and where things come out of it, in that frame: the right hand's grip,
// the left hand's (a foregrip; on the pistol, cupping the right hand), the
// muzzle, the ejection port, and the butt that goes into the shoulder.

const C = {
  black: 0x1b1c1e, steel: 0x34373b, worn: 0x4a4d52, polymer: 0x232425, olive: 0x3b3e30, tan: 0x8a7556, lens: 0x2a5a6a, brass: 0xb08a3a,
}

function box(w, h, d, x, y, z, color, rx = 0, ry = 0, rz = 0) {
  const g = new THREE.BoxGeometry(w, h, d)
  if (rx || ry || rz) g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)))
  g.translate(x, y, z)
  const c = new THREE.Color(color)
  const n = g.attributes.position.count
  const col = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) { col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3))
  return g.toNonIndexed ? g.toNonIndexed() : g
}

function cyl(r, len, x, y, z, color, sides = 8) {
  const g = new THREE.CylinderGeometry(r, r, len, sides).rotateX(Math.PI / 2).translate(x, y, z)
  const c = new THREE.Color(color)
  const n = g.attributes.position.count
  const col = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) { col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3))
  return g.toNonIndexed()
}

const v = (x, y, z) => new THREE.Vector3(x, y, z)

const BUILD = {
  pistol: () => ({
    parts: [
      box(0.03, 0.034, 0.19, 0, 0.036, 0.05, C.steel), // slide
      box(0.031, 0.006, 0.05, 0, 0.034, 0.105, C.worn), // serrations, front
      box(0.031, 0.02, 0.035, 0, 0.04, -0.025, C.worn), // serrations, rear
      box(0.026, 0.022, 0.15, 0, 0.008, 0.055, C.polymer), // frame
      box(0.029, 0.11, 0.046, 0, -0.045, -0.018, C.polymer, 0.26), // grip
      box(0.031, 0.08, 0.03, 0, -0.045, -0.035, C.black, 0.26), // backstrap
      box(0.006, 0.026, 0.045, 0, -0.012, 0.03, C.black), // trigger guard
      box(0.006, 0.02, 0.008, 0, -0.004, 0.022, C.worn), // trigger
      box(0.006, 0.008, 0.006, 0, 0.056, 0.135, C.black), // front sight
      box(0.02, 0.008, 0.006, 0, 0.056, -0.035, C.black), // rear sight
      cyl(0.0065, 0.012, 0, 0.034, 0.147, C.black, 6), // muzzle
    ],
    points: { grip: v(0, -0.035, -0.012), support: v(0.024, -0.05, 0.002), muzzle: v(0, 0.034, 0.152), eject: v(-0.017, 0.046, 0.06), butt: v(0, -0.035, -0.012) },
    flash: 0.28,
  }),
  smg: () => ({
    parts: [
      box(0.044, 0.058, 0.28, 0, 0.03, 0.06, C.steel), // receiver
      box(0.046, 0.012, 0.2, 0, 0.064, 0.05, C.black), // top rail
      box(0.05, 0.05, 0.13, 0, 0.022, 0.255, C.polymer), // handguard
      cyl(0.009, 0.08, 0, 0.034, 0.355, C.black), // barrel
      cyl(0.014, 0.03, 0, 0.034, 0.385, C.black), // muzzle
      box(0.03, 0.1, 0.044, 0, -0.045, -0.035, C.polymer, 0.22), // grip
      box(0.006, 0.026, 0.05, 0, -0.012, 0.01, C.black), // trigger guard
      box(0.024, 0.17, 0.038, 0, -0.085, 0.1, C.black, -0.12), // magazine
      box(0.03, 0.04, 0.05, 0, -0.012, 0.1, C.steel), // magazine well
      box(0.008, 0.035, 0.2, 0.019, 0.025, -0.17, C.black), // folding stock, arms
      box(0.008, 0.035, 0.2, -0.019, 0.025, -0.17, C.black),
      box(0.046, 0.075, 0.016, 0, 0.012, -0.272, C.polymer), // butt plate
      box(0.01, 0.02, 0.012, 0, 0.073, 0.15, C.black), // front sight
      box(0.022, 0.018, 0.016, 0, 0.073, -0.06, C.black), // rear sight
      box(0.008, 0.012, 0.03, -0.024, 0.045, 0.1, C.worn), // ejection port
    ],
    points: { grip: v(0, -0.035, -0.03), support: v(0, -0.01, 0.255), muzzle: v(0, 0.034, 0.402), eject: v(-0.026, 0.048, 0.1), butt: v(0, 0.012, -0.28) },
    flash: 0.36,
  }),
  rifle: () => ({
    parts: [
      box(0.05, 0.06, 0.29, 0, 0.042, 0.05, C.steel), // upper receiver
      box(0.044, 0.05, 0.2, 0, -0.005, 0.04, C.polymer), // lower receiver
      box(0.056, 0.064, 0.3, 0, 0.038, 0.35, C.olive), // handguard
      box(0.022, 0.006, 0.28, 0, 0.073, 0.35, C.black), // rail on it
      cyl(0.0095, 0.17, 0, 0.042, 0.585, C.black), // barrel
      box(0.024, 0.024, 0.055, 0, 0.042, 0.685, C.black), // muzzle brake
      box(0.01, 0.06, 0.016, 0, 0.082, 0.48, C.black), // front sight post
      box(0.034, 0.044, 0.085, 0, 0.1, 0.055, C.black), // red-dot sight
      box(0.026, 0.026, 0.004, 0, 0.104, 0.098, C.lens),
      box(0.03, 0.012, 0.11, 0, 0.074, 0.055, C.black), // its mount
      box(0.031, 0.1, 0.045, 0, -0.06, -0.045, C.polymer, 0.32), // grip
      box(0.006, 0.026, 0.06, 0, -0.035, 0.015, C.black), // trigger guard
      box(0.028, 0.21, 0.064, 0, -0.105, 0.105, C.black, -0.24), // magazine, curved forward
      box(0.03, 0.03, 0.15, 0, 0.034, -0.165, C.black), // buffer tube
      box(0.046, 0.085, 0.14, 0, 0.012, -0.27, C.polymer), // stock
      box(0.048, 0.095, 0.014, 0, 0.008, -0.343, C.black), // butt pad
      box(0.01, 0.014, 0.034, -0.026, 0.05, 0.07, C.worn), // ejection port
      box(0.012, 0.012, 0.02, 0.026, 0.05, 0.005, C.worn), // charging handle catch
    ],
    points: { grip: v(0, -0.045, -0.04), support: v(0, -0.004, 0.36), muzzle: v(0, 0.042, 0.716), eject: v(-0.028, 0.05, 0.07), butt: v(0, 0.01, -0.35) },
    flash: 0.48,
  }),
}

let material = null
/** The gun `id` ('pistol' | 'smg' | 'rifle'): { mesh, points, flash (the muzzle flash's size) }. */
export function makeGun(id) {
  const spec = BUILD[id]()
  material ??= new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, metalness: 0.55, roughness: 0.42 })
  const geometry = mergeGeometries(spec.parts.map((g) => (g.index ? g.toNonIndexed() : g)))
  for (const g of spec.parts) g.dispose()
  geometry.computeVertexNormals()
  const mesh = new THREE.Mesh(geometry, material)
  mesh.castShadow = false
  return { mesh, points: spec.points, flash: spec.flash }
}

export const GUN_IDS = Object.keys(BUILD)
