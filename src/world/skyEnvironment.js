// A small painted sky for shiny things to reflect (the bike, the parked cars):
// blue overhead, the warm golden-hour horizon, sand and road below, the sun
// low in the west. Painted once in the browser.
import * as THREE from 'three'
import { ZENITH, HORIZON, SUN_COLOR } from './env.js'

let envTexture = null
/** A small painted sky to reflect: blue overhead, the warm golden-hour horizon, sand below, the sun low in the west. */
export function skyEnvironment() {
  if (envTexture) return envTexture
  const W = 256, H = 128
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d')
  const g = ctx.createLinearGradient(0, 0, 0, H)
  g.addColorStop(0, '#' + ZENITH.getHexString())
  g.addColorStop(0.47, '#' + HORIZON.getHexString())
  g.addColorStop(0.52, '#b49a7a')
  g.addColorStop(1, '#3d3a36')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, W, H)
  const sun = ctx.createRadialGradient(W * 0.72, H * 0.42, 1, W * 0.72, H * 0.42, 22)
  sun.addColorStop(0, '#ffffff')
  sun.addColorStop(0.3, '#' + SUN_COLOR.getHexString())
  sun.addColorStop(1, 'rgba(255,200,140,0)')
  ctx.fillStyle = sun
  ctx.fillRect(0, 0, W, H)
  envTexture = new THREE.CanvasTexture(canvas)
  envTexture.mapping = THREE.EquirectangularReflectionMapping
  envTexture.colorSpace = THREE.SRGBColorSpace
  return envTexture
}

