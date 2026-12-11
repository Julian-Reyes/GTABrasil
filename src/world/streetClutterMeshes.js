import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { box, part, propMaterial, GLOW, WHITE } from './propParts.js'

const STEEL = 0x59656a
const DARK = 0x282d30
const RUBBER = 0x202326
const BLUE = 0x164a73
const SIGN = 0xeaeae1

const trim = (w, h, d, c, x, y, z) => part(box(w, h, d), c, 0, { x, y, z })
const lathe = (profile, sides) => new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), sides)
const taper = (top, base, h, sides = 8) => new THREE.CylinderGeometry(top, base, h, sides)

function bevelBox(w, h, d, bevel) {
  const x = w / 2 - bevel, y = h / 2 - bevel
  const shape = new THREE.Shape([
    new THREE.Vector2(-x, -y), new THREE.Vector2(x, -y),
    new THREE.Vector2(x, y), new THREE.Vector2(-x, y),
  ])
  return new THREE.ExtrudeGeometry(shape, {
    depth: d - 2 * bevel, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 1,
  }).translate(0, 0, -d / 2 + bevel)
}

function panel(w, h, c, x, y, z, facing = 1, glow = 0) {
  return part(new THREE.PlaneGeometry(w, h), c, glow, { x, y, z, ry: facing > 0 ? 0 : Math.PI })
}

const ROUTE = [
  '101 111 111',
  '101 101 001',
  '111 101 111',
  '001 101 100',
  '001 111 111',
]

function busSign(parts, x, y, z, scale = 1) {
  const plate = (dx, dy, w, h, c, layer = 0) => parts.push(panel(w * scale, h * scale, c,
    x + dx * scale, y + dy * scale, z + 0.015 + 0.002 * layer))
  parts.push(trim(0.32 * scale, 0.37 * scale, 0.025, SIGN, x, y, z))
  plate(0, 0.043, 0.29, 0.25, BLUE)
  plate(0, 0.051, 0.145, 0.106, SIGN, 1)
  plate(0, 0.067, 0.108, 0.044, BLUE, 2)
  plate(-0.045, -0.009, 0.024, 0.024, SIGN, 1)
  plate(0.045, -0.009, 0.024, 0.024, SIGN, 1)
  for (let row = 0; row < ROUTE.length; row++) {
    for (let col = 0; col < ROUTE[row].length; col++) {
      if (ROUTE[row][col] === '1') plate((col - 5) * 0.014, -0.101 - row * 0.013, 0.012, 0.011, BLUE)
    }
  }
}

function perforatedBack(x, width) {
  const rows = 6, cols = 8
  const vertices = []
  const rectangle = (x0, x1, y0, y1) => vertices.push(x0, y0, 0, x1, y0, 0, x1, y1, 0, x0, y0, 0, x1, y1, 0, x0, y1, 0)
  for (let row = 0; row < rows; row++) {
    const y0 = 0.72 + row * 0.225, y1 = y0 + 0.225
    for (let col = 0; col < cols; col++) {
      const x0 = x - width / 2 + col * width / cols, x1 = x0 + width / cols
      rectangle(x0, x1, y0, y0 + 0.061)
      rectangle(x0, x1, y1 - 0.061, y1)
      rectangle(x0, x0 + 0.033, y0 + 0.061, y1 - 0.061)
      rectangle(x1 - 0.033, x1, y0 + 0.061, y1 - 0.061)
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3))
  g.computeVertexNormals()
  return part(g, 0x737e80, 0, { z: -0.56 })
}

function shelterGeo() {
  const parts = []
  for (const x of [-1.54, 1.54]) {
    for (const z of [-0.56, 0.49]) {
      parts.push(part(bevelBox(0.095, 2.60, 0.095, 0.012), STEEL, 0, { x, y: 1.1, z }))
      parts.push(trim(0.15, 0.036, 0.15, DARK, x, 0.018, z))
    }
  }
  // Creased canopy, folded over at front and back with an upturned rain lip.
  const roof = new THREE.Shape([
    [-0.70, 2.46], [-0.42, 2.51], [0.10, 2.55], [0.70, 2.49], [0.70, 2.41],
    [0.62, 2.41], [0.62, 2.44], [0.10, 2.49], [-0.42, 2.45], [-0.70, 2.40],
  ].map(([z, y]) => new THREE.Vector2(z, y)))
  parts.push(part(new THREE.ExtrudeGeometry(roof, { depth: 3.56, bevelEnabled: false })
    .translate(0, 0, -1.78).rotateY(-Math.PI / 2), 0xabb2ad, 0))
  parts.push(trim(3.16, 0.09, 0.06, STEEL, 0, 2.07, -0.56))
  parts.push(trim(3.16, 0.07, 0.06, STEEL, 0, 0.72, -0.56))
  parts.push(trim(0.06, 1.40, 0.066, STEEL, 0, 1.41, -0.56))
  parts.push(perforatedBack(-0.77, 1.54), perforatedBack(0.77, 1.54))

  for (const x of [-1.08, 0.37]) parts.push(trim(0.07, 0.63, 0.29, DARK, x, 0.135, -0.31))
  for (const z of [-0.47, -0.36, -0.25, -0.14]) {
    parts.push(part(bevelBox(2.01, 0.051, 0.093, 0.012), 0x977449, 0, { x: -0.34, y: 0.445, z }))
  }

  // The advertising lightbox crosses one end of the shelter. Two printed
  // faces share the casing and use the same NIGHT glow as street lamps.
  parts.push(part(bevelBox(0.90, 1.65, 0.17, 0.034), DARK, 0, { x: 1.54, y: 1.31, z: 0.03, ry: Math.PI / 2 }))
  parts.push(trim(0.13, 0.51, 0.10, STEEL, 1.54, 0.25, 0.03))
  for (const side of [-1, 1]) {
    const poster = (g, c, y, z, offset) => parts.push(part(g, c, GLOW, { x: 1.54 + side * offset, y, z, ry: side * Math.PI / 2 }))
    poster(new THREE.PlaneGeometry(0.76, 1.49), 0x186a72, 1.31, 0.03, 0.086)
    poster(new THREE.CircleGeometry(0.235, 16), 0xd69345, 1.56, 0.03, 0.087)
    poster(new THREE.PlaneGeometry(0.76, 0.25), 0x25466a, 1.00, 0.03, 0.088)
    poster(new THREE.PlaneGeometry(0.47, 0.047), 0xd5c7a7, 0.72, 0.03, 0.089)
    poster(new THREE.PlaneGeometry(0.29, 0.025), 0x9aaea6, 0.65, 0.03, 0.089)
  }
  busSign(parts, -1.48, 2.17, 0.53, 0.8)
  return mergeGeometries(parts)
}

function stopPoleGeo() {
  const parts = [
    part(taper(0.032, 0.041, 2.54), STEEL, 0, { y: 1.17 }),
    part(taper(0.047, 0.055, 0.18), DARK, 0, { y: 0.05 }),
  ]
  busSign(parts, 0, 2.26, 0.041)
  return mergeGeometries(parts)
}

function poleBinGeo() {
  // Rotomoulded barrel, lip and inner wall are one continuous profile.
  const bucket = lathe([[0, 0.67], [0.13, 0.67], [0.15, 0.70], [0.175, 1.06], [0.17, 1.09]], 12)
  const rim = lathe([[0.17, 1.08], [0.18, 1.10], [0.18, 1.145], [0.157, 1.145], [0.147, 1.13], [0.142, 0.82], [0, 0.82]], 12)
  return mergeGeometries([
    part(taper(0.032, 0.037, 1.30, 8), STEEL, 0, { y: 0.55, z: -0.174 }),
    part(bucket, WHITE, 1, { z: 0.039 }),
    part(rim, 0x424643, 0, { z: 0.039 }),
    trim(0.12, 0.09, 0.06, DARK, 0, 0.93, -0.131),
    panel(0.12, 0.028, 0xe8e6d9, 0, 0.96, 0.208),
  ])
}

function bollardGeo() {
  return part(lathe([
    [0.104, -0.09], [0.104, 0.05], [0.081, 0.083], [0.072, 0.61],
    [0.085, 0.64], [0.088, 0.69], [0.071, 0.73], [0.041, 0.767], [0, 0.78],
  ], 7), WHITE, 1)
}

function wheelieBinGeo() {
  const body = bevelBox(0.59, 0.79, 0.63, 0.048)
  const pos = body.getAttribute('position')
  for (let i = 0; i < pos.count; i++) {
    const t = pos.getY(i) / 0.79 + 0.5
    pos.setX(i, pos.getX(i) * (0.82 + 0.18 * t))
    pos.setZ(i, pos.getZ(i) * (0.81 + 0.19 * t))
  }
  body.computeVertexNormals()
  const parts = [
    part(body, WHITE, 1, { y: 0.52, z: 0.035 }),
    part(bevelBox(0.65, 0.10, 0.69, 0.023), WHITE, 1, { y: 0.96, z: 0.031, rx: -0.11 }),
    part(taper(0.024, 0.024, 0.51), DARK, 0, { y: 0.982, z: -0.36, rz: Math.PI / 2 }),
    trim(0.12, 0.024, 0.049, DARK, 0, 0.953, 0.374),
  ]
  for (const x of [-0.27, 0.27]) {
    parts.push(part(taper(0.124, 0.124, 0.08), RUBBER, 0, { x, y: 0.124, z: -0.231, rz: Math.PI / 2 }))
    parts.push(part(taper(0.058, 0.058, 0.085), STEEL, 0, { x, y: 0.124, z: -0.231, rz: Math.PI / 2 }))
  }
  for (const x of [-0.17, 0, 0.17]) {
    parts.push(trim(0.022, 0.48, 0.021, 0x303c35, x, 0.51, 0.318))
  }
  return mergeGeometries(parts)
}

function bagsGeo() {
  const parts = []
  for (const [x, z, w, h, d, ry, c] of [
    [-0.19, -0.08, 0.37, 0.47, 0.43, -0.5, 0x333439],
    [0.24, 0.01, 0.54, 0.31, 0.43, 0.35, 0x25292b],
    [-0.35, 0.12, 0.35, 0.24, 0.29, -0.35, 0x353a3a],
  ]) {
    const bag = lathe([[0, -0.08], [0.31, 0.01], [0.48, 0.23], [0.49, 0.49], [0.41, 0.69], [0.26, 0.82], [0.075, 0.94], [0, 0.91]], 9)
    const p = bag.getAttribute('position')
    for (let i = 0; i < p.count; i++) {
      const a = Math.atan2(p.getZ(i), p.getX(i)), t = p.getY(i)
      const ripple = 1 + 0.12 * Math.sin(a * 3 + t * 8 + ry) + 0.06 * Math.cos(a * 5 - t * 7)
      p.setXYZ(i, w * p.getX(i) * ripple + 0.09 * t ** 2, h * t, d * p.getZ(i) * ripple)
    }
    bag.computeVertexNormals()
    parts.push(part(bag, c, 0, { x, z, ry }))
    parts.push(part(new THREE.IcosahedronGeometry(0.042), c, 0, { x: x + 0.077, y: h * 0.93, z: z - 0.085 * Math.sin(ry) }))
  }
  return mergeGeometries(parts)
}

function hydrantGeo() {
  const parts = [
    part(lathe([[0.16, -0.08], [0.16, 0.066], [0.123, 0.084], [0.114, 0.405], [0.157, 0.439],
      [0.157, 0.49], [0.117, 0.52], [0.079, 0.57], [0.039, 0.58], [0, 0.58]], 10), WHITE, 1),
    part(taper(0.044, 0.046, 0.062, 5), 0xb3a097, 0, { y: 0.605 }),
  ]
  for (const [x, z, ry] of [[-0.17, 0, -Math.PI / 2], [0.17, 0, Math.PI / 2], [0, 0.124, 0]]) {
    parts.push(part(taper(0.087, 0.119, 0.136).rotateX(Math.PI / 2), WHITE, 1, { x, y: 0.385, z, ry }))
    parts.push(part(taper(0.047, 0.065, 0.038, 6).rotateX(Math.PI / 2), 0x82605a, 0, {
      x: x + Math.sin(ry) * 0.071, z: z + Math.cos(ry) * 0.071, y: 0.385, ry,
    }))
  }
  return mergeGeometries(parts)
}

function planterGeo() {
  const parts = [
    part(lathe([[0.245, -0.08], [0.26, 0.02], [0.35, 0.37], [0.39, 0.39],
      [0.39, 0.44], [0.335, 0.44], [0.31, 0.37]], 12), WHITE, 1),
    part(taper(0.322, 0.29, 0.055, 12), 0x4c3a2e, 0, { y: 0.367 }),
  ]
  for (let i = 0; i < 12; i++) {
    const length = 0.23 + 0.14 * (i % 4) / 3
    const height = 0.21 + 0.24 * (i % 5) / 4
    const vertices = [
      0, 0, 0, -0.06, height * 0.62, length * 0.42, 0, height * 0.77, length * 0.56,
      0, 0, 0, 0, height * 0.77, length * 0.56, 0.06, height * 0.62, length * 0.42,
      -0.06, height * 0.62, length * 0.42, 0, height, length, 0, height * 0.77, length * 0.56,
      0, height * 0.77, length * 0.56, 0, height, length, 0.06, height * 0.62, length * 0.42,
    ]
    const leaf = new THREE.BufferGeometry()
    leaf.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3))
    leaf.computeVertexNormals()
    parts.push(part(leaf, [0x475823, 0x69763a, 0x3d5b33][i % 3], 0, { y: 0.39, ry: i * 2.4 }))
  }
  return mergeGeometries(parts)
}

function cabinetGeo() {
  const parts = [
    trim(0.53, 0.22, 0.29, DARK, 0, 0.02, 0),
    part(bevelBox(0.62, 0.87, 0.37, 0.024), WHITE, 1, { y: 0.49 }),
    part(bevelBox(0.54, 0.72, 0.023, 0.008), WHITE, 1, { y: 0.49, z: 0.184 }),
    trim(0.021, 0.089, 0.022, DARK, 0.19, 0.49, 0.194),
    panel(0.06, 0.044, 0xd1ad53, -0.10, 0.68, 0.197),
  ]
  for (let i = 0; i < 4; i++) {
    parts.push(trim(0.24, 0.014, 0.016, STEEL, -0.035, 0.27 + i * 0.028, 0.198))
  }
  return mergeGeometries(parts)
}

function atmGeo() {
  return mergeGeometries([
    part(bevelBox(0.80, 1.07, 0.61, 0.06), STEEL, 0, { y: 0.50, z: -0.02 }),
    part(bevelBox(0.88, 0.94, 0.65, 0.045), WHITE, 1, { y: 1.50, z: -0.015 }),
    part(bevelBox(0.67, 0.61, 0.045, 0.017), DARK, 0, { y: 1.42, z: 0.302 }),
    panel(0.39, 0.24, 0x5a9eac, -0.07, 1.52, 0.327),
    panel(0.33, 0.02, 0xb9ccbe, -0.07, 1.57, 0.328),
    trim(0.18, 0.027, 0.034, STEEL, 0.091, 1.24, 0.321),
    trim(0.23, 0.023, 0.031, RUBBER, -0.062, 1.133, 0.32),
    panel(0.14, 0.042, SIGN, 0, 1.84, 0.312),
  ])
}

function phoneGeo() {
  // Egg-shaped fibreglass hood: the lathe follows both sides of the shell
  // through the rolled lip. The bottom of the opening sits further back.
  const hood = (points) => {
    const g = lathe(points, 20).rotateX(Math.PI / 2)
    const p = g.getAttribute('position')
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i), z = p.getZ(i)
      p.setXYZ(i, p.getX(i), y * 1.19 + 0.055 * z, z + 0.27 * y)
    }
    g.computeVertexNormals()
    return g
  }
  const outer = [[0, -0.38], [0.17, -0.34], [0.30, -0.25], [0.395, -0.11],
    [0.435, 0.04], [0.43, 0.20], [0.392, 0.30], [0.376, 0.304]]
  const inner = [[0.376, 0.304], [0.368, 0.285], [0.408, 0.175], [0.413, 0.032],
    [0.369, -0.105], [0.274, -0.234], [0.147, -0.311], [0, -0.35]]
  return mergeGeometries([
    part(taper(0.061, 0.099, 1.34, 10), 0x2f6283, 0, { y: 0.62, z: -0.13 }),
    part(taper(0.09, 0.15, 0.11, 10), DARK, 0, { y: 0.02, z: -0.13 }),
    part(hood(outer), WHITE, 1, { y: 1.50 }),
    part(hood(inner), 0xbec3bb, 0, { y: 1.50 }),
    part(bevelBox(0.26, 0.40, 0.14, 0.025), 0x52666f, 0, { y: 1.47, z: -0.19 }),
    part(bevelBox(0.052, 0.23, 0.052, 0.018), DARK, 0, { x: -0.067, y: 1.47, z: -0.10, rz: -0.13 }),
    trim(0.054, 0.064, 0.022, 0xbbbbb3, 0.049, 1.41, -0.109),
    trim(0.071, 0.035, 0.021, 0x253a3a, 0.049, 1.56, -0.109),
  ])
}

export const CLUTTER_GEOMETRIES = {
  shelters: shelterGeo, stopPoles: stopPoleGeo, poleBins: poleBinGeo,
  wheelieBins: wheelieBinGeo, bags: bagsGeo, bollards: bollardGeo,
  hydrants: hydrantGeo, planters: planterGeo, cabinets: cabinetGeo,
  atms: atmGeo, phones: phoneGeo,
}

export function clutterKinds(clutter) {
  if (!clutter) return []
  const satin = propMaterial()
  satin.flatShading = false
  satin.roughness = 0.58
  satin.metalness = 0.17
  const plastic = propMaterial()
  plastic.flatShading = false
  plastic.roughness = 0.41
  const perforated = propMaterial()
  perforated.flatShading = false
  perforated.side = THREE.DoubleSide
  perforated.roughness = 0.62
  perforated.metalness = 0.13
  return Object.entries(CLUTTER_GEOMETRIES).filter(([kind]) => clutter[kind].length).map(([kind, geometry]) => {
    const material = ['shelters', 'planters'].includes(kind) ? perforated
      : ['poleBins', 'wheelieBins', 'bags', 'phones'].includes(kind) ? plastic : satin
    return [geometry(), material, clutter[kind], null, kind === 'bags']
  })
}
