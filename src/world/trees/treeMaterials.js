// The materials every tree shares (bark, foliage bodies, leaf and cluster cards),
// with wind: a slow sway of the whole crown plus a quicker flutter of the
// leaves, weighted by the geometry's `aSway` and phased by world position so
// neighbouring trees don't move in lockstep. One `uTime` uniform drives all.
import * as THREE from 'three'
import { leafAtlas, clusterAtlas, barkAtlas } from './treeTextures.js'

export const treeWind = { uTime: { value: 0 }, uStrength: { value: 1 } }
export const LOD_DISTANCE = [55, 170, 480]
export const LOD_FADE = [8, 15] // Half-widths of the two overlap bands, in metres.
export const treeLodOrigin = new THREE.Vector2()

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

const LOD_VERTEX = /* glsl */ `
  #ifdef USE_INSTANCING
    if (aTreeLod >= 0.0) {
      vec2 root = (modelMatrix * instanceMatrix[3]).xz;
      float d = distance(root, uTreeLodOrigin);
      float closeEnd = 1.0 - smoothstep(${LOD_DISTANCE[0] - LOD_FADE[0]}.0, ${LOD_DISTANCE[0] + LOD_FADE[0]}.0, d);
      float midEnd = 1.0 - smoothstep(${LOD_DISTANCE[1] - LOD_FADE[1]}.0, ${LOD_DISTANCE[1] + LOD_FADE[1]}.0, d);
      if (aTreeLod < 0.5) vTreeCoverage = vec2(0.0, closeEnd);
      else if (aTreeLod < 1.5) vTreeCoverage = vec2(closeEnd, midEnd);
      else vTreeCoverage = vec2(midEnd, 1.0 - step(${LOD_DISTANCE[2]}.0, d));
    }
  #endif
`

// Complementary screen-door masks give both meshes the same pixel threshold.
// The cached sun shadow uses one alpha-tested crown through each overlap.
function applyTreeLod(shader, depth) {
  shader.uniforms.uTreeLodOrigin = { value: treeLodOrigin }
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', /* glsl */ `
      #include <common>
      attribute float aTreeLod;
      uniform vec2 uTreeLodOrigin;
      flat varying vec2 vTreeCoverage;
    `)
    .replace('void main() {', /* glsl */ `
    void main() {
      vTreeCoverage = vec2(0.0, 1.0);
      ${LOD_VERTEX}
      if (${depth ? 'vTreeCoverage.x > 0.5 || vTreeCoverage.y <= 0.5' : 'vTreeCoverage.x >= vTreeCoverage.y'}) {
        gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
        return;
      }
    `)
  if (!depth) {
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nflat varying vec2 vTreeCoverage;')
      .replace('#include <map_fragment>', /* glsl */ `
        if (vTreeCoverage.x > 0.0 || vTreeCoverage.y < 1.0) {
          vec2 pixel = floor(gl_FragCoord.xy);
          float threshold = fract(52.9829189 * fract(dot(pixel, vec2(0.06711056, 0.00583715))));
          if (threshold < vTreeCoverage.x || threshold >= vTreeCoverage.y) discard;
        }
        #include <map_fragment>
      `)
  }
}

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
      * mix( vec3( 1.12, 1.02, 0.62 ), vec3( 1.0 ), warmFoliage )
      * leafScatter * mix( leafExposure, 0.66, warmFoliage );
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
      // The atlas already carries the colour of petals and turning leaves.
      float warmFoliage = smoothstep( 0.07, 0.19, sampledDiffuseColor.r - sampledDiffuseColor.g );
      diffuseColor.rgb *= mix(
        mix( vec3( 0.73, 0.89, 1.13 ), vec3( 1.0 ), leafExposure ),
        vec3( mix( 1.29, 1.0, leafExposure ) ), warmFoliage );
    `)
    .replace('#include <roughnessmap_fragment>', /* glsl */ `
      #include <roughnessmap_fragment>
      float leafSheen = smoothstep( 0.14, 0.40, max( sampledDiffuseColor.g, sampledDiffuseColor.r ) );
      roughnessFactor -= 0.30 * leafSheen * leafExposure * (1.0 - warmFoliage);
    `)
    // Both sides use the crown-oriented normal, softening the lighting
    // discontinuities where neighbouring cards face opposite directions.
    .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize( vNormal );')
    .replace('#include <lights_fragment_begin>', lighting)
}

function withWind(material, key, flutter = false, leaves = false) {
  if (flutter) material.defines = { ...(material.defines || {}), LEAF_FLUTTER: '' }
  material.defaultAttributeValues = { aTreeLod: [-1] } // Lab trees show their selected LOD at any distance.
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = treeWind.uTime
    shader.uniforms.uStrength = treeWind.uStrength
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aSway;\nuniform float uTime;\nuniform float uStrength;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + WIND)
    if (leaves) shader.fragmentShader = lightLeaves(shader.fragmentShader)
    applyTreeLod(shader, material.isMeshDepthMaterial)
  }
  material.customProgramCacheKey = () => key
  return material
}

let materials = null
export function treeMaterials() {
  if (materials) return materials
  const wood = withWind(new THREE.MeshStandardMaterial({ map: barkAtlas(), vertexColors: true, roughness: 0.95 }), 'tree-wood')
  const canopy = withWind(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, color: 0x6e5a3a }), 'tree-canopy')
  const leaf = { map: leafAtlas(), alphaTest: 0.34, side: THREE.DoubleSide }
  const cluster = { map: clusterAtlas(), alphaTest: 0.28, side: THREE.DoubleSide }
  const foliage = (cutout) => withWind(
    new THREE.MeshStandardMaterial({ ...cutout, vertexColors: true, roughness: 0.83 }), 'tree-cards', true, true,
  )
  const depth = (cutout = {}, flutter = false) => withWind(
    new THREE.MeshDepthMaterial({ ...cutout, depthPacking: THREE.RGBADepthPacking }),
    flutter ? 'tree-card-depth' : 'tree-wood-depth', flutter,
  )
  materials = {
    wood, canopy, woodDepth: depth(),
    cards: foliage(leaf), cardDepth: depth(leaf, true),
    clusterCards: foliage(cluster), clusterDepth: depth(cluster, true),
  }
  return materials
}
