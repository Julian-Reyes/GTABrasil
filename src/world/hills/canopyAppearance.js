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

  vec3 canopyGreens(vec2 xz, float grove, float distanceToEye) {
    float stand = hillNoise(xz * 0.0085 + vec2(51.4, -32.1)).x;
    float young = smoothstep(0.22, 0.76, mix(stand, grove, 0.24));
    vec3 green = mix(vec3(0.015, 0.043, 0.024), vec3(0.070, 0.132, 0.034), young);
    green *= mix(0.84, 1.15, grove);
    // Humid air cools the hills and compresses contrast while leaving broad stands visible.
    float air = smoothstep(350.0, 2750.0, distanceToEye);
    vec3 blue = vec3(0.059, 0.100, 0.114) * mix(0.75, 1.24, young);
    return mix(green, blue, air * 0.78 * (1.0 - uNight));
  }

  vec3 canopyTint(vec3 green, float seed, float detail, float bloom) {
    vec3 species = mix(vec3(0.78, 0.94, 1.16), vec3(1.22, 1.04, 0.79), fract(seed * 5.71));
    vec3 tint = green * species * mix(0.64, 1.37, smoothstep(0.06, 0.94, seed));
    if (seed > 0.992) {
      tint = mix(tint, vec3(0.37, 0.247, 0.035), bloom); // yellow ipê
    } else if (seed > 0.984) {
      tint = mix(tint, vec3(0.155, 0.077, 0.169), bloom); // purple blossom
    } else if (seed > 0.955) {
      tint = mix(tint, vec3(0.106, 0.128, 0.111), bloom); // grey-green foliage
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
