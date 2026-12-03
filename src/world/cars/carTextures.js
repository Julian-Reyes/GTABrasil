// Paints the cars' texture atlas (layout in carAtlas.js) once in the
// browser, as two textures with the same layout:
//  - albedo: the colours (paint is near white, the instance colour tints it)
//  - params: what each pixel is made of: R clearcoat, G roughness, B
//    metalness (three.js reads these through clearcoatMap, roughnessMap and
//    metalnessMap), A how much the car's paint colour tints it
// so lacquered paint, glass, chrome, lenses, rubber and black plastic can all
// sit in one material and one draw call. Every drawing is worked out from
// the same profiles the geometry is lofted from (carModels.js), so windows,
// shut lines and lights land where the body's shape puts them.
import * as THREE from 'three'
import { CAR_MODELS, section, along, archRadius } from './carModels.js'
import { ATLAS, TILES, WHEEL, SIGN, SWATCH, swatchRect } from './carAtlas.js'

// what things are made of: albedo, clearcoat, roughness, metalness, tint
const MAT = {
  paint: { a: '#e4e4e4', cc: 1, r: 0.4, m: 0.3, t: 1 },
  glass: { a: '#05070a', cc: 0.5, r: 0.04, m: 0, t: 0 },
  trim: { a: '#17181a', cc: 0, r: 0.62, m: 0, t: 0 },
  gloss: { a: '#08090a', cc: 1, r: 0.3, m: 0, t: 0 }, // piano-black grille and pillar trim
  rubber: { a: '#141414', cc: 0, r: 0.93, m: 0, t: 0 },
  chrome: { a: '#d4d8dc', cc: 0, r: 0.1, m: 1, t: 0 },
  alloy: { a: '#bfc4c9', cc: 0.6, r: 0.25, m: 1, t: 0 },
  brake: { a: '#55585c', cc: 0, r: 0.45, m: 0.8, t: 0 },
  lens: { a: '#d6dde2', cc: 1, r: 0.08, m: 0.75, t: 0 },
  led: { a: '#f8f8f2', cc: 1, r: 0.15, m: 0, t: 0 },
  tail: { a: '#8a0d0c', cc: 1, r: 0.12, m: 0, t: 0 },
  tailDeep: { a: '#4e0606', cc: 1, r: 0.12, m: 0, t: 0 },
  amber: { a: '#d27512', cc: 1, r: 0.12, m: 0, t: 0 },
  plate: { a: '#f1f1ec', cc: 0.4, r: 0.35, m: 0, t: 0 },
  plateBlue: { a: '#1f4c9c', cc: 0.4, r: 0.35, m: 0, t: 0 },
  under: { a: '#101010', cc: 0, r: 0.9, m: 0, t: 0 },
  mirror: { a: '#a3acb4', cc: 1, r: 0.04, m: 1, t: 0 },
  sign: { a: '#f4f4ef', cc: 0.6, r: 0.3, m: 0, t: 0 },
  taxiBlue: { a: '#1d4f9e', cc: 1, r: 0.4, m: 0.25, t: 0 },
}

class Painter {
  constructor() {
    this.layers = ['a', 'p', 't'].map(() => {
      const c = document.createElement('canvas')
      c.width = ATLAS.w
      c.height = ATLAS.h
      return c.getContext('2d')
    })
    const [a, p, t] = this.layers
    a.fillStyle = MAT.under.a
    a.fillRect(0, 0, ATLAS.w, ATLAS.h)
    p.fillStyle = 'rgb(0, 230, 0)'
    p.fillRect(0, 0, ATLAS.w, ATLAS.h)
    t.fillStyle = '#000'
    t.fillRect(0, 0, ATLAS.w, ATLAS.h)
  }
  styles(mat) {
    const b = (v) => Math.round(v * 255)
    return [mat.a, `rgb(${b(mat.cc)}, ${b(mat.r)}, ${b(mat.m)})`, `rgb(${b(mat.t)}, ${b(mat.t)}, ${b(mat.t)})`]
  }
  /** Fill the path `shape(ctx)` builds with a material on every layer. */
  fill(shape, mat) {
    const s = this.styles(mat)
    this.layers.forEach((ctx, k) => {
      ctx.fillStyle = s[k]
      ctx.beginPath()
      shape(ctx)
      ctx.fill()
    })
  }
  /** Stroke a path in a material on every layer. */
  stroke(shape, mat, width) {
    const s = this.styles(mat)
    this.layers.forEach((ctx, k) => {
      ctx.strokeStyle = s[k]
      ctx.lineWidth = width
      ctx.lineCap = 'round'
      ctx.beginPath()
      shape(ctx)
      ctx.stroke()
    })
  }
  /** Colour only, keeping what the pixels are made of: shading, shut lines, dust. */
  shade(fn) {
    const ctx = this.layers[0]
    ctx.save()
    fn(ctx)
    ctx.restore()
  }
  /** Draw inside one tile only. */
  clip(rect, fn) {
    for (const ctx of this.layers) {
      ctx.save()
      ctx.beginPath()
      ctx.rect(...rect)
      ctx.clip()
    }
    fn()
    for (const ctx of this.layers) ctx.restore()
  }
}

const poly = (pts) => (ctx) => {
  ctx.moveTo(pts[0][0], pts[0][1])
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1])
  ctx.closePath()
}
const roundRect = (x, y, w, h, r) => (ctx) => ctx.roundRect(x, y, w, h, r)
const ellipse = (x, y, rx, ry) => (ctx) => ctx.ellipse(x, y, Math.max(0.1, rx), Math.max(0.1, ry), 0, 0, Math.PI * 2)

// ---- a model's side --------------------------------------------------------------------

function side(P, m, rect, isTaxi) {
  const [x0, y0, w, h] = rect
  const L2 = m.length / 2, H = m.height
  const X = (z) => x0 + ((z + L2) / m.length) * w
  const Y = (y) => y0 + (1 - y / H) * h
  const px = w / m.length // pixels per metre
  P.fill((c) => c.rect(...rect), MAT.paint)

  // dust settles low on the body
  P.shade((c) => {
    const g = c.createLinearGradient(0, Y(0.2), 0, Y(0.75))
    g.addColorStop(0, 'rgba(70,60,50,0.28)')
    g.addColorStop(1, 'rgba(70,60,50,0)')
    c.fillStyle = g
    c.fillRect(x0, Y(0.75), w, Y(0.2) - Y(0.75))
  })
  // the character line down the flank: a highlight over a soft shadow
  const crease = (z) => along(m.belt, z) - 0.15
  P.shade((c) => {
    c.lineWidth = 2
    c.strokeStyle = 'rgba(255,255,255,0.35)'
    c.beginPath()
    for (let z = -L2 + 0.25; z < L2 - 0.3; z += 0.1) c.lineTo(X(z), Y(crease(z)))
    c.stroke()
    c.strokeStyle = 'rgba(0,0,0,0.16)'
    c.beginPath()
    for (let z = -L2 + 0.25; z < L2 - 0.3; z += 0.1) c.lineTo(X(z), Y(crease(z)) + 3)
    c.stroke()
  })

  // compact SUVs wear black plastic round the arches and along the sills
  const R = archRadius(m)
  if (m.cladding) {
    for (const az of m.axles) P.fill((c) => c.arc(X(az), Y(m.wheel[0]), (R + 0.075) * px, 0, Math.PI * 2), MAT.trim)
    P.fill((c) => c.rect(X(m.axles[1]), Y(m.sill + 0.13), X(m.axles[0]) - X(m.axles[1]), Y(0) - Y(m.sill + 0.13)), MAT.trim)
    P.fill((c) => c.rect(x0, Y(m.bumpers[1] + 0.1), X(m.axles[1] - R) - x0, Y(0) - Y(m.bumpers[1] + 0.1)), MAT.trim)
    P.fill((c) => c.rect(X(m.axles[0] + R), Y(m.bumpers[0] + 0.1), x0 + w - X(m.axles[0] + R), Y(0) - Y(m.bumpers[0] + 0.1)), MAT.trim)
  }
  // the taxi's blue band
  if (isTaxi) P.fill((c) => {
    c.moveTo(X(-L2), Y(along(m.belt, -L2) - 0.2))
    for (let z = -L2; z <= L2; z += 0.1) c.lineTo(X(z), Y(along(m.belt, z) - 0.2))
    for (let z = L2; z >= -L2; z -= 0.1) c.lineTo(X(z), Y(along(m.belt, z) - 0.29))
    c.closePath()
  }, MAT.taxiBlue)

  // the side glass: under the roof's edge, over the waist, its front edge
  // leaning back with the A pillar and its rear with the C pillar
  const zFront = m.glass.front[0] - 0.06
  const zRear = m.hatchback ? m.glass.rear[0] + 0.3 : m.glass.rear[1] + 0.12
  const top = (z, inset) => {
    const s = section(m, z)
    const roofEdge = s.yt - 0.06
    const pillar = z > 0 ? (z - m.glass.front[1]) * 0.55 : (m.glass.rear[0] - z) * (m.hatchback ? 0.35 : 0.45)
    return Math.min(roofEdge, s.yt - 0.13 - Math.max(0, pillar)) - inset
  }
  const outline = (inset) => {
    const pts = []
    for (let z = zRear + inset; z <= zFront - inset; z += 0.04) {
      const b = along(m.belt, z) + 0.025 + inset
      const t = top(z, inset)
      if (t - b > 0.03) pts.push([z, t, b])
    }
    if (!pts.length) return null
    return [...pts.map(([z, t]) => [X(z), Y(t)]), ...pts.reverse().map(([z, , b]) => [X(z), Y(b)])]
  }
  const frame = outline(-0.025), glass = outline(0)
  if (frame) P.fill(poly(frame), MAT.gloss)
  if (glass) {
    P.fill(poly(glass), MAT.glass)
    // the sky caught in the glass, brighter toward the top
    P.shade((c) => {
      c.save()
      c.beginPath()
      poly(glass)(c)
      c.clip()
      const g = c.createLinearGradient(0, Y(along(m.belt, 0)), 0, Y(m.height))
      g.addColorStop(0, 'rgba(120,140,160,0)')
      g.addColorStop(1, 'rgba(150,170,190,0.18)')
      c.fillStyle = g
      c.fillRect(x0, y0, w, h)
      c.restore()
    })
  }
  // the B pillar, and on the sedan the rear door's fixed quarter light
  const [dF, dB, dR] = m.doors
  P.fill((c) => c.rect(X(dB) - 0.045 * px, Y(m.height), 0.09 * px, Y(along(m.belt, dB)) - Y(m.height)), MAT.gloss)
  if (!m.hatchback) P.fill((c) => c.rect(X(dR + 0.12) - 0.02 * px, Y(m.height), 0.04 * px, Y(along(m.belt, dR)) - Y(m.height)), MAT.gloss)
  // window seals along the waist
  P.fill((c) => {
    c.moveTo(X(zRear), Y(along(m.belt, zRear) + 0.03))
    for (let z = zRear; z <= zFront; z += 0.1) c.lineTo(X(z), Y(along(m.belt, z) + 0.03))
    for (let z = zFront; z >= zRear; z -= 0.1) c.lineTo(X(z), Y(along(m.belt, z) + 0.005))
    c.closePath()
  }, MAT.trim)

  // shut lines: the doors' edges, down to the sill or the rear arch
  const ybAt = (z) => section(m, z).yb
  const shut = (pts) => P.shade((c) => {
    c.strokeStyle = 'rgba(10,10,10,0.55)'
    c.lineWidth = 1.3
    c.beginPath()
    pts.forEach(([z, y], i) => (i ? c.lineTo(X(z), Y(y)) : c.moveTo(X(z), Y(y))))
    c.stroke()
  })
  const frontFoot = m.axles[0] - R - 0.04
  shut([[dF, along(m.belt, dF)], [dF - 0.06, along(m.belt, dF) - 0.3], [frontFoot, ybAt(frontFoot) + 0.04]])
  shut([[dB, along(m.belt, dB)], [dB, ybAt(dB) + 0.04]])
  shut([[dR, along(m.belt, dR)], [dR, ybAt(dR) + 0.03]])
  shut([[frontFoot, m.sill + 0.05], [dR, m.sill + 0.05]])

  // door handles, just ahead of each door's rear edge
  for (const z of [dB + 0.13, dR + 0.13]) {
    const y = along(m.belt, z) - 0.1
    P.shade((c) => {
      c.fillStyle = 'rgba(0,0,0,0.35)'
      c.beginPath()
      c.roundRect(X(z) - 0.1 * px, Y(y) - 0.015 * px, 0.2 * px, 0.04 * px, 0.02 * px)
      c.fill()
    })
    P.fill(roundRect(X(z) - 0.09 * px, Y(y) - 0.02 * px, 0.18 * px, 0.03 * px, 0.015 * px), MAT.paint)
    P.shade((c) => {
      c.fillStyle = 'rgba(255,255,255,0.35)'
      c.fillRect(X(z) - 0.08 * px, Y(y) - 0.02 * px, 0.16 * px, 0.008 * px)
    })
  }
  // the fuel filler flap over the rear arch, an indicator repeater behind the front one
  const fz = m.axles[1] + R + 0.1, fy = along(m.belt, fz) - 0.16
  P.shade((c) => {
    c.strokeStyle = 'rgba(10,10,10,0.6)'
    c.lineWidth = 1.4
    c.beginPath()
    c.arc(X(fz), Y(fy), 0.075 * px, 0, Math.PI * 2)
    c.stroke()
  })
  const rz = m.axles[0] - R - 0.12
  P.fill(ellipse(X(rz), Y(along(m.belt, rz) - 0.12), 0.035 * px, 0.012 * px), MAT.amber)

  // the lights where they wrap round the corners
  const hf = along(m.top, L2 - 0.1)
  P.fill(poly([[X(L2), Y(hf - 0.03)], [X(L2 - 0.22), Y(hf - 0.01)], [X(L2 - 0.14), Y(hf - 0.12)], [X(L2), Y(hf - 0.15)]]), MAT.lens)
  const tb = tailBox(m)
  P.fill(poly([[X(-L2), Y(tb[1])], [X(-L2 + 0.16), Y(tb[1] - 0.01)], [X(-L2 + 0.1), Y(tb[0])], [X(-L2), Y(tb[0])]]), MAT.tail)
}

/** The tail lights' bottom and top heights. */
function tailBox(m) {
  const L2 = m.length / 2
  const belt = along(m.belt, -L2)
  if (m.name === 'hatch') return [belt - 0.2, belt + 0.03]
  if (m.name === 'suv') return [belt - 0.22, belt + 0.04]
  const deck = along(m.top, -L2 + 0.06)
  return [deck - 0.19, deck - 0.04]
}

// ---- the plan from above -----------------------------------------------------------------

function top(P, m, rect) {
  const [x0, y0, w, h] = rect
  const L2 = m.length / 2, W = m.width / 2
  const X = (x) => x0 + ((x + W) / (2 * W)) * w
  const Y = (z) => y0 + (1 - (z + L2) / m.length) * h
  const pz = h / m.length
  P.fill((c) => c.rect(...rect), MAT.paint)

  const pane = (z0, z1, inset, mat) => {
    const pts = []
    for (let z = z0; z <= z1 + 1e-6; z += (z1 - z0) / 16) pts.push([z, section(m, z).corner - 0.09 - inset])
    P.fill(poly([...pts.map(([z, x]) => [X(x), Y(z)]), ...pts.reverse().map(([z, x]) => [X(-x), Y(z)])]), mat)
  }
  // the windscreen, its black frit border, the cowl and the wipers at its foot
  const [f0, f1] = m.glass.front
  pane(f1, f0, -0.03, MAT.gloss)
  pane(f1 + 0.02, f0 - 0.04, 0, MAT.glass)
  P.fill((c) => c.rect(X(-W * 0.88), Y(f0 + 0.02), X(W * 0.88) - X(-W * 0.88), 0.07 * pz), MAT.trim)
  for (const s of [-1, 1]) P.stroke((c) => {
    c.moveTo(X(s * W * 0.62), Y(f0 - 0.02))
    c.lineTo(X(s * W * 0.62 - W * 0.5), Y(f0 - 0.12))
  }, MAT.trim, 3)
  // the rear glass, where it lies back far enough to be seen from above
  if (!m.hatchback) {
    const [r0, r1] = m.glass.rear
    pane(r1, r0, -0.03, MAT.gloss)
    pane(r1 + 0.03, r0 - 0.02, 0, MAT.glass)
  }
  // bonnet shut line and its sides, the boot lid on a sedan
  const shut = (pts) => P.shade((c) => {
    c.strokeStyle = 'rgba(10,10,10,0.7)'
    c.lineWidth = 1.6
    c.beginPath()
    pts.forEach(([x, z], i) => (i ? c.lineTo(X(x), Y(z)) : c.moveTo(X(x), Y(z))))
    c.stroke()
  })
  const hz = L2 - 0.1
  shut([[-W * 0.82, f0 + 0.08], [-W * 0.86, hz - 0.05], [-W * 0.6, hz], [W * 0.6, hz], [W * 0.86, hz - 0.05], [W * 0.82, f0 + 0.08]])
  if (!m.hatchback) shut([[-W * 0.82, m.glass.rear[1] - 0.04], [-W * 0.84, -L2 + 0.12], [W * 0.84, -L2 + 0.12], [W * 0.82, m.glass.rear[1] - 0.04]])
  // a soft sheen down the middle of the bonnet and roof
  P.shade((c) => {
    const g = c.createLinearGradient(X(-W), 0, X(W), 0)
    g.addColorStop(0, 'rgba(0,0,0,0.08)')
    g.addColorStop(0.5, 'rgba(255,255,255,0.1)')
    g.addColorStop(1, 'rgba(0,0,0,0.08)')
    c.fillStyle = g
    c.globalCompositeOperation = 'source-atop'
    c.fillRect(x0, y0, w, h)
  })
}

// ---- the front ---------------------------------------------------------------------------

function front(P, m, rect) {
  const [x0, y0, w, h] = rect
  const L2 = m.length / 2, W = m.width / 2, H = m.height
  const X = (x) => x0 + ((x + W) / (2 * W)) * w
  const Y = (y) => y0 + (1 - y / H) * h
  const pm = w / m.width
  P.fill((c) => c.rect(...rect), MAT.paint)
  const lo = m.bumpers[0], hi = along(m.top, L2 - 0.1), span = hi - lo

  // headlights: swept back to the outer corner, a chrome reflector, a projector and an LED strip
  for (const s of [-1, 1]) {
    const shape = [[s * W * 0.4, hi - 0.03 * span], [s * W * 0.95, hi - 0.06 * span], [s * W * 0.97, hi - 0.24 * span], [s * W * 0.5, hi - 0.3 * span], [s * W * 0.38, hi - 0.2 * span]]
    P.fill(poly(shape.map(([x, y]) => [X(x), Y(y)])), MAT.gloss)
    const inner = shape.map(([x, y]) => [X(x * 0.97 + s * W * 0.015), Y(y - 0.012 * Math.sign(y - (hi - 0.16 * span)))])
    P.fill(poly(inner), MAT.lens)
    P.fill(ellipse(X(s * W * 0.58), Y(hi - 0.15 * span), 0.06 * pm, 0.06 * pm), MAT.chrome)
    P.fill(ellipse(X(s * W * 0.58), Y(hi - 0.15 * span), 0.035 * pm, 0.035 * pm), MAT.gloss)
    P.fill(ellipse(X(s * W * 0.8), Y(hi - 0.14 * span), 0.05 * pm, 0.045 * pm), MAT.chrome)
    P.stroke((c) => {
      c.moveTo(X(s * W * 0.45), Y(hi - 0.24 * span))
      c.lineTo(X(s * W * 0.93), Y(hi - 0.21 * span))
    }, MAT.led, 0.018 * pm)
  }
  // the grille between them: piano black with a mesh, a chrome bar over it, a blank badge
  const gw = W * 0.36
  P.fill(roundRect(X(-gw), Y(hi - 0.06 * span), X(gw) - X(-gw), Y(hi - 0.34 * span) - Y(hi - 0.06 * span), 0.03 * pm), MAT.gloss)
  P.shade((c) => {
    c.fillStyle = 'rgba(60,62,66,0.7)'
    for (let gy = Y(hi - 0.08 * span); gy < Y(hi - 0.33 * span); gy += 0.03 * pm) {
      for (let gx = X(-gw) + 4; gx < X(gw) - 4; gx += 0.04 * pm) c.fillRect(gx + ((gy / (0.03 * pm)) % 2) * 0.02 * pm, gy, 0.022 * pm, 0.01 * pm)
    }
  })
  P.fill((c) => c.rect(X(-gw), Y(hi - 0.06 * span), X(gw) - X(-gw), 0.018 * pm), MAT.chrome)
  P.fill(ellipse(X(0), Y(hi - 0.18 * span), 0.07 * pm, 0.035 * pm), MAT.chrome)
  // the lower intake with its mesh, fog lights in its corners
  const iy0 = lo + 0.04 * span, iy1 = lo + 0.26 * span
  P.fill(poly([[X(-W * 0.62), Y(iy1)], [X(W * 0.62), Y(iy1)], [X(W * 0.55), Y(iy0)], [X(-W * 0.55), Y(iy0)]]), MAT.trim)
  P.shade((c) => {
    c.fillStyle = 'rgba(45,45,48,0.8)'
    for (let gy = Y(iy1) + 3; gy < Y(iy0) - 2; gy += 0.025 * pm) c.fillRect(X(-W * 0.5), gy, X(W * 0.5) - X(-W * 0.5), 0.006 * pm)
  })
  for (const s of [-1, 1]) {
    P.fill(ellipse(X(s * W * 0.76), Y(lo + 0.15 * span), 0.06 * pm, 0.045 * pm), MAT.trim)
    P.fill(ellipse(X(s * W * 0.76), Y(lo + 0.15 * span), 0.035 * pm, 0.03 * pm), MAT.lens)
  }
  plate(P, X(0), Y(lo + 0.42 * span), pm, 'RIO4F27')
  // the bonnet's leading edge
  P.shade((c) => {
    c.fillStyle = 'rgba(0,0,0,0.25)'
    c.fillRect(x0, Y(hi) - 1, w, 2)
  })
}

/** A Mercosul number plate centred at (cx, cy): white, a blue band across the top, black letters. */
function plate(P, cx, cy, pm, text) {
  const pw = 0.4 * pm, ph = 0.13 * pm
  P.fill(roundRect(cx - pw / 2 - 2, cy - ph / 2 - 2, pw + 4, ph + 4, 3), MAT.trim)
  P.fill(roundRect(cx - pw / 2, cy - ph / 2, pw, ph, 2), MAT.plate)
  P.fill((c) => c.rect(cx - pw / 2, cy - ph / 2, pw, ph * 0.24), MAT.plateBlue)
  P.shade((c) => {
    c.fillStyle = '#ffffff'
    c.font = `bold ${Math.max(4, ph * 0.18)}px sans-serif`
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    c.fillText('BRASIL', cx, cy - ph * 0.38)
    c.fillStyle = '#111111'
    c.font = `bold ${ph * 0.62}px sans-serif`
    c.fillText(text, cx, cy + ph * 0.12, pw * 0.92)
  })
}

// ---- the rear ----------------------------------------------------------------------------

function rear(P, m, rect) {
  const [x0, y0, w, h] = rect
  const L2 = m.length / 2, W = m.width / 2, H = m.height
  // seen from behind: a runs from the viewer's left to right
  const X = (a) => x0 + a * w
  const Xm = (x) => X((W - x) / (2 * W))
  const Y = (y) => y0 + (1 - y / H) * h
  const pm = w / m.width
  P.fill((c) => c.rect(...rect), MAT.paint)
  const lo = m.bumpers[1]
  const belt = along(m.belt, -L2)
  const [tl0, tl1] = tailBox(m)

  // the tailgate's glass on a hatch or SUV, with the third brake light over it
  if (m.hatchback) {
    const g0 = belt + 0.04, g1 = along(m.top, m.glass.rear[0]) - 0.03
    const s0 = section(m, -L2 + 0.05), s1 = section(m, m.glass.rear[0])
    const pts = [[s0.corner - 0.14, g0], [s1.corner - 0.16, g1], [-(s1.corner - 0.16), g1], [-(s0.corner - 0.14), g0]]
    P.fill(poly(pts.map(([x, y]) => [Xm(x * 1.04), Y(y + (y > g0 ? 0.02 : -0.02))])), MAT.gloss)
    P.fill(poly(pts.map(([x, y]) => [Xm(x), Y(y)])), MAT.glass)
    P.fill((c) => c.rect(Xm(0.2), Y(g1 + 0.025), Xm(-0.2) - Xm(0.2), 0.022 * pm), MAT.tail)
  }
  // tail lights: a red lens with a darker inner ring, the indicator and reversing light
  for (const s of [-1, 1]) {
    const inner = m.name === 'sedan' || m.name === 'taxi' ? 0.42 : 0.6
    const xs = [s * W * inner, s * W * 0.98]
    const shape = [[xs[0], tl1], [xs[1], tl1 - 0.01], [xs[1] - s * 0.02, tl0], [xs[0], tl0 + 0.02]]
    P.fill(poly(shape.map(([x, y]) => [Xm(x), Y(y)])), MAT.tail)
    const mid = (xs[0] + xs[1]) / 2
    P.fill(roundRect(Math.min(Xm(mid), Xm(xs[1] - s * 0.04)), Y(tl1 - 0.03), Math.abs(Xm(xs[1] - s * 0.04) - Xm(mid)), Y(tl0 + 0.04) - Y(tl1 - 0.03), 4), MAT.tailDeep)
    P.fill((c) => c.rect(Math.min(Xm(xs[0] + s * 0.02), Xm(xs[0] + s * 0.12)), Y(tl1 - 0.03), Math.abs(Xm(xs[0] + s * 0.12) - Xm(xs[0] + s * 0.02)), Y(tl0 + 0.05) - Y(tl1 - 0.03)), MAT.lens)
    P.fill((c) => c.rect(Math.min(Xm(mid - s * 0.02), Xm(mid + s * 0.06)), Y(tl1 - 0.03), Math.abs(Xm(mid + s * 0.06) - Xm(mid - s * 0.02)), Y(tl0 + 0.05) - Y(tl1 - 0.03)), MAT.amber)
  }
  // the plate in its recess, a chrome handle strip over it
  const py = lo + 0.48 * (Math.min(belt, tl0) - lo)
  P.shade((c) => {
    c.fillStyle = 'rgba(0,0,0,0.3)'
    c.fillRect(X(0.5) - 0.24 * pm, Y(py) - 0.09 * pm, 0.48 * pm, 0.18 * pm)
  })
  plate(P, X(0.5), Y(py), pm, 'KQP8B41')
  P.fill((c) => c.rect(X(0.5) - 0.28 * pm, Y(py + 0.12), 0.56 * pm, 0.02 * pm), MAT.chrome)
  // the bumper's black diffuser with red reflectors
  P.fill((c) => c.rect(x0, Y(lo + 0.12), w, Y(lo) - Y(lo + 0.12) + 2), MAT.trim)
  for (const s of [-1, 1]) P.fill((c) => c.rect(Math.min(Xm(s * W * 0.7), Xm(s * W * 0.88)), Y(lo + 0.1), Math.abs(Xm(s * W * 0.88) - Xm(s * W * 0.7)), 0.025 * pm), MAT.tailDeep)
  // shut lines round the tailgate or boot lid
  P.shade((c) => {
    c.strokeStyle = 'rgba(10,10,10,0.7)'
    c.lineWidth = 1.6
    c.beginPath()
    const by = lo + 0.24
    c.moveTo(Xm(W * 0.6), Y(m.hatchback ? H : belt + 0.03))
    c.lineTo(Xm(W * 0.62), Y(by))
    c.lineTo(Xm(-W * 0.62), Y(by))
    c.lineTo(Xm(-W * 0.6), Y(m.hatchback ? H : belt + 0.03))
    c.stroke()
  })
}

// ---- the wheel ---------------------------------------------------------------------------

function wheel(P, rect) {
  const [x0, y0, w] = rect
  const cx = x0 + w / 2, cy = y0 + w / 2, R = w / 2
  P.fill((c) => c.rect(...rect), MAT.under)
  // behind the spokes: the brake disc and its caliper
  P.fill(ellipse(cx, cy, R * 0.86, R * 0.86), MAT.brake)
  P.fill(ellipse(cx, cy, R * 0.42, R * 0.42), MAT.under)
  P.fill(roundRect(cx + R * 0.45, cy - R * 0.38, R * 0.3, R * 0.5, R * 0.08), MAT.trim)
  P.shade((c) => {
    c.strokeStyle = 'rgba(30,30,30,0.5)'
    c.lineWidth = 1
    for (let r = R * 0.48; r < R * 0.85; r += 5) {
      c.beginPath()
      c.arc(cx, cy, r, 0, Math.PI * 2)
      c.stroke()
    }
  })
  // the rim, five split spokes, the hub
  P.stroke((c) => c.arc(cx, cy, R * 0.93, 0, Math.PI * 2), MAT.alloy, R * 0.14)
  for (let k = 0; k < 5; k++) {
    const a = (k / 5) * Math.PI * 2 - Math.PI / 2
    for (const d of [-0.11, 0.11]) {
      const b = a + d
      const ca = Math.cos(b), sa = Math.sin(b), cn = -sa, sn = ca
      const r0 = R * 0.24, r1 = R * 0.9
      P.fill(poly([
        [cx + ca * r0 + cn * R * 0.05, cy + sa * r0 + sn * R * 0.05],
        [cx + ca * r1 + cn * R * 0.035, cy + sa * r1 + sn * R * 0.035],
        [cx + ca * r1 - cn * R * 0.035, cy + sa * r1 - sn * R * 0.035],
        [cx + ca * r0 - cn * R * 0.05, cy + sa * r0 - sn * R * 0.05],
      ]), MAT.alloy)
    }
  }
  P.fill(ellipse(cx, cy, R * 0.3, R * 0.3), MAT.alloy)
  // machined faces catch the light on one side
  P.shade((c) => {
    const g = c.createLinearGradient(cx - R, cy - R, cx + R, cy + R)
    g.addColorStop(0, 'rgba(255,255,255,0.18)')
    g.addColorStop(1, 'rgba(0,0,0,0.22)')
    c.globalCompositeOperation = 'source-atop'
    c.fillStyle = g
    c.fillRect(x0, y0, w, w)
  })
  for (let k = 0; k < 5; k++) {
    const a = (k / 5) * Math.PI * 2 - Math.PI / 2 + Math.PI / 5
    P.fill(ellipse(cx + Math.cos(a) * R * 0.19, cy + Math.sin(a) * R * 0.19, R * 0.035, R * 0.035), MAT.chrome)
  }
  P.fill(ellipse(cx, cy, R * 0.11, R * 0.11), MAT.gloss)
  P.stroke((c) => c.arc(cx, cy, R * 0.11, 0, Math.PI * 2), MAT.chrome, R * 0.02)
  // the edge of the rim where it meets the tyre
  P.stroke((c) => c.arc(cx, cy, R * 0.99, 0, Math.PI * 2), MAT.rubber, R * 0.03)
}

function sign(P, rect) {
  const [x0, y0, w, h] = rect
  P.fill((c) => c.rect(...rect), MAT.sign)
  P.shade((c) => {
    c.fillStyle = '#1d3f86'
    c.font = `bold ${h * 0.72}px sans-serif`
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    c.fillText('TAXI', x0 + w / 2, y0 + h * 0.54)
  })
}

let textures = null
/** { albedo, params }: the atlas, painted on first use. */
export function carTextures() {
  if (textures) return textures
  const P = new Painter()
  CAR_MODELS.forEach((m, i) => {
    const t = TILES[i]
    P.clip(t.side, () => side(P, m, t.side, !!m.taxi))
    if (m.taxi) return // the rest is the sedan's
    P.clip(t.top, () => top(P, m, t.top))
    P.clip(t.front, () => front(P, m, t.front))
    P.clip(t.rear, () => rear(P, m, t.rear))
  })
  P.clip(WHEEL, () => wheel(P, WHEEL))
  P.clip(SIGN, () => sign(P, SIGN))
  for (const [name, k] of Object.entries(SWATCH)) P.fill((c) => c.rect(...swatchRect(k)), MAT[name] || MAT.paint)

  const albedo = new THREE.CanvasTexture(P.layers[0].canvas)
  albedo.colorSpace = THREE.SRGBColorSpace
  albedo.anisotropy = 8
  // the params: R, G, B from the material layer, A from the tint layer, rows
  // flipped so the data's first row is the bottom (v = 0), as the albedo's is
  const mat = P.layers[1].getImageData(0, 0, ATLAS.w, ATLAS.h).data
  const tint = P.layers[2].getImageData(0, 0, ATLAS.w, ATLAS.h).data
  const data = new Uint8Array(ATLAS.w * ATLAS.h * 4)
  for (let y = 0; y < ATLAS.h; y++) {
    const src = y * ATLAS.w * 4, dst = (ATLAS.h - 1 - y) * ATLAS.w * 4
    for (let x = 0; x < ATLAS.w * 4; x += 4) {
      data[dst + x] = mat[src + x]
      data[dst + x + 1] = mat[src + x + 1]
      data[dst + x + 2] = mat[src + x + 2]
      data[dst + x + 3] = tint[src + x]
    }
  }
  const params = new THREE.DataTexture(data, ATLAS.w, ATLAS.h, THREE.RGBAFormat)
  params.generateMipmaps = true
  params.minFilter = THREE.LinearMipmapLinearFilter
  params.magFilter = THREE.LinearFilter
  params.anisotropy = 8
  params.needsUpdate = true
  textures = { albedo, params }
  return textures
}
