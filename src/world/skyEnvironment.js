// A small painted sky for shiny things to reflect (the bike, the parked cars):
// blue overhead, the warm golden-hour horizon, sand and road below, the sun
// low in the west; at night a dark sky, the moon, and a row of street lights
// along the horizon. Painted in the browser, again when the time of day changes.
import * as THREE from 'three'
import { ZENITH, HORIZON, SUN_COLOR, onTimeChange } from './env.js'

let envTexture = null

function paint(ctx, W, H, night) {
  const g = ctx.createLinearGradient(0, 0, 0, H)
  g.addColorStop(0, '#' + ZENITH.getHexString())
  g.addColorStop(0.47, '#' + HORIZON.getHexString())
  g.addColorStop(0.52, night ? '#1c1a1c' : '#b49a7a')
  g.addColorStop(1, night ? '#0c0c0e' : '#3d3a36')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, W, H)
  // the sun low in the west, or the moon high over the sea
  const [sx, sy, r] = night ? [W * 0.15, H * 0.2, 10] : [W * 0.72, H * 0.42, 22]
  const sun = ctx.createRadialGradient(sx, sy, 1, sx, sy, r)
  sun.addColorStop(0, '#ffffff')
  sun.addColorStop(0.3, '#' + SUN_COLOR.getHexString())
  sun.addColorStop(1, night ? 'rgba(140,160,210,0)' : 'rgba(255,200,140,0)')
  ctx.fillStyle = sun
  ctx.fillRect(0, 0, W, H)
  if (night) {
    // street lights and windows all round, just under the horizon
    for (let i = 0; i < 40; i++) {
      const x = (i * 97) % W, y = H * (0.5 + 0.03 * ((i * 37) % 5) / 5)
      const l = ctx.createRadialGradient(x, y, 0, x, y, 4)
      l.addColorStop(0, i % 3 ? 'rgba(255,214,160,1)' : 'rgba(255,170,90,1)')
      l.addColorStop(1, 'rgba(255,190,120,0)')
      ctx.fillStyle = l
      ctx.fillRect(x - 4, y - 4, 8, 8)
    }
  }
}

/** A small painted sky to reflect, following the time of day. */
export function skyEnvironment() {
  if (envTexture) return envTexture
  const W = 256, H = 128
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d')
  envTexture = new THREE.CanvasTexture(canvas)
  envTexture.mapping = THREE.EquirectangularReflectionMapping
  envTexture.colorSpace = THREE.SRGBColorSpace
  onTimeChange((t) => {
    paint(ctx, W, H, t === 'night')
    envTexture.dispose() // drops the renderer's prefiltered copy, so it's made again from the new painting
    envTexture.needsUpdate = true
  })
  return envTexture
}
