import { HORIZON, WET } from '../env.js'
import { HEAD } from '../headlight.js'
import { wetReflectionsEnabled } from '../../quality.js'

// Shared with the lamp decals so their streaks break up on the same patches.
export const WET_MASK_GLSL = /* glsl */ `
  float wetHash(vec2 p) {
    vec3 q = fract(p.xyx * 0.1031);
    q += dot(q, q.yzx + 33.33);
    return fract((q.x + q.y) * q.z);
  }
  float wetNoise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f *= f * (3.0 - 2.0 * f);
    return mix(mix(wetHash(i), wetHash(i + vec2(1, 0)), f.x),
               mix(wetHash(i + vec2(0, 1)), wetHash(i + vec2(1, 1)), f.x), f.y);
  }
  float wetPatch(vec2 xz, float footprint) {
    float noise = wetNoise(xz * 0.35 + vec2(12.7, 8.1));
    float film = smoothstep(0.26, 0.69, noise);
    return mix(film, 0.48, smoothstep(0.75, 3.0, footprint));
  }
`

const WET_GUTTER_GLSL = /* glsl */ `
  // A broad damp gutter with intermittent, shallow water along its bottom.
  vec2 wetGutter(float along, float fromKerb, float footprint, float dampPatch) {
    float gutter = (1.0 - smoothstep(0.22, 1.0, fromKerb)) * (0.38 + 0.35 * dampPatch);
    float puddle = 0.0;
    #ifdef WET_REFLECTIONS
    if (fromKerb < 0.95 && footprint < 1.25) {
      float cell = floor(along / 13.0);
      float seed = wetHash(vec2(cell, 28.9));
      float station = mod(along, 13.0) - mix(3.5, 9.5, seed);
      float centre = 0.30 + 0.08 * sin(station * 2.2 + seed * 6.28);
      vec2 dip = vec2(station / mix(0.85, 2.6, seed), (fromKerb - centre) / mix(0.24, 0.44, seed));
      float edge = dot(dip, dip) + 0.13 * sin(station * 6.0 + seed * 7.0);
      float aa = clamp(footprint * 1.6, 0.07, 0.55);
      puddle = (1.0 - smoothstep(1.0 - aa, 1.0 + aa, edge)) * (1.0 - smoothstep(0.48, 1.25, footprint));
    }
    #endif
    return vec2(gutter, puddle);
  }
`

export function patchWetGround(shader, renderer, textured = false) {
  const reflections = wetReflectionsEnabled(renderer)
  shader.uniforms.uWet = WET
  if (reflections) {
    shader.uniforms.uWetSky = { value: HORIZON }
    const { uHeadPos, uHeadAxis, uHeadI } = HEAD
    Object.assign(shader.uniforms, { uHeadPos, uHeadAxis, uHeadI })
  }
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', `#include <common>
      uniform float uWet;
      ${reflections ? '#define WET_REFLECTIONS' : ''}
      ${WET_MASK_GLSL}
      ${WET_GUTTER_GLSL}
      #ifdef WET_REFLECTIONS
      uniform vec3 uWetSky, uHeadPos, uHeadAxis;
      uniform float uHeadI;

      // The chase camera follows behind the bulb. Spread its low beam into a
      // long lobe on the film, evaluated on the actual ground, including slopes.
      float wetHeadGlare(vec3 up, vec3 viewDir, vec3 viewPosition) {
        if (uHeadI <= 0.0) return 0.0;
        vec3 axis = mat3(viewMatrix) * uHeadAxis;
        axis = normalize(axis - up * dot(axis, up));
        vec3 delta = viewPosition - (viewMatrix * vec4(uHeadPos, 1.0)).xyz;
        float along = dot(delta, axis);
        if (along < 1.0 || along > 33.0) return 0.0;
        float width = 0.38 + 0.048 * along;
        float across = abs(dot(delta, cross(axis, up))) / width;
        float ribbon = 1.0 - smoothstep(0.08, 1.0, across);
        float reach = smoothstep(1.0, 5.5, along) * (1.0 - smoothstep(12.0, 33.0, along));
        float facing = smoothstep(0.30, 0.84, dot(viewDir, -axis));
        return uHeadI * 0.038 * ribbon * ribbon * reach * facing;
      }
      #endif`)
    .replace('#include <color_fragment>', `#include <color_fragment>
      float groundWetness = 0.0;
      float groundPuddle = 0.0;`)
    // After the surface maps and hill shader have set the dry roughness.
    .replace('#include <metalnessmap_fragment>', /* glsl */ `
      float damp = clamp(uWet * groundWetness, 0.0, 1.0);
      if (damp > 0.0) roughnessFactor = mix(roughnessFactor, min(roughnessFactor, 0.22), damp);
      #ifdef WET_REFLECTIONS
      float water = clamp(uWet * groundPuddle, 0.0, 1.0);
      if (damp > 0.0 || water > 0.0) {
        roughnessFactor = mix(roughnessFactor, 0.09, water);
        float luma = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722));
        diffuseColor.rgb = max(vec3(0.0), mix(vec3(luma), diffuseColor.rgb, 1.0 + 0.30 * damp));
        diffuseColor.rgb *= (1.0 - 0.55 * damp) * (1.0 - 0.83 * water);
        ${textured ? 'groundDetail.yz *= (1.0 - 0.72 * damp) * (1.0 - water);' : ''}
      }
      #endif
      #include <metalnessmap_fragment>`)
    .replace('#include <lights_fragment_end>', /* glsl */ `#include <lights_fragment_end>
      #ifdef WET_REFLECTIONS
      if (damp > 0.0 || water > 0.0) {
        vec3 up = viewMatrix[1].xyz;
        float grazing = 1.0 - max(0.0, dot(geometryViewDir, nonPerturbedNormal));
        float fresnel = grazing * grazing;
        reflectedLight.indirectSpecular += uWetSky * fresnel * (0.62 * damp * damp + 1.15 * water);
        float glare = wetHeadGlare(up, geometryViewDir, -vViewPosition);
        reflectedLight.directSpecular += vec3(1.0, 0.95, 0.86) * glare * max(damp * damp, water);
      }
      #endif`)
}
