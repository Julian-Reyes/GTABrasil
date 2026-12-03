// Where everything sits on the cars' texture atlas (carTextures.js paints it,
// carGen.js maps the geometry onto it). Plain numbers, so the generator runs
// in Node. Rectangles are in pixels, y down from the canvas top.
//
// Per model: the side elevation (z across, y up), the plan from above (x
// across, z up the tile), the front and the rear (x across, y up). Then one
// wheel face, a row of flat swatches for parts that need only a material
// (glass, rubber, trim...), and the taxi's roof light.
import { CAR_MODELS } from './carModels.js'

export const ATLAS = { w: 2048, h: 1024 }
const PAD = 8

const SIDE = [512, 192], TOP = [192, 448], END = [256, 160]

/** Tiles of model i: { side, top, front, rear }, each [x, y, w, h]. The taxi shares the sedan's top, front and rear. */
export const TILES = CAR_MODELS.map((m, i) => {
  const base = m.taxi ? 1 : i
  return {
    side: [0, i * (SIDE[1] + PAD), ...SIDE],
    top: [SIDE[0] + PAD + base * (TOP[0] + PAD), 0, ...TOP],
    front: [1128, base * (END[1] + PAD), ...END],
    rear: [1128 + END[0] + PAD, base * (END[1] + PAD), ...END],
  }
})

export const WHEEL = [SIDE[0] + PAD, TOP[1] + PAD, 256, 256]
export const SIGN = [1656, 0, 256, 64]

export const SWATCH = { paint: 0, glass: 1, trim: 2, rubber: 3, chrome: 4, under: 5, mirror: 6, sign: 7 }
const SWATCH_SIZE = 48
export const swatchRect = (k) => [1128 + k * (SWATCH_SIZE + PAD), 520, SWATCH_SIZE, SWATCH_SIZE]

/** Atlas uv of the point (a, b) in a tile, a across and b up, both 0 to 1 (held to the tile's edges). */
export function tileUV([x, y, w, h], a, b) {
  a = Math.min(1, Math.max(0, a))
  b = Math.min(1, Math.max(0, b))
  return [(x + a * w) / ATLAS.w, 1 - (y + (1 - b) * h) / ATLAS.h]
}
