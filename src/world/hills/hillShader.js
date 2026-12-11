import { NIGHT, SUN_DIR } from '../env.js'
import { CANOPY_GLSL } from './canopyAppearance.js'

const HILL_FUNCS = /* glsl */ `
  ${CANOPY_GLSL}
  uniform float uHillDetail;
  varying vec3 vHillPosition;
  varying vec3 vHill;

  struct HillSurface {
    vec3 color;
    vec3 bump;
    float roughness;
  };

  struct CrownLayer {
    float height;
    float shadow;
    float seed;
    vec2 normalXZ;
  };

  CrownLayer crownLayer(vec2 q, vec2 sun, float occupancy, bool emergent) {
    vec2 cell = floor(q - 0.5);
    CrownLayer crown = CrownLayer(0.0, 0.0, 0.5, vec2(0.0));
    for (int i = 0; i < 4; i++) {
      vec2 id = cell + vec2(float(i % 2), float(i / 2));
      vec3 rnd = hillHash(id + (emergent ? 193.0 : 21.0));
      if (emergent && rnd.z > occupancy) continue;
      vec2 local = q - id - 0.5;
      // Taper the footprint before a candidate leaves the four-cell search.
      float edge = 1.0 - smoothstep(0.77, 1.0, max(abs(local.x), abs(local.y)));
      vec2 offset = local - (rnd.xy - 0.5) * 0.58;
      float size = fract(rnd.x * 5.37 + rnd.y * 13.91);
      float radius = emergent ? mix(0.43, 0.56, size) : mix(0.34, 0.63, size * size);
      vec2 d = offset / radius;
      float height = mix(0.65, 1.36, fract(rnd.z * 6.73 + rnd.x * 3.41));
      // Two offset lobes overlap the main dome. Their sizes and separation vary by tree.
      vec2 axis = vec2(rnd.z - 0.5, fract(size * 9.81) - 0.5);
      axis *= inversesqrt(max(dot(axis, axis), 0.035));
      float lobeScale = mix(1.27, 1.70, rnd.y);
      vec2 d1 = (d - axis * mix(0.48, 0.76, rnd.x)) * lobeScale;
      vec2 d2 = (d + axis * 0.29 - vec2(-axis.y, axis.x) * 0.57) * 1.55;
      vec3 cap = max(vec3(0.0), 1.0 - vec3(dot(d, d), dot(d1, d1), dot(d2, d2)));
      vec3 weight = vec3(0.62, 0.46, 0.39);
      float top = dot(cap * cap, weight) * height * edge;
      if (top > crown.height) {
        crown.height = top;
        crown.normalXZ = (d * (cap.x * weight.x) + d1 * (cap.y * weight.y * lobeScale) +
                          d2 * (cap.z * weight.z * 1.55)) * (height * edge * 2.9);
        crown.seed = fract(rnd.x * 17.13 + rnd.z * 11.59);
      }

      // Only the down-sun side of a crown can shadow the canopy below it.
      float behind = -dot(d, sun);
      float across = abs(dot(d, vec2(-sun.y, sun.x)));
      float tail = mix(1.92, 1.18, clamp(uSunDir.y, 0.0, 1.0));
      float shade = smoothstep(0.02, 0.57, behind) * (1.0 - smoothstep(0.75, tail, behind));
      shade *= 1.0 - smoothstep(0.29, 0.93, across);
      crown.shadow = max(crown.shadow, shade * height * edge);
    }
    return crown;
  }

  HillSurface hillCanopy(vec3 p, vec3 base, float density, float footprint, vec3 grove) {
    float leafy = smoothstep(0.10, 0.72, density + (grove.x - 0.5) * 0.28);
    float distanceToEye = length(cameraPosition - p);
    vec3 averageGreen = canopyGreens(p.xz, grove.x, distanceToEye);
    vec3 forest = averageGreen;
    vec3 bump = vec3(-grove.y, 0.0, -grove.z) * 0.045;
    if (leafy > 0.0 && uHillDetail > 0.0 && distanceToEye < 2500.0 && footprint < 11.0) {
      float massLod = uHillDetail * (1.0 - smoothstep(1.2, 4.4, footprint)) *
                      (1.0 - smoothstep(650.0, 1650.0, distanceToEye));
      float upperLod = uHillDetail * (1.0 - smoothstep(3.2, 11.0, footprint)) *
                       (1.0 - smoothstep(1200.0, 2500.0, distanceToEye));
      const mat2 turn = mat2(0.83, 0.56, -0.56, 0.83);
      vec2 sun = turn * canopySunXZ();
      vec2 warp = vec2(hillNoise(p.xz * 0.16 + 8.1).x, hillNoise(p.xz * 0.19 - 39.5).x) - 0.5;
      vec2 q = turn * (p.xz + warp * 3.8 + grove.yz * 1.1);
      float massHeight = 0.0;
      if (massLod > 0.0) {
        CrownLayer mass = crownLayer(q / 5.5, sun, 1.0, false);
        massHeight = mass.height;
        vec2 crownNormal = transpose(turn) * mass.normalXZ;
        float shadow = smoothstep(0.13, 0.72, mass.shadow - mass.height * 0.75);
        vec3 tint = canopyTint(averageGreen, mass.seed, smoothstep(0.01, 0.17, mass.height), 0.55);
        tint *= canopyLight(crownNormal) * (1.0 - 0.52 * shadow);
        forest = mix(forest, tint, massLod);
        bump += vec3(crownNormal.x, 0.0, crownNormal.y) * (0.12 * leafy * massLod);
      }

      // Scattered emergents rise over the small trees in loose, patchy groups.
      float occupancy = mix(0.10, 0.43, smoothstep(0.25, 0.75, grove.x));
      CrownLayer upper = crownLayer(q / 16.0 + vec2(7.2, -13.8), sun, occupancy, true);
      float crownCover = smoothstep(0.027, 0.27, upper.height) * upperLod;
      float shade = smoothstep(0.14, 0.74, upper.shadow - upper.height - massHeight * 0.31);
      forest *= 1.0 - 0.53 * shade * upperLod;
      vec2 crownNormal = transpose(turn) * upper.normalXZ;
      vec3 tint = canopyTint(averageGreen, upper.seed, 1.0, 1.0) * canopyLight(crownNormal);
      forest = mix(forest, tint, crownCover);
      bump = mix(bump, vec3(crownNormal.x, 0.0, crownNormal.y) * (0.19 * leafy), crownCover);
    }
    vec3 scrub = base * (0.83 + 0.30 * grove.x) * mix(1.0, 0.55, uNight);
    return HillSurface(mix(scrub, canopyNight(forest), leafy), bump, 0.96);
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
    // two octaves turned off the axes, so the value noise's grid doesn't print as a plaid of bands on the domes
    vec2 fp = vec2(p.x + p.z * 0.6, p.y);
    float flake = hillNoise(mat2(0.8, -0.6, 0.6, 0.8) * fp * vec2(0.031, 0.047)).x * 0.62
                + hillNoise(mat2(0.47, 0.88, -0.88, 0.47) * fp * 0.11 + 9.1).x * 0.38;
    float lichen = smoothstep(0.55, 0.77, grove.x * 0.42 + flake * 0.58);
    vec3 rock = mix(vec3(0.2, 0.205, 0.21), vec3(0.31, 0.315, 0.312), flake);
    rock = mix(rock, vec3(0.285, 0.29, 0.188), lichen * 0.65) * (1.0 - 0.42 * stain);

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
    // Rio's forest clings to slopes far steeper than most (and the map's hills are twice as steep as the
    // real ones, being squeezed sideways), so only cliffs go bare; the domes' tops come from the summit mask.
    float granite = max(smoothstep(1.3, 1.75, slope + boundary * 1.4), smoothstep(0.87, 1.10, vHill.z + boundary));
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
