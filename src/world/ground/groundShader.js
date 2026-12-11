import { groundTextureUniforms } from './groundTextures.js'

// Tile width in metres, mean linear albedo, albedo contrast, normal strength,
// and the range of roughness across each surface. Roads and cycle paint share
// the asphalt grain with different procedural base colors.
const materials = {
  asphalt:       [3.5, 0.085, 0.90, 0.56, 0.85, 1.00],
  asphalt_patch: [3.8, 0.110, 0.85, 0.48, 0.79, 0.97],
  pavers:        [0.9, 0.268, 0.85, 0.53, 0.55, 0.88],
  granite:       [0.9, 0.471, 0.68, 0.40, 0.72, 0.95],
  sand:          [2.0, 0.122, 0.83, 0.34, 0.84, 1.00],
  concrete:      [2.1, 0.120, 0.62, 0.38, 0.72, 0.96],
}

export const TYRE_WEAR_GLSL = /* glsl */ `
  // Two soft wear bands across each traffic lane, set in road coordinates.
  float tyreWear(float across, float laneWidth, float px) {
    float offset = abs(fract(across / laneWidth) - 0.5) * laneWidth;
    float track = abs(offset - laneWidth * 0.24);
    return (1.0 - smoothstep(0.13, 0.46 + px, track)) * (1.0 - smoothstep(0.15, 0.7, px));
  }
`

const SHARED = /* glsl */ `
  varying vec2 vGroundXZ;
  const vec4 NO_GROUND_DETAIL = vec4(1.0, 0.0, 0.0, 0.0);

  struct GroundUV {
    vec2 point;
    vec2 dx;
    vec2 dy;
    float fade;
  };

  vec4 sampleGround(GroundUV uv, sampler2D albedoMap, sampler2D surfaceMap, float ready,
                    float metres, float meanAlbedo, float contrast, float relief, vec2 roughRange,
                    float macro) {
    float coverage = uv.fade * ready;
    if (coverage <= 0.0) return NO_GROUND_DETAIL;
    // Gradients are taken before the material branches, so mip selection stays
    // valid across paint, kerb, and road edges. KTX2 carries a full mip chain.
    vec2 st = uv.point / metres, dx = uv.dx / metres, dy = uv.dy / metres;
    vec3 albedo = textureGrad(albedoMap, st, dx, dy).rgb;
    // RG = OpenGL tangent normal XY, B = roughness, A = ambient occlusion.
    vec4 surface = textureGrad(surfaceMap, st, dx, dy);
    float luma = dot(albedo, vec3(0.2126, 0.7152, 0.0722)) / meanAlbedo;
    float tone = 1.0 + (clamp(luma, 0.28, 1.70) - 1.0) * contrast * mix(0.72, 1.12, macro);
    tone *= mix(0.90, 1.08, macro) * mix(0.86, 1.0, surface.a);
    vec2 slope = (surface.rg * 2.0 - 1.0) * relief;
    // A negative offset from 1.0 blends linearly with the untextured material.
    float rough = mix(roughRange.x, roughRange.y, surface.b) - 1.0;
    return mix(NO_GROUND_DETAIL, vec4(tone, slope, rough), coverage);
  }

  ${TYRE_WEAR_GLSL}
`

function materialGLSL(set) {
  const [metres, mean, contrast, relief, minRough, maxRough] = materials[set].map((n) => n.toFixed(4))
  return /* glsl */ `
    uniform sampler2D uGroundColor_${set};
    uniform sampler2D uGroundSurface_${set};
    uniform float uGroundReady_${set};
    vec4 ground_${set}(GroundUV uv, float macro) {
      return sampleGround(uv, uGroundColor_${set}, uGroundSurface_${set}, uGroundReady_${set},
        ${metres}, ${mean}, ${contrast}, ${relief}, vec2(${minRough}, ${maxRough}), macro);
    }
  `
}

export function patchGroundShader(shader, renderer, sets, projection = 'vGroundXZ') {
  Object.assign(shader.uniforms, groundTextureUniforms(renderer, sets))
  const road = sets.includes('asphalt_patch') ? /* glsl */ `
    vec4 groundRoad(GroundUV uv, float macro, float repair) {
      vec4 detail = ground_asphalt(uv, macro);
      if (repair > 0.0 && uGroundReady_asphalt_patch > 0.0) {
        detail = mix(detail, ground_asphalt_patch(uv, macro), repair);
      }
      return detail;
    }
  ` : ''
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nvarying vec2 vGroundXZ;')
    .replace('#include <begin_vertex>', /* glsl */ `#include <begin_vertex>
      vGroundXZ = (modelMatrix * vec4(position, 1.0)).xz * vec2(1.0, -1.0);
    `)
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', '#include <common>\n' + SHARED + sets.map(materialGLSL).join('') + road)
    .replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
      vec4 groundDetail = NO_GROUND_DETAIL;
      vec2 groundPoint = ${projection};
      vec2 groundDx = dFdx(groundPoint), groundDy = dFdy(groundPoint);
      float groundFootprint = max(length(groundDx), length(groundDy));
      GroundUV groundUV = GroundUV(groundPoint, groundDx, groundDy, 1.0 - smoothstep(0.035, 0.38, groundFootprint));
    `)
    .replace('#include <roughnessmap_fragment>', /* glsl */ `#include <roughnessmap_fragment>
      roughnessFactor = clamp(roughnessFactor + groundDetail.w, 0.35, 1.0);
    `)
    .replace('#include <normal_fragment_maps>', /* glsl */ `#include <normal_fragment_maps>
      // Cotangent frame in view space, using the same world projection as the maps.
      // This also follows sloped terrain and the vertical projection on kerb faces.
      vec3 groundViewDx = dFdx(-vViewPosition), groundViewDy = dFdy(-vViewPosition);
      if (any(notEqual(groundDetail.yz, vec2(0.0)))) {
        vec3 perpX = cross(groundViewDy, normal), perpY = cross(normal, groundViewDx);
        vec3 tangent = perpX * groundDx.x + perpY * groundDy.x;
        vec3 bitangent = perpX * groundDx.y + perpY * groundDy.y;
        float scale = inversesqrt(max(1e-20, max(dot(tangent, tangent), dot(bitangent, bitangent))));
        normal = normalize(normal + scale * (tangent * groundDetail.y + bitangent * groundDetail.z));
      }
    `)
}
