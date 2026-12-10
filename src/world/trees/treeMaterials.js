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

// Reuse the directional light's shadowed colour so nearby buildings and
// the canopy can block transmission just as they block direct reflection.
const LEAF_LIGHT = /* glsl */ `
  #if UNROLLED_LOOP_INDEX == 0
    float leafBacklight = saturate( -dot( directLight.direction, geometryViewDir ) );
    float leafRim = 1.0 - abs( dot( geometryNormal, geometryViewDir ) );
    float leafThickness = 0.42 - 0.32 * dot( geometryNormal, directLight.direction );
    float leafScatter = leafThickness * (0.25 + 0.75 * pow3( leafBacklight ));
    leafScatter += 0.11 * leafRim * leafRim * leafBacklight;
    reflectedLight.directDiffuse += directLight.color * material.diffuseColor
      * vec3( 1.12, 1.02, 0.62 ) * leafScatter * leafExposure;
  #endif
`

function lightLeaves(source) {
  // Read the chunk at compile time to pick up the city's near-shadow patch.
  const lighting = THREE.ShaderChunk.lights_fragment_begin.replace(
    /(getDirectionalLightInfo\( directionalLight, directLight \);[\s\S]*?)(\s*}\s*#pragma unroll_loop_end)/,
    (_, loop, end) => loop + LEAF_LIGHT + end,
  )
  return source
    .replace('#include <color_fragment>', /* glsl */ `
      #include <color_fragment>
      float leafExposure = smoothstep( 0.36, 0.98, vColor.r );
      diffuseColor.rgb *= mix( vec3( 0.73, 0.89, 1.13 ), vec3( 1.0 ), leafExposure );
    `)
    .replace('#include <roughnessmap_fragment>', /* glsl */ `
      #include <roughnessmap_fragment>
      float leafSheen = smoothstep( 0.14, 0.40, max( sampledDiffuseColor.g, sampledDiffuseColor.r ) );
      roughnessFactor -= 0.30 * leafSheen * leafExposure;
    `)
    // Both sides use the crown-oriented normal, softening the lighting
    // discontinuities where neighbouring cards face opposite directions.
    .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize( vNormal );')
    .replace('#include <lights_fragment_begin>', lighting)
}

function withWind(material, key, flutter = false, leaves = false) {
  if (flutter) material.defines = { ...(material.defines || {}), LEAF_FLUTTER: '' }
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = treeWind.uTime
    shader.uniforms.uStrength = treeWind.uStrength
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aSway;\nuniform float uTime;\nuniform float uStrength;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + WIND)
    if (leaves) shader.fragmentShader = lightLeaves(shader.fragmentShader)
  }
  material.customProgramCacheKey = () => key
  return material
}

let materials = null
/** { wood, canopy, cards, cardDepth }: shared by every tree. */
export function treeMaterials() {
  if (materials) return materials
  const wood = withWind(new THREE.MeshStandardMaterial({ map: barkAtlas(), vertexColors: true, roughness: 0.95 }), 'tree-wood')
  const canopy = withWind(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, color: 0x6e5a3a }), 'tree-canopy')
  const cutout = { map: leafAtlas(), alphaTest: 0.34, side: THREE.DoubleSide }
  const cards = withWind(
    new THREE.MeshStandardMaterial({ ...cutout, vertexColors: true, roughness: 0.83 }),
    'tree-cards',
    true,
    true,
  )
  const cardDepth = withWind(new THREE.MeshDepthMaterial({ ...cutout, depthPacking: THREE.RGBADepthPacking }), 'tree-card-depth', true)
  materials = { wood, canopy, cards, cardDepth }
  return materials
}
