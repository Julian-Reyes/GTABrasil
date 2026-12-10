import { NIGHT, SUN_DIR } from '../env.js'

const HILL_FUNCS = /* glsl */ `
  uniform float uNight;
  uniform vec3 uSunDir;
  uniform float uHillDetail;
  varying vec3 vHillPosition;
  varying vec3 vHill;

  struct HillSurface {
    vec3 color;
    vec3 bump;
    float roughness;
  };

  vec3 hillHash(vec2 cell) {
    vec3 q = fract(vec3(cell.xyx) * vec3(0.1031, 0.1030, 0.0973));
    q += dot(q, q.yxz + 33.33);
    return fract((q.xxy + q.yzz) * q.zyx);
  }

  // Smooth value noise and its gradient in noise coordinates.
  vec3 hillNoise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    vec2 k = f * f * (3.0 - 2.0 * f), dk = 6.0 * f * (1.0 - f);
    float a = hillHash(i).x, b = hillHash(i + vec2(1.0, 0.0)).x;
    float c = hillHash(i + vec2(0.0, 1.0)).x, d = hillHash(i + vec2(1.0)).x;
    return vec3(mix(mix(a, b, k.x), mix(c, d, k.x), k.y),
                dk.x * mix(b - a, d - c, k.y), dk.y * mix(c - a, d - b, k.x));
  }

  HillSurface hillCanopy(vec3 p, vec3 base, float density, float footprint, vec3 grove) {
    // The canopy's broad tonal patches survive averaging out the individual crowns.
    float leafy = smoothstep(0.10, 0.72, density + (grove.x - 0.5) * 0.28);
    vec3 averageGreen = mix(vec3(0.022, 0.055, 0.019), vec3(0.052, 0.113, 0.033), grove.x);
    vec3 forest = averageGreen;
    vec3 bump = vec3(-grove.y, 0.0, -grove.z) * 0.07;
    float lod = (1.0 - smoothstep(1.2, 5.0, footprint)) * uHillDetail; // (no crowns on Low: quality.js)
    if (leafy > 0.0 && lod > 0.0) {
      // Jittered cells contain overlapping, rounded crowns. A tight bound on
      // the jitter and crown radius allows a four-cell search around the pixel.
      // The rotated cells and drifting growth centres break up rows on a slope.
      const mat2 turn = mat2(0.83, 0.56, -0.56, 0.83);
      vec2 q = turn * (p.xz + p.y * vec2(0.18, -0.12)) / 5.0;
      q += (grove.yz * 0.16 + grove.x * vec2(0.32, -0.29));
      vec2 cell = floor(q - 0.5);
      vec2 crownSlope = vec2(0.0);
      float top = 0.0, next = 0.0, seed = 0.5;
      for (int i = 0; i < 4; i++) {
        vec2 id = cell + vec2(float(i % 2), float(i / 2));
        vec3 rnd = hillHash(id + 21.0);
        vec2 offset = q - id - mix(vec2(0.28), vec2(0.72), rnd.xy);
        float radius = mix(0.43, 0.72, rnd.z);
        float cap = max(0.0, 1.0 - dot(offset, offset) / (radius * radius));
        float height = cap * cap * mix(0.76, 1.18, rnd.x);
        if (height > top) {
          next = top;
          top = height;
          crownSlope = offset * (cap * mix(0.9, 1.35, rnd.x) / (radius * radius));
          seed = fract(rnd.y * 7.13 + rnd.z * 13.91);
        } else {
          next = max(next, height);
        }
      }
      // Small overlaps and the spaces between trees both retain shade.
      float gap = smoothstep(0.008, 0.24, top - next * 0.68);
      vec2 crownWorld = transpose(turn) * crownSlope;
      float crownLight = clamp(dot(crownWorld, uSunDir.xz), -0.65, 0.65);
      vec3 tint = mix(averageGreen * 0.67, averageGreen * vec3(1.58, 1.44, 1.16), smoothstep(0.05, 0.98, seed));
      // A few of the tallest crowns carry a yellow ipê bloom.
      if (seed > 0.984) tint = mix(tint, vec3(0.39, 0.275, 0.038), 0.84);
      tint *= mix(0.55, 1.05, gap) * (1.0 + crownLight * mix(0.61, 0.21, uNight));
      forest = mix(forest, tint, lod);
      bump += vec3(crownWorld.x, 0.0, crownWorld.y) * (0.19 * lod * leafy);
    }
    vec3 color = mix(base * (0.83 + 0.3 * grove.x), forest, leafy);
    color *= mix(1.0, mix(0.76, 0.48, leafy), uNight);
    return HillSurface(color, bump, 0.96);
  }

  HillSurface hillGranite(vec3 p, vec3 n, vec3 dx, vec3 dy, float footprint, vec3 grove) {
    vec3 weights = n * n;
    weights *= weights;
    weights /= dot(weights, vec3(1.0));
    // Blended cliff-side projections stretch the stains down world Y,
    // so they follow gravity on either face of a buttress.
    vec2 runoffScale = vec2(0.075, 0.007);
    vec3 sideX = hillNoise(p.zy * runoffScale + 5.6);
    vec3 sideZ = hillNoise(p.xy * runoffScale - 1.3);
    float runoff = mix(sideX.x, sideZ.x, weights.z / max(0.0001, weights.x + weights.z));
    float stain = smoothstep(0.47, 0.79, runoff) * smoothstep(0.18, 0.68, 1.0 - n.y);
    float flake = hillNoise(vec2(p.x + p.z * 0.6, p.y) * vec2(0.029, 0.053)).x;
    float lichen = smoothstep(0.55, 0.77, grove.x * 0.42 + flake * 0.58);
    vec3 rock = mix(vec3(0.16, 0.167, 0.173), vec3(0.34, 0.346, 0.343), flake);
    rock = mix(rock, vec3(0.285, 0.29, 0.188), lichen * 0.65) * (1.0 - 0.58 * stain);

    // Procedural mineral relief remains when the streamed maps are absent.
    // Fade the small chips before they become subpixel.
    float reliefFade = 1.0 - smoothstep(0.7, 3.0, footprint);
    vec3 bump = -vec3(sideZ.y, 0.0, sideX.y) * 0.07 * (weights.x + weights.z);
    if (reliefFade > 0.0) {
      vec3 chips = hillNoise(p.xz * 0.87 + p.y * vec2(0.31, 0.66));
      rock *= 1.0 + (chips.x - 0.5) * 0.19 * reliefFade;
      bump -= vec3(chips.y, dot(chips.yz, vec2(0.36, 0.76)), chips.z) * (0.13 * reliefFade);
    }

    float roughness = mix(0.87, 0.98, lichen);
    if (uGroundReady_granite > 0.0 && reliefFade > 0.0) {
      // Reuse the 0.9 m CC0 granite set at 9 m per tile on the hills. Skip
      // projections with negligible weight and use explicit mip gradients.
      vec3 q = p * 0.10, qx = dx * 0.10, qy = dy * 0.10;
      vec4 tx = NO_GROUND_DETAIL, ty = NO_GROUND_DETAIL, tz = NO_GROUND_DETAIL;
      if (weights.x > 0.05) tx = ground_granite(GroundUV(q.zy, qx.zy, qy.zy, reliefFade), flake);
      if (weights.y > 0.05) ty = ground_granite(GroundUV(q.xz, qx.xz, qy.xz, reliefFade), flake);
      if (weights.z > 0.05) tz = ground_granite(GroundUV(q.xy, qx.xy, qy.xy, reliefFade), flake);
      rock *= dot(weights, vec3(tx.x, ty.x, tz.x));
      bump += weights.x * vec3(0.0, tx.z, tx.y) + weights.y * vec3(ty.y, 0.0, ty.z) +
              weights.z * vec3(tz.y, tz.z, 0.0);
      roughness += dot(weights, vec3(tx.w, ty.w, tz.w)) * 0.6;
    }
    return HillSurface(rock * mix(1.0, 0.77, uNight), bump, roughness);
  }
`

const HILL_FRAG = /* glsl */ `
  vec3 hillBump = vec3(0.0);
  float hillRoughness = 0.0;
  if (hillCover > 0.005) {
    vec3 n = inverseTransformDirection(normalize(vNormal), viewMatrix);
    float slope = length(n.xz) / max(0.05, n.y);
    vec3 grove = hillNoise(vHillPosition.xz * 0.037 + 14.6);
    // The smooth normal defines the slope, and clumps break up the rock/forest
    // boundary on a finer scale than the mesh. Summit zones can expose flat rock.
    float boundary = (grove.x - 0.5) * 0.39;
    if (hillFootprint < 6.0 && abs(max(slope, vHill.z) - 0.99) < 0.36) {
      boundary += (hillNoise(vHillPosition.xz * 0.11).x - 0.5) * 0.16 *
                  (1.0 - smoothstep(2.0, 6.0, hillFootprint));
    }
    float granite = smoothstep(0.87, 1.10, max(slope, vHill.z) + boundary);
    HillSurface surface = HillSurface(diffuseColor.rgb, vec3(0.0), 0.95);
    if (granite < 1.0) {
      surface = hillCanopy(vHillPosition, surface.color, vHill.y / max(0.005, vHill.x), hillFootprint, grove);
    }
    if (granite > 0.0) {
      HillSurface rock = hillGranite(vHillPosition, n, hillDx, hillDy, hillFootprint, grove);
      surface.color = mix(surface.color, rock.color, granite);
      surface.bump = mix(surface.bump, rock.bump, granite);
      surface.roughness = mix(surface.roughness, rock.roughness, granite);
    }
    diffuseColor.rgb = mix(diffuseColor.rgb, surface.color, hillCover);
    hillBump = surface.bump * hillCover;
    hillRoughness = (surface.roughness - 0.95) * hillCover;
  }
`

// Called after patchGroundShader, which declares the shared granite sampler.
/** 1 draws the forest's single crowns, 0 only its averaged tones (Low, set by App.jsx from quality.js). */
export const HILL_DETAIL = { value: 1 }

export function patchHillShader(shader) {
  shader.uniforms.uNight = NIGHT
  shader.uniforms.uHillDetail = HILL_DETAIL
  shader.uniforms.uSunDir = { value: SUN_DIR }
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', /* glsl */ `#include <common>
      attribute vec3 aHill;
      varying vec3 vHill;
      varying vec3 vHillPosition;
    `)
    .replace('#include <begin_vertex>', /* glsl */ `#include <begin_vertex>
      vHill = aHill;
      vHillPosition = (modelMatrix * vec4(position, 1.0)).xyz;
    `)
  shader.fragmentShader = shader.fragmentShader
    // Ground helpers must already be in scope where the hill functions are defined.
    .replace('#include <color_pars_fragment>', '#include <color_pars_fragment>\n' + HILL_FUNCS)
    .replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
      vec3 hillDx = dFdx(vHillPosition), hillDy = dFdy(vHillPosition);
      float hillFootprint = max(length(hillDx), length(hillDy));
      float hillCover = vHill.x;
    `)
    // The terrain's paint and paving reduce hillCover before the material is mixed in.
    .replace('#include <alphamap_fragment>', '#include <alphamap_fragment>\n' + HILL_FRAG)
    .replace('#include <roughnessmap_fragment>', /* glsl */ `#include <roughnessmap_fragment>
      roughnessFactor += hillRoughness;
    `)
    .replace('#include <normal_fragment_maps>', /* glsl */ `#include <normal_fragment_maps>
      if (hillCover > 0.005) {
        vec3 bump = mat3(viewMatrix) * hillBump;
        normal = normalize(normal + bump - dot(normal, bump) * normal);
      }
    `)
}
