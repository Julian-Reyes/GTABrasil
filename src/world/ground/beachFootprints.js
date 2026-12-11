import { DataTexture, LinearFilter, MathUtils, RedFormat, Vector2 } from 'three'
import { coastGround, SEA_LEVEL, swashHighWater } from '../coast.js'
import { coastZ } from '../terrain.js'

export const PRINT_LIFETIME = 80
const MAX_PRINTS = 8192
const TEXELS = 1024
const METRES = 40
const TEXEL = METRES / TEXELS
const NEUTRAL = 128
const REFRESH = 0.16
const WASH_LIMIT = SEA_LEVEL + 0.18 // upper bound of the swash front in coast.js
const ground = {}

// The paths are recorded in world coordinates. The small texture only contains
// the part close enough to see, with one filtered lookup in the sand shader.
export class BeachFootprints {
  constructor() {
    this.prints = []
    this.cursor = 0
    this.steps = new WeakMap()
    this.nextRefresh = -Infinity
    this.pixels = new Uint8Array(TEXELS * TEXELS).fill(NEUTRAL)
    this.texture = new DataTexture(this.pixels, TEXELS, TEXELS, RedFormat)
    this.texture.minFilter = this.texture.magFilter = LinearFilter
    this.texture.needsUpdate = true
    this.origin = new Vector2()
    this.active = { value: 0 }
    this.uniforms = {
      uFootprints: { value: this.texture },
      uFootprintOrigin: { value: this.origin },
      uFootprintsActive: this.active,
    }
  }

  record(walker, now) {
    const { x, y, z, gait, moving } = walker
    // Cheap rejection for city walkers before checking the actual beach surface.
    const coastOffset = x < -1250 || x > 1150 || y > 6 ? Infinity : z - coastZ(x)
    if (coastOffset < -85 || coastOffset > 8) {
      this.steps.delete(walker)
      return
    }
    const previous = this.steps.get(walker)
    if (!previous) {
      this.steps.set(walker, { x, z, gait })
      return
    }
    // Each half gait cycle plants one foot. Interpolate to the contact so
    // spacing remains steady when the frame rate varies.
    const first = Math.floor((previous.gait - Math.PI / 2) / Math.PI) + 1
    const last = Math.floor((gait - Math.PI / 2) / Math.PI)
    const dx = x - previous.x, dz = z - previous.z, distanceSquared = dx * dx + dz * dz
    if (moving && !walker.aiming && walker.dead == null && first <= last && last - first <= 1 && distanceSquared > 1e-6 && distanceSquared < 1) {
      const distance = Math.sqrt(distanceSquared)
      const fx = dx / distance, fz = dz / distance
      const size = walker.look.sx || 1
      for (let step = first; step <= last; step++) {
        const side = step % 2 === 0 ? 1 : -1
        const mix = (step * Math.PI + Math.PI / 2 - previous.gait) / (gait - previous.gait)
        const px = previous.x + dx * mix + (fx * 0.15 + fz * 0.105 * side) * size
        const pz = previous.z + dz * mix + (fz * 0.15 - fx * 0.105 * side) * size
        ground.sand = false
        const height = coastGround(px, pz, ground)
        if (!ground.sand || Math.abs(height - y) > 0.22 || height <= SEA_LEVEL) continue
        if (height < WASH_LIMIT && height <= swashHighWater(px, pz, now, now)) continue
        this.prints[this.cursor] = { x: px, z: pz, y: height, fx, fz, side, size, time: now }
        this.cursor = (this.cursor + 1) % MAX_PRINTS
      }
    }
    previous.x = x
    previous.z = z
    previous.gait = gait
  }

  update(x, z, now) {
    const left = Math.floor(x / 4) * 4 - METRES / 2 + 2
    const bottom = Math.floor(z / 4) * 4 - METRES / 2 + 2
    if (this.origin.x === left && this.origin.y === bottom && now < this.nextRefresh) return
    this.origin.set(left, bottom)
    this.nextRefresh = now + REFRESH
    const wasActive = this.active.value
    if (wasActive) this.pixels.fill(NEUTRAL)
    this.active.value = 0
    for (let i = 0; i < this.prints.length; i++) {
      const p = this.prints[i]
      if (!p) continue
      const age = now - p.time
      if (age >= PRINT_LIFETIME || (p.y < WASH_LIMIT && p.y <= swashHighWater(p.x, p.z, p.time, now))) {
        this.prints[i] = undefined
        continue
      }
      const px = p.x - left, pz = p.z - bottom
      if (px < 0.2 || pz < 0.2 || px > METRES - 0.2 || pz > METRES - 0.2) continue
      this.stamp(p, px, pz, 1 - MathUtils.smoothstep(age, 10, PRINT_LIFETIME))
      this.active.value = 1
    }
    if (this.active.value) this.texture.needsUpdate = true
  }

  stamp(p, x, z, strength) {
    const radius = Math.min(0.199, 0.17 * p.size)
    for (let j = Math.floor((z - radius) / TEXEL); j <= Math.floor((z + radius) / TEXEL); j++) {
      for (let i = Math.floor((x - radius) / TEXEL); i <= Math.floor((x + radius) / TEXEL); i++) {
        const dx = (i + 0.5) * TEXEL - x, dz = (j + 0.5) * TEXEL - z
        const across = (dx * p.fz - dz * p.fx) * p.side / p.size
        const along = (dx * p.fx + dz * p.fz) / p.size
        const toe = ((across - 0.011) / 0.056) ** 2 + ((along - 0.043) / 0.083) ** 2
        const heel = ((across + 0.009) / 0.039) ** 2 + ((along + 0.057) / 0.068) ** 2
        const shape = Math.min(toe, heel)
        const cup = 1 - MathUtils.smoothstep(shape, 0.23, 1.04)
        const lip = MathUtils.smoothstep(shape, 0.64, 1.03) * (1 - MathUtils.smoothstep(shape, 1.03, 1.50))
        const mark = Math.round((lip * 32 - cup * 111) * strength)
        const texel = j * TEXELS + i
        if (Math.abs(mark) > Math.abs(this.pixels[texel] - NEUTRAL)) this.pixels[texel] = NEUTRAL + mark
      }
    }
  }

  reset() {
    this.prints.length = 0
    this.steps = new WeakMap()
    this.cursor = 0
    this.pixels.fill(NEUTRAL)
    this.active.value = 0
    this.nextRefresh = -Infinity
  }
}

export const beachFootprints = new BeachFootprints()
export const BEACH_FOOTPRINTS_GLSL = /* glsl */ `
  uniform sampler2D uFootprints;
  uniform vec2 uFootprintOrigin;
  uniform float uFootprintsActive;

  float beachPrint(vec2 p, float pixel) {
    vec2 uv = (p - uFootprintOrigin) / ${METRES.toFixed(1)};
    float edge = max(abs(uv.x - 0.5), abs(uv.y - 0.5));
    if (uFootprintsActive < 0.5 || edge >= 0.5 || pixel >= 0.15) return 0.0;
    return (texture2D(uFootprints, uv).r * 255.0 - 128.0) / 111.0
           * (1.0 - smoothstep(0.36, 0.50, edge)) * (1.0 - smoothstep(0.045, 0.15, pixel));
  }
`
