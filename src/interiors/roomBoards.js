// What hangs on the walls of the shops you can walk into: menu boards, posters,
// a clock, the signs every boteco has, painted once into one canvas atlas. The
// regions are plain data (interiorPlan.js places them by name, in Node); the
// painting needs a document, so it happens the first time a room is built.
// Every name, price and slogan is invented; no brands.
import * as THREE from 'three'

export const BOARD_W = 2048, BOARD_H = 1024
/** Atlas regions in canvas pixels (what's left clear is cut out, so a clock can be round): [x, y, w, h]. A board's aspect is its region's. */
export const BOARDS = {
  botecoMenu: [0, 0, 512, 384],
  pizzaMenu: [512, 0, 768, 240],
  padariaMenu: [1280, 0, 768, 256],
  generics: [1280, 256, 768, 160],
  oferta: [1280, 416, 512, 192],
  clock: [1792, 416, 192, 192],
  posterSamba: [0, 384, 288, 384],
  posterRio: [288, 384, 384, 288],
  posterNapoli: [672, 384, 288, 384],
  posterCake: [960, 384, 288, 384],
  posterPressure: [0, 768, 384, 256],
  teamPhoto: [384, 768, 384, 256],
  gelada: [768, 768, 256, 256],
  pix: [1024, 768, 256, 128],
  fiado: [1024, 896, 256, 128],
  posterAcai: [1280, 608, 288, 384],
  pizzaPeel: [1568, 608, 160, 384],
}
/** A region as texture coordinates [u0, v0, u1, v1] (the canvas is flipped on upload, so v counts up). */
export function boardUv(name) {
  const [x, y, w, h] = BOARDS[name]
  return [x / BOARD_W, 1 - (y + h) / BOARD_H, (x + w) / BOARD_W, 1 - y / BOARD_H]
}
export const boardAspect = (name) => BOARDS[name][2] / BOARDS[name][3]

const CHALK = '"Chalkboard SE", "Marker Felt", "Comic Sans MS", cursive'
const SIGN = '"Arial Black", Impact, "Helvetica Neue", sans-serif'
const SERIF = 'Georgia, "Times New Roman", serif'

let texture = null
export function boardTexture() {
  if (texture) return texture
  const canvas = document.createElement('canvas')
  canvas.width = BOARD_W
  canvas.height = BOARD_H
  const g = canvas.getContext('2d')
  for (const [name, [x, y, w, h]] of Object.entries(BOARDS)) {
    g.save()
    g.beginPath()
    g.rect(x, y, w, h)
    g.clip()
    g.translate(x, y)
    PAINT[name](g, w, h)
    g.restore()
  }
  texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 4
  return texture
}

// ---- painting helpers ----------------------------------------------------------------
function frame(g, w, h, colour, t) {
  g.fillStyle = colour
  g.fillRect(0, 0, w, t); g.fillRect(0, h - t, w, t); g.fillRect(0, 0, t, h); g.fillRect(w - t, 0, t, h)
}
function chalkboard(g, w, h) {
  g.fillStyle = '#1e2620'
  g.fillRect(0, 0, w, h)
  // smudges of old chalk
  for (let k = 0; k < 40; k++) {
    g.fillStyle = `rgba(255,255,255,${0.015 + (k % 5) * 0.006})`
    g.beginPath()
    g.ellipse((k * 137) % w, (k * 71) % h, 30 + (k % 7) * 9, 10 + (k % 3) * 6, 0, 0, Math.PI * 2)
    g.fill()
  }
  frame(g, w, h, '#6b4423', 14)
}
/** Lines of "item ....... price", fitted to the width. */
function priceList(g, lines, x0, x1, y0, step, font, colour, dots = true) {
  g.fillStyle = colour
  g.font = font
  g.textBaseline = 'alphabetic'
  lines.forEach(([item, price], i) => {
    const y = y0 + i * step
    g.textAlign = 'left'
    g.fillText(item, x0, y)
    g.textAlign = 'right'
    g.fillText(price, x1, y)
    if (dots) {
      const a = x0 + g.measureText(item).width + 10, b = x1 - g.measureText(price).width - 10
      g.globalAlpha = 0.5
      for (let x = a; x < b; x += 12) g.fillRect(x, y - 4, 3, 3)
      g.globalAlpha = 1
    }
  })
}
function centred(g, text, x, y, font, colour, maxW) {
  g.font = font
  g.fillStyle = colour
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.fillText(text, x, y, maxW)
}
function bunting(g, w, y, colours, size) {
  for (let x = 0, k = 0; x < w; x += size * 1.1, k++) {
    g.fillStyle = colours[k % colours.length]
    g.beginPath()
    g.moveTo(x, y); g.lineTo(x + size, y); g.lineTo(x + size / 2, y + size * 1.2)
    g.fill()
  }
}

const PAINT = {
  botecoMenu(g, w, h) {
    chalkboard(g, w, h)
    centred(g, 'HOJE TEM', w / 2, 52, `bold 40px ${CHALK}`, '#f4e9c8')
    priceList(g, [
      ['Cerveja 600 ml', '14,00'], ['Caipirinha', '18,00'], ['Chopp', '9,00'], ['Pastel', '8,00'],
      ['Bolinho de bacalhau', '6,00'], ['Porção de aipim', '25,00'], ['PF do dia', '22,00'],
    ], 34, w - 34, 110, 38, `26px ${CHALK}`, '#f1efe6')
    g.strokeStyle = '#e8c45a'
    g.lineWidth = 3
    g.beginPath(); g.moveTo(150, 72); g.quadraticCurveTo(w / 2, 82, w - 150, 72); g.stroke()
  },
  pizzaMenu(g, w, h) {
    chalkboard(g, w, h)
    centred(g, 'PIZZAS', w / 2, 40, `bold 36px ${CHALK}`, '#ffd46a')
    const left = [['Mussarela', '45'], ['Calabresa', '48'], ['Margherita', '50'], ['Portuguesa', '55']]
    const right = [['Quatro queijos', '58'], ['Frango c/ requeijão', '56'], ['Napolitana', '52'], ['Banana c/ canela', '44']]
    priceList(g, left, 34, w / 2 - 24, 90, 34, `23px ${CHALK}`, '#f1efe6')
    priceList(g, right, w / 2 + 24, w - 34, 90, 34, `23px ${CHALK}`, '#f1efe6')
    g.fillStyle = '#cfcab8'
    g.fillRect(w / 2 - 1, 70, 2, 130)
    centred(g, 'forno a lenha', w / 2, h - 22, `18px ${CHALK}`, '#e8a46a')
  },
  padariaMenu(g, w, h) {
    // a black board lit from behind, white capitals, red prices
    g.fillStyle = '#111'
    g.fillRect(0, 0, w, h)
    frame(g, w, h, '#b8b8b8', 8)
    const cols = [
      [['PÃO FRANCÊS kg', '16,90'], ['PÃO DE QUEIJO', '4,50'], ['MISTO QUENTE', '9,00'], ['COXINHA', '7,50']],
      [['CAFÉ EXPRESSO', '5,00'], ['PINGADO', '5,50'], ['SUCO DE LARANJA', '9,00'], ['VITAMINA', '10,00']],
    ]
    cols.forEach((col, k) => {
      const x0 = 30 + k * (w / 2), x1 = (k + 1) * (w / 2) - 30
      col.forEach(([item, price], i) => {
        const y = 54 + i * 54
        g.font = `bold 24px ${SIGN}`
        g.textBaseline = 'alphabetic'
        g.textAlign = 'left'
        g.fillStyle = '#f2f2f2'
        g.fillText(item, x0, y, x1 - x0 - 90)
        g.textAlign = 'right'
        g.fillStyle = '#ff5a3c'
        g.fillText(price, x1, y)
      })
    })
  },
  generics(g, w, h) {
    g.fillStyle = '#f6c400'
    g.fillRect(0, 0, w, h)
    g.fillStyle = '#c4161c'
    g.fillRect(0, h - 34, w, 34)
    centred(g, 'GENÉRICOS', w / 2, h / 2 - 16, `96px ${SIGN}`, '#1a1a1a', w - 40)
    centred(g, 'MESMO REMÉDIO · MENOR PREÇO', w / 2, h - 17, `bold 22px ${SIGN}`, '#ffffff')
  },
  oferta(g, w, h) {
    g.fillStyle = '#d4141c'
    g.fillRect(0, 0, w, h)
    g.strokeStyle = '#ffffff'
    g.lineWidth = 6
    g.strokeRect(12, 12, w - 24, h - 24)
    centred(g, 'OFERTA', w / 2, h / 2 - 22, `86px ${SIGN}`, '#ffe24a')
    centred(g, 'DA SEMANA', w / 2, h / 2 + 50, `bold 34px ${SIGN}`, '#ffffff')
  },
  clock(g, w, h) {
    const r = w / 2 - 4 // (the corners left clear: the room's shader cuts them out)
    g.fillStyle = '#222'
    g.beginPath(); g.arc(w / 2, h / 2, r, 0, Math.PI * 2); g.fill()
    g.fillStyle = '#f4f2ea'
    g.beginPath(); g.arc(w / 2, h / 2, r - 10, 0, Math.PI * 2); g.fill()
    g.fillStyle = '#222'
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2
      g.save(); g.translate(w / 2, h / 2); g.rotate(a); g.fillRect(-3, -(r - 16), 6, k % 3 ? 10 : 20); g.restore()
    }
    // twenty past five, as the golden hour has it
    const hand = (a, len, wd) => { g.save(); g.translate(w / 2, h / 2); g.rotate(a); g.fillRect(-wd / 2, -len, wd, len + 8); g.restore() }
    hand(((5 + 20 / 60) / 12) * Math.PI * 2, r * 0.5, 8)
    hand((20 / 60) * Math.PI * 2, r * 0.75, 5)
    g.fillStyle = '#c4161c'
    hand((38 / 60) * Math.PI * 2, r * 0.8, 2)
  },
  posterSamba(g, w, h) {
    g.fillStyle = '#f2d24a'
    g.fillRect(0, 0, w, h)
    bunting(g, w, 0, ['#c4161c', '#1f7a3a', '#1f4fa8', '#ffffff'], 26)
    g.fillStyle = '#c4161c'
    g.beginPath(); g.arc(w / 2, 150, 70, 0, Math.PI * 2); g.fill() // a pandeiro
    g.strokeStyle = '#1a1a1a'; g.lineWidth = 6; g.stroke()
    for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4; g.fillStyle = '#cfcfcf'; g.fillRect(w / 2 + Math.cos(a) * 70 - 8, 150 + Math.sin(a) * 70 - 4, 16, 8) }
    centred(g, 'RODA DE', w / 2, 262, `bold 40px ${SIGN}`, '#1a1a1a')
    centred(g, 'SAMBA', w / 2, 310, `bold 58px ${SIGN}`, '#c4161c')
    centred(g, 'SEXTA · 20H', w / 2, 356, `bold 26px ${SIGN}`, '#1a1a1a')
  },
  posterRio(g, w, h) {
    // a sunset over the sea with the twin peaks at the end of the beach
    const sky = g.createLinearGradient(0, 0, 0, h * 0.62)
    sky.addColorStop(0, '#3a3a7a'); sky.addColorStop(0.55, '#e8705a'); sky.addColorStop(1, '#ffc46a')
    g.fillStyle = sky
    g.fillRect(0, 0, w, h)
    g.fillStyle = '#ffe9a0'
    g.beginPath(); g.arc(w * 0.62, h * 0.6, 26, 0, Math.PI * 2); g.fill()
    g.fillStyle = '#3a2440'
    g.beginPath(); g.moveTo(w * 0.42, h * 0.62); g.quadraticCurveTo(w * 0.62, h * 0.18, w * 0.74, h * 0.4); g.quadraticCurveTo(w * 0.84, h * 0.22, w * 1.0, h * 0.5); g.lineTo(w, h * 0.62); g.fill()
    const sea = g.createLinearGradient(0, h * 0.62, 0, h)
    sea.addColorStop(0, '#d8785a'); sea.addColorStop(1, '#2a3a6a')
    g.fillStyle = sea
    g.fillRect(0, h * 0.62, w, h * 0.38)
    g.fillStyle = 'rgba(255,230,160,0.55)'
    for (let k = 0; k < 8; k++) g.fillRect(w * 0.62 - 30 + (k % 3) * 8, h * 0.66 + k * 10, 60 - k * 5, 3)
    frame(g, w, h, '#f4f2ea', 12)
    centred(g, 'RIO', 60, h - 36, `italic bold 30px ${SERIF}`, '#ffffff')
  },
  posterNapoli(g, w, h) {
    g.fillStyle = '#efe4c8'
    g.fillRect(0, 0, w, h)
    g.fillStyle = '#2e6aa8'
    g.fillRect(14, 200, w - 28, 120) // the bay
    g.fillStyle = '#7a5a4a'
    g.beginPath(); g.moveTo(40, 200); g.lineTo(140, 80); g.lineTo(170, 92); g.lineTo(250, 200); g.fill() // the volcano
    g.fillStyle = '#cfcfcf'
    g.beginPath(); g.ellipse(155, 62, 26, 14, 0, 0, Math.PI * 2); g.fill()
    g.fillStyle = '#1f7a3a'; g.fillRect(14, 14, (w - 28) / 3, 26)
    g.fillStyle = '#ffffff'; g.fillRect(14 + (w - 28) / 3, 14, (w - 28) / 3, 26)
    g.fillStyle = '#c4161c'; g.fillRect(14 + 2 * (w - 28) / 3, 14, (w - 28) / 3, 26)
    centred(g, 'NAPOLI', w / 2, 352, `bold 44px ${SERIF}`, '#8a2a1a')
    frame(g, w, h, '#3a2010', 10)
  },
  posterCake(g, w, h) {
    g.fillStyle = '#fbe3ea'
    g.fillRect(0, 0, w, h)
    g.fillStyle = '#f7f2ea'; g.fillRect(64, 150, 160, 70)
    g.fillStyle = '#e8a0b8'; g.fillRect(84, 100, 120, 52)
    g.fillStyle = '#7a3a1a'; g.fillRect(64, 196, 160, 10); g.fillRect(84, 136, 120, 8)
    for (let k = 0; k < 5; k++) { g.fillStyle = '#c4161c'; g.beginPath(); g.arc(96 + k * 24, 98, 7, 0, Math.PI * 2); g.fill() }
    g.fillStyle = '#fff'; g.fillRect(140, 60, 6, 36); g.fillStyle = '#ffb030'; g.beginPath(); g.ellipse(143, 54, 5, 9, 0, 0, Math.PI * 2); g.fill()
    centred(g, 'BOLOS E', w / 2, 262, `bold 30px ${SIGN}`, '#a8285a')
    centred(g, 'SALGADOS', w / 2, 300, `bold 30px ${SIGN}`, '#a8285a')
    centred(g, 'sob encomenda', w / 2, 344, `italic 26px ${SERIF}`, '#5a2a3a')
  },
  posterPressure(g, w, h) {
    g.fillStyle = '#ffffff'
    g.fillRect(0, 0, w, h)
    g.fillStyle = '#1f8a4c'
    g.fillRect(0, 0, w, 64)
    centred(g, 'SAÚDE', w / 2, 34, `bold 34px ${SIGN}`, '#ffffff')
    g.strokeStyle = '#c4161c'; g.lineWidth = 6
    g.beginPath(); g.moveTo(30, 150); g.lineTo(110, 150); g.lineTo(130, 110); g.lineTo(150, 190); g.lineTo(170, 130); g.lineTo(185, 150); g.lineTo(240, 150); g.stroke()
    centred(g, 'MEÇA SUA', 310, 128, `bold 26px ${SIGN}`, '#1a1a1a')
    centred(g, 'PRESSÃO', 310, 162, `bold 30px ${SIGN}`, '#c4161c')
    centred(g, 'aqui, grátis', w / 2, 222, `italic 26px ${SERIF}`, '#333')
  },
  teamPhoto(g, w, h) {
    // the neighbourhood team that won something once
    g.fillStyle = '#d8d0b8'
    g.fillRect(0, 0, w, h)
    g.fillStyle = '#4a7a3a'
    g.fillRect(16, 16, w - 32, h - 70)
    for (let row = 0; row < 2; row++) {
      for (let k = 0; k < 7; k++) {
        const x = 44 + k * 49 + row * 10, y = 70 + row * 64
        g.fillStyle = '#c8a07a'; g.beginPath(); g.arc(x, y, 9, 0, Math.PI * 2); g.fill()
        g.fillStyle = k % 2 ? '#ffffff' : '#1a1a1a'
        for (let s = 0; s < 4; s++) { g.fillStyle = s % 2 ? '#ffffff' : '#2a6a2a'; g.fillRect(x - 13 + s * 6.5, y + 10, 6.5, 26) }
        g.fillStyle = '#ffffff'; g.fillRect(x - 11, y + 36, 22, 12)
      }
    }
    centred(g, 'UNIDOS DA ESQUINA — CAMPEÃO 1987', w / 2, h - 28, `bold 20px ${SERIF}`, '#2a2010', w - 30)
    frame(g, w, h, '#2a1a0a', 8)
  },
  gelada(g, w, h) {
    g.fillStyle = '#1f4fa8'
    g.fillRect(0, 0, w, h)
    // a sweating bottle
    g.fillStyle = '#6a3a0a'
    g.fillRect(104, 70, 48, 120); g.fillRect(118, 34, 20, 40)
    g.fillStyle = '#f2d24a'; g.fillRect(104, 110, 48, 40)
    g.fillStyle = 'rgba(255,255,255,0.7)'
    for (let k = 0; k < 9; k++) g.fillRect(108 + (k * 13) % 40, 80 + (k * 29) % 100, 3, 6)
    centred(g, 'CERVEJA', w / 2, 212, `bold 30px ${SIGN}`, '#ffffff')
    centred(g, 'BEM GELADA', w / 2, 240, `bold 22px ${SIGN}`, '#f2d24a')
  },
  pix(g, w, h) {
    g.fillStyle = '#ffffff'
    g.fillRect(0, 0, w, h)
    frame(g, w, h, '#2ab0a0', 8)
    g.fillStyle = '#2ab0a0'
    g.save(); g.translate(52, h / 2); g.rotate(Math.PI / 4); g.fillRect(-20, -20, 40, 40); g.restore()
    centred(g, 'ACEITAMOS', 160, 46, `bold 24px ${SIGN}`, '#333')
    centred(g, 'PIX', 160, 86, `bold 40px ${SIGN}`, '#2ab0a0')
  },
  fiado(g, w, h) {
    g.fillStyle = '#fff6d8'
    g.fillRect(0, 0, w, h)
    centred(g, 'FIADO', w / 2, 40, `bold 36px ${CHALK}`, '#c4161c')
    centred(g, 'só amanhã', w / 2, 88, `30px ${CHALK}`, '#1a1a1a')
    frame(g, w, h, '#c4161c', 5)
  },
  posterAcai(g, w, h) {
    g.fillStyle = '#4a1a5a'
    g.fillRect(0, 0, w, h)
    g.fillStyle = '#f4f2ea'
    g.beginPath(); g.moveTo(74, 120); g.lineTo(214, 120); g.lineTo(190, 240); g.lineTo(98, 240); g.fill() // a cup
    g.fillStyle = '#5a1a6a'
    g.beginPath(); g.ellipse(144, 120, 70, 22, 0, 0, Math.PI * 2); g.fill()
    g.fillStyle = '#f2d24a'; g.fillRect(110, 104, 16, 10); g.fillStyle = '#e8e0d0'; g.fillRect(150, 100, 22, 12)
    g.fillStyle = '#c4161c'; g.beginPath(); g.arc(140, 98, 8, 0, Math.PI * 2); g.fill()
    centred(g, 'AÇAÍ', w / 2, 300, `bold 56px ${SIGN}`, '#f2d24a')
    centred(g, 'na tigela', w / 2, 346, `italic 26px ${SERIF}`, '#ffffff')
  },
  pizzaPeel(g, w, h) {
    // a wooden peel hanging on the wall, cut out round its outline
    g.fillStyle = '#a8743a'
    g.fillRect(w / 2 - 12, 0, 24, h * 0.55)
    g.beginPath(); g.ellipse(w / 2, h * 0.76, w / 2 - 10, h * 0.22, 0, 0, Math.PI * 2); g.fill()
    g.strokeStyle = 'rgba(80,40,10,0.35)'; g.lineWidth = 2
    for (let k = 0; k < 6; k++) { g.beginPath(); g.moveTo(24 + k * 20, h * 0.58); g.lineTo(24 + k * 20, h * 0.95); g.stroke() }
  },
}
