// Pools of light on the ground under the street lamps, for night mode: one
// flat disc per lamp head, laid on the ground where its light falls and
// tilted with it, that brightens whatever ground is under it (the blend
// multiplies: dst × (1 + light)), so asphalt, mosaic and sand each stay
// themselves, only lit. Old sodium orange up the favelas, warm LED white in
// the city and along the seafront, a warmer white in the squares, floodlights
// over the beach. Medium and High draw narrow additive reflections alongside
// the pools in the same scene pass. Hidden by day.
import * as THREE from 'three'
import { NIGHT, WET, onTimeChange } from './env.js'
import { HEAD, HEAD_GLSL } from './headlight.js'
import { WET_MASK_GLSL } from './ground/wetGround.js'
import { wetReflectionsEnabled } from '../quality.js'
import { currentTraffic } from '../traffic/trafficWorld.js'
import { CAR_MODELS } from './cars/carModels.js'
import { SHOP_KIND } from './buildings.js'
import { groundAt } from './collide.js'
import { game } from '../game.js'

const LED = [1.0, 0.86, 0.66]
const SEAFRONT = [0.95, 0.9, 0.8]
const PARK = [1.0, 0.74, 0.46]
const SODIUM = [1.0, 0.55, 0.22]
const FLOOD = [0.85, 0.9, 1.0]

/**
 * Where the lamps' light lands: { x, z, r, c, k } per head, from the lamp lists
 * (each { x, z, ry }, local +z the way its arm reaches): r the pool's radius,
 * c its colour, k its strength.
 */
export function planLightPools({ streetLights = [], promenadeLamps = [], seaLamps = [], cityLamps = [], parkLamps = [], favelaLamps = [], masts = [], towers = [] }) {
  const out = []
  const at = (l, ahead, r, c, k = 1, height = 0) => out.push({ x: l.x + Math.sin(l.ry || 0) * ahead, z: l.z + Math.cos(l.ry || 0) * ahead, r, c, k, height })
  for (const l of streetLights) at(l, 2.6, 12.5, LED, 1, 7.5)
  for (const l of promenadeLamps) { at(l, 3.4, 10, SEAFRONT, 1, 8.65); at(l, -3.4, 10, SEAFRONT, 1, 8.65) }
  for (const l of cityLamps) at(l, 2.8, 10, SEAFRONT, 1, 9.25)
  for (const l of seaLamps) { at(l, 2.6, 9.5, SEAFRONT, 1, 9.25); at(l, -3.5, 8, SEAFRONT, 0.8, 9.25) }
  for (const l of parkLamps) at(l, 0, 6.5, PARK, 0.9, 3.5)
  for (const l of favelaLamps) at(l, 2.4, 8.5, SODIUM, 1.1, 6.5)
  for (const l of masts) at(l, 16, 20, FLOOD, 0.7)
  for (const l of towers) at(l, 0, 28, FLOOD, 0.75) // the Aterro's lamp towers, lighting all round
  return out
}

const UP = new THREE.Vector3(0, 1, 0)
const VEHICLE_LIGHTS = 32
const VEHICLE_RANGE = 75

// Read the storefront instances once, after the city mounts. Delivery stops
// represent only a subset of the open shops and omit whole rows of windows.
function shopGlints(scene) {
  const shops = []
  const matrix = new THREE.Matrix4(), front = new THREE.Vector3()
  scene.traverse((mesh) => {
    if (!mesh.isInstancedMesh) return
    const shop = mesh.geometry.getAttribute('aShop')
    if (!shop) return
    for (let i = 0; i < mesh.count; i++) {
      const kind = shop.getX(i)
      if (shop.getY(i) > 0.5 || kind === SHOP_KIND.garage) continue
      mesh.getMatrixAt(i, matrix)
      matrix.premultiply(mesh.matrixWorld)
      const e = matrix.elements
      const width = Math.hypot(e[0], e[1], e[2])
      front.setFromMatrixColumn(matrix, 2).normalize()
      const x = e[12] + 0.65 * front.x, z = e[14] + 0.65 * front.z
      const ground = {}
      const y = groundAt(x, z, ground)
      const c = kind === SHOP_KIND.pharmacy ? [0.87, 0.95, 1.0]
        : kind <= SHOP_KIND.bakery || kind > SHOP_KIND.garage ? [1.0, 0.73, 0.48] : [1.0, 0.84, 0.65]
      shops.push({ x, y, z, ...ground, c, height: Math.max(0.8, e[13] - y), facing: Math.atan2(front.x, front.z),
        width: THREE.MathUtils.clamp(width * 0.30, 0.62, 1.55), length: 12, gain: 0.53 })
    }
  })
  return shops
}

function updateVehicleLights(eye, positions, directions) {
  let count = 0
  const ground = { nx: 0, ny: 1, nz: 0 }
  const alpha = game.phase === 'riding' ? game.simAlpha ?? 1 : 1
  const add = (car, x, z, heading, braking) => {
    const dx = eye.x - x, dz = eye.z - z
    if (count >= VEHICLE_LIGHTS || dx * dx + dz * dz > VEHICLE_RANGE ** 2) return
    const sn = Math.sin(heading), cs = Math.cos(heading)
    const dot = dx * sn + dz * cs
    if (Math.abs(dot) < car.hl + 0.2) return
    const m = CAR_MODELS[car.model], front = dot > 0, end = front ? 1 : -1
    const length = (m.length * 0.5 + 0.02) * end
    const width = m.width * 0.5 - (front ? 0.24 : 0.22)
    const y = groundAt(x, z, ground)
    for (const side of [-width, width]) {
      const ox = sn * length + cs * side, oz = cs * length - sn * side
      const base = y - (ground.nx * ox + ground.nz * oz) / Math.max(0.25, ground.ny)
      positions[count].set(x + ox, base + 0.12, z + oz, front ? 1 : braking ? -2 : -1)
      directions[count].set(sn * end, cs * end, ground.nx, ground.nz)
      count++
    }
  }
  const player = game.car
  if (player?.alive) {
    const p = player.render(alpha, {})
    add(player, p.x, p.z, p.heading, player.braking || player.speed < -0.3)
  }
  for (const car of currentTraffic()?.vehicles ?? []) {
    if (count === VEHICLE_LIGHTS) break
    if (car.kind !== 'car' || Math.abs(eye.x - car.x) > VEHICLE_RANGE || Math.abs(eye.z - car.z) > VEHICLE_RANGE) continue
    const dh = car.heading - car.ph
    const heading = car.ph + Math.atan2(Math.sin(dh), Math.cos(dh)) * alpha
    add(car, THREE.MathUtils.lerp(car.px, car.x, alpha), THREE.MathUtils.lerp(car.pz, car.z, alpha), heading, car.braking || car.speed < 0.3)
  }
  return count
}

function wetStreakMesh(pools, shops) {
  const lamps = pools.filter((p) => p.height > 0).map((p) => ({
    ...p, width: p.height > 5 ? 1.12 : 0.85, length: Math.min(21, p.r * 1.6), gain: 0.92 * p.k,
  }))
  const staticCount = lamps.length + shops.length
  const positions = Array.from({ length: VEHICLE_LIGHTS }, () => new THREE.Vector4())
  const directions = Array.from({ length: VEHICLE_LIGHTS }, () => new THREE.Vector4())
  const geometry = new THREE.PlaneGeometry(2, 2)
  const material = new THREE.ShaderMaterial({
    uniforms: { uWet: WET, uStaticCount: { value: staticCount }, uVehicleLight: { value: positions }, uVehicleDirection: { value: directions } },
    vertexShader: /* glsl */ `
      uniform int uStaticCount;
      uniform vec4 uVehicleLight[${VEHICLE_LIGHTS}], uVehicleDirection[${VEHICLE_LIGHTS}];
      attribute vec4 aReflection; // source height, half width, gain, directional
      varying vec2 vP, vXZ;
      flat varying vec3 vCol;
      flat varying vec2 vStreak; // peak, gain
      void main() {
        mat4 basis = modelMatrix * instanceMatrix;
        vec3 origin = basis[3].xyz;
        vec3 up = normalize(basis[1].xyz);
        vec3 forward = normalize(basis[2].xyz);
        float reach = length(basis[0].xyz);
        vec4 source = aReflection;
        vCol = instanceColor;
        int carLight = gl_InstanceID - uStaticCount;
        if (carLight >= 0) {
          vec4 light = uVehicleLight[carLight], dir = uVehicleDirection[carLight];
          origin = light.xyz;
          up = vec3(dir.z, sqrt(max(0.0, 1.0 - dot(dir.zw, dir.zw))), dir.w);
          forward = normalize(vec3(dir.x, -dot(dir.xy, up.xz) / max(0.25, up.y), dir.y));
          bool front = light.w > 0.0;
          reach = front ? 12.0 : 9.5;
          vCol = front ? vec3(1.0, 0.96, 0.88) : vec3(1.0, 0.026, 0.012);
          source = vec4(front ? 0.66 : 0.85, front ? 0.68 : 0.57, front ? 0.95 : -0.43 * light.w, 1.0);
        }
        vec3 eye = cameraPosition - origin;
        float eyeHeight = dot(eye, up);
        vec3 plane = eye - eyeHeight * up;
        float distance = length(plane);
        float range = carLight >= 0 ? ${VEHICLE_RANGE.toFixed(1)} : 138.0;
        if (distance >= range || distance < 0.25) {
          gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
          return;
        }
        vec3 axis = plane / distance;
        float facing = source.w > 0.5 ? smoothstep(-0.07, 0.5, dot(axis, forward)) : 1.0;
        float grazing = 1.0 - 0.75 * smoothstep(0.20, 0.77, max(0.0, eyeHeight) / length(eye));
        float gain = source.z * grazing * facing * (1.0 - smoothstep(range - 24.0, range, distance));
        if (gain <= 0.0) {
          gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
          return;
        }

        // The mirror point moves toward the viewer as the lamp gets taller.
        // Spread that point into a tapering ribbon, measured in metres.
        reach = min(reach, max(3.0, 0.92 * distance));
        float peak = clamp(distance * source.x / (source.x + max(0.5, eyeHeight)) / reach, 0.17, 0.64);
        vP = vec2(position.x, position.y * 0.5 + 0.5);
        vStreak = vec2(peak, gain);
        vec3 w = origin + axis * (vP.y * reach) + cross(axis, up) * (vP.x * source.y);
        vXZ = w.xz;
        gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform float uWet;
      varying vec2 vP, vXZ;
      flat varying vec3 vCol;
      flat varying vec2 vStreak;
      ${WET_MASK_GLSL}
      void main() {
        float along = vP.y;
        float width = mix(0.46, 1.0, along);
        float ripple = (wetNoise(vXZ * 2.1) - 0.5) * 0.24;
        float across = abs(vP.x + ripple) / width;
        float ribbon = 1.0 - smoothstep(0.08, 0.92, across);
        float falloff = smoothstep(0.0, 0.14, along) * (1.0 - smoothstep(0.58, 1.0, along));
        float core = 1.0 - smoothstep(0.02, 0.46, abs(along - vStreak.x));
        float footprint = max(length(dFdx(vXZ)), length(dFdy(vXZ)));
        float film = mix(0.14, 1.0, wetPatch(vXZ, footprint));
        float glare = ribbon * ribbon * falloff * mix(0.38, 1.0, core) * film * vStreak.y;
        gl_FragColor = vec4(uWet * glare * vCol, 0.0);
      }`,
    transparent: true,
    depthWrite: false,
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneFactor,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -4,
    toneMapped: false,
  })

  const count = staticCount + VEHICLE_LIGHTS
  const mesh = new THREE.InstancedMesh(geometry, material, count)
  const reflection = new THREE.InstancedBufferAttribute(new Float32Array(count * 4), 4)
  geometry.setAttribute('aReflection', reflection)
  const dummy = new THREE.Object3D(), normal = new THREE.Vector3(), color = new THREE.Color()
  const yaw = new THREE.Quaternion()
  ;[...lamps, ...shops].forEach((p, i) => {
    normal.set(p.nx ?? 0, p.ny ?? 1, p.nz ?? 0).normalize()
    dummy.quaternion.setFromUnitVectors(UP, normal)
    if (p.facing !== undefined) dummy.quaternion.multiply(yaw.setFromAxisAngle(UP, p.facing))
    // Span small changes in grade and the deck's kerbs.
    dummy.position.set(p.x, p.y + 0.23, p.z)
    dummy.scale.set(p.length, 1, 1)
    dummy.updateMatrix()
    mesh.setMatrixAt(i, dummy.matrix)
    mesh.setColorAt(i, color.setRGB(...p.c))
    reflection.setXYZW(i, p.height, p.width, p.gain, p.facing === undefined ? 0 : 1)
  })
  const eye = new THREE.Vector3()
  mesh.count = staticCount
  mesh.frustumCulled = false
  mesh.renderOrder = 4
  mesh.onBeforeRender = (renderer, _scene, camera) => {
    if (!wetReflectionsEnabled(renderer) || WET.value <= 0) {
      mesh.count = 0
      return
    }
    eye.setFromMatrixPosition(camera.matrixWorld)
    mesh.count = staticCount + updateVehicleLights(eye, positions, directions)
    material.uniformsNeedUpdate = true
  }
  return mesh
}

/** The pools as one instanced mesh; `pools` have y and the ground's normal (nx, ny, nz) filled in. */
export function lightPoolMesh(pools) {
  const geometry = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2)
  const material = new THREE.ShaderMaterial({
    // The lamp's light over the night's ambient, in the headlight's units.
    uniforms: { uNight: NIGHT, uGain: { value: 22 }, uAmbient: { value: 0.15 }, ...HEAD },
    vertexShader: /* glsl */ `
      attribute float aStrength;
      varying vec2 vP;
      varying vec3 vCol, vW, vN;
      varying float vFade;
      void main() {
        vP = position.xz;
        vCol = instanceColor * aStrength;
        mat4 basis = modelMatrix * instanceMatrix;
        vN = normalize(basis[1].xyz);
        vec4 w = basis * vec4(position, 1.0);
        vW = w.xyz;
        vFade = 1.0 - smoothstep(380.0, 700.0, distance(w.xyz, cameraPosition));
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uNight, uGain, uAmbient, uHeadI, uHeadRange;
      uniform vec3 uHeadPos, uHeadAxis;
      uniform vec2 uHeadCone;
      varying vec2 vP;
      varying vec3 vCol, vW, vN;
      varying float vFade;
      ${HEAD_GLSL}
      float headLight() {
        if (uHeadI <= 0.0) return 0.0;
        vec3 v = vW - uHeadPos;
        float d = max(length(v), 0.001);
        float cone = smoothstep(uHeadCone.x, uHeadCone.y, dot(v / d, uHeadAxis));
        float range = d / uHeadRange;
        range = clamp(1.0 - range * range * range * range, 0.0, 1.0);
        float nl = max(dot(vN, -v / d), 0.0);
        return uHeadI * cone * range * range * nl * headShape(uHeadPos, uHeadAxis, vec3(0.0, 1.0, 0.0), vW, vN);
      }
      void main() {
        float d = length(vP);
        if (d > 1.0) discard;
        float f = 1.0 - d;
        f = f * f * (0.55 + 0.45 * f) + 0.1 * (1.0 - smoothstep(0.0, 0.35, d));
        float light = f * uGain / (1.0 + headLight() / uAmbient);
        gl_FragColor = vec4(vCol * light * vFade * uNight, 1.0);
      }`,
    transparent: true,
    depthWrite: false,
    blending: THREE.CustomBlending,
    blendSrc: THREE.DstColorFactor,
    blendDst: THREE.OneFactor,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -4,
    fog: false,
  })
  const mesh = new THREE.InstancedMesh(geometry, material, pools.length)
  const strength = new Float32Array(pools.length)
  const dummy = new THREE.Object3D(), normal = new THREE.Vector3(), color = new THREE.Color()
  pools.forEach((p, i) => {
    normal.set(p.nx ?? 0, p.ny ?? 1, p.nz ?? 0).normalize()
    dummy.quaternion.setFromUnitVectors(UP, normal)
    dummy.position.set(p.x, p.y + 0.22, p.z)
    dummy.scale.set(p.r, 1, p.r)
    dummy.updateMatrix()
    mesh.setMatrixAt(i, dummy.matrix)
    mesh.setColorAt(i, color.setRGB(...p.c))
    strength[i] = p.k
  })
  geometry.setAttribute('aStrength', new THREE.InstancedBufferAttribute(strength, 1))
  mesh.frustumCulled = false
  mesh.renderOrder = 3 // after the ground and the potholes
  let streaks
  mesh.onBeforeRender = (renderer, scene) => {
    const enabled = WET.value > 0 && wetReflectionsEnabled(renderer)
    if (enabled && !streaks) {
      streaks = wetStreakMesh(pools, shopGlints(scene))
      mesh.add(streaks)
    }
    if (streaks) streaks.visible = enabled
  }
  onTimeChange(() => { mesh.visible = NIGHT.value > 0 })
  if (import.meta.env?.DEV && typeof window !== 'undefined') window.__pools = mesh
  return mesh
}
