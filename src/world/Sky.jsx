import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { SUN_DIR, HORIZON, ZENITH, SUN_COLOR, NIGHT } from './env.js'

// Gradient sky dome whose horizon colour matches the fog, with a sun disc + glow;
// at night (uNight) the moon in its place, stars, and the city's glow low over the land.
const vert = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = normalize(position);
    vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    gl_Position = p.xyww;
  }
`
const frag = /* glsl */ `
  uniform vec3 uSunDir, uHorizon, uZenith, uSun;
  uniform float uNight;
  varying vec3 vDir;
  float hash3(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
  void main() {
    vec3 d = normalize(vDir);
    float h = max(d.y, 0.0);
    vec3 col = mix(uHorizon, uZenith, pow(h, uNight > 0.5 ? 0.4 : 0.55));
    float s = max(dot(d, uSunDir), 0.0);
    if (uNight < 0.5) {
      col += uSun * pow(s, 8.0) * 0.45;           // wide glow
      col += uSun * pow(s, 60.0) * 0.8;
      col += vec3(1.0, 0.9, 0.75) * smoothstep(0.9993, 0.9997, s) * 6.0; // disc (blooms)
      // warm band just above the horizon
      col = mix(col, vec3(1.0, 0.62, 0.42), (1.0 - smoothstep(0.0, 0.12, h)) * 0.35 * (0.4 + 0.6 * pow(s, 2.0)));
    } else {
      // stars: one in a few hundred cells of a fine grid on the dome, twinkle-free, fading into the haze
      vec3 g = d * 260.0;
      vec3 cell = floor(g);
      float r = hash3(cell);
      vec3 at = vec3(hash3(cell + 1.3), hash3(cell + 2.7), hash3(cell + 4.1)) * 0.6 + 0.2;
      float star = step(0.993, r) * (1.0 - smoothstep(0.05, 0.16, length(fract(g) - at)));
      col += vec3(0.85, 0.9, 1.0) * star * (0.6 + 2.4 * fract(r * 97.0)) * smoothstep(0.04, 0.3, h);
      // the moon: a halo, then the disc with darker seas
      col += uSun * (pow(s, 30.0) * 0.18 + pow(s, 400.0) * 0.35);
      float disc = smoothstep(0.99955, 0.99968, s);
      vec3 q = d - uSunDir;
      float seas = smoothstep(0.4, 0.7, hash3(floor(q * 3000.0))) * 0.25;
      col = mix(col, vec3(1.6, 1.58, 1.5) * (1.0 - seas), disc);
      // the city's glow on the haze, low and warm, more over the land than the sea
      // (nothing right at the horizon, so it meets the fog)
      float land = 0.4 + 0.6 * smoothstep(0.3, -0.6, d.z);
      col += vec3(0.16, 0.1, 0.07) * smoothstep(0.0, 0.025, h) * (1.0 - smoothstep(0.025, 0.14, h)) * land;
    }
    if (d.y < 0.0) col = uHorizon;
    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`

export default function Sky() {
  const ref = useRef()
  const uniforms = useMemo(
    () => ({
      uSunDir: { value: SUN_DIR },
      uHorizon: { value: HORIZON },
      uZenith: { value: ZENITH },
      uSun: { value: SUN_COLOR },
      uNight: NIGHT,
    }),
    []
  )
  useFrame(({ camera }) => ref.current && ref.current.position.copy(camera.position))
  return (
    <mesh ref={ref} renderOrder={-1} frustumCulled={false}>
      <sphereGeometry args={[10000, 32, 16]} />
      <shaderMaterial
        vertexShader={vert}
        fragmentShader={frag}
        uniforms={uniforms}
        side={THREE.BackSide}
        depthWrite={false}
        fog={false}
      />
    </mesh>
  )
}
