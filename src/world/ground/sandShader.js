// Visual scales are in world metres. Uncorrelated layers keep the streamed
// sand's ripples from lining up, and the same micro relief works without KTX2.
export const SAND_DETAIL_GLSL = /* glsl */ `
  vec4 beachGrain(GroundUV uv, float pixel, float macro, float damp, float scuff, float along) {
    vec2 p = uv.point;
    float dry = 1.0 - damp;
    float detail = 1.0 - smoothstep(0.055, 0.19, pixel);
    vec4 sand = NO_GROUND_DETAIL;
    if (detail <= 0.0) return sand;

    if (uGroundReady_sand > 0.0) {
      const mat2 turn = mat2(0.6, 0.8, -0.8, 0.6);
      vec4 fine = ground_sand(uv, macro);
      GroundUV coarseUV = GroundUV(turn * p * 0.46 + vec2(13.2, 37.1),
                                   turn * uv.dx * 0.46, turn * uv.dy * 0.46, uv.fade);
      vec4 coarse = ground_sand(coarseUV, 1.0 - macro);
      coarse.yz = transpose(turn) * coarse.yz;
      sand = mix(fine, coarse, mix(0.22, 0.54, macro));
      sand.x = 1.0 + (sand.x - 1.0) * mix(0.48, 0.78, dry);
      sand.yz *= mix(0.16, 0.66, dry);
    }

    // Broad, intermittent ripples curve around patches of loose and scuffed sand.
    float drift = vn(p * 0.61);
    float wave = dot(p, vec2(12.0, 19.0)) + drift * 6.5 + sin(along * 0.17);
    float wind = detail * dry * (1.0 - 0.88 * scuff) * smoothstep(0.30, 0.79, drift);
    float ridge = sin(wave);
    sand.x *= 1.0 + 0.026 * ridge * wind;
    sand.yz += vec2(0.022, 0.035) * cos(wave) * wind;

    // Small clumps and shallow scoops become stronger around the beach furniture.
    float lump = vn(p * 7.5);
    float kicked = detail * dry * scuff;
    sand.x *= 1.0 + (lump - 0.5) * ((0.05 + 0.05 * dry) * detail + 0.16 * kicked);
    sand.yz += vec2(lump - 0.5, vn(p * 9.3 + 17.0) - 0.5) * (0.036 * detail + 0.14 * kicked);

    float grit = 1.0 - smoothstep(0.013, 0.047, pixel);
    if (grit > 0.0) {
      // Individual grains at two sizes, muted and flattened where water packed them.
      float fleck = h12(floor(p * 38.0));
      vec2 cell = floor(p * 91.0);
      float grain = h12(cell);
      sand.x *= 1.0 + grit * mix(0.46, 1.0, dry)
               * ((fleck - 0.5) * 0.21 + (grain - 0.5) * 0.20);
      sand.yz += grit * mix(0.035, 0.11, dry) * (vec2(grain, h12(cell + 19.4)) - 0.5);
      // Rare smoother facets catch a small glint under grazing light.
      sand.w -= 0.39 * dry * grit * (1.0 - smoothstep(0.0, 0.0085, pixel))
               * smoothstep(0.986, 0.999, grain);

      vec2 tile = floor(p * 2.3);
      float seed = h12(tile + 8.3);
      if (seed > 0.91) {
        vec2 q = fract(p * 2.3) - (0.21 + 0.58 * vec2(h12(tile - 8.7), h12(tile + 5.9)));
        q = vec2(q.x + (seed - 0.95) * 16.0 * q.y, q.y);
        float shard = max(abs(q.x) * 10.0 + q.y * 4.2, abs(q.y) * 12.0);
        float shell = 1.0 - smoothstep(0.20, 0.33 + pixel * 7.0, shard);
        sand.x += shell * grit * 0.23;
        sand.yz += q * shell * grit * 1.9;
      }
    }
    return sand;
  }
`
