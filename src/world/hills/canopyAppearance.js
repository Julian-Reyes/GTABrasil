// Shared linear-space forest palette for the ground shader and the skyline crowns.
export const CANOPY_GLSL = /* glsl */ `
  uniform float uNight;
  uniform vec3 uSunDir;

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

  vec3 canopyGreens(vec2 xz, float grove) {
    float stand = hillNoise(xz * 0.0085 + vec2(51.4, -32.1)).x;
    float young = smoothstep(0.19, 0.81, mix(stand, grove, 0.32));
    vec3 green = mix(vec3(0.016, 0.048, 0.031), vec3(0.091, 0.145, 0.036), young);
    return green * mix(0.79, 1.19, grove);
  }

  float hillHaze(float range, vec3 slopeNormal) {
    float sunlit = smoothstep(0.06, 0.68, dot(slopeNormal, uSunDir));
    return smoothstep(600.0, 3400.0, range) * mix(0.48, 0.25, sunlit) * (1.0 - uNight);
  }

  vec3 hillAirlight(vec3 lit, float haze) {
    float luma = dot(lit, vec3(0.2126, 0.7152, 0.0722));
    vec3 air = vec3(0.050, 0.077, 0.111);
    return mix(lit, air + luma * vec3(0.64, 0.71, 0.79), haze);
  }

  vec3 canopyTint(vec3 green, float seed, float detail, float bloom) {
    vec3 species = mix(vec3(0.62, 0.89, 1.24), vec3(1.38, 1.12, 0.65), fract(seed * 5.71));
    vec3 tint = green * species * mix(0.65, 1.32, fract(seed * 8.37));
    if (seed > 0.993) {
      tint = mix(tint, vec3(0.53, 0.345, 0.038), bloom); // yellow ipê
    } else if (seed > 0.980) {
      tint = mix(tint, vec3(0.257, 0.075, 0.322), bloom); // purple quaresmeira
    } else if (seed > 0.975) {
      tint = mix(tint, vec3(0.42, 0.113, 0.195), bloom); // pink blossoms
    } else if (seed > 0.943) {
      tint = mix(tint, vec3(0.103, 0.133, 0.117), 0.60); // grey-green foliage
    }
    return mix(green, tint, detail);
  }

  vec2 canopySunXZ() {
    return normalize(uSunDir.xz);
  }

  float canopyLight(vec2 normalXZ) {
    float facing = clamp(dot(normalXZ, canopySunXZ()), -0.8, 0.8);
    return 1.0 + facing * mix(0.48, 0.22, uNight);
  }

  vec3 canopyNight(vec3 color) {
    vec3 moonlit = min(color, vec3(0.076, 0.116, 0.134)) * vec3(0.066, 0.083, 0.113);
    return mix(color, moonlit, uNight);
  }
`
