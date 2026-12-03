// The three materials every tree shares (bark, foliage bodies, leaf cards),
// with wind: a slow sway of the whole crown plus a quicker flutter of the
// leaves, weighted by the geometry's `aSway` and phased by world position so
// neighbouring trees don't move in lockstep. One `uTime` uniform drives all.
import * as THREE from 'three'
import { leafAtlas, barkAtlas } from './treeTextures.js'

export const treeWind = { uTime: { value: 0 }, uStrength: { value: 1 } }

/** Advance the wind; call once a frame. */
export function updateTreeWind(seconds) {
  treeWind.uTime.value = seconds
}

const WIND = /* glsl */ `
  #ifdef USE_INSTANCING
    vec3 windWorld = (modelMatrix * instanceMatrix * vec4(position, 1.0)).xyz;
  #else
    vec3 windWorld = (modelMatrix * vec4(position, 1.0)).xyz;
  #endif
  float windPhase = dot(windWorld.xz, vec2(0.071, 0.053));
  float sway = aSway * aSway;
  transformed.x += (sin(uTime * 0.9 + windPhase) * 0.7 + sin(uTime * 2.1 + windPhase * 1.7) * 0.3) * 0.13 * sway * uStrength;
  transformed.z += (cos(uTime * 0.75 + windPhase * 1.3) * 0.6) * 0.09 * sway * uStrength;
  #ifdef LEAF_FLUTTER
    transformed += normal * sin(uTime * 6.0 + position.x * 4.1 + position.y * 3.3 + position.z * 2.7) * 0.035 * aSway * uStrength;
  #endif
`

function withWind(material, key, flutter = false) {
  if (flutter) material.defines = { ...(material.defines || {}), LEAF_FLUTTER: '' }
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = treeWind.uTime
    shader.uniforms.uStrength = treeWind.uStrength
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aSway;\nuniform float uTime;\nuniform float uStrength;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + WIND)
  }
  material.customProgramCacheKey = () => key
  return material
}

let materials = null
/** { wood, canopy, cards, cardDepth }: shared by every tree. */
export function treeMaterials() {
  if (materials) return materials
  const wood = withWind(new THREE.MeshStandardMaterial({ map: barkAtlas(), vertexColors: true, roughness: 0.95 }), 'tree-wood')
  const canopy = withWind(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, flatShading: false }), 'tree-canopy')
  const cards = withWind(
    new THREE.MeshStandardMaterial({ map: leafAtlas(), vertexColors: true, roughness: 0.85, alphaTest: 0.45, side: THREE.DoubleSide }),
    'tree-cards',
    true,
  )
  // so the leaf cards' shadows have the leaves' shape, not squares
  const cardDepth = new THREE.MeshDepthMaterial({ map: leafAtlas(), alphaTest: 0.45, depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide })
  materials = { wood, canopy, cards, cardDepth }
  return materials
}
