// Instanced close-up geometry. A spatial index compacts each batch around the
// camera, with no extra casters in the city's static shadow pass.
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { makeInstanced } from '../instancing.js'
import { part, box, cyl, WHITE, chairGeo, propMaterial } from '../propParts.js'
import { WEAR_GLSL, wearTexture } from '../weathering.js'
import { FAVELA_DETAIL_RADIUS, favelaOffset } from './favelaDetail.js'

const CELL = 32
const STREAM_STEP = 4
const CONCRETE = '#aaa298'

function surfaceGeometry(build) {
  const vertices = [], indices = [], uv = []
  const quad = (a, b, c, d) => {
    const at = vertices.length / 3
    vertices.push(...a, ...b, ...c, ...d)
    uv.push(0, 0, 1, 0, 1, 1, 0, 1)
    indices.push(at, at + 1, at + 2, at, at + 2, at + 3)
  }
  build(quad)
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  g.setIndex(indices)
  g.computeVertexNormals()
  return g
}

function frameGeo() {
  const frame = surfaceGeometry((quad) => {
    const outside = [[-0.60, 1.05], [0.60, 1.05], [0.60, 2.25], [-0.60, 2.25]]
    const inside = [[-0.53, 1.12], [0.53, 1.12], [0.53, 2.18], [-0.53, 2.18]]
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4
      quad([...outside[i], 0.065], [...outside[j], 0.065], [...inside[j], 0.065], [...inside[i], 0.065])
      quad([...inside[i], 0.065], [...inside[j], 0.065], [...inside[j], 0], [...inside[i], 0])
      quad([...outside[j], 0.065], [...outside[i], 0.065], [...outside[i], 0], [...outside[j], 0])
    }
  })
  return mergeGeometries([
    part(frame, WHITE, 1),
    part(box(1.42, 0.095, 0.19), 0xb2aaa1, 0, { y: 1.0075, z: 0.074 }),
  ])
}

function grilleGeo() {
  // Small V profiles catch light at a grazing angle. One dark blade suffices
  // for each of the horizontal crossbars.
  return surfaceGeometry((quad) => {
    for (let i = -3; i <= 3; i++) {
      const x = i * 0.14
      quad([x - 0.014, 1.09, 0.111], [x, 1.09, 0.13], [x, 2.21, 0.13], [x - 0.014, 2.21, 0.111])
      quad([x, 1.09, 0.13], [x + 0.014, 1.09, 0.111], [x + 0.014, 2.21, 0.111], [x, 2.21, 0.13])
    }
    for (const y of [1.38, 1.93]) quad([-0.55, y, 0.137], [0.55, y, 0.137], [0.55, y + 0.028, 0.137], [-0.55, y + 0.028, 0.137])
  })
}

function roofGeo(tile) {
  return surfaceGeometry((quad) => {
    const seams = tile ? 15 : 22
    const wave = tile ? [0, 0.074, 0.081, 0] : [0, 0.065, 0]
    const facets = wave.length - 1
    const height = (z) => (1 - 2 * Math.abs(z)) * (tile ? 1 : 0.78)
    for (let i = 0; i < seams * facets; i++) {
      const x0 = i / (seams * facets) - 0.5, x1 = (i + 1) / (seams * facets) - 0.5
      const y0 = wave[i % facets], y1 = wave[i % facets + 1]
      for (const z of [-0.5, 0]) {
        quad([x0, height(z) + y0, z], [x0, height(z + 0.5) + y0, z + 0.5],
          [x1, height(z + 0.5) + y1, z + 0.5], [x1, height(z) + y1, z])
      }
    }
    // Rendered masonry closing the gable ends.
    for (const x of [-0.5, 0.5]) {
      const z = x < 0 ? -0.5 : 0.5
      quad([x, -0.06, z], [x, -0.06, -z], [x, 0, -z], [x, height(0), 0])
      quad([x, -0.06, z], [x, height(0), 0], [x, 0, z], [x, -0.06, z])
    }
  })
}

function roofMaterial(tile) {
  const material = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.92, flatShading: true })
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vSheet;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSheet = position * vec3(length(instanceMatrix[0].xyz), 1.0, length(instanceMatrix[2].xyz));')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vSheet;\n' + WEAR_GLSL)
      .replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
        vec2 rp = vSheet.xz;
        float px = max(fwidth(rp.x), fwidth(rp.y));
        if (px < 0.22) {
          float stain = wNoise(rp * 1.55) * (1.0 - smoothstep(0.05, 0.22, px));
          diffuseColor.rgb *= 1.0 - stain * 0.29;
          ${tile ? 'float course = abs(fract(rp.y / 0.36) - 0.5); diffuseColor.rgb *= 1.0 - 0.27 * smoothstep(0.38, 0.48, course) * (1.0 - smoothstep(0.04, 0.16, px));' : ''}
        }`)
  }
  material.customProgramCacheKey = () => tile ? 'favela-clay-roof' : 'favela-cement-roof'
  return material
}

function stairGeo(steps) {
  return surfaceGeometry((quad) => {
    for (let i = 0; i < steps; i++) {
      const x0 = i / steps - 0.5, x1 = (i + 1) / steps - 0.5
      const y0 = i / steps, y1 = (i + 1) / steps, bottom0 = y0 - 0.14, bottom1 = y1 - 0.14
      quad([x0, y1, -0.5], [x0, y1, 0.5], [x1, y1, 0.5], [x1, y1, -0.5])
      quad([x0, y0, -0.5], [x0, y0, 0.5], [x0, y1, 0.5], [x0, y1, -0.5])
      quad([x0, bottom0, 0.5], [x1, bottom1, 0.5], [x1, y1, 0.5], [x0, y1, 0.5])
      quad([x1, bottom1, -0.5], [x0, bottom0, -0.5], [x0, y1, -0.5], [x1, y1, -0.5])
    }
    quad([-0.5, -0.14, 0.5], [-0.5, -0.14, -0.5], [0.5, 0.86, -0.5], [0.5, 0.86, 0.5])
  })
}

function stairParts(st, boxes) {
  const rise = st.top - st.y
  for (const [x, y, length] of [[-st.run / 2 - 0.2, st.y, 0.4], [st.run / 2 + 0.225, st.top, 0.45]]) {
    boxes.push({ ...favelaOffset(st, x, 0), y: y - 0.08, ry: st.ry, sx: length, sy: 0.16, sz: st.sz, c: CONCRETE })
  }
  const z = (st.railSide ?? 1) * (st.sz / 2 - 0.04)
  for (let n = 0; n <= 4; n++) {
    const t = n / 4
    boxes.push({ ...favelaOffset(st, st.run * (t - 0.5), z), y: st.y + rise * t + 0.43,
      ry: st.ry, sx: 0.045, sy: 0.88, sz: 0.045, c: st.c })
  }
  for (const y of [0.53, 0.88]) {
    boxes.push({ ...favelaOffset(st, 0, z), y: st.y + rise / 2 + y, ry: st.ry, rz: Math.atan2(rise, st.run),
      sx: Math.hypot(st.run, rise) + 0.035, sy: 0.047, sz: 0.047, c: st.c })
  }
}

function meterGeo() {
  return mergeGeometries([
    part(box(0.32, 0.43, 0.15), WHITE, 1),
    part(box(0.22, 0.16, 0.016), 0x545b57, 0, { y: 0.083, z: 0.081 }),
    part(cyl(0.063, 0.024, 8), 0xbec0b2, 0, { y: 0.08, z: 0.091, rx: Math.PI / 2 }),
    part(box(0.032, 0.92, 0.033), 0x55544c, 0, { y: 0.65, z: 0.026 }),
  ])
}

function barbecueGeo() {
  return mergeGeometries([
    part(new THREE.CylinderGeometry(0.25, 0.13, 0.19, 8), WHITE, 1, { y: 0.68 }),
    part(cyl(0.245, 0.025, 8), 0x4a423b, 0, { y: 0.78 }),
    ...[-1, 1].map((s) => part(box(0.043, 0.67, 0.046), 0x6b5b4f, 0, { x: s * 0.15, y: 0.325, rz: s * 0.19 })),
    part(box(0.043, 0.66, 0.046), 0x6b5b4f, 0, { y: 0.325, z: -0.12, rx: 0.23 }),
  ])
}

function scrubGeo() {
  return surfaceGeometry((quad) => {
    for (let i = 0; i < 7; i++) {
      const angle = i * 2.39996
      const x = Math.cos(angle), z = Math.sin(angle), out = 0.23 + (i % 3) * 0.15
      const tip = [x * out, 0.45 + (i % 4) * 0.16, z * out]
      quad([-z * 0.038, 0, x * 0.038], [-z * 0.11 + x * out * 0.5, tip[1] * 0.6, x * 0.11 + z * out * 0.5],
        tip, [z * 0.09 + x * out * 0.48, tip[1] * 0.64, -x * 0.09 + z * out * 0.48])
    }
  })
}

function knotsGeo() {
  const p = []
  function cable(point, segments) {
    let a = point(0)
    for (let i = 1; i <= segments; i++) {
      const b = point(i / segments), d = b.clone().sub(a)
      const g = new THREE.CylinderGeometry(0.014, 0.014, d.length() + 0.012, 3, 1, true)
      const rotation = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())
      g.applyQuaternion(rotation).translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2)
      p.push(g)
      a = b
    }
  }
  // Two catenary coils lashed to the rack, and loose service tails crossing it.
  for (const s of [-1, 1]) {
    cable((t) => {
      const angle = t * Math.PI * 4.15
      return new THREE.Vector3(s * (0.19 + 0.21 * Math.sin(angle)), -0.17 + 0.26 * Math.cos(angle), 0.14 + s * 0.055 + t * 0.07)
    }, 16)
    cable((t) => new THREE.Vector3(s * (0.07 + t * 0.63), 0.43 - 0.31 * t - 0.33 * Math.sin(t * Math.PI),
      0.16 + s * Math.sin(t * Math.PI * 1.3) * 0.19), 6)
  }
  return mergeGeometries(p)
}

function retainingMaterial() {
  const m = new THREE.MeshStandardMaterial({ flatShading: true, roughness: 0.96 })
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uWearTex = { value: wearTexture() }
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aBrick;\nvarying float vBrick;\nvarying vec3 vRetaining;')
      .replace('#include <begin_vertex>', /* glsl */ `#include <begin_vertex>
        vBrick = aBrick;
        vRetaining = position * vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));`)
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vBrick;\nvarying vec3 vRetaining;\n' + WEAR_GLSL)
      .replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
        vec2 wp = vec2(vRetaining.x + vRetaining.z, vRetaining.y);
        vec2 dpX = dFdx(wp), dpY = dFdy(wp);
        float px = max(length(dpX), length(dpY));
        float nearWall = 1.0 - smoothstep(0.055, 0.24, px);
        if (nearWall > 0.0) {
          float mottled = textureGrad(uWearTex, wp * 0.46, dpX * 0.46, dpY * 0.46).r;
          float grain = textureGrad(uWearTex, wp * 2.5, dpX * 2.5, dpY * 2.5).r;
          diffuseColor.rgb *= mix(1.0, 0.50 + 0.61 * mottled + 0.32 * grain, nearWall);
          if (vBrick > 0.5) {
            vec2 row = wp / vec2(0.39, 0.20);
            row.x += 0.5 * mod(floor(row.y), 2.0);
            vec2 body = abs(fract(row) - 0.5);
            float grout = smoothstep(0.43, 0.49, max(body.x, body.y));
            diffuseColor.rgb = mix(diffuseColor.rgb * (0.84 + 0.30 * wHash(floor(row))), vec3(0.23, 0.20, 0.17), grout * nearWall);
          } else {
            float seam = 1.0 - smoothstep(0.018, 0.045 + px, abs(fract(wp.y / 0.48) - 0.5) * 0.48);
            diffuseColor.rgb *= 1.0 - seam * nearWall * 0.22;
          }
        }`)
  }
  m.customProgramCacheKey = () => 'favela-retaining'
  return m
}

/** Anchor complete house kits to their house's centre for simultaneous LOD changes. */
function stream(geometry, material, entries, radius = FAVELA_DETAIL_RADIUS) {
  const mesh = makeInstanced(geometry, material, entries.map(({ item }) => item), { cast: false })
  const matrix = mesh.instanceMatrix, color = mesh.instanceColor
  const packed = matrix.array.slice(), colors = color.array.slice(), cells = new Map()
  entries.forEach(({ anchor }, i) => {
    const k = Math.floor(anchor.x / CELL) * 1009 + Math.floor(anchor.z / CELL)
    if (!cells.has(k)) cells.set(k, [])
    cells.get(k).push(i)
  })
  matrix.setUsage(THREE.DynamicDrawUsage)
  color.setUsage(THREE.DynamicDrawUsage)
  mesh.frustumCulled = false
  mesh.count = 0
  function update(x, z) {
    let n = 0
    for (let i = Math.floor((x - radius) / CELL); i <= Math.floor((x + radius) / CELL); i++) {
      for (let j = Math.floor((z - radius) / CELL); j <= Math.floor((z + radius) / CELL); j++) {
        for (const at of cells.get(i * 1009 + j) || []) {
          const { anchor } = entries[at]
          if ((anchor.x - x) ** 2 + (anchor.z - z) ** 2 > radius ** 2) continue
          matrix.array.set(packed.subarray(at * 16, at * 16 + 16), n * 16)
          color.array.set(colors.subarray(at * 3, at * 3 + 3), n * 3)
          n++
        }
      }
    }
    mesh.count = n
    for (const [attribute, size] of [[matrix, 16], [color, 3]]) {
      attribute.clearUpdateRanges()
      if (!n) continue
      attribute.addUpdateRange(0, n * size)
      attribute.needsUpdate = true
    }
  }
  return { mesh, update }
}

function triangleCount(geometry) {
  return (geometry.index?.count ?? geometry.attributes.position.count) / 3
}

export function favelaCloseMeshes(detail, tanks) {
  const mat = new THREE.MeshStandardMaterial({ flatShading: true, roughness: 0.9 })
  const props = propMaterial()
  const kit = {
    box: [box(1, 1, 1), mat],
    frame: [frameGeo(), props],
    grille: [grilleGeo(), mat],
    sheet: [roofGeo(false), roofMaterial(false)],
    tile: [roofGeo(true), roofMaterial(true)],
    chair: [chairGeo(), props],
    barbecue: [barbecueGeo(), props],
    meter: [meterGeo(), props],
    tankLid: [new THREE.LatheGeometry([new THREE.Vector2(0.84, -0.08), new THREE.Vector2(1.04, -0.08),
      new THREE.Vector2(1.04, 0), new THREE.Vector2(0.91, 0.09), new THREE.Vector2(0, 0.16)], 6, Math.PI / 2), mat],
    rubble: [new THREE.DodecahedronGeometry(0.57).translate(0, 0.28, 0), mat],
    scrub: [scrubGeo(), new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 1, flatShading: true })],
    knot: [knotsGeo(), mat],
  }
  const items = new Map()
  const perHouse = []
  function add(kind, parts, anchor = null) {
    if (!parts.length) return 0
    if (!items.has(kind)) items.set(kind, [])
    for (const item of parts) items.get(kind).push({ item, anchor: anchor ?? item })
    return triangleCount(kit[kind][0]) * parts.length
  }
  function stairs(flight, anchor, boxes) {
    const { steps } = flight
    const kind = `steps${steps}`
    kit[kind] ??= [stairGeo(steps), mat]
    stairParts(flight, boxes)
    return add(kind, [{ ...flight, y: flight.y, sy: flight.top - flight.y, sx: flight.run, c: CONCRETE }], anchor)
  }
  for (const { h, slabs, frames, grilles, balconies, stair, stairDoor, roof, meter, prop } of detail.homes) {
    const boxes = [...slabs, ...balconies]
    let triangles = 12 // the always-drawn facade box
    if (stair) {
      triangles += stairs(stair, h, boxes)
      boxes.push(stairDoor)
    }
    triangles += add('box', boxes, h) + add('frame', frames, h) + add('grille', grilles, h)
    if (roof) triangles += add(roof.tile ? 'tile' : 'sheet', [roof], h)
    if (meter) triangles += add('meter', [meter], h)
    if (prop) triangles += add(prop.chair ? 'chair' : 'barbecue', [prop], h)
    perHouse.push({ x: h.x, z: h.z, triangles })
  }
  for (const flight of detail.stairs) {
    const boxes = []
    stairs(flight, flight, boxes)
    add('box', boxes, flight)
  }
  add('tankLid', tanks.map((t) => ({ ...t, y: t.y + t.sy, sy: 1, c: '#3d81d0' })))
  add('rubble', detail.rubble)
  add('scrub', detail.scrub)
  add('knot', detail.knots)
  const streams = [...items].map(([kind, entries]) => stream(...kit[kind], entries, kind === 'knot' ? 80 : FAVELA_DETAIL_RADIUS))
  const walls = makeInstanced(box(1, 1, 1), retainingMaterial(), detail.walls, { cast: false, attributes: { aBrick: [1, (w) => Number(w.brick)] } })
  const group = new THREE.Group()
  group.name = 'Favela close-up detail'
  group.add(walls, ...streams.map(({ mesh }) => mesh))
  let lastX = Infinity, lastZ = Infinity
  group.userData.update = (x, z) => {
    if ((x - lastX) ** 2 + (z - lastZ) ** 2 < STREAM_STEP ** 2) return
    lastX = x
    lastZ = z
    for (const s of streams) s.update(x, z)
  }
  group.userData.triangles = () => group.children.reduce((total, mesh) => total + triangleCount(mesh.geometry) * mesh.count, 0)
  group.userData.perHouse = perHouse
  return group
}
