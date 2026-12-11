// Canvas-painted textures for the trees: a leaf atlas of alpha-cut cards (each
// tile a spray of one species' leaves or flowers) and a bark atlas. Painted
// once in the browser; nothing is downloaded.
import * as THREE from 'three'
import { mulberry32 } from '../terrain.js'

/** Leaf atlas tiles: 4 columns × 4 rows. */
export const LEAF_TILE = {
  pinnate: 0, // sibipiruna: fine feathery leaflets
  fern: 1, // flamboyant: bipinnate fronds
  flamboyantFlowers: 2, // flamboyant in bloom: scarlet and orange
  ipeFlowers: 3, // ipê-amarelo: yellow trumpets
  broad: 4, // amendoeira: big obovate leaves
  broadRed: 5, // amendoeira leaves turning before they fall
  frond: 6, // a coconut palm's pinnate frond (spans the tile lengthwise)
  sibipirunaFlowers: 7, // sibipiruna's yellow sprays among the leaves
  oiti: 8,
  ipeLeaves: 9,
}
const LEAF_COLS = 4, LEAF_ROWS = 4

/** Bark atlas tiles, side by side. */
export const BARK_TILE = { smoothGrey: 0, greyBrown: 1, darkRough: 2, palm: 3 }
export const BARK_TILES = 4

const T = 256

// Leave room for transparent gutters around tiles and their mip levels.
export function leafUV(tile) {
  const col = tile % LEAF_COLS, row = Math.floor(tile / LEAF_COLS)
  const pad = 3 / T
  return [(col + pad) / LEAF_COLS, 1 - (row + 1 - pad) / LEAF_ROWS, (col + 1 - pad) / LEAF_COLS, 1 - (row + pad) / LEAF_ROWS]
}

const leafGreen = [105, 145, 71]
const sibipirunaGreen = [137, 173, 67]
const freshGreen = [111, 151, 68]
const darkGreen = [77, 116, 60]
const almondGreen = [83, 133, 65]
const almondOrange = [225, 96, 31]
const almondRed = [195, 54, 31]
const scarlet = [[246, 51, 25], [241, 74, 27], [228, 36, 27], [252, 91, 30]]
const gold = [[255, 220, 26], [255, 230, 59], [249, 198, 21]]
const TAU = Math.PI * 2

function color(rgb, light) {
  return `rgb(${rgb.map((v) => Math.min(255, Math.round(v * light))).join(',')})`
}

function stem(ctx, x, y, width = 1.2) {
  ctx.strokeStyle = '#827447'
  ctx.lineWidth = width
  ctx.beginPath()
  ctx.moveTo(0, 0)
  ctx.lineTo(x, y)
  ctx.stroke()
}

/** A curved blade with a lit shoulder, a darker fold and a fine midrib. */
function blade(ctx, rnd, x, y, angle, length, width, shoulder, base) {
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(angle)
  ctx.scale(width, length)
  const tint = 0.84 + rnd() * 0.31
  const fold = ctx.createLinearGradient(-0.5, 0, 0.5, 0.22)
  fold.addColorStop(0, color(base, tint * 0.88))
  fold.addColorStop(0.39, color(base, tint * 1.11))
  fold.addColorStop(0.51, color(base, tint * 0.92))
  fold.addColorStop(1, color(base, tint * 0.74))
  ctx.fillStyle = fold
  ctx.beginPath()
  ctx.moveTo(0, 0)
  ctx.bezierCurveTo(-0.39, 0.17, -0.86, shoulder + 0.17, 0, 1)
  ctx.bezierCurveTo(0.82, shoulder + 0.12, 0.33, 0.22, 0, 0)
  ctx.fill()
  if (length > 15) {
    ctx.beginPath()
    ctx.moveTo(0, 0.04)
    ctx.quadraticCurveTo(0.10, 0.52, 0.015, 0.90)
    ctx.lineWidth = 0.035
    ctx.strokeStyle = color(base, tint * 1.13)
    ctx.stroke()
  }
  ctx.restore()
}

function pinnate(ctx, rnd, len, pairs, leaflet, width, base) {
  stem(ctx, 0, len, 0.9)
  for (let i = 0; i < pairs; i++) {
    const t = (i + 0.7) / pairs
    for (const side of [-1, 1]) {
      const size = leaflet * (0.72 + 0.34 * Math.sin(Math.PI * t)) * (0.87 + rnd() * 0.24)
      blade(ctx, rnd, 0, len * t, side * (0.82 + rnd() * 0.43), size, size * width, 0.52, base)
    }
  }
}

/** Multiple twig origins form a patch with holes and an irregular outline. */
function sprays(ctx, rnd, rows, cols, paint) {
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const x = (col + 0.5) / cols - 0.5
      const y = (row + 0.5) / rows - 0.5
      if (Math.hypot(x, y) > 0.48 && rnd() < 0.63) continue
      ctx.save()
      ctx.translate(T * (0.5 + x * 0.77) + (rnd() - 0.5) * 23, T * (0.5 + y * 0.76) + (rnd() - 0.5) * 23)
      ctx.rotate(rnd() * TAU)
      paint()
      ctx.restore()
    }
  }
}

function simpleLeaves(ctx, rnd, length, width, shoulder, base, alternate = base, alternateShare = 0.25) {
  stem(ctx, 0, 43)
  for (let i = 0; i < 6; i++) {
    const size = length * (0.70 + rnd() * 0.41)
    const angle = (i % 2 ? 1 : -1) * (0.57 + rnd() * 0.82)
    blade(ctx, rnd, 0, 3 + i * 7, angle, size, size * width, shoulder, rnd() < alternateShare ? alternate : base)
  }
  blade(ctx, rnd, 0, 40, -0.18 + rnd() * 0.36, length * 0.85, length * width, shoulder, base)
}

function ipêLeaves(ctx, rnd) {
  stem(ctx, 0, 21)
  for (let i = -2; i <= 2; i++) {
    blade(ctx, rnd, 0, 20, i * 0.53, (33 - Math.abs(i) * 5) * (0.81 + rnd() * 0.26), 14 - Math.abs(i) * 2, 0.46, darkGreen)
  }
}

function blossom(ctx, rnd, x, y, size, base) {
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(rnd() * TAU)
  for (let p = 0; p < 5; p++) {
    ctx.rotate(TAU / 5)
    ctx.fillStyle = color(base, 0.89 + rnd() * 0.15)
    ctx.beginPath()
    ctx.ellipse(0, size * 0.51, size * (0.34 + rnd() * 0.14), size * 0.59, 0, 0, TAU)
    ctx.fill()
  }
  ctx.fillStyle = color(base, 0.60)
  ctx.beginPath()
  ctx.arc(0, 0, size * 0.23, 0, TAU)
  ctx.fill()
  ctx.restore()
}

let leafTexture = null
export function leafAtlas() {
  if (leafTexture) return leafTexture
  const canvas = document.createElement('canvas')
  canvas.width = T * LEAF_COLS
  canvas.height = T * LEAF_ROWS
  const ctx = canvas.getContext('2d')
  const tile = (index, paint) => {
    const rnd = mulberry32(100 + index)
    ctx.save()
    ctx.translate((index % LEAF_COLS) * T, Math.floor(index / LEAF_COLS) * T)
    ctx.beginPath()
    ctx.rect(6, 6, T - 12, T - 12)
    ctx.clip()
    paint(rnd)
    ctx.restore()
  }
  const sibipiruna = (rnd) => sprays(ctx, rnd, 5, 5, () => pinnate(ctx, rnd, 46 + rnd() * 17, 10, 20, 0.55, sibipirunaGreen))
  const flamboyant = (rnd) => sprays(ctx, rnd, 4, 4, () => {
    const rachis = 49 + rnd() * 13
    stem(ctx, 0, rachis)
    for (let i = 0; i < 6; i++) {
      for (const side of [-1, 1]) {
        ctx.save()
        ctx.translate(0, 2 + i * rachis / 6)
        ctx.rotate(side * (0.88 + rnd() * 0.49))
        pinnate(ctx, rnd, 36 - i * 2.3, 8, 9, 0.47, freshGreen)
        ctx.restore()
      }
    }
  })
  const flowers = (rnd, rows, cols, count, size, palette) => {
    sprays(ctx, rnd, rows, cols, () => {
      for (let i = 0; i < count; i++) {
        const base = palette[Math.floor(rnd() * palette.length)]
        blossom(ctx, rnd, (rnd() - 0.5) * 45, (rnd() - 0.5) * 46, size * (0.73 + rnd() * 0.45), base)
      }
    })
  }

  tile(LEAF_TILE.pinnate, sibipiruna)
  tile(LEAF_TILE.sibipirunaFlowers, (rnd) => {
    sibipiruna(rnd)
    flowers(rnd, 4, 4, 8, 7, gold)
  })
  tile(LEAF_TILE.fern, flamboyant)
  // Separate petals and fronds so green coverage cannot bury a bloom in the mips.
  tile(LEAF_TILE.flamboyantFlowers, (rnd) => flowers(rnd, 4, 4, 12, 12.5, scarlet))
  tile(LEAF_TILE.ipeLeaves, (rnd) => sprays(ctx, rnd, 5, 5, () => ipêLeaves(ctx, rnd)))
  tile(LEAF_TILE.ipeFlowers, (rnd) => flowers(rnd, 4, 4, 12, 11.5, gold))
  tile(LEAF_TILE.broad, (rnd) => sprays(ctx, rnd, 4, 4, () => simpleLeaves(ctx, rnd, 50, 0.68, 0.67, almondGreen)))
  tile(LEAF_TILE.broadRed, (rnd) => sprays(ctx, rnd, 4, 4, () => simpleLeaves(ctx, rnd, 50, 0.68, 0.67, rnd() < 0.52 ? almondOrange : almondRed, almondGreen, 0.22)))
  tile(LEAF_TILE.oiti, (rnd) => sprays(ctx, rnd, 5, 5, () => simpleLeaves(ctx, rnd, 29, 0.50, 0.48, darkGreen, leafGreen)))
  tile(LEAF_TILE.frond, (rnd) => {
    // a frond along the tile's height: a midrib and long narrow leaflets
    ctx.strokeStyle = '#8a9a50'
    ctx.lineWidth = 4
    ctx.beginPath()
    ctx.moveTo(T / 2, 2)
    ctx.lineTo(T / 2, T - 2)
    ctx.stroke()
    for (let y = 6; y < T - 6; y += 5) {
      const t = y / T
      const len = 120 * Math.sin(Math.PI * Math.min(1, t * 1.05)) * (0.85 + rnd() * 0.15)
      for (const s of [-1, 1]) {
        ctx.save()
        ctx.translate(T / 2, y)
        ctx.rotate(s * (1.25 - t * 0.35))
        ctx.fillStyle = ['#6f9a4a', '#628c42', '#7aa556', '#557d3a', '#86ad60'][Math.floor(rnd() * 5)]
        ctx.beginPath()
        ctx.moveTo(-1.5, 0)
        ctx.lineTo(0, len)
        ctx.lineTo(1.5, 0)
        ctx.fill()
        ctx.restore()
      }
    }
  })

  leafTexture = new THREE.CanvasTexture(canvas)
  leafTexture.colorSpace = THREE.SRGBColorSpace
  leafTexture.anisotropy = 4
  return leafTexture
}

let clusterTexture = null
export function clusterAtlas() {
  if (clusterTexture) return clusterTexture
  const source = leafAtlas().image
  const tileSize = T / 2
  const canvas = document.createElement('canvas')
  canvas.width = tileSize * LEAF_COLS
  canvas.height = tileSize * LEAF_ROWS
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  const pixels = new Uint8Array(canvas.width * canvas.height * 4)
  const groups = [[0, 0, 0.62], [-0.21, -0.16, 0.51], [0.19, -0.18, 0.46], [-0.13, 0.20, 0.48], [0.21, 0.16, 0.42]]
  // RGB padding keeps the cluster mips brighter. Calibrate their albedo
  // against the rendered colour of the close cards at the 55 m switch.
  const albedo = {
    [LEAF_TILE.pinnate]: 0.58, [LEAF_TILE.sibipirunaFlowers]: 0.67,
    [LEAF_TILE.fern]: 0.59, [LEAF_TILE.flamboyantFlowers]: 0.82,
    [LEAF_TILE.ipeLeaves]: 0.55, [LEAF_TILE.ipeFlowers]: 0.78,
    [LEAF_TILE.broad]: 0.64, [LEAF_TILE.broadRed]: 0.74,
    [LEAF_TILE.oiti]: 0.51,
  }
  const swatch = new THREE.Color()
  const rgb = { r: 0, g: 0, b: 0 }
  for (const tile of Object.values(LEAF_TILE)) {
    if (tile === LEAF_TILE.frond) continue
    const col = tile % LEAF_COLS, row = Math.floor(tile / LEAF_COLS)
    const x = col * tileSize, y = row * tileSize
    const rnd = mulberry32(635 + tile)
    ctx.save()
    ctx.beginPath()
    ctx.rect(x + 3, y + 3, tileSize - 6, tileSize - 6)
    ctx.clip()
    // Overlap several sprays, leaving gaps between the smaller outer tufts.
    // The base and accent tiles stay separate, as on the close trees.
    for (const [dx, dy, scale] of groups) {
      const size = tileSize * scale * (0.9 + rnd() * 0.2)
      ctx.save()
      ctx.translate(x + tileSize * (0.5 + dx + (rnd() - 0.5) * 0.08), y + tileSize * (0.5 + dy + (rnd() - 0.5) * 0.08))
      ctx.rotate(rnd() * TAU)
      ctx.drawImage(source, col * T, row * T, T, T, -size / 2, -size / 2, size, size)
      ctx.restore()
    }
    ctx.restore()
    const { data } = ctx.getImageData(x, y, tileSize, tileSize)
    let r = 0, g = 0, b = 0, weight = 0
    for (let i = 0; i < data.length; i += 4) {
      const alpha = data[i + 3]
      r += data[i] * alpha
      g += data[i + 1] * alpha
      b += data[i + 2] * alpha
      weight += alpha
    }
    // Pad transparent texels with the spray's mean RGB. Bilinear filtering
    // and mipmaps can then soften the alpha edge without darkening its colour.
    const palette = Uint8Array.from({ length: 256 }, (_, i) => {
      const channel = i / 255
      swatch.setRGB(channel, channel, channel, THREE.SRGBColorSpace).multiplyScalar(albedo[tile])
      return Math.round(swatch.getRGB(rgb, THREE.SRGBColorSpace).r * 255)
    })
    const pad = [r, g, b].map((sum) => palette[Math.round(sum / weight)])
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] === 0) data.set(pad, i)
      else {
        data[i] = palette[data[i]]
        data[i + 1] = palette[data[i + 1]]
        data[i + 2] = palette[data[i + 2]]
      }
    }
    for (let dy = 0; dy < tileSize; dy++) {
      const offset = ((canvas.height - 1 - y - dy) * canvas.width + x) * 4
      pixels.set(data.subarray(dy * tileSize * 4, (dy + 1) * tileSize * 4), offset)
    }
  }
  clusterTexture = new THREE.DataTexture(pixels, canvas.width, canvas.height)
  clusterTexture.colorSpace = THREE.SRGBColorSpace
  clusterTexture.magFilter = THREE.LinearFilter
  clusterTexture.minFilter = THREE.LinearMipmapLinearFilter
  clusterTexture.generateMipmaps = true
  clusterTexture.anisotropy = 4
  clusterTexture.needsUpdate = true
  return clusterTexture
}

let barkTexture = null
export function barkAtlas() {
  if (barkTexture) return barkTexture
  const canvas = document.createElement('canvas')
  canvas.width = T * BARK_TILES
  canvas.height = T
  const ctx = canvas.getContext('2d')
  const base = ['#a39d8c', '#85735e', '#6a5442', '#a39884']
  for (let k = 0; k < BARK_TILES; k++) {
    const rnd = mulberry32(300 + k)
    const x0 = k * T
    ctx.fillStyle = base[k]
    ctx.fillRect(x0, 0, T, T)
    if (k === BARK_TILE.palm) {
      // the rings left by fallen fronds
      for (let y = 0; y < T; y += 14 + rnd() * 6) {
        ctx.fillStyle = `rgba(60,50,40,${0.35 + rnd() * 0.2})`
        ctx.fillRect(x0, y, T, 3 + rnd() * 2)
        ctx.fillStyle = 'rgba(200,190,170,0.15)'
        ctx.fillRect(x0, y + 4, T, 2)
      }
      continue
    }
    // vertical fissures and blotches; smooth bark gets few and pale, rough bark many and dark
    const rough = k === BARK_TILE.darkRough ? 1 : k === BARK_TILE.greyBrown ? 0.6 : 0.25
    for (let i = 0; i < 160 * rough + 40; i++) {
      const x = x0 + rnd() * T, y = rnd() * T, h = 10 + rnd() * 60
      ctx.fillStyle = rnd() < 0.5 ? `rgba(30,22,15,${0.15 + rnd() * 0.3 * rough})` : `rgba(210,200,180,${0.05 + rnd() * 0.12})`
      ctx.fillRect(x, y, 1.5 + rnd() * 3 * rough, h)
    }
    if (k === BARK_TILE.smoothGrey) {
      for (let i = 0; i < 30; i++) {
        ctx.fillStyle = `rgba(${150 + rnd() * 40},${150 + rnd() * 30},${120 + rnd() * 30},0.25)`
        ctx.beginPath()
        ctx.ellipse(x0 + rnd() * T, rnd() * T, 8 + rnd() * 14, 5 + rnd() * 10, 0, 0, Math.PI * 2)
        ctx.fill()
      }
    }
  }
  barkTexture = new THREE.CanvasTexture(canvas)
  barkTexture.colorSpace = THREE.SRGBColorSpace
  barkTexture.wrapT = THREE.RepeatWrapping
  barkTexture.anisotropy = 4
  return barkTexture
}
