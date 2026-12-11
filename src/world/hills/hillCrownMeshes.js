import * as THREE from 'three'
import { NIGHT, SUN_DIR } from '../env.js'
import { makeInstanced } from '../instancing.js'
import { CANOPY_GLSL } from './canopyAppearance.js'
import { CROWN_RANGE, planHillCrowns } from './hillCrownPlan.js'

const CELL = 250
const STEP = 22
const STREAM_RADIUS = CROWN_RANGE + STEP + 12

function crownGeometry() {
  // Three uneven rings make offset lobes, with a tapered base below ground.
  const sides = 8
  const vertices = [0, -1.12, 0]
  const indices = []
  for (const [height, radius, swell, phase] of [
    [-0.65, 0.29, 0.09, 0.4], [-0.08, 0.44, 0.14, 0], [0.63, 0.31, 0.22, 0.14],
  ]) {
    for (let i = 0; i < sides; i++) {
      const angle = i * 2 * Math.PI / sides + phase
      const lobe = Math.cos(angle * 3) * 0.75 + Math.sin(angle * 2 - 0.9) * 0.25
      const r = radius * (1 + swell * lobe)
      vertices.push(r * Math.cos(angle) + 0.04 * height,
        height + lobe * (height > 0 ? 0.24 : 0.10), r * Math.sin(angle))
    }
  }
  const tip = vertices.length / 3
  vertices.push(0.09, 1, -0.052)
  for (let i = 0; i < sides; i++) {
    const j = (i + 1) % sides
    indices.push(0, 1 + i, 1 + j)
    for (let ring = 0; ring < 2; ring++) {
      const a = 1 + ring * sides + i, b = 1 + ring * sides + j
      indices.push(a, a + sides, b, b, a + sides, b + sides)
    }
    indices.push(tip, 1 + 2 * sides + j, 1 + 2 * sides + i)
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  return geo
}

function crownMaterial() {
  const material = new THREE.MeshStandardMaterial({ roughness: 0.96 })
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uNight = NIGHT
    shader.uniforms.uSunDir = { value: SUN_DIR }
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        ${CANOPY_GLSL}
        attribute vec4 aCrown;
        varying vec3 vCrownBase;
        varying vec3 vCrownUp;
        varying vec3 vCrownStyle;
      `)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vec3 root = (modelMatrix * instanceMatrix[3]).xyz;
        float range = length(cameraPosition - root);
        float fade = smoothstep(76.0, 150.0, range) * (1.0 - smoothstep(1990.0, ${CROWN_RANGE.toFixed(1)}, range));
        transformed *= fade;
        float grove = hillNoise(root.xz * 0.037 + 14.6).x;
        vCrownBase = canopyGreens(root.xz, grove);
        vec3 slopeNormal = normalize(aCrown.xyz);
        vCrownUp = mat3(viewMatrix) * slopeNormal;
        vCrownStyle = vec3(aCrown.w, (1.0 - smoothstep(1000.0, 2550.0, range)) * 0.85,
                           hillHaze(range, slopeNormal));
      `)
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        ${CANOPY_GLSL}
        varying vec3 vCrownBase;
        varying vec3 vCrownUp;
        varying vec3 vCrownStyle;
      `)
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec3 crownNormal = inverseTransformDirection(normalize(vNormal), viewMatrix);
        vec3 foliage = canopyTint(vCrownBase, vCrownStyle.x, vCrownStyle.y, 0.85 * (1.0 - uNight));
        foliage *= canopyLight(crownNormal.xz * 0.66);
        diffuseColor.rgb *= canopyNight(foliage);
      `)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        normal = normalize(mix(vCrownUp, normal, mix(0.47, 0.34, uNight)));
      `)
      .replace('#include <opaque_fragment>', `
        outgoingLight = hillAirlight(outgoingLight, vCrownStyle.z);
        #include <opaque_fragment>
      `)
  }
  material.customProgramCacheKey = () => 'hill-crowns'
  return material
}

export function hillCrownField(ground) {
  const crowns = planHillCrowns(ground)
  const geometry = crownGeometry()
  const material = crownMaterial()
  const mesh = makeInstanced(geometry, material, crowns, { cast: false, attributes: { aCrown: [4, (c) => c.normalAndSeed] } })
  mesh.name = 'Hill crowns'
  mesh.frustumCulled = false // the same mesh is refilled as the camera moves
  mesh.instanceColor = null

  const crown = geometry.getAttribute('aCrown')
  const matrices = mesh.instanceMatrix.array.slice(), info = crown.array.slice()
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  crown.setUsage(THREE.DynamicDrawUsage)
  mesh.count = 0
  const cells = new Map()
  const boundMin = new THREE.Vector3(), boundMax = new THREE.Vector3()
  for (const [i, tree] of crowns.entries()) {
    const key = `${Math.floor(tree.x / CELL)},${Math.floor(tree.z / CELL)}`
    if (!cells.has(key)) cells.set(key, { indices: [], bounds: new THREE.Box3() })
    const { indices, bounds } = cells.get(key)
    indices.push(i)
    const { x, y, z, sx, sy } = tree
    const r = sx * 0.53
    bounds.expandByPoint(boundMin.set(x - r, y - sy * 1.12, z - r))
    bounds.expandByPoint(boundMax.set(x + r, y + sy, z + r))
  }
  for (const { bounds } of cells.values()) bounds.expandByScalar(STEP)

  const lastPosition = new THREE.Vector3(Infinity, Infinity, Infinity)
  const lastRotation = new THREE.Quaternion()
  const lastProjection = new THREE.Matrix4()
  const viewProjection = new THREE.Matrix4()
  const frustum = new THREE.Frustum()
  // Allow five degrees of camera turn between fills, and keep some margin around the view.
  const minRotationDot = Math.cos(THREE.MathUtils.degToRad(2.5))
  const widerClip = new THREE.Matrix4().makeScale(0.78, 0.78, 1)

  return {
    mesh,
    update(camera) {
      const { position, quaternion, projectionMatrix } = camera
      if (lastPosition.distanceToSquared(position) < STEP ** 2 &&
          Math.abs(lastRotation.dot(quaternion)) > minRotationDot &&
          lastProjection.equals(projectionMatrix)) return
      lastPosition.copy(position)
      lastRotation.copy(quaternion)
      lastProjection.copy(projectionMatrix)
      camera.updateMatrixWorld()
      viewProjection.multiplyMatrices(projectionMatrix, camera.matrixWorldInverse).premultiply(widerClip)
      frustum.setFromProjectionMatrix(viewProjection)

      const { x, z } = position
      let count = 0
      for (let j = Math.floor((z - STREAM_RADIUS) / CELL); j <= Math.floor((z + STREAM_RADIUS) / CELL); j++) {
        for (let i = Math.floor((x - STREAM_RADIUS) / CELL); i <= Math.floor((x + STREAM_RADIUS) / CELL); i++) {
          const bucket = cells.get(`${i},${j}`)
          if (!bucket || !frustum.intersectsBox(bucket.bounds)) continue
          for (const k of bucket.indices) {
            const tree = crowns[k]
            if ((tree.x - x) ** 2 + (tree.z - z) ** 2 > STREAM_RADIUS ** 2) continue
            for (let m = 0; m < 16; m++) mesh.instanceMatrix.array[count * 16 + m] = matrices[k * 16 + m]
            for (let m = 0; m < 4; m++) crown.array[count * 4 + m] = info[k * 4 + m]
            count++
          }
        }
      }
      mesh.count = count
      if (count > 0) {
        mesh.instanceMatrix.clearUpdateRanges()
        mesh.instanceMatrix.addUpdateRange(0, count * 16)
        mesh.instanceMatrix.needsUpdate = true
        crown.clearUpdateRanges()
        crown.addUpdateRange(0, count * 4)
        crown.needsUpdate = true
      }
    },
    dispose() {
      mesh.dispose()
      geometry.dispose()
      material.dispose()
    },
  }
}
