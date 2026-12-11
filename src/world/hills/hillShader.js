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

  // One neighborhood covers the understory and taller crowns. Each cell can
  // supply a small dense crown or a broad emergent with a secondary lobe.
  HillSurface hillCanopy(vec3 p, vec3 base, float density, float range, float px,
                         vec3 grove, float landform) {
    float leafy = smoothstep(0.10, 0.72, density + (grove.x - 0.5) * 0.28);
    vec3 greens = canopyGreens(p.xz, grove.x) * mix(1.0, landform, 1.0 - uNight);
    vec3 forest = greens;
    vec3 bump = vec3(-grove.y, 0.0, -grove.z) * 0.045;
    const float spacing = 11.0;
    const mat2 turn = mat2(0.83, 0.56, -0.56, 0.83);
    float lod = (1.0 - smoothstep(2.2, 6.8, px)) * (1.0 - smoothstep(1400.0, 2400.0, range));
    if (uHillDetail > 0.0 && leafy > 0.0 && lod > 0.0) {
      vec2 q = turn * (p.xz + grove.yz * 1.8) / spacing;
      vec2 cell = floor(q - 0.5);
      vec2 sun = turn * canopySunXZ();
      vec2 acrossSun = vec2(-sun.y, sun.x);
      float top = 0.0, tone = 0.0, shadow = 0.0, seed = 0.0;
      vec2 crownNormal = vec2(0.0);
      for (int i = 0; i < 4; i++) {
        vec2 id = cell + vec2(float(i % 2), float(i / 2));
        vec3 rnd = hillHash(id + 21.0);
        vec2 local = q - id - 0.5;
        float edge = 1.0 - smoothstep(0.81, 1.0, max(abs(local.x), abs(local.y)));
        float radius = mix(0.35, 0.81, rnd.z * rnd.z);
        vec2 d = (local - (rnd.xy - 0.5) * 0.64) / radius;
        vec2 side = (d - (rnd.yx - 0.5) * 1.35) * 1.48;
        float cap = max(0.0, 1.0 - dot(d, d));
        float lobe = max(0.0, 1.0 - dot(side, side));
        float height = (0.62 + 0.73 * rnd.z) * edge;
        float h = (cap * cap + 0.42 * lobe * lobe) * height;
        if (h > top) {
          top = h;
          crownNormal = (d * cap + side * lobe * 0.62) * (height * 2.75);
          tone = max(cap, lobe * 0.63);
          seed = fract(rnd.x * 17.13 + rnd.y * 11.59);
        }
        float downSun = -dot(d, sun);
        float shade = smoothstep(0.0, 0.57, downSun) * (1.0 - smoothstep(0.76, 1.75, downSun));
        shade *= 1.0 - smoothstep(0.28, 0.88, abs(dot(d, acrossSun)));
        shadow = max(shadow, shade * height);
      }
      crownNormal = transpose(turn) * crownNormal;
      float rim = smoothstep(0.07, 0.40, tone);
      float shade = smoothstep(0.14, 0.90, shadow - top * 0.6);
      vec3 tint = canopyTint(greens, seed, rim, 0.9 * (1.0 - uNight));
      tint *= canopyLight(crownNormal) * (0.69 + 0.31 * rim) * (1.0 - 0.43 * shade);
      forest = mix(forest, tint, lod);
      bump += vec3(crownNormal.x, 0.0, crownNormal.y) * (0.16 * leafy * lod);
    }
    vec3 scrub = base * (0.83 + 0.30 * grove.x) * mix(1.0, 0.55, uNight);
    return HillSurface(mix(scrub, canopyNight(forest), leafy), bump, 0.96);
  }

  const vec3 SHEET_AXIS = vec3(0.010, 0.042, -0.013);

  float graniteSheets(vec3 p, float grove) {
    return dot(p, SHEET_AXIS) + grove * 1.35;
  }

  HillSurface hillGranite(vec3 p, vec3 n, vec3 dx, vec3 dy, float footprint, vec3 grove, float sheets) {
    vec3 rock = mix(vec3(0.20, 0.194, 0.183), vec3(0.33, 0.329, 0.315), grove.x);
    if (uHillDetail <= 0.0 || uNight > 0.5 || footprint > 14.0) {
      return HillSurface(rock * mix(1.0, 0.77, uNight), vec3(0.0), 0.93);
    }

    vec3 weights = n * n;
    weights *= weights;
    weights /= dot(weights, vec3(1.0));
    // Isotropic granite grain on each plane, plus channels elongated along
    // gravity on the two cliff projections. The same weights blend their normals.
    const float grainScale = 0.092;
    vec3 q = p * grainScale;
    vec3 xGrain = vec3(0.5, 0.0, 0.0), yGrain = xGrain, zGrain = xGrain;
    if (weights.x > 0.025) xGrain = hillNoise(q.zy + 6.1);
    if (weights.y > 0.025) yGrain = hillNoise(q.xz - 8.3);
    if (weights.z > 0.025) zGrain = hillNoise(q.xy + 18.2);
    float mottling = dot(weights, vec3(xGrain.x, yGrain.x, zGrain.x));
    float grainFade = 1.0 - smoothstep(2.0, 7.0, footprint);
    float faceFade = 1.0 - smoothstep(7.0, 14.0, footprint);
    rock *= 1.0 + (mottling - 0.5) * 0.40 * grainFade;
    vec3 bump = -(weights.x * vec3(0.0, xGrain.z, xGrain.y) + weights.y * vec3(yGrain.y, 0.0, yGrain.z) +
                  weights.z * vec3(zGrain.y, zGrain.z, 0.0)) * (0.13 * grainFade);

    float lichen = smoothstep(0.48, 0.71, grove.x * 0.43 + mottling * 0.57);
    float damp = 1.0;
    float cliff = smoothstep(0.11, 0.59, 1.0 - n.y);
    if (cliff > 0.0) {
      vec2 runoffScale = vec2(0.104, 0.008);
      vec2 sideWeight = weights.xz / max(0.0001, weights.x + weights.z);
      vec2 runoff = vec2(0.5);
      if (sideWeight.x > 0.025) runoff.x = hillNoise(p.zy * runoffScale + 5.6).x;
      if (sideWeight.y > 0.025) runoff.y = hillNoise(p.xy * runoffScale - 1.3).x;
      // Extract the dark cores on each face before blending them around the dome.
      float stain = dot(sideWeight, smoothstep(vec2(0.57), vec2(0.75), runoff));
      damp -= 0.54 * stain * cliff * mix(0.52, 1.0, grainFade) * faceFade;
      vec2 margins = smoothstep(vec2(0.43), vec2(0.57), runoff) *
                     (1.0 - smoothstep(vec2(0.57), vec2(0.70), runoff));
      lichen = max(lichen, dot(sideWeight, margins) * cliff * mottling);
    }
    lichen *= grainFade;
    rock = mix(rock, vec3(0.28, 0.285, 0.168), lichen * 0.70) * damp;

    // Curved exfoliation sheets. A shallow slab rolls into a narrow lip
    // and recessed seam. Interrupt the lips where the stone weathers smooth.
    vec3 sheetGradient = SHEET_AXIS + vec3(grove.y, 0.0, grove.z) * (0.037 * 1.35);
    float sheetPx = max(abs(dot(sheetGradient, dx)), abs(dot(sheetGradient, dy)));
    float seam = fract(sheets + 0.25) - 0.25;
    float edge = max(sheetPx * 0.65, 0.026);
    float lip = smoothstep(-0.17 - edge, -0.09, seam) * (1.0 - smoothstep(-0.012, edge, seam));
    float joint = smoothstep(-0.055 - edge, 0.002, seam) * (1.0 - smoothstep(0.038, 0.07 + edge, seam));
    float slab = smoothstep(0.31, 0.67, grove.x * 0.70 + mottling * 0.30);
    slab *= (1.0 - smoothstep(0.07, 0.26, sheetPx)) * faceFade;
    bump += sheetGradient * (lip * 5.8 - joint * 3.2) * slab;
    rock *= 1.0 + slab * (0.18 * lip - 0.33 * joint);

    float roughness = mix(0.93, mix(0.87, 0.98, lichen), faceFade);
    float reliefFade = 1.0 - smoothstep(0.7, 3.0, footprint);
    if (uGroundReady_granite > 0.0 && reliefFade > 0.0) {
      // Reuse the ground's granite set at 9 m per tile. Project its world-space
      // gradients along with the UVs for correct mip selection at grazing angles.
      q = p * 0.10;
      vec3 qx = dx * 0.10, qy = dy * 0.10;
      vec4 tx = NO_GROUND_DETAIL, ty = NO_GROUND_DETAIL, tz = NO_GROUND_DETAIL;
      if (weights.x > 0.05) tx = ground_granite(GroundUV(q.zy, qx.zy, qy.zy, reliefFade), mottling);
      if (weights.y > 0.05) ty = ground_granite(GroundUV(q.xz, qx.xz, qy.xz, reliefFade), mottling);
      if (weights.z > 0.05) tz = ground_granite(GroundUV(q.xy, qx.xy, qy.xy, reliefFade), mottling);
      rock *= dot(weights, vec3(tx.x, ty.x, tz.x));
      bump += weights.x * vec3(0.0, tx.z, tx.y) + weights.y * vec3(ty.y, 0.0, ty.z) +
              weights.z * vec3(tz.y, tz.z, 0.0);
      roughness += dot(weights, vec3(tx.w, ty.w, tz.w)) * 0.6;
    }
    return HillSurface(rock, bump, roughness);
  }
`

const HILL_FRAG = /* glsl */ `
  vec3 hillBump = vec3(0.0);
  float hillRoughness = 0.0, hillAir = 0.0;
  if (hillCover > 0.005) {
    vec3 p = vHillPosition;
    float range = length(cameraPosition - p);
    vec3 hillNormal = inverseTransformDirection(vNormal, viewMatrix);
    float slope = length(hillNormal.xz) / max(0.05, hillNormal.y);
    vec3 grove = hillNoise(p.xz * 0.037 + 14.6);
    float sheets = graniteSheets(p, grove.x);
    // The mesh's smoothed slope and summit mask set the rock footprint.
    // Irregular vegetation follows the ledges near the contact.
    float contact = max((slope - 1.50) * 0.68, vHill.z - 0.98) + (grove.x - 0.5) * 0.34;
    if (uHillDetail > 0.0 && hillFootprint < 8.0 && abs(contact) < 0.25) {
      float ledge = 1.0 - smoothstep(0.07, 0.32, abs(fract(sheets + 0.25) - 0.25));
      float clumps = hillNoise(p.xz * 0.16 - 7.1).x;
      contact += ((clumps - 0.48) * 0.19 - ledge * clumps * 0.14) *
                 (1.0 - smoothstep(2.0, 8.0, hillFootprint));
    }
    float edge = mix(0.022, 0.109, smoothstep(0.7, 8.0, hillFootprint));
    float granite = smoothstep(-edge, edge, contact);
    HillSurface surface = HillSurface(diffuseColor.rgb, vec3(0.0), 0.95);
    if (granite < 1.0) {
      float landform = 1.0;
      if (uHillDetail > 0.0) {
        // Horizontal divergence of the smooth terrain normal. A convex crest
        // spreads the normals apart, while a concave gully brings them together.
        float area = hillDx.x * hillDy.z - hillDx.z * hillDy.x;
        vec2 normalDx = (hillNDx * mat3(viewMatrix)).xz;
        vec2 normalDy = (hillNDy * mat3(viewMatrix)).xz;
        float trace = dot(normalDx, vec2(hillDy.z, -hillDy.x)) + dot(normalDy, vec2(-hillDx.z, hillDx.x));
        float curvature = trace * area / max(area * area, 0.00001);
        landform += 0.19 * clamp(curvature * 44.0, -1.0, 1.0);
      }
      float canopyPx = max(length(hillDx.xz), length(hillDy.xz));
      surface = hillCanopy(p, surface.color, vHill.y / max(0.005, vHill.x), range, canopyPx, grove, landform);
    }
    if (granite > 0.0) {
      HillSurface rock = hillGranite(p, hillNormal, hillDx, hillDy, hillFootprint, grove, sheets);
      surface.color = mix(surface.color, rock.color, granite);
      surface.bump = mix(surface.bump, rock.bump, granite);
      surface.roughness = mix(surface.roughness, rock.roughness, granite);
    }
    diffuseColor.rgb = mix(diffuseColor.rgb, surface.color, hillCover);
    hillBump = surface.bump * hillCover;
    hillRoughness = (surface.roughness - 0.95) * hillCover;
    hillAir = hillHaze(range, hillNormal) * hillCover;
  }
`

// Called after patchGroundShader, which declares the shared granite sampler.
/** 1 enables individual crowns and rock relief, 0 uses averaged tones (Low, set by App.jsx from quality.js). */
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
      vec3 hillNDx = vec3(0.0), hillNDy = vec3(0.0);
      // Take derivatives before terrain paint or material branches diverge.
      if (uHillDetail > 0.0) {
        hillNDx = dFdx(vNormal);
        hillNDy = dFdy(vNormal);
      }
    `)
    // The terrain's paint and paving reduce hillCover before the material is mixed in.
    .replace('#include <alphamap_fragment>', '#include <alphamap_fragment>\n' + HILL_FRAG)
    .replace('#include <roughnessmap_fragment>', /* glsl */ `#include <roughnessmap_fragment>
      roughnessFactor += hillRoughness;
    `)
    .replace('#include <opaque_fragment>', /* glsl */ `if (hillAir > 0.0) outgoingLight = hillAirlight(outgoingLight, hillAir);
      #include <opaque_fragment>
    `)
    .replace('#include <normal_fragment_maps>', /* glsl */ `#include <normal_fragment_maps>
      if (hillCover > 0.005) {
        vec3 bump = mat3(viewMatrix) * hillBump;
        normal = normalize(normal + bump - dot(normal, bump) * normal);
      }
    `)
}
