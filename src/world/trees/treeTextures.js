// Canvas-painted textures for the trees: a leaf atlas of alpha-cut cards (each
// tile a spray of one species' leaves or flowers) and a bark atlas. Painted
// once in the browser; nothing is downloaded.
import * as THREE from 'three'
import { mulberry32 } from '../terrain.js'

/** Leaf atlas tiles: 4 columns × 2 rows. */
export const LEAF_TILE = {
  pinnate: 0, // sibipiruna: fine feathery leaflets
  fern: 1, // flamboyant: bipinnate fronds
  flamboyantFlowers: 2, // flamboyant in bloom: scarlet and orange
  ipeFlowers: 3, // ipê-amarelo: yellow trumpets
  broad: 4, // amendoeira: big obovate leaves
  broadRed: 5, // amendoeira leaves turning before they fall
  frond: 6, // a coconut palm's pinnate frond (spans the tile lengthwise)
  sibipirunaFlowers: 7, // sibipiruna's yellow sprays among the leaves
}
export const LEAF_COLS = 4, LEAF_ROWS = 2

/** Bark atlas tiles, side by side. */
export const BARK_TILE = { smoothGrey: 0, greyBrown: 1, darkRough: 2, palm: 3 }
export const BARK_TILES = 4

const T = 256

function leafPath(ctx, len, width) {
  ctx.beginPath()
  ctx.moveTo(0, 0)
  ctx.quadraticCurveTo(width, len * 0.35, 0, len)
  ctx.quadraticCurveTo(-width, len * 0.35, 0, 0)
  ctx.fill()
}

/** A twig with leaves either side, from (x, y) toward angle a. */
function spray(ctx, rnd, x, y, a, len, leafLen, leafW, pairs, colors) {
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(a)
  ctx.strokeStyle = 'rgba(60,70,35,0.9)'
  ctx.lineWidth = 1.5
  ctx.beginPath()
  ctx.moveTo(0, 0)
  ctx.lineTo(0, len)
  ctx.stroke()
  for (let k = 0; k < pairs; k++) {
    const t = 0.1 + (k / pairs) * 0.9
    for (const s of [-1, 1]) {
      ctx.save()
      ctx.translate(0, len * t)
      ctx.rotate(s * (0.9 + rnd() * 0.4))
      ctx.fillStyle = colors[Math.floor(rnd() * colors.length)]
      leafPath(ctx, leafLen * (1 - t * 0.35), leafW)
      ctx.restore()
    }
  }
  ctx.fillStyle = colors[0]
  ctx.save()
  ctx.translate(0, len)
  leafPath(ctx, leafLen * 0.8, leafW)
  ctx.restore()
  ctx.restore()
}

function flowers(ctx, rnd, n, colors, size) {
  for (let k = 0; k < n; k++) {
    const a = rnd() * Math.PI * 2, r = Math.sqrt(rnd()) * T * 0.4
    const x = T / 2 + Math.cos(a) * r, y = T / 2 + Math.sin(a) * r
    ctx.save()
    ctx.translate(x, y)
    ctx.rotate(rnd() * 6.3)
    for (let p = 0; p < 5; p++) {
      ctx.rotate((Math.PI * 2) / 5)
      ctx.fillStyle = colors[Math.floor(rnd() * colors.length)]
      ctx.beginPath()
      ctx.ellipse(0, size * 0.55, size * 0.38, size * 0.6, 0, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.fillStyle = 'rgba(120,70,20,0.9)'
    ctx.beginPath()
    ctx.arc(0, 0, size * 0.18, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()
  }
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
    ctx.rect(0, 0, T, T)
    ctx.clip()
    paint(rnd)
    ctx.restore()
  }
  // natural, slightly desaturated greens
  const greens = ['#6f9a4a', '#628c42', '#7aa556', '#557d3a', '#86ad60']
  const sprays = (rnd, n, len, leafLen, leafW, pairs, colors) => {
    for (let k = 0; k < n; k++) {
      const a = rnd() * Math.PI * 2
      spray(ctx, rnd, T / 2 + Math.cos(a) * 12, T / 2 + Math.sin(a) * 12, a - Math.PI / 2 + (rnd() - 0.5) * 0.6, len * (0.7 + rnd() * 0.3), leafLen, leafW, pairs, colors)
    }
  }
  tile(LEAF_TILE.pinnate, (rnd) => sprays(rnd, 9, 100, 13, 5, 9, greens))
  tile(LEAF_TILE.fern, (rnd) => sprays(rnd, 10, 105, 11, 3.5, 12, ['#6c9c48', '#5f9040', '#78a852']))
  tile(LEAF_TILE.flamboyantFlowers, (rnd) => {
    sprays(rnd, 6, 95, 10, 3.5, 10, ['#6c9c48', '#5f9040'])
    flowers(ctx, rnd, 16, ['#e2361e', '#f0582a', '#d42a1a', '#f6a03a'], 16)
  })
  tile(LEAF_TILE.ipeFlowers, (rnd) => {
    ctx.strokeStyle = 'rgba(90,70,45,0.9)'
    ctx.lineWidth = 2
    for (let k = 0; k < 6; k++) {
      const a = rnd() * Math.PI * 2
      ctx.beginPath()
      ctx.moveTo(T / 2, T / 2)
      ctx.lineTo(T / 2 + Math.cos(a) * 90, T / 2 + Math.sin(a) * 90)
      ctx.stroke()
    }
    flowers(ctx, rnd, 30, ['#f4c81c', '#f7d43a', '#e8b414', '#fbe066'], 17)
  })
  tile(LEAF_TILE.broad, (rnd) => sprays(rnd, 7, 70, 42, 18, 3, ['#5f8e3e', '#6a9a46', '#557f37', '#78a650']))
  tile(LEAF_TILE.broadRed, (rnd) => sprays(rnd, 7, 70, 42, 18, 3, ['#b8482c', '#c96a30', '#9a3a26', '#d6903a', '#6a9a46']))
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
        ctx.fillStyle = greens[Math.floor(rnd() * greens.length)]
        ctx.beginPath()
        ctx.moveTo(-1.5, 0)
        ctx.lineTo(0, len)
        ctx.lineTo(1.5, 0)
        ctx.fill()
        ctx.restore()
      }
    }
  })
  tile(LEAF_TILE.sibipirunaFlowers, (rnd) => {
    sprays(rnd, 7, 100, 13, 5, 9, greens)
    for (let k = 0; k < 9; k++) {
      ctx.fillStyle = ['#e9c42c', '#f2d23f', '#d9b020'][k % 3]
      const a = rnd() * Math.PI * 2, r = rnd() * 90
      for (let j = 0; j < 14; j++) {
        ctx.beginPath()
        ctx.arc(T / 2 + Math.cos(a) * r + (rnd() - 0.5) * 18, T / 2 + Math.sin(a) * r + (rnd() - 0.5) * 30, 3.5, 0, Math.PI * 2)
        ctx.fill()
      }
    }
  })
  leafTexture = new THREE.CanvasTexture(canvas)
  leafTexture.colorSpace = THREE.SRGBColorSpace
  leafTexture.anisotropy = 4
  return leafTexture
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
