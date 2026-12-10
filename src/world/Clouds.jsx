import { useEffect, useMemo } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { SUN_DIR, SUN_COLOR, HORIZON, ZENITH, FOG_COLOR, FOG, NIGHT, onTimeChange } from './env.js'
import { planClouds, cloudShift, CLOUDS } from './clouds.js'
import { mulberry32 } from './terrain.js'

// The clouds (clouds.js), each puff a soft billboard facing the camera, lit
// in the fragment shader as part of its heap: a round puff's own shading
// blended with the way it faces out of the cloud, warm where the low sun
// strikes, blue-grey underneath where the heap shades itself, warm bounce
// light (the city's glow at night) on the undersides, a bright rim on the thin
// edges looking toward the sun. Lumpy edges and inner texture from a tiling
// noise; flat bases cut at the cloud's base height; fogged into the haze like
// everything else. They drift east on the wind round a field centred on the
// camera (fading out at its edge), and are re-sorted back to front now and
// then so they blend over each other properly. One draw call, no shadows.

const VERT = /* glsl */ `
  attribute vec4 aPuff;   // centre, radius
  attribute vec4 aCloud;  // drift (x), base, top, the puff's seed
  attribute vec4 aNorm;   // the outward direction from the heart of the cloud, thin
  varying vec2 vUv;
  varying vec3 vWorld;
  varying vec3 vOut;
  varying vec4 vCloud;
  varying float vThin;
  void main() {
    vec3 c = aPuff.xyz;
    c.x += aCloud.x;
    vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
    vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
    vec3 world = c + (right * position.x + up * position.y) * aPuff.w * 1.3;
    vUv = position.xy;
    vWorld = world;
    vOut = aNorm.xyz;
    vThin = aNorm.w;
    vCloud = aCloud;
    gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
  }
`
const FRAG = /* glsl */ `
  uniform sampler2D uNoise;
  uniform vec3 uSunDir, uSun, uHorizon, uZenith, uFogColor;
  uniform float uNight, uFogNear, uFogFar, uCamX, uWrap;
  varying vec2 vUv;
  varying vec3 vWorld;
  varying vec3 vOut;
  varying vec4 vCloud;
  varying float vThin;
  float tex(vec2 p) { return texture2D(uNoise, p).r; }
  void main() {
    float r2 = dot(vUv, vUv);
    if (r2 > 1.0) discard;
    float seed = vCloud.w;
    // the noise turned and moved per puff, so no two puffs share an outline
    float a = seed * 2.4;
    vec2 q = mat2(cos(a), sin(a), -sin(a), cos(a)) * vUv;
    float n1 = tex(q * 0.3 + seed * 0.37);
    float n2 = tex(q * 0.7 + seed * 0.61 + 0.37);
    float n3 = tex(q * 1.6 + seed * 0.83 + 0.71);
    // billows: the cauliflower edge of a cumulus, lumps on lumps
    float n4 = tex(q * 3.4 + seed * 0.29 + 0.13);
    float billow = n1 * 0.44 + n2 * 0.3 + n3 * 0.17 + n4 * 0.09;
    float ball = sqrt(1.0 - r2);
    // (the ball's own edge pushed out and broken up by the billows, so no puff shows as a disc)
    float dens = pow(ball, 0.6) * 1.1 + (billow - 0.5) * 1.9 - 0.42 - vThin * 0.3;
    // crisp tops, softer bases and wisps
    float base = vCloud.y, top = vCloud.z;
    float h = clamp((vWorld.y - base) / max(1.0, top - base), 0.0, 1.0);
    float soft = mix(0.5, 0.14, smoothstep(0.15, 0.7, h)) + vThin * 0.3;
    float alpha = smoothstep(0.0, soft, dens);
    // flat bottom at the cloud's base
    alpha *= smoothstep(base - 6.0, base + 14.0, vWorld.y);
    // fading out at the edge of the field they drift round in
    alpha *= 1.0 - smoothstep(uWrap * 0.42, uWrap * 0.5, abs(vWorld.x - uCamX));
    alpha *= 1.0 - vThin * 0.4;
    if (alpha < 0.004) discard;

    // the puff's own roundness (in view space, then to the world), bumped by its billows, and the heap's
    vec2 bump = vec2(tex(q * 0.7 + seed * 0.61 + vec2(0.37 + 0.02, 0.37)) - n2, tex(q * 0.7 + seed * 0.61 + vec2(0.37, 0.37 + 0.02)) - n2);
    vec3 nView = normalize(vec3(vUv * 0.9 - bump * 4.0, ball + 0.3));
    vec3 nPuff = normalize((vec4(nView, 0.0) * viewMatrix).xyz);
    vec3 N = normalize(nPuff * 0.22 + vOut); // lit mostly as part of the heap, so the puffs merge into one cloud
    float sunI = mix(1.0, 0.22, uNight);
    // facing the sun, and how far up the heap (the base sits in the heap's own shadow)
    float lit = pow(clamp(dot(N, uSunDir) * 0.6 + 0.4, 0.0, 1.0), 1.8);
    float up = smoothstep(0.0, 0.85, h);
    float shadow = mix(0.14, 1.0, up) * mix(0.4, 1.0, lit) * (0.9 + 0.1 * billow);
    // the light: warm sun on the tops, the sky's blue-violet in the shade, the ground's warmth underneath
    vec3 sky = mix(uHorizon, uZenith, clamp(0.45 + 0.45 * N.y, 0.0, 1.0));
    vec3 cool = mix(uZenith * 1.25 + vec3(0.2, 0.18, 0.22), vec3(0.09, 0.1, 0.15), uNight);
    vec3 shade = mix(cool, sky, 0.4);
    vec3 col = uSun * (2.2 * sunI) * lit * shadow + shade * (0.42 + 0.22 * N.y);
    col += mix(vec3(0.2, 0.12, 0.08), vec3(0.12, 0.065, 0.035), uNight) * (1.0 - up) * (0.5 + 0.5 * max(-N.y, 0.0));
    // looking toward the sun: light scattered forward through the whole cloud, and the silver lining on its
    // outer edge (where the heap's outward direction is side-on to the view), not round every puff inside it
    vec3 V = normalize(vWorld - cameraPosition);
    float toward = max(dot(V, uSunDir), 0.0);
    float edge = 1.0 - smoothstep(0.0, soft * 1.6, dens);
    float outer = pow(1.0 - abs(dot(vOut, V)), 2.0);
    col += uSun * sunI * (pow(toward, 3.0) * (0.3 + 0.3 * up) + pow(toward, 6.0) * edge * outer * 3.0);
    // the haze
    float fog = clamp((length(vWorld - cameraPosition) - uFogNear) / (uFogFar - uFogNear), 0.0, 1.0);
    col = mix(col, uFogColor, fog * fog * (3.0 - 2.0 * fog));
    gl_FragColor = vec4(col, alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`

/** A tiling value-noise texture, a few octaves summed, 0..1. */
function noiseTexture(size = 128) {
  const rnd = mulberry32(4242)
  const octave = (cells) => {
    const g = Array.from({ length: cells * cells }, () => rnd())
    const at = (i, j) => g[(((j % cells) + cells) % cells) * cells + (((i % cells) + cells) % cells)]
    return (x, y) => {
      const fx = (x / size) * cells, fy = (y / size) * cells
      const i = Math.floor(fx), j = Math.floor(fy)
      let u = fx - i, v = fy - j
      u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v)
      return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v
    }
  }
  const octaves = [[4, 0.5], [8, 0.25], [16, 0.15], [32, 0.1]].map(([c, w]) => [octave(c), w])
  const data = new Uint8Array(size * size * 4)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let v = 0
      for (const [f, w] of octaves) v += f(x, y) * w
      const k = (y * size + x) * 4
      data[k] = data[k + 1] = data[k + 2] = Math.round(Math.min(1, Math.max(0, (v - 0.5) * 1.6 + 0.5)) * 255)
      data[k + 3] = 255
    }
  }
  const tex = new THREE.DataTexture(data, size, size)
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping
  tex.magFilter = THREE.LinearFilter
  tex.minFilter = THREE.LinearMipmapLinearFilter
  tex.generateMipmaps = true
  tex.needsUpdate = true
  return tex
}

const RESORT = 0.3 // seconds between sorts

export default function Clouds() {
  const built = useMemo(() => {
    const { clouds, puffs } = planClouds()
    const n = puffs.length
    const geo = new THREE.InstancedBufferGeometry()
    const quad = new THREE.PlaneGeometry(2, 2)
    geo.index = quad.index
    geo.setAttribute('position', quad.attributes.position)
    const aPuff = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4).setUsage(THREE.DynamicDrawUsage)
    const aCloud = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4).setUsage(THREE.DynamicDrawUsage)
    const aNorm = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4).setUsage(THREE.DynamicDrawUsage)
    geo.setAttribute('aPuff', aPuff)
    geo.setAttribute('aCloud', aCloud)
    geo.setAttribute('aNorm', aNorm)
    geo.instanceCount = n
    const uniforms = {
      uNoise: { value: noiseTexture() },
      uSunDir: { value: SUN_DIR }, uSun: { value: SUN_COLOR }, uHorizon: { value: HORIZON }, uZenith: { value: ZENITH },
      uFogColor: { value: FOG_COLOR }, uFogNear: { value: FOG.near }, uFogFar: { value: FOG.far },
      uNight: NIGHT, uCamX: { value: 0 }, uWrap: { value: CLOUDS.wrap },
    }
    const material = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms, transparent: true, depthWrite: false })
    const mesh = new THREE.Mesh(geo, material)
    mesh.frustumCulled = false
    mesh.renderOrder = 3
    const order = puffs.map((_, i) => i)
    const dist = new Float32Array(n)
    return { mesh, geo, uniforms, clouds, puffs, order, dist, attrs: { aPuff, aCloud, aNorm }, timer: 0, time: 0 }
  }, [])

  useEffect(() => {
    if (!import.meta.env.DEV) return
    window.__clouds = built
    return () => { delete window.__clouds }
  }, [built])
  useEffect(() => onTimeChange(() => {
    built.uniforms.uFogNear.value = FOG.near
    built.uniforms.uFogFar.value = FOG.far
  }), [built])
  useEffect(() => () => { built.geo.dispose(); built.mesh.material.dispose(); built.uniforms.uNoise.value.dispose() }, [built])

  useFrame(({ camera }, dt) => {
    const b = built
    b.time += Math.min(dt, 0.1)
    b.uniforms.uCamX.value = camera.position.x
    b.timer -= dt
    if (b.timer > 0) return
    b.timer = RESORT
    // drift each cloud as one, then sort the puffs far to near
    const shifts = b.clouds.map((c) => cloudShift(c.x, b.time, camera.position.x))
    const cx = camera.position.x, cy = camera.position.y, cz = camera.position.z
    for (let i = 0; i < b.puffs.length; i++) {
      const p = b.puffs[i]
      b.dist[i] = (p.x + shifts[p.cloud] - cx) ** 2 + (p.y - cy) ** 2 + (p.z - cz) ** 2
    }
    b.order.sort((i, j) => b.dist[j] - b.dist[i])
    const { aPuff, aCloud, aNorm } = b.attrs
    for (let k = 0; k < b.order.length; k++) {
      const p = b.puffs[b.order[k]], c = b.clouds[p.cloud]
      aPuff.array.set([p.x, p.y, p.z, p.r], k * 4)
      aCloud.array.set([shifts[p.cloud], c.base, c.top, p.seed], k * 4)
      aNorm.array.set([p.nx, p.ny, p.nz, p.thin], k * 4)
    }
    aPuff.needsUpdate = aCloud.needsUpdate = aNorm.needsUpdate = true
  })

  return <primitive object={built.mesh} />
}
