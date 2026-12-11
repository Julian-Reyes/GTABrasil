import * as THREE from 'three'
import { SUN_DIR, SUN_COLOR, FOG_COLOR, NIGHT } from './env.js'
import { makeInstanced } from './instancing.js'
import { groundAt } from './collide.js'
import { HOLE } from '../interiors/hole.js'
import { OVEN_WIDTH, ROOM } from '../interiors/interiorPlan.js'
import { planDetails, facadeAt, shopfrontAt, PASTILHA_FINISH, SIGN_COUNT, SHOPS, SHUTTER as SHUTTER_HEX, BUILDING_NAMES, NAME_COUNT, GARAGE_SLOT, GROUND_FLOOR, UPPER_FLOOR, STYLE, PIZZA_SLOT, districtAt } from './buildings.js'
import { WEAR_GLSL, wearTexture } from './weathering.js'

const ROOM_COUNTER_BACK = ROOM.counterBack
const SHOP_SPILL_FAR = 110

// Draws the planned buildings (buildings.js). Each building is one instanced
// box whose facade is drawn in the fragment shader from a few numbers per
// building: style, which faces are on a street, ground-floor kind, storeys,
// balconies, finish. Everything that sticks out (balcony slabs and rails,
// marquises, awnings, signs, AC units, rooftop machine rooms, water tanks,
// tile roofs) is one instanced mesh per kind, so the whole city is a dozen
// draw calls. Flat details don't cast shadows; the shadow map is re-rendered
// as the rider moves (Lights.jsx), so it only holds the big shapes.

const flatMat = (extra) => new THREE.MeshStandardMaterial({ flatShading: true, roughness: 0.9, ...extra })
const boxGeo = () => new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0)
const linear = (hex) => new THREE.Color(hex)

const SHUTTER = SHUTTER_HEX.map(linear)
const WINDOW_SHUTTER = [0x2f6b4f, 0x24507a, 0x6b4a2f, 0xf3f0e8, 0x8a3b2c].map(linear)
const PASTILHA = PASTILHA_FINISH.map(linear)

export const REGION = 1000
// Region detail is hidden when the camera is this far from the region's bounds.
export const DETAIL_FAR = 700

// One rounded slab and a solid parapet following its front and returns.
// Local +z faces the street. The open ends of the parapet stop inside the wall.
function curvedBalconyGeo() {
  const outline = [[-0.5, -0.025]]
  for (const side of [-1, 1]) {
    for (let i = 0; i <= 3; i++) {
      const a = Math.PI * (side === -1 ? 1 - i / 6 : 0.5 - i / 6)
      outline.push([side * 0.34 + 0.16 * Math.cos(a), 0.19 + 0.81 * Math.sin(a)])
    }
  }
  outline.push([0.5, -0.025])
  const positions = [], indices = []
  const layer = (y, sx = 1, sz = 1) => {
    const start = positions.length / 3
    for (const [x, z] of outline) positions.push(sx * x, y, sz * z)
    return start
  }
  const strip = (a, b) => {
    for (let i = 0; i < outline.length - 1; i++) {
      const j = i + 1
      indices.push(a + i, a + j, b + j, a + i, b + j, b + i)
    }
  }
  const bottom = layer(0), deck = layer(0.14)
  for (let i = 1; i < outline.length - 1; i++) {
    indices.push(bottom, bottom + i + 1, bottom + i, deck, deck + i, deck + i + 1)
  }
  strip(layer(0), layer(0.14))
  strip(layer(0.14, 0.99, 0.98), layer(1.04, 0.99, 0.98))
  strip(layer(1.04, 0.95, 0.85), layer(0.14, 0.95, 0.85))
  strip(layer(1.04, 0.99, 0.98), layer(1.04, 0.95, 0.85))

  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  return geo
}

/**
 * How worn each neighbourhood's buildings are (weathering.js): the range a building's wear is drawn from. Ipanema,
 * Leblon and the Lagoa are the fancy end, kept up; Copacabana and Botafogo are older and grimier; the streets
 * climbing into the favelas worst of all.
 */
export const WEAR = {
  leblon: [0.02, 0.18], ipanema: [0.03, 0.22], lagoa: [0.02, 0.16], gavea: [0.1, 0.38],
  copacabana: [0.3, 0.78], botafogo: [0.28, 0.75], hillside: [0.55, 0.95],
  flamengo: [0.25, 0.65], centro: [0.3, 0.8], lapa: [0.5, 0.92], saude: [0.45, 0.9],
}
const wearHash = (x, z) => {
  const s = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453
  return s - Math.floor(s)
}
/**
 * A building's (or a sign's) wear at (x, z): its neighbourhood's range, picked by a hash of the place (no RNG
 * stream), now and then an old one among the new in the fancy districts; the turned seafront row is kept up,
 * raw brick fronts are worse.
 */
export function wearAt(x, z, { seafront = false, raw = false } = {}) {
  const [a, b] = WEAR[districtAt(x, z)] || WEAR.copacabana
  let w = a + (b - a) * wearHash(x, z)
  if (b < 0.25 && wearHash(z, x) > 0.88) w += 0.2 // an older building left behind
  if (seafront) w *= 0.45
  if (raw) w += 0.15
  return Math.min(1, w)
}

const POSTERS = [
  ['SAMBA', 'RODA DA LADEIRA', 'SEXTA · BOA NOITE', '#c99043', '#482719'],
  ['BAILE', 'BATIDA DA RUA', 'SÁBADO · PISTA LIVRE', '#ae526a', '#3d2346'],
  ['SARAU', 'VERSOS NA CALÇADA', 'TRAGA SEU POEMA', '#79a3a3', '#223944'],
  ['SUMIU', 'GATA PITANGA', 'DEIXE RECADO NO BAR', '#ddd6c4', '#50453c', true],
  ['SHOW', 'TRIO DA MARÉ MANSA', 'DOMINGO · AO VIVO', '#c9b565', '#28453a'],
  ['FORRÓ', 'PÉ DE CIMENTO', 'SÁBADO · NA PRAÇA', '#bf7460', '#4c302d'],
  ['FEIRA', 'TROCA DE VINIL', 'DOMINGO · NA ESQUINA', '#9d9cb0', '#3e3640'],
  ['SUMIU', 'GATO PINGADO', 'AVISE NA PADARIA', '#d8d1bc', '#3d3c40', true],
]

// One sample gives the whole cluster: scraps of the old bill, a torn new sheet and a small sticker.
function posterAtlas() {
  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = 256
  const ctx = canvas.getContext('2d')
  for (const [i, [title, name, note, paper, ink, cat]] of POSTERS.entries()) {
    const grain = (n) => wearHash(i + 1, n + 1)
    const t = i * 27
    ctx.save()
    ctx.translate((i % 4) * 128 + 64, Math.floor(i / 4) * 128 + 64)
    const sheet = (x, y, w, h, angle, color, paint) => {
      ctx.save()
      ctx.translate(x, y)
      ctx.rotate(angle)
      ctx.beginPath()
      ctx.moveTo(0, 1)
      for (let k = 1; k <= 8; k++) ctx.lineTo(w * k / 8, grain(t + k) * 4)
      ctx.lineTo(w - 2, h * 0.52)
      ctx.lineTo(w - 7, h * 0.57)
      ctx.lineTo(w - 1, h * 0.62)
      for (let k = 8; k >= 0; k--) ctx.lineTo(w * k / 8, h - grain(t + 15 + k) * (k === 2 ? 16 : 7))
      ctx.lineTo(3, h * 0.40)
      ctx.closePath()
      ctx.clip()
      ctx.fillStyle = color
      ctx.fillRect(0, 0, w, h)
      paint?.()
      for (let k = 0; k < 80; k++) {
        ctx.fillStyle = k % 3 === 0 ? '#64534530' : '#fff8d730'
        ctx.fillRect(w * grain(k * 3 + 1), h * grain(k * 3 + 2), 1 + 5 * grain(k * 3 + 3), 1 + grain(k * 3))
      }
      ctx.restore()
    }
    sheet(-48, -40, 84, 97, -0.13, i % 2 === 0 ? '#aea394' : '#a18d73', () => {
      ctx.fillStyle = '#725948'
      ctx.fillRect(7, 10, 70, 5)
      ctx.fillRect(10, 83, 63, 3)
    })
    sheet(-37 + 10 * grain(90), -56, 81, 98, (grain(94) - 0.5) * 0.21, paper, () => {
      ctx.fillStyle = ink
      ctx.textAlign = 'center'
      ctx.font = cat ? 'bold 18px sans-serif' : '900 italic 19px sans-serif'
      ctx.fillText(title, 40, 24, 72)
      if (cat) {
        // The charcoal silhouette printed on the lost-cat sheet.
        ctx.fillRect(17, 29, 46, 34)
        ctx.fillStyle = '#c5b7a0'
        ctx.beginPath()
        ctx.moveTo(29, 39)
        ctx.lineTo(31, 32)
        ctx.lineTo(38, 38)
        ctx.lineTo(46, 38)
        ctx.lineTo(51, 33)
        ctx.lineTo(53, 46)
        ctx.quadraticCurveTo(54, 58, 41, 59)
        ctx.quadraticCurveTo(27, 57, 29, 39)
        ctx.fill()
        ctx.fillStyle = ink
        ctx.fillRect(34, 46, 4, 2)
        ctx.fillRect(44, 46, 4, 2)
      } else {
        ctx.strokeStyle = ink
        ctx.lineWidth = 2
        ctx.beginPath()
        for (let k = 0; k < 4; k++) {
          ctx.moveTo(8, 43 + k * 4)
          ctx.quadraticCurveTo(28, 22 + k * 4, 45, 45 + k * 2)
          ctx.quadraticCurveTo(59, 61 + k * 2, 73, 35 + k * 4)
        }
        ctx.stroke()
      }
      ctx.font = 'bold 10px sans-serif'
      ctx.fillText(name, 40, 74, 72)
      ctx.font = '7px sans-serif'
      ctx.fillText(note, 40, 84, 68)
    })
    ctx.translate(20 + grain(98) * 8, 34)
    ctx.rotate(0.16)
    ctx.fillStyle = '#ddd0ab'
    ctx.fillRect(0, 0, 28, 13)
    ctx.fillStyle = '#654f3f'
    ctx.textAlign = 'center'
    ctx.font = 'bold 7px sans-serif'
    ctx.fillText(i % 2 ? 'SARAU' : 'SOM', 14, 9)
    ctx.restore()
  }
  const atlas = new THREE.CanvasTexture(canvas)
  atlas.colorSpace = THREE.SRGBColorSpace
  return atlas
}

const POSTER_GLSL = /* glsl */ `
  uniform sampler2D uPosters;
  vec4 pastedPaper(vec2 q, vec2 dx, vec2 dy, float seed, float wear, float fade) {
    if (max(abs(q.x), abs(q.y)) >= 0.5) return vec4(0.0);
    float i = floor(seed * ${POSTERS.length.toFixed(1)});
    vec2 slot = vec2(mod(i, 4.0), 1.0 - floor(i / 4.0));
    vec2 scale = vec2(0.25, 0.5);
    vec4 paper = textureGrad(uPosters, (slot + 0.5 + q * 0.97) * scale, dx * scale * 0.97, dy * scale * 0.97);
    return vec4(wFade(paper.rgb, 0.35 + 0.55 * wear), paper.a * fade * 0.89);
  }
`

const FACADE = /* glsl */ `
  float winMask = 0.0;
  float windowArea = 0.0; // includes shutters and frames that should also skip wall weathering
  float glassFade = 1.0; // the facade's distance fade, for the glass's roughness
  float cladGloss = 0.0; // polished granite on the ground floor: a sheen that reflects the street
  float paneLit = 1.0; // how much of a lit room's light gets through this pixel (curtains, blinds, frames)
  float bumpH = 0.0; // relief in metres off the wall, for the bump (facadeBump(), after the normal)
  float winGlint = 0.0;
  float sunFacing = 0.0;
  vec3 winLight = vec3(0.0); // a room lit behind the glass, at night
  vec3 col = diffuseColor.rgb;
  vec3 wall = col;
  float style = vInfo.x;
  float below = vInfo.z;
  float groundKind = vInfo.w;
  float floors = vMore.x;
  float h = vBoxPos.y - below;      // metres above the ground floor
  float topH = vBoxSize.y - below;  // roof height above the ground floor
  vec3 TRIM = vec3(0.93, 0.91, 0.84);
  vec3 CONCRETE = vec3(0.32, 0.31, 0.28);

  if (vBoxNormal.y > 0.5) {
    // flat roof: concrete slab inside a parapet in the wall colour
    vec2 edge = 0.5 * vBoxSize.xz - abs(vBoxPos.xz);
    float rim = 1.0 - smoothstep(0.3, 0.45, min(edge.x, edge.y));
    vec3 slab = vec3(0.30, 0.29, 0.27) * (0.88 + 0.24 * fract(vSeed * 17.0));
    col = mix(slab, wall * 0.9, rim);
  } else if (vBoxNormal.y < -0.5) {
    col = vec3(0.24, 0.23, 0.21); // underside of the floors that overhang a set-back ground floor
  } else {
    float bit = vBoxNormal.x > 0.5 ? 1.0 : (vBoxNormal.x < -0.5 ? 2.0 : (vBoxNormal.z > 0.5 ? 4.0 : 8.0));
    float street = mod(floor(vInfo.y / bit + 0.01), 2.0);
    float mainFront = abs(vMore.y - bit) < 0.5 ? 1.0 : 0.0; // vMore.y: the face with balconies
    bool xFace = abs(vBoxNormal.x) > 0.5;
    vec2 tangent = xFace ? vec2(-vBoxAxis.y, vBoxAxis.x) : vBoxAxis;
    vec2 outward = xFace ? vBoxAxis * vBoxNormal.x : vec2(-vBoxAxis.y, vBoxAxis.x) * vBoxNormal.z;
    sunFacing = dot(outward, uSunDir.xz);
    float W = xFace ? vBoxSize.z : vBoxSize.x;
    float u = (xFace ? vBoxPos.z : vBoxPos.x) + 0.5 * W; // metres along the wall
    vec2 wallDx = dFdx(vec2(u, h)), wallDy = dFdy(vec2(u, h));
    vec2 footprint = max(abs(wallDx) + abs(wallDy), vec2(1e-4)); // metres per pixel along and up the wall
    float px = max(footprint.x, footprint.y);
    float aa = px * 0.75;
    float fade = smoothstep(0.1, 0.3, px); // small detail fades to its average tone with distance
    glassFade = fade;
    float fs = fract(vSeed * 7.31 + bit * 0.137);
    float shutters = mod(mod(vMore.w, 4.0), 2.0);
    float upper = h - ${GROUND_FLOOR.toFixed(1)};
    float fy = mod(upper, ${UPPER_FLOOR.toFixed(1)});
    float distanceFade = smoothstep(${(DETAIL_FAR - 100).toFixed(1)}, ${DETAIL_FAR.toFixed(1)}, -vViewPosition.z);
    float tileMode = vMore.z;
    float pitch = mix(0.025, 0.05, fract(vSeed * 9.31));
    float tiled = 0.0;

    if (tileMode > 0.5 && upper >= 0.0) {
      if (tileMode < 1.5) {
        tiled = 1.0; // full wall finish
      } else if (street > 0.5 && tileMode < 2.5) {
        tiled = smoothstep(0.52 - aa, 0.52 + aa, min(u, W - u)) *
          (1.0 - smoothstep(0.76 - aa, 0.76 + aa, fy)); // panels below the sills
      } else if (street > 0.5) {
        float bw = W / max(1.0, floor(W / 2.5));
        float pier = mainFront > 0.5 ? abs(min(u, W - u) - 0.38) : abs(fract(u / bw + 0.5) - 0.5) * bw;
        tiled = 1.0 - smoothstep(0.23 - aa, 0.23 + aa, pier);
      }
      if (tiled > 0.0) {
        col = mix(col, uPastilha[int(vFacade.x)] * pastilha(vec2(u, h), pitch, footprint, distanceFade), tiled);
      }
    }
    if (style > 2.5 && style < 3.5) {
      // raw brick: offset courses, every brick fired a little differently
      float rowi = floor(h / 0.22 + 40.0);
      float bu = u / 0.45 + 0.5 * mod(rowi, 2.0);
      float tone = 0.86 + 0.28 * bHash(vec2(floor(bu), rowi) + vSeed * 13.0);
      // positive within ~2 cm of a brick's edge: the mortar joints
      float joint = max(abs(fract(bu) - 0.5) * 0.45 - 0.205, abs(fract(h / 0.22) - 0.5) * 0.22 - 0.095);
      vec3 brick = mix(col * tone, vec3(0.33, 0.31, 0.28), smoothstep(-0.004, 0.004, joint) * 0.7);
      col = mix(brick, col, smoothstep(0.02, 0.06, px));
    }

    if (style > 3.5) {
      // penthouse: glass doors all round the setback top floor
      float gl = boxMask(vec2(u, h), vec2(0.4, 0.1), vec2(W - 0.4, 2.55), aa);
      float m = abs(fract(u / 1.2 + 0.5) - 0.5) * 1.2;
      float mull = 1.0 - smoothstep(0.04, 0.04 + aa, m);
      winMask = mix(gl * (1.0 - mull), gl * 0.85, fade);
      col = mix(col, glassCol(mix(bHash(vec2(floor(u / 1.2), 3.0) + fs), 0.5, fade)), winMask);
    } else if (street < 0.5) {
      col *= 0.9; // party wall or light well: blank, as Rio's are
    } else if (h < 0.0) {
      col = vec3(0.16, 0.15, 0.14); // foundations where the street slopes away
    } else if (h < ${GROUND_FLOOR.toFixed(1)}) {
      // ---- ground floor ----
      if (groundKind < 1.5) {
        // Storefronts, lobby doors and garages are separate meshes in front of this wall.
        float kind = floor(vMore.w / 4.0 + 0.01);
        col = kind > 2.5 && tileMode > 0.5
          ? uPastilha[int(vFacade.x)] * pastilha(vec2(u, h), pitch, footprint, distanceFade)
          : cladding(kind, wall, u, h, px);
        float plinth = 1.0 - smoothstep(0.14 - aa, 0.14 + aa, h);
        col *= mix(1.0, 0.62, plinth);
        cladGloss = abs(kind - 1.0) < 0.5 ? (1.0 - fade) * mix(0.25, 1.0, smoothstep(0.08, 0.58, h)) : 0.0;
      } else if (groundKind < 2.5) {
        // house: painted base band, a door and a window
        col = mix(col, vAccent, 1.0 - smoothstep(0.95 - aa, 0.95 + aa, h));
        float dx = abs(u - 0.25 * W);
        float frame = boxMask(vec2(dx, h), vec2(-1.0, -1.0), vec2(0.55, 2.2), aa);
        float leaf = boxMask(vec2(dx, h), vec2(-1.0, -1.0), vec2(0.45, 2.1), aa);
        col = mix(col, TRIM, frame);
        col = mix(col, uWinShutter[int(fs * 4.99)] * 0.8, leaf);
        float wx = abs(u - 0.75 * W);
        float wf = boxMask(vec2(wx, h), vec2(-1.0, 0.95), vec2(0.75, 2.35), aa);
        float wg = boxMask(vec2(wx, h), vec2(-1.0, 1.05), vec2(0.65, 2.25), aa);
        col = mix(mix(col, TRIM, wf), glassCol(0.4), wg);
        winMask = wg;
      } else {
        // raw: a roller shutter or a plain door, a small dark window
        float dx = abs(u - 0.25 * W);
        float wide = step(0.6, fs);
        float shut = boxMask(vec2(dx, h), vec2(-1.0, -1.0), vec2(mix(0.45, 1.3, wide), mix(2.1, 2.5, wide)), aa);
        vec3 sh = uShutter[int(fs * 6.99)];
        col = mix(col, sh * mix(0.86 + 0.14 * step(0.5, fract(h / 0.5)), 0.93, fade), shut);
        float win = boxMask(vec2(abs(u - 0.75 * W), h), vec2(-1.0, 1.1), vec2(0.55, 2.2), aa);
        col = mix(col, vec3(0.03), win);
      }
    } else {
      // ---- upper floors ----
      float f = floor(upper / ${UPPER_FLOOR.toFixed(1)});
      float onFloor = step(f, floors - 2.0);
      vec2 cell = vec2(0.0, f);
      if (style < 0.5) {
        // apartment: coloured side strips, glass behind balconies or rows of windows
        float strip = 1.0 - boxMask(vec2(u, 0.5), vec2(0.6, 0.0), vec2(W - 0.6, 1.0), aa);
        col = mix(col, vAccent, strip * (1.0 - tiled));
        bool balcony = mainFront > 0.5;
        bool brise = abs(vFacade.z) == bit;
        bool screenSide = abs(vFacade.y) == bit;
        bool ribbon = !balcony && !screenSide && (brise || fract(vSeed * 13.0) > 0.82);
        float bays = max(1.0, floor(W / 2.5));
        float bw = W / bays;
        cell.x = balcony ? floor(u / 1.5) : floor(u / bw);
        bool service = !balcony && !ribbon && fs > 0.59 && bays >= 2.0 && cell.x == bays - 1.0;
        float panel = balcony ? 1.5 : ribbon ? 1.25 : bw;
        float across = (fract(u / panel) - 0.5) * panel;
        float margin = screenSide && cell.x < 2.0 ? 0.64 : 0.29;
        float halfW = (ribbon || balcony) ? panel * 0.5 :
          min(service ? 0.53 : mix(0.73, 0.98, fract(vSeed * 19.3)), bw * 0.5 - margin);
        float sillY = balcony ? 0.1 : service ? 1.21 : 0.9;
        vec2 size = vec2(halfW, (balcony ? 2.36 : service ? 2.32 : 2.46) - sillY);
        vec2 q = vec2(across, fy - sillY);
        // Continuous glazing around the mullions of a ribbon or balcony door.
        float jamb = balcony || ribbon ? min(u, W - u) - 0.78 : halfW - abs(across);
        float edge = min(jamb, min(q.y, size.y - q.y));
        float opening = smoothstep(-aa, aa, edge) * onFloor;
        windowArea = opening;
        winMask = mix(opening, balcony ? 0.72 : ribbon ? 0.49 : 0.35, fade) * onFloor;
        col = mix(col, glassCol(0.5), winMask);

        float near_ = (1.0 - smoothstep(0.075, 0.2, px)) * (1.0 - distanceFade);
        if (onFloor > 0.5 && near_ > 0.0 && opening > 0.0) {
          vec3 view = cameraPosition - vHoleP;
          vec2 sight = vec2(dot(tangent, view.xz), view.y) / max(dot(outward, view.xz), 0.05);
          vec2 sun = vec2(dot(tangent, uSunDir.xz), uSunDir.y) / max(sunFacing, 0.08);
          float r = bHash(vec2(floor(u / panel), f) + fs * 91.0);
          float glazing, transmit, depth;
          vec3 pane = apartmentPane(q, size, jamb, ribbon || balcony, service, mod(vFacade.w, 2.0) > 0.5,
            sight, sun, sunFacing, r, footprint, wall, glazing, transmit, depth);
          // The detailed pane includes frame and reveal. Keep the outer edge in wall colour.
          col = mix(col, pane, opening * near_);
          winMask = mix(winMask, opening * glazing, near_);
          paneLit = mix(1.0, transmit, near_);
          bumpH += opening * depth * near_;
        }
        if (!balcony && near_ > 0.0 && abs(q.y + 0.04) < 0.12 + aa) {
          float sill = boxMask(vec2(jamb, q.y), vec2(-0.09, -0.105), vec2(W, -0.025), aa) * near_ * onFloor;
          col = mix(col, mix(wall, TRIM, 0.58) * (q.y < -0.075 ? 0.66 : 1.0), sill);
          bumpH += 0.044 * sill;
        }
        if (brise && onFloor > 0.5 && edge > -0.16 - aa) {
          bool vertical = vFacade.z > 0.0;
          float finPx = vertical ? footprint.x : footprint.y;
          float detail = (1.0 - smoothstep(0.09, 0.24, finPx)) * (1.0 - distanceFade);
          if (detail > 0.0) {
            float spacing = vertical ? 0.39 : 0.3;
            float p = vertical ? u - 0.78 : q.y;
            float alongSun = vertical ? dot(tangent, uSunDir.xz) : uSunDir.y;
            float limit = smoothstep(-0.16 - aa, -0.16 + aa, edge);
            float fin = finLine(p, spacing, finPx) * limit;
            float shade = finLine(p + 0.22 * clamp(alongSun / max(sunFacing, 0.12), -1.0, 1.0), spacing, finPx) * limit;
            col *= 1.0 - 0.42 * shade * detail * smoothstep(0.0, 0.4, sunFacing) * (1.0 - uNight);
            col = mix(col, mix(TRIM, wall, 0.65) * 0.78, fin * detail);
            bumpH += 0.085 * fin * detail;
            winMask *= 1.0 - fin * detail;
          }
        }
      } else if (style < 2.5) {
        // shop or house: framed windows, some with painted wooden shutters
        float bays = max(1.0, floor(W / 2.7));
        float bw = W / bays;
        float id = floor(u / bw);
        float fu = abs(u - (id + 0.5) * bw);
        float frame = boxMask(vec2(fu, fy), vec2(-1.0, 0.85), vec2(0.675, 2.4), aa) * onFloor;
        float pane = boxMask(vec2(fu, fy), vec2(-1.0, 0.95), vec2(0.575, 2.3), aa) * onFloor;
        cell.x = id;
        float r = bHash(cell + fs * 53.0);
        vec3 trim = style < 1.5 ? vAccent : TRIM;
        col = mix(col, trim, frame * (1.0 - fade * 0.6));
        if (shutters > 0.5 && r < 0.45) {
          col = mix(col, uWinShutter[int(fs * 4.99)] * mix(0.85 + 0.15 * step(0.5, fract(fy / 0.18)), 0.92, fade), pane);
        } else {
          winMask = mix(pane, pane * 0.6, fade);
          vec2 paneQ = vec2(fu / 0.575, (fy - 0.95) / 1.35);
          col = mix(col, paneLook(paneQ, r, fade, paneLit), winMask);
          col = mix(col, TRIM, winMask * step(abs(paneQ.y - 0.62), 0.02) * (1.0 - fade)); // the transom
        }
        if (style < 1.5) col = mix(col, vAccent, step(topH - 0.3, h)); // cornice
      } else {
        // raw: exposed concrete columns and slab edges, small dark windows
        float edge = min(u, W - u);
        float column = 1.0 - smoothstep(0.34, 0.34 + aa, edge);
        if (W > 7.5) column = max(column, 1.0 - smoothstep(0.17, 0.17 + aa, abs(u - 0.5 * W)));
        float slab = (1.0 - smoothstep(0.14, 0.14 + aa, fy)) + smoothstep(2.86 - aa, 2.86, fy);
        float bays = max(1.0, floor(W / 2.7));
        float bw = W / bays;
        float id = floor(u / bw);
        float win = boxMask(vec2(abs(u - (id + 0.5) * bw), fy), vec2(-1.0, 1.0), vec2(0.55, 2.1), aa) * onFloor;
        col = mix(col, CONCRETE, max(column, slab * step(upper, topH - ${GROUND_FLOOR.toFixed(1)})));
        col = mix(col, vec3(0.03), win * (1.0 - fade * 0.5));
        cell.x = id;
      }
      if (winMask > 0.0) {
        if (uNight < 0.5) {
          float facing = smoothstep(0.15, 0.7, sunFacing);
          float chance = 0.16 * smoothstep(0.35, 0.95, h / topH);
          winGlint = winMask * (facing * mix(step(1.0 - chance, bHash(cell.yx + fs * 37.0)), chance, fade)
            + step(0.965, bHash(cell + fs * 19.0)) * 0.35);
        } else {
          // At night about half the flats have a light on, seen through their shutters or curtains.
          float on = mix(step(0.5, bHash(cell + fs * 29.0 + 7.0)), 0.45, fade);
          // Faded to its average, a wall of windows glows in the rooms' average colour (one colour per
          // window cell lit whole walls in a patchwork), and less seen edge on, where the reveals hide the glass.
          vec3 eye = normalize(cameraPosition - vHoleP);
          float faceOn = abs(dot(eye.xz, outward)) / max(length(eye.xz), 1e-3);
          vec3 tone = mix(roomLight(bHash(cell.yx + fs * 61.0)), vec3(0.95, 0.72, 0.48), fade);
          winLight = tone * winMask * on * mix(0.75 + 0.5 * bHash(cell + 3.7), smoothstep(0.08, 0.6, faceOn), fade) * paneLit;
        }
      }
    }
    float screen = 0.0;
    if (abs(vFacade.y) == bit && upper >= 0.0) {
      float bw = W / max(1.0, floor(W / 2.5));
      float centre = street > 0.5 ? bw : W * (fs < 0.5 ? 0.33 : 0.67);
      float band = 0.57 - abs(u - centre);
      screen = smoothstep(-aa, aa, min(band, min(upper - 0.18, topH - h - 0.5)));
      if (screen > 0.0) {
        vec3 blockCol = vFacade.y < 0.0 ? vec3(0.43, 0.205, 0.124) : mix(wall, vec3(0.59, 0.53, 0.43), 0.7);
        float fine = (1.0 - smoothstep(0.06, 0.17, px)) * (1.0 - distanceFade);
        float hole = vFacade.y < 0.0 ? 0.39 : 0.19;
        if (fine > 0.0) {
          float course = vFacade.y < 0.0 ? 0.24 : 0.30;
          vec2 grid = abs(fract(vec2(u - centre, fy) / course + vec2(0.5, 0.0)) - 0.5) * course;
          // Square ceramic blocks and concrete blocks with a diamond opening.
          float d = vFacade.y < 0.0 ? max(grid.x, grid.y) : grid.x + grid.y;
          float clear = 1.0 - smoothstep(course * 0.32 - aa, course * 0.32 + aa, d);
          float rail = smoothstep(0.06 - aa, 0.06 + aa, min(band, min(fy, ${UPPER_FLOOR.toFixed(1)} - fy)));
          hole = mix(hole, clear * rail, fine);
          bumpH += screen * (0.022 - 0.08 * hole) * fine;
        }
        col = mix(col, mix(blockCol, blockCol * 0.14, hole), screen);
        winMask *= 1.0 - screen;
        winLight *= 1.0 - screen;
        winGlint *= 1.0 - screen;
      }
    }
    if (style < 0.5) {
      if (street < 0.5 && h >= 0.0 && h < 0.27 + aa) col *= mix(0.52, 1.0, smoothstep(0.22 - aa, 0.27 + aa, h));
      if (topH > ${(GROUND_FLOOR + 1).toFixed(1)} && topH - h < 0.52 + aa) {
        float cap = topH - h;
        float ledge = 1.0 - smoothstep(0.19 - aa, 0.19 + aa, cap);
        float underside = boxMask(vec2(0.5, cap), vec2(0.0, 0.19), vec2(1.0, 0.32), aa);
        col = mix(col * (1.0 - 0.27 * underside), mix(col, TRIM, 0.31), ledge * 0.78);
        bumpH += 0.038 * ledge;
      }
    }
    // ---- relief (Rio-Revamp.md P4): the floor slabs' edges standing out a few cm, the windows set back,
    // the render's grain; turned into a bumped normal after the lighting's normal, so each edge catches the
    // low sun or falls into shade by the sun's real direction. Faded out with distance like the detail.
    {
      float near_ = 1.0 - fade;
      float relief = 0.0;
      if (px < 0.012 && tiled < 0.8 && screen < 0.8) {
        float stucco = vNoise(vec2(u, h) / 0.06 + fs * 50.0) * 0.6 + vNoise(vec2(u, h) / 0.017 + fs * 9.0) * 0.4;
        relief = 0.0018 * stucco * (1.0 - smoothstep(0.004, 0.012, px));
      }
      if (h > ${GROUND_FLOOR.toFixed(1)} && style < 3.5) {
        float ledge = smoothstep(0.0, aa + 0.01, fy) * (1.0 - smoothstep(0.17 - aa - 0.01, 0.17, fy));
        relief += 0.03 * ledge * step(h, topH - 0.2);
      }
      if (style > 0.5) relief -= 0.07 * clamp(winMask * 1.4, 0.0, 1.0);
      bumpH = (bumpH + relief) * near_;
    }
    // ---- age (weathering.js): faded paint, grime down from every ledge, damp, peeling, cracks, pichação ----
    float glazingArea = max(windowArea, winMask);
    if (style < 3.5 && h >= 0.0 && glazingArea < 0.62) {
      float wear = vWear;
      float wall_ = 1.0 - clamp(glazingArea * 1.6, 0.0, 1.0);
      // metres under the nearest ledge above: the first-floor slab, each slab, the window sills, the parapet
      float below = h < ${GROUND_FLOOR.toFixed(1)} ? -upper : min(${UPPER_FLOOR.toFixed(1)} - fy, fy < 0.9 ? 0.9 - fy : 99.0);
      below = min(below, topH - h);
      vec2 wp = vec2(u + fs * 41.0, h);
      bool clad = h < ${GROUND_FLOOR.toFixed(1)} && street > 0.5 && groundKind < 1.5 && vMore.w >= 4.0;
      float clean = clad ? 0.5 : 1.0; // granite and stone hold up better than paint
      vec3 aged = mix(col, wFade(col, wear * clean), wall_);
      // paint and render coming away: apartment towers less than shops, houses and raw fronts
      float peelWear = wear * clean * (style < 0.5 ? 0.6 : 1.0) * wall_ * (street < 0.5 ? 0.7 : 1.0) * (1.0 - 0.85 * max(tiled, screen));
      if (peelWear > 0.04 && px < 0.12) {
        float peel = wPeel(wp, peelWear, min(u, W - u), h, fs * 13.0) * (1.0 - smoothstep(0.05, 0.12, px));
        aged = wUnder(aged, peel, wp, px, fs * 5.0);
      }
      aged *= 1.0 - 0.65 * wCrack(wp, wear * wall_, px, fs * 3.0);
      if (h >= ${GROUND_FLOOR.toFixed(1)}) {
        aged = wGrime(aged, wp, below, h, wear * mix(0.6, 1.0, wall_), px, fs * 7.0);
      }
      // pichação: along the ground floor (on worn streets), climbing blank party walls, and right along the
      // parapet of a worn tower block
      float tagSeed = floor(fs * 97.0);
      vec3 ink = wHash(vec2(tagSeed, 2.0)) < 0.7 ? vec3(0.035) : (wHash(vec2(tagSeed, 3.0)) < 0.5 ? vec3(0.07, 0.1, 0.3) : vec3(0.35, 0.05, 0.05));
      float tags = 0.0;
      if (wear > 0.32 && px < 0.12) { // (too far to read, or too clean to have any)
        if (wHash(vec2(tagSeed, 7.0)) < wear) tags = max(tags, wTags(vec2(u, h - 0.95 - 0.3 * wHash(vec2(tagSeed, 8.0))), 0.55, px, tagSeed));
        if (street < 0.5 && wear > 0.4 && wHash(vec2(tagSeed, 9.0)) < wear * 0.7) tags = max(tags, wTags(vec2(u, h - 4.0 - 6.0 * wHash(vec2(tagSeed, 10.0))), 1.1, px, tagSeed + 11.0));
        if (style < 0.5 && floors > 4.5 && wear > 0.45 && wHash(vec2(tagSeed, 12.0)) < wear * 0.8) tags = max(tags, wTags(vec2(u, h - (topH - 1.35)), 1.0, px, tagSeed + 23.0));
      }
      aged = mix(aged, ink, tags * wall_ * 0.9);
      col = aged;
    }
    if (style < 3.5 && h < ${GROUND_FLOOR.toFixed(1)} && glazingArea < 0.62) {
      vec2 p = vec2(u, h);
      float near = (1.0 - smoothstep(0.035, 0.14, px)) * (1.0 - smoothstep(65.0, 130.0, -vViewPosition.z));
      float ledge = floor(vFacade.w * 0.5) == bit && h < 3.0 ? 3.0 : ${GROUND_FLOOR.toFixed(1)};
      float wallMask = 1.0 - clamp(glazingArea * 1.6, 0.0, 1.0);
      vec3 aged = wStreetGrime(col, p + vec2(fs * 31.0, 0.0), wallDx, wallDy, ledge - h, vWear, near);
      if (h > 0.58 && h < 2.18 && near > 0.0 && (street < 0.5 || abs(groundKind - 1.0) < 0.5)) {
        // The spaces between the shop quads, or wider stretches of exposed party wall.
        float span = street > 0.5 ? W - 0.8 : W;
        float bays = max(1.0, floor(span / (street > 0.5 ? 3.6 : 2.8)));
        float bay = span / bays;
        float cell = (u - 0.5 * W) / bay + 0.5 * bays + (street < 0.5 ? 0.0 : 0.5);
        vec2 key = vec2(floor(cell), fs * 113.0);
        float chance = wHash(key);
        if (chance < 0.30 + vWear * 0.42) {
          vec2 size = street > 0.5 ? vec2(0.49, 0.71) : vec2(0.75, 1.03);
          float centre = 1.1 + 0.54 * wHash(key + 2.7);
          vec2 q = vec2((fract(cell) - 0.5) * bay, h - centre) / size;
          vec4 paper = pastedPaper(q, wallDx / size, wallDy / size, wHash(key + 6.3), vWear, near);
          aged = mix(aged, paper.rgb, paper.a);
        }
      }
      col = mix(col, aged, wallMask);
    }
    col *= mix(0.74, 1.0, smoothstep(-1.0, 6.0, h)); // grime and shade toward the street
  }
  diffuseColor.rgb = col;
`

function facadeMaterial(posters) {
  const mat = flatMat()
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uSunDir = { value: SUN_DIR }
    shader.uniforms.uSunColor = { value: SUN_COLOR }
    shader.uniforms.uNight = NIGHT
    shader.uniforms.uShutter = { value: SHUTTER }
    shader.uniforms.uWinShutter = { value: WINDOW_SHUTTER }
    shader.uniforms.uPastilha = { value: PASTILHA }
    shader.uniforms.uWearTex = { value: wearTexture() }
    shader.uniforms.uPosters = { value: posters }
    shader.uniforms.uHoleAt = HOLE.at
    shader.uniforms.uHoleAxes = HOLE.axes
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', /* glsl */ `#include <common>
        varying vec3 vHoleP;
        attribute vec4 aInfo;
        attribute vec4 aMore;
        attribute vec3 aAccent;
        attribute float aWear;
        attribute vec4 aFacade;
        varying vec4 vFacade;
        varying vec2 vBoxAxis;
        varying float vWear;
        varying vec3 vBoxPos;
        varying vec3 vBoxSize;
        varying vec3 vBoxNormal;
        varying float vSeed;
        varying vec4 vInfo;
        varying vec4 vMore;
        varying vec3 vAccent;`)
      .replace('#include <begin_vertex>', /* glsl */ `#include <begin_vertex>
        vBoxSize = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
        vBoxPos = position * vBoxSize;
        vBoxNormal = normal;
        vSeed = fract(sin(dot(instanceMatrix[3].xz, vec2(12.9898, 78.233))) * 43758.5453);
        vHoleP = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
        vInfo = aInfo;
        vMore = aMore;
        vAccent = aAccent;
        vWear = aWear;
        vFacade = aFacade;
        vBoxAxis = normalize((modelMatrix * instanceMatrix[0]).xz);`)
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', /* glsl */ `#include <common>
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        uniform float uNight;
        uniform vec3 uShutter[7];
        uniform vec3 uWinShutter[5];
        uniform vec3 uPastilha[${PASTILHA.length}];
        uniform vec4 uHoleAt;
        uniform vec4 uHoleAxes;
        varying vec3 vHoleP;
        varying vec3 vBoxPos;
        varying vec3 vBoxSize;
        varying vec3 vBoxNormal;
        varying float vSeed;
        varying vec4 vInfo;
        varying vec4 vMore;
        varying vec3 vAccent;
        varying float vWear;
        varying vec4 vFacade; // tile palette, signed cobogo face, signed brise face, marquise face and wooden frames
        varying vec2 vBoxAxis; // the box's local +x in the world xz plane
        ${WEAR_GLSL}
        ${POSTER_GLSL}
        float bHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float vNoise(vec2 p) {
          vec2 i = floor(p), f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(mix(bHash(i), bHash(i + vec2(1.0, 0.0)), f.x), mix(bHash(i + vec2(0.0, 1.0)), bHash(i + vec2(1.0, 1.0)), f.x), f.y);
        }
        // bump mapping from a height in metres, by screen-space derivatives (three's perturbNormalArb)
        vec3 facadeBump(vec3 sx, vec3 sy, vec3 n, vec2 slope) {
          vec3 r1 = cross(sy, n), r2 = cross(n, sx);
          float det = dot(sx, r1);
          vec3 grad = sign(det) * (slope.x * r1 + slope.y * r2);
          return normalize(abs(det) * n - grad);
        }
        // 1 inside the rectangle lo..hi, antialiased over aa
        float boxMask(vec2 p, vec2 lo, vec2 hi, float aa) {
          vec2 a = smoothstep(lo - aa, lo + aa, p) * (1.0 - smoothstep(hi - aa, hi + aa, p));
          return a.x * a.y;
        }
        float pastilha(vec2 p, float pitch, vec2 px, float distanceFade) {
          float fine = (1.0 - smoothstep(0.25, 0.85, max(px.x, px.y) / pitch)) * (1.0 - distanceFade);
          const float average = 0.95;
          if (fine <= 0.0) return average;
          vec2 tile = p / pitch;
          vec2 edge = (0.5 - abs(fract(tile) - 0.5)) * pitch;
          vec2 grout = 1.0 - smoothstep(vec2(0.0013) - px * 0.5, vec2(0.0013) + px * 0.5, edge);
          float tone = 0.87 + 0.26 * bHash(floor(tile) + vSeed * 11.0);
          return mix(average, mix(tone, 0.63, max(grout.x, grout.y)), fine);
        }
        float finLine(float p, float spacing, float px) {
          float d = abs(fract(p / spacing + 0.5) - 0.5) * spacing;
          return 1.0 - smoothstep(0.044 - px * 0.55, 0.044 + px * 0.55, d);
        }
        // ground-floor wall finish: 0 paint, 1 polished granite, 2 beige stone slabs, 3 white tile
        vec3 cladding(float kind, vec3 wall, float u, float h, float px) {
          if (kind < 0.5) return wall * 0.92;
          float fine = 1.0 - smoothstep(0.02, 0.08, px);
          if (kind < 1.5) {
            // Rio's polished granites: grey speckled (cinza andorinha), red-brown (vermelho brasília), dark grey
            float pick = bHash(floor(wall.rg * 97.0) + floor(wall.b * 31.0));
            vec3 base = pick < 0.45 ? vec3(0.2, 0.195, 0.19) : pick < 0.75 ? vec3(0.21, 0.115, 0.085) : vec3(0.075, 0.072, 0.07);
            float speck = bHash(floor(vec2(u, h) / 0.03));
            vec3 g = base * mix(1.0, 0.7 + 0.8 * speck, fine);
            vec2 j = abs(fract(vec2(u / 0.9, h / 0.6)) - 0.5);
            return mix(g, vec3(0.13), smoothstep(0.485, 0.5, max(j.x, j.y)) * fine);
          }
          if (kind < 2.5) {
            float row = floor(h / 0.45);
            vec2 j = abs(fract(vec2(u / 0.7 + 0.5 * mod(row, 2.0), h / 0.45)) - 0.5);
            vec3 st = vec3(0.42, 0.35, 0.25) * (0.9 + 0.2 * bHash(vec2(floor(u / 0.7 + 0.5 * mod(row, 2.0)), row)));
            return mix(st, st * 0.7, smoothstep(0.47, 0.5, max(j.x, j.y)) * fine);
          }
          vec2 j = abs(fract(vec2(u, h) / 0.2) - 0.5);
          return mix(vec3(0.74, 0.74, 0.71), vec3(0.45), smoothstep(0.44, 0.5, max(j.x, j.y)) * fine);
        }
        // window glass, dark blue-grey, a little different behind every pane (blinds, curtains)
        vec3 glassCol(float r) { return mix(vec3(0.03, 0.045, 0.07), vec3(0.11, 0.14, 0.19), r); }
        float paneEdge(vec2 q, vec2 size) {
          return min(size.x - abs(q.x), min(q.y, size.y - q.y));
        }
        // Metres on the outer opening. Trace the eye ray to the inset sash and then
        // the sun ray back out of the opening to shade the jambs and lintel.
        vec3 apartmentPane(vec2 q, vec2 size, float jamb, bool joined, bool service, bool wood,
            vec2 sight, vec2 sun, float sunFacing, float r, vec2 px, vec3 wall,
            out float glazing, out float lit, out float relief) {
          float aa = max(px.x, px.y) * 0.65;
          float recess = (joined ? 0.085 : 0.155) + 0.03 * fract(vSeed * 23.7);
          vec2 shift = recess * clamp(sight, vec2(-1.45), vec2(1.45));
          vec2 inner = q - shift;
          float depthEdge = paneEdge(inner, size);
          float inPane = smoothstep(-aa, aa, depthEdge);
          float fr = smoothstep(-aa, aa, (wood ? 0.055 : 0.034) - depthEdge);
          // The trim at the opening anchors the window while the inner sash shifts.
          float trim = 1.0 - smoothstep(0.016 - aa, 0.016 + aa, min(jamb, min(q.y, size.y - q.y)));
          float shade = smoothstep(0.03, 0.27, sunFacing) * (1.0 - uNight);
          float sunEdge = paneEdge(inner + recess * clamp(sun, vec2(-1.7), vec2(1.7)), size);
          float sunlit = mix(0.82, 0.64 + 0.36 * smoothstep(-aa, aa, sunEdge), shade);
          vec3 frame = wood ? mix(vec3(0.24, 0.145, 0.086), vec3(0.48, 0.34, 0.23), fract(vSeed * 31.17))
            : vec3(0.58, 0.61, 0.62);
          vec3 reveal = mix(wall * 0.43, wall * 0.63, smoothstep(-aa, aa, depthEdge + 0.05));
          reveal *= 1.0 - 0.4 * shade * (1.0 - smoothstep(-aa, aa, sunEdge));
          vec3 c = glassCol(r);
          vec2 p = clamp(vec2(inner.x / size.x, inner.y / size.y), vec2(-1.0, 0.0), vec2(1.0));
          float r2 = fract(r * 17.91), r3 = fract(r * 47.13);
          lit = 0.95;
          float clear = 1.0;
          float sash = 0.0;
          if (service) {
            // Three horizontally pivoted basculantes. The open ones show a dark gap under the tilted pane.
            float row = size.y / 3.0;
            float y = fract(inner.y / row) * row;
            float tilt = r > 0.44 ? 0.32 : 0.08;
            float gap = 1.0 - smoothstep(row * tilt - px.y, row * tilt + px.y, y);
            sash = 1.0 - smoothstep(0.021 - px.y * 0.5, 0.021 + px.y * 0.5, min(y, row - y));
            c = mix(vec3(0.033, 0.033, 0.035), vec3(0.26, 0.29, 0.29) * (0.8 + 0.4 * y / row), 1.0 - gap);
            lit = mix(0.5, 0.8, gap);
            clear = 0.65;
          } else if (r < 0.42) {
            // Open sliding sash or drawn curtains. The curtain hangs behind the sash.
            float openSash = 1.0 - smoothstep(-aa, aa, inner.x - mix(-0.22, 0.18, r2) * size.x);
            float x = inner.x - shift.x * 0.52;
            float cloth = smoothstep(-aa, aa, (r3 < 0.45 ? abs(x) : x) - mix(0.17, 0.69, r2) * size.x);
            float fold = 0.85;
            if (px.x < 0.075) fold += 0.15 * cos(x * 51.0) * (1.0 - smoothstep(0.025, 0.075, px.x));
            vec3 fabric = mix(vec3(0.56, 0.48, 0.39), vec3(0.67, 0.65, 0.59), r3) * fold;
            if (r < 0.19) {
              sash = 1.0 - smoothstep(0.016 - aa, 0.016 + aa, abs(inner.x - mix(-0.22, 0.18, r2) * size.x));
              c *= mix(1.0, 0.36, openSash);
              clear = mix(1.0, 0.5, openSash);
            }
            c = mix(c, fabric * (0.65 + 0.17 * p.y), cloth);
            lit = mix(lit, 0.57 * fold, cloth);
            clear *= mix(1.0, 0.72, cloth);
          } else if (r < 0.85) {
            // Partly lowered exterior roller shutter or interior venetian blind.
            bool roller = r < 0.69;
            float edge = inner.y - size.y * mix(0.19, 0.74, r2);
            float blind = smoothstep(-aa, aa, edge);
            float slat = 0.84;
            float pitch = roller ? 0.047 : 0.066;
            if (px.y < pitch * 0.7) {
              float grooves = 1.0 - smoothstep(0.09, 0.27, abs(fract(edge / pitch) - 0.5));
              slat += (0.14 - 0.28 * grooves) * (1.0 - smoothstep(pitch * 0.25, pitch * 0.7, px.y));
            }
            vec3 blindCol = roller ? mix(vec3(0.61, 0.61, 0.55), vec3(0.39, 0.43, 0.41), r3) : vec3(0.44, 0.39, 0.32);
            float bottom = smoothstep(-aa, aa, edge) * (1.0 - smoothstep(0.036 - aa, 0.036 + aa, edge));
            c = mix(c, blindCol * slat, blind) * (1.0 - 0.32 * bottom);
            clear = mix(1.0, roller ? 0.07 : 0.46, blind);
            lit = mix(lit, roller ? 0.14 : 0.58, blind);
          } else if (!joined) {
            // Meeting rail on closed sliding windows.
            sash = 1.0 - smoothstep(0.019 - aa, 0.019 + aa, abs(inner.x));
          }
          float metal = max(fr, sash);
          glazing = inPane * (1.0 - max(trim, metal)) * clear;
          relief = mix(-recess * 0.45, -recess, inPane) * (1.0 - 0.8 * trim);
          return mix(mix(reveal, mix(c * sunlit, frame * sunlit, metal), inPane), frame * 0.73, trim);
        }
        // A pane up close (Rio-Revamp.md P4): q.x across it (-1..1), q.y up it (0..1), r its hash. Behind the
        // glass a dark room, or curtains drawn part way, or blinds let down; the recess's shadow under the
        // lintel and down one reveal; the glass itself reflects the sky (roughness, below). Far off, fade.
        vec3 paneLook(vec2 q, float r, float fade, out float lit) {
          vec3 c = glassCol(r);
          lit = 0.85 + 0.15 * (1.0 - smoothstep(0.2, 0.9, q.y)); // a lit room: brighter low down, toward the lamp
          float r2 = fract(r * 7.13), r3 = fract(r * 13.71);
          // a room's depth: a little lighter low down (the floor and the far wall catch the daylight)
          c *= 1.0 + 0.5 * (1.0 - smoothstep(0.0, 0.55, q.y)) * (1.0 - abs(q.x) * 0.4);
          if (r > 0.32 && r < 0.62) {
            // curtains from both sides (or one), gathered in folds, a pale fabric lit from the window
            float open = mix(0.1, 0.75, r2);
            float side = r3 < 0.3 ? q.x : abs(q.x);
            float cur = smoothstep(open - 0.04, open + 0.04, side);
            vec3 fab = r3 < 0.45 ? vec3(0.62, 0.58, 0.5) : r3 < 0.7 ? vec3(0.66, 0.64, 0.6) : r3 < 0.85 ? vec3(0.6, 0.45, 0.36) : vec3(0.45, 0.5, 0.55);
            fab *= 0.78 + 0.22 * sin(q.x * 38.0 + r * 20.0);
            c = mix(c, fab * 0.55, cur);
            lit *= mix(1.0, 0.55 * (0.8 + 0.2 * sin(q.x * 38.0 + r * 20.0)), cur); // light through the fabric
          } else if (r > 0.62 && r < 0.8) {
            // blinds let down part way: slats
            float down = mix(0.15, 0.85, r2);
            float bl = step(1.0 - down, q.y);
            float slat = 0.8 + 0.2 * step(0.5, fract(q.y * 26.0));
            vec3 bc = r3 < 0.5 ? vec3(0.6, 0.58, 0.54) : vec3(0.42, 0.38, 0.32);
            c = mix(c, bc * 0.6 * slat, bl);
            lit *= mix(1.0, 0.25 + 0.5 * step(0.5, fract(q.y * 26.0)), bl);
          }
          // the recess: the lintel's shadow across the top, one reveal's down the side
          c *= 1.0 - 0.55 * smoothstep(0.78, 1.0, q.y);
          c *= 1.0 - 0.35 * smoothstep(0.82, 1.0, q.x);
          lit *= 1.0 - 0.4 * smoothstep(0.8, 1.0, q.y);
          lit = mix(lit, 0.85, fade);
          return mix(c, glassCol(0.5), fade);
        }
        vec3 roomLight(float tone) {
          // most rooms warm, some cool white, the odd blue of a television
          return mix(mix(vec3(1.0, 0.66, 0.34), vec3(0.86, 0.88, 1.0), step(0.62, tone)), vec3(0.32, 0.48, 1.0), step(0.92, tone));
        }`)
      .replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
        // the opening of a shop whose room is real (interiors/): the wall isn't there
        if (uHoleAt.w > 0.5) {
          vec2 hp = vHoleP.xz - uHoleAt.xz;
          float across = dot(hp, uHoleAxes.xy), outward = dot(hp, vec2(-uHoleAxes.y, uHoleAxes.x));
          if (across > 0.0 && across < uHoleAxes.z && vHoleP.y > uHoleAt.y - 0.05 && vHoleP.y < uHoleAt.y + uHoleAxes.w && abs(outward) < 0.35) discard;
        }
      ` + FACADE)
      .replace('#include <roughnessmap_fragment>', /* glsl */ `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, mix(0.06, 0.3, glassFade), winMask); // glass: the sky light reflects off it at a glancing angle
        roughnessFactor = mix(roughnessFactor, 0.18, cladGloss * (1.0 - winMask));`)
      .replace('#include <normal_fragment_maps>', /* glsl */ `#include <normal_fragment_maps>
        vec2 facadeSlope = vec2(dFdx(bumpH), dFdy(bumpH));
        if (any(notEqual(facadeSlope, vec2(0.0)))) normal = facadeBump(-fdx, -fdy, normal, facadeSlope);`)
      .replace('#include <emissivemap_fragment>', /* glsl */ `#include <emissivemap_fragment>
        totalEmissiveRadiance += uSunColor * winGlint * 1.8 * (1.0 - uNight) + winLight * uNight * 1.5;
        // the glass reflects the sky (Rio-Revamp.md P4): more at a glancing angle (Fresnel) and higher up,
        // the warm horizon toward the sun, blue overhead; a faint sheen at night
        if (winMask > 0.0) {
          float fres = pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 4.0);
          float sunward = smoothstep(-0.2, 0.8, sunFacing);
          vec3 sky = mix(vec3(0.42, 0.52, 0.72), vec3(0.95, 0.72, 0.52), sunward * 0.7);
          float up = 0.7 + 0.3 * clamp(vHoleP.y / 40.0, 0.0, 1.0);
          totalEmissiveRadiance += winMask * sky * (0.1 + 0.75 * fres) * up * mix(1.0, 0.08, uNight) * (1.0 - glassFade * 0.4);
        }`)
  }
  mat.customProgramCacheKey = () => 'building-facade'
  return mat
}

// ---- shop signs -----------------------------------------------------------------
// Painted with the 2D canvas at startup, ported from delivery-game
// (src/world/textures.ts). The names and the kind of shop behind each are in
// buildings.js (SHOPS). Pharmacies get the green cross.
const SIGN_COLUMNS = 4
const SIGN_ROWS = SIGN_COUNT / SIGN_COLUMNS
const SIGN_W = 256
const SIGN_H = 64
const SIGN_STYLES = [
  { background: '#d62828', text: '#fff7e0', border: '#fff7e0' },
  { background: '#f7c600', text: '#1d1d1d', border: '#1d1d1d' },
  { background: '#1d6fb8', text: '#ffffff', border: '#ffd23f' },
  { background: '#1f8a4c', text: '#ffe066', border: '#ffe066' },
  { background: '#f4efe4', text: '#c1272d', border: '#c1272d' },
  { background: '#1d1d1d', text: '#ffd23f', border: '#ffd23f' },
  { background: '#ef7b22', text: '#ffffff', border: '#5a2a00' },
  { background: '#f4efe4', text: '#1d4f91', border: '#1d4f91' },
]

const signStyle = (slot) => SHOPS[slot][1] === 'pharmacy'
  ? { background: '#1f9d55', text: '#ffffff' }
  : SIGN_STYLES[slot % SIGN_STYLES.length]

function signAtlas() {
  const canvas = document.createElement('canvas')
  canvas.width = SIGN_COLUMNS * SIGN_W
  canvas.height = 2 * SIGN_ROWS * SIGN_H
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  for (let i = 0; i < 2 * SIGN_COUNT; i++) {
    const slot = i % SIGN_COUNT
    const painted = i >= SIGN_COUNT
    const x = (i % SIGN_COLUMNS) * SIGN_W
    const y = Math.floor(i / SIGN_COLUMNS) * SIGN_H
    const [text, kind] = SHOPS[slot]
    const pharmacy = kind === 'pharmacy'
    const style = signStyle(slot)
    if (!painted) {
      ctx.strokeStyle = style.border ?? style.text
      ctx.lineWidth = 3
      ctx.strokeRect(x + 5.5, y + 5.5, SIGN_W - 11, SIGN_H - 11)
    }
    ctx.fillStyle = style.text
    const room = pharmacy ? SIGN_W - 80 : SIGN_W - 30
    const cx = x + SIGN_W / 2 + (pharmacy ? 22 : 0)
    if (painted) {
      // A sign painter's baseline and slant vary a little from letter to letter.
      const letters = Array.from(text)
      let size = 40, widths, width
      do {
        ctx.font = `bold italic ${size}px Georgia, serif`
        widths = letters.map((letter) => ctx.measureText(letter).width)
        width = widths.reduce((sum, advance) => sum + advance, 0)
        size -= 2
      } while (width > room && size > 12)
      let cursor = cx - width / 2
      letters.forEach((letter, k) => {
        const shift = wearHash(slot + 2, k + 1) - 0.5
        ctx.save()
        ctx.translate(cursor + widths[k] / 2, y + SIGN_H / 2 + 4 * shift)
        ctx.rotate(shift * 0.13)
        ctx.fillText(letter, 0, 0)
        ctx.restore()
        cursor += widths[k]
      })
    } else {
      let size = 40
      do {
        ctx.font = `900 ${size}px "Arial Black", "Helvetica Neue", Arial, sans-serif`
        size -= 2
      } while (ctx.measureText(text).width > room && size > 12)
      ctx.fillText(text, cx, y + SIGN_H / 2 + 2)
    }
    if (pharmacy) {
      ctx.fillRect(x + 28, y + 14, 12, 36)
      ctx.fillRect(x + 16, y + 26, 36, 12)
    }
  }
  // Mipmap the finished boards in RGB. Use the original ink coverage in alpha for night lighting.
  const ink = ctx.getImageData(0, 0, canvas.width, canvas.height).data
  ctx.globalCompositeOperation = 'destination-over'
  for (let i = 0; i < 2 * SIGN_COUNT; i++) {
    ctx.fillStyle = signStyle(i % SIGN_COUNT).background
    ctx.fillRect((i % SIGN_COLUMNS) * SIGN_W, Math.floor(i / SIGN_COLUMNS) * SIGN_H, SIGN_W, SIGN_H)
  }
  const boards = ctx.getImageData(0, 0, canvas.width, canvas.height).data
  const pixels = new Uint8Array(boards.length)
  const stride = canvas.width * 4
  for (let y = 0; y < canvas.height; y++) {
    const src = y * stride, dst = (canvas.height - 1 - y) * stride
    pixels.set(boards.subarray(src, src + stride), dst)
    for (let x = 3; x < stride; x += 4) pixels[dst + x] = ink[src + x]
  }
  const texture = new THREE.DataTexture(pixels, canvas.width, canvas.height, THREE.RGBAFormat)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.magFilter = THREE.LinearFilter
  texture.minFilter = THREE.LinearMipmapLinearFilter
  texture.generateMipmaps = true
  texture.anisotropy = 4
  texture.needsUpdate = true
  return texture
}

function signMaterial() {
  const mat = flatMat({ map: signAtlas(), roughness: 0.8 })
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uWearTex = { value: wearTexture() }
    shader.uniforms.uNight = NIGHT
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', /* glsl */ `#include <common>
        attribute vec3 aSign;
        attribute float aWear;
        varying float vWear;
        flat varying vec3 vSign;
        varying vec2 vSignP;`)
      .replace('#include <uv_vertex>', /* glsl */ `#include <uv_vertex>
        vSign = aSign;
        vWear = aWear;
        vSignP = uv * vec2(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz));
        vec2 grid = vec2(${SIGN_COLUMNS.toFixed(1)}, ${(SIGN_ROWS * 2).toFixed(1)});
        float row = floor(aSign.x / grid.x) + aSign.y * ${SIGN_ROWS.toFixed(1)};
        vec2 slot = vec2(mod(aSign.x, grid.x), grid.y - 1.0 - row);
        vec2 pad = 1.5 / vec2(${SIGN_W.toFixed(1)}, ${SIGN_H.toFixed(1)});
        vMapUv = (slot + mix(pad, 1.0 - pad, uv)) / grid;`)
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', /* glsl */ `#include <common>
        uniform float uNight;
        varying float vWear;
        flat varying vec3 vSign;
        varying vec2 vSignP;
        ${WEAR_GLSL}`)
      .replace('#include <map_fragment>', '')
      // Apply the instance's background tint before replacing it with the sign atlas colors.
      .replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
        vec2 dx = dFdx(vSignP), dy = dFdy(vSignP);
        vec2 texDx = dFdx(vMapUv), texDy = dFdy(vMapUv);
        float px = max(max(abs(dx.x) + abs(dy.x), abs(dx.y) + abs(dy.y)), 1e-4);
        float near = (1.0 - smoothstep(0.04, 0.10, px)) * (1.0 - smoothstep(70.0, 120.0, vViewPosition.z));
        vec3 board = diffuseColor.rgb;
        vec3 signEmit = vec3(0.0);
        if (vSign.x >= 0.0) {
          vec4 tile = textureGrad(map, vMapUv, texDx, texDy);
          float flake = 0.0;
          if (vSign.y > 0.5 && near > 0.0) {
            // Brush paint wears through in small dry specks.
            float grain = wNoise(vSignP * 42.0 + vSign.x);
            flake = smoothstep(0.58, 0.84, grain) * near * (0.20 + 0.58 * vWear);
          }
          board = mix(tile.rgb, board, flake);
          signEmit = mix(tile.rgb, vec3(1.0, 0.87, 0.67), 0.52) * tile.a * (1.0 - flake) * vSign.z * 0.74;
        }
        vec2 p = vec2(vSignP.x + vWear * 31.0, vSignP.y + 1.7);
        diffuseColor.rgb = wStreetGrime(wFade(board, vWear), p, dx, dy, 0.5 - vSignP.y, vWear, near);`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += signEmit * uNight;')
  }
  mat.customProgramCacheKey = () => 'shop-sign'
  return mat
}

// ---- building names --------------------------------------------------------------
// The metal letters over apartment entrances: white letters on a transparent
// atlas, tinted per building (brass, steel, black, white) and cut out with
// alphaTest. Even slots are in a classic serif, odd ones in a modernist sans,
// like the mix of 1940s and 60s lettering along Copacabana's streets.
const NAME_COLUMNS = 2
const NAME_ROWS = Math.ceil(NAME_COUNT / NAME_COLUMNS)
const NAME_W = 512
const NAME_H = 44

function nameAtlas() {
  const canvas = document.createElement('canvas')
  canvas.width = NAME_COLUMNS * NAME_W
  canvas.height = NAME_ROWS * NAME_H
  const ctx = canvas.getContext('2d')
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillStyle = '#ffffff'
  for (let slot = 0; slot < NAME_COUNT; slot++) {
    const x = (slot % NAME_COLUMNS) * NAME_W
    const y = Math.floor(slot / NAME_COLUMNS) * NAME_H
    const garage = slot === GARAGE_SLOT
    const text = garage ? 'GARAGEM' : BUILDING_NAMES[slot]
    const family = garage || slot % 2 ? '"Futura", "Avenir Next", "Helvetica Neue", Arial, sans-serif' : 'Georgia, "Times New Roman", serif'
    let size = 34
    ctx.letterSpacing = garage ? '6px' : '3px'
    do {
      ctx.font = `${garage ? 900 : 700} ${size}px ${family}`
      size -= 1
    } while (ctx.measureText(text).width > NAME_W - 16 && size > 10)
    ctx.fillText(text, x + NAME_W / 2, y + NAME_H / 2 + 1)
  }
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 4
  return texture
}

function nameMaterial() {
  const mat = flatMat({ map: nameAtlas(), alphaTest: 0.45, roughness: 0.35, metalness: 0.25 })
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aSlot;')
      .replace('#include <uv_vertex>', /* glsl */ `#include <uv_vertex>
        vec2 slot = vec2(mod(aSlot, ${NAME_COLUMNS.toFixed(1)}), ${(NAME_ROWS - 1).toFixed(1)} - floor(aSlot / ${NAME_COLUMNS.toFixed(1)}));
        vMapUv = (slot + mix(vec2(0.004, 0.03), vec2(0.996, 0.97), uv)) / vec2(${NAME_COLUMNS.toFixed(1)}, ${NAME_ROWS.toFixed(1)});`)
  }
  mat.customProgramCacheKey = () => 'building-name'
  return mat
}

// ---- iron fences --------------------------------------------------------------------
// Vertical bars with spear tips between two rails, posts at the ends, and on
// the front a gate in the middle; everything else is cut away.
function fenceMaterial() {
  const mat = flatMat({ side: THREE.DoubleSide, roughness: 0.5 })
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aGate;\nvarying float vGate;\nvarying vec2 vFenceUv;\nvarying vec2 vFenceSize;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGate = aGate;\nvFenceUv = uv;\nvFenceSize = vec2(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz));')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vGate;\nvarying vec2 vFenceUv;\nvarying vec2 vFenceSize;')
      .replace('#include <clipping_planes_fragment>', /* glsl */ `#include <clipping_planes_fragment>
        {
          float W = vFenceSize.x, H = vFenceSize.y;
          float x = vFenceUv.x * W, y = vFenceUv.y * H;
          float aa = max(fwidth(x), fwidth(y)) * 0.5;
          float bx = abs(fract(x / 0.12) - 0.5) * 0.12; // distance to the nearest bar
          // bars 2.4 cm thick; above the top rail each narrows to a spear point at the top
          float halfWidth = y > H - 0.17 ? 0.02 * (H - y) / 0.17 : 0.012;
          float bar = 1.0 - smoothstep(halfWidth - aa, halfWidth + aa, bx);
          float rail = max(1.0 - smoothstep(0.02 - aa, 0.02 + aa, abs(y - 0.14)), 1.0 - smoothstep(0.02 - aa, 0.02 + aa, abs(y - (H - 0.2))));
          float post = 1.0 - smoothstep(0.04 - aa, 0.04 + aa, min(x, W - x));
          float gate = vGate * (1.0 - smoothstep(0.035 - aa, 0.035 + aa, abs(abs(x - 0.5 * W) - 0.65)));
          gate = max(gate, vGate * step(abs(x - 0.5 * W), 0.65) * (1.0 - smoothstep(0.02 - aa, 0.02 + aa, abs(y - 1.0))));
          if (max(max(bar, rail), max(post, gate)) < 0.5) discard;
        }`)
  }
  mat.customProgramCacheKey = () => 'iron-fence'
  return mat
}

// ---- awnings and roofs ------------------------------------------------------------

/** A shop awning, 1 wide: sloping from the wall (z 0, y 1) out to z 1, y 0, with a valance. */
function awningGeo() {
  const g = new THREE.BufferGeometry()
  const v = [
    -0.5, 0, 1, 0.5, 0, 1, 0.5, 1, 0, -0.5, 0, 1, 0.5, 1, 0, -0.5, 1, 0,
    -0.5, -0.4, 1, 0.5, -0.4, 1, 0.5, 0, 1, -0.5, -0.4, 1, 0.5, 0, 1, -0.5, 0, 1,
  ]
  g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3))
  g.computeVertexNormals()
  return g
}

function awningMaterial() {
  const mat = flatMat({ side: THREE.DoubleSide, roughness: 0.85 })
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aStripes;\nvarying float vStripes;\nvarying float vAlong;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvStripes = aStripes;\nvAlong = position.x * length(instanceMatrix[0].xyz);')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vStripes;\nvarying float vAlong;')
      .replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
        if (vStripes > 0.5 && fract(vAlong / 0.9) > 0.5) diffuseColor.rgb = vec3(0.93, 0.91, 0.84);`)
  }
  mat.customProgramCacheKey = () => 'awning'
  return mat
}

/** Clay tile roof, 1 × 1 × 1: ridge along x at z 0, eaves at z ±0.5. */
function gableGeo() {
  const g = new THREE.BufferGeometry()
  const v = [
    -0.5, 0, 0.5, 0.5, 0, 0.5, 0.5, 1, 0, -0.5, 0, 0.5, 0.5, 1, 0, -0.5, 1, 0,
    0.5, 0, -0.5, -0.5, 0, -0.5, -0.5, 1, 0, 0.5, 0, -0.5, -0.5, 1, 0, 0.5, 1, 0,
    0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 1, 0,
    -0.5, 0, -0.5, -0.5, 0, 0.5, -0.5, 1, 0,
  ]
  g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3))
  g.computeVertexNormals()
  return g
}

// ---- storefronts -----------------------------------------------------------------
// One panel per shop bay, on the set-back ground-floor wall. A closed shop is a
// roller shutter, often tagged. An open one is a framed glass front with a door
// (or, for bars and grocers, no glass at all) and a room behind it drawn by
// interior mapping: a ray from the camera through the panel is traced into a
// box-shaped room (floor, ceiling lights, back and side walls, a counter) and
// shaded by what it hits, so the room shifts with the camera as if it were
// really there, for two triangles. Rooms are self-lit, so they glow a little
// through the bloom at dusk.

export const ROOM_GLSL = /* glsl */ `
  float sHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float sBox(vec2 p, vec2 lo, vec2 hi, float aa) {
    vec2 a = smoothstep(lo - aa, lo + aa, p) * (1.0 - smoothstep(hi - aa, hi + aa, p));
    return a.x * a.y;
  }
  vec3 tiles(vec2 p, float size, vec3 tile, vec3 grout) {
    vec2 g = abs(fract(p / size) - 0.5);
    return mix(tile, grout, smoothstep(0.44, 0.5, max(g.x, g.y)));
  }
  // Portuguese azulejos: white tiles with a blue ring and blue corners
  vec3 azulejo(vec2 p) {
    vec2 f = fract(p / 0.15) - 0.5;
    float ring = 1.0 - smoothstep(0.03, 0.06, abs(length(f) - 0.27));
    float corner = 1.0 - smoothstep(0.17, 0.2, length(abs(f) - 0.5));
    vec3 c = mix(vec3(0.8, 0.82, 0.85), vec3(0.05, 0.14, 0.45), max(ring, corner));
    vec2 g = abs(f);
    return mix(c, vec3(0.5), smoothstep(0.46, 0.5, max(g.x, g.y)));
  }
  // shelves of things: cells of w x h metres between shelf boards
  vec3 shelves(vec2 p, float y0, float y1, vec2 cell, float seed, float kind, vec3 wall) {
    if (p.y < y0 || p.y > y1) return wall;
    vec2 c = vec2(p.x / cell.x, (p.y - y0) / cell.y);
    vec2 id = floor(c);
    vec2 f = fract(c);
    float r = sHash(id + seed * 13.0);
    vec3 item;
    if (kind > 1.5 && kind < 2.5) item = 0.35 + 0.55 * vec3(sHash(id + 1.3), sHash(id + 2.7), sHash(id + 4.1)); // pharmacy boxes
    else if (kind > 2.5 && kind < 3.5) item = r < 0.5 ? vec3(0.15, 0.4, 0.08) : (r < 0.75 ? vec3(0.6, 0.12, 0.05) : vec3(0.7, 0.55, 0.1)); // produce
    else item = mix(vec3(0.2, 0.25, 0.35), vec3(0.7, 0.5, 0.3), r) * (0.7 + 0.5 * sHash(id + 5.0));
    float gap = step(0.08, f.x) * step(f.x, 0.92) * step(f.y, 0.8);
    vec3 col = mix(wall * 0.55, item, gap);
    return mix(col, vec3(0.45, 0.4, 0.33), step(f.y, 0.07)); // the shelf board
  }

  vec3 shopWall(float kind, vec2 w, float back, float seed, float W) {
    if (kind < 0.5) { // bar: azulejos to the dado, backlit bottles behind the counter
      if (w.y < 1.2) return azulejo(w);
      vec3 c = vec3(0.32, 0.17, 0.07);
      if (back > 0.5 && w.y > 1.3 && w.y < 2.5) {
        float fy = fract((w.y - 1.3) / 0.4);
        float r = sHash(vec2(floor(w.x / 0.09), floor((w.y - 1.3) / 0.4)) + seed);
        vec3 glass = r < 0.33 ? vec3(0.1, 0.4, 0.12) : (r < 0.66 ? vec3(0.65, 0.33, 0.05) : vec3(0.75, 0.8, 0.75));
        float bottle = step(0.3, fract(w.x / 0.09)) * step(fy, 0.7 - 0.25 * step(0.5, r));
        c = mix(vec3(0.9, 0.72, 0.45), glass * 1.4, bottle);
        c = mix(c, vec3(0.25, 0.12, 0.05), step(fy, 0.06));
      }
      return c;
    }
    if (kind < 1.5) { // bakery: white tiles, bread on the shelves, the menu board
      vec3 c = tiles(w, 0.2, vec3(0.86, 0.85, 0.8), vec3(0.6));
      // (the board's size is roomBoards.js padariaMenu's, where the room you walk into hangs the real one)
      float mw = min(W - 0.6, 2.1);
      if (back > 0.5 && w.x > 0.3 && w.x < 0.3 + mw && w.y > 2.15 && w.y < 2.15 + mw / 3.0) {
        float text = step(0.55, sHash(floor(w * vec2(14.0, 9.0)) + seed)) * step(0.4, fract(w.y * 9.0));
        return mix(vec3(0.03), vec3(0.85, 0.8, 0.6), text);
      }
      if (w.y > 0.9 && w.y < 2.0) {
        vec2 cell = vec2(w.x / 0.22, (w.y - 0.9) / 0.37);
        vec2 f = fract(cell) - vec2(0.5, 0.42);
        float loaf = 1.0 - smoothstep(0.28, 0.34, length(f * vec2(1.0, 1.7)));
        vec3 bread = mix(vec3(0.5, 0.25, 0.07), vec3(0.8, 0.52, 0.2), sHash(floor(cell) + seed));
        c = mix(vec3(0.42, 0.3, 0.17), bread, loaf);
        c = mix(c, vec3(0.6, 0.6, 0.62), step(fract(cell.y), 0.07));
      }
      return c;
    }
    if (kind < 2.5) return shelves(w, 0.2, 2.5, vec2(0.12, 0.3), seed, kind, vec3(0.9)); // pharmacy
    if (kind < 3.5) return shelves(w, 0.3, 2.2, vec2(0.25, 0.35), seed, kind, vec3(0.55, 0.65, 0.5)); // grocer
    if (kind < 4.5) { // shop: pastel walls, shelves of stock
      vec3 wall = mix(vec3(0.75, 0.8, 0.85), vec3(0.85, 0.78, 0.6), fract(seed * 3.7));
      return shelves(w, 0.5, 2.3, vec2(0.3, 0.36), seed, kind, wall);
    }
    if (kind < 5.5) { // clothes: rails of hanging clothes under a rail
      vec3 c = mix(vec3(0.88, 0.86, 0.84), vec3(0.9, 0.75, 0.75), step(0.5, fract(seed * 5.3)));
      if (w.y > 0.85 && w.y < 1.9) {
        float r = sHash(vec2(floor(w.x / 0.07), seed * 9.0));
        vec3 cloth = 0.25 + 0.6 * vec3(sHash(vec2(r, 1.0)), sHash(vec2(r, 2.0)), sHash(vec2(r, 3.0)));
        float hang = step(w.y, 1.9 - 0.4 * step(0.6, r)) * step(0.1, fract(w.x / 0.07));
        c = mix(c * 0.8, cloth, hang);
      }
      return mix(c, vec3(0.6), step(abs(w.y - 1.92), 0.02));
    }
    if (kind > 8.5) { // pizzeria: white tiles to the dado, warm ochre above, a green, white and red band under the ceiling
      vec3 c = w.y < 1.2 ? tiles(w, 0.15, vec3(0.88, 0.86, 0.82), vec3(0.62)) : vec3(0.78, 0.5, 0.26);
      float band = step(2.75, w.y) * step(w.y, 2.9);
      c = mix(c, w.x - floor(w.x / 0.9) * 0.9 < 0.3 ? vec3(0.1, 0.45, 0.15) : (w.x - floor(w.x / 0.9) * 0.9 < 0.6 ? vec3(0.9) : vec3(0.7, 0.08, 0.06)), band);
      if (back > 0.5) {
        // menu boards over the counter, and (narrow rooms) the oven's brick arch painted at the right
        // (its size is roomBoards.js pizzaMenu's: the room you walk into hangs the real one there)
        float mw = min(W - 0.65, 2.56), mh = mw / 3.2;
        if (w.y > 1.75 && w.y < 1.75 + mh && w.x > 0.25 && w.x < 0.25 + mw) {
          float text = step(0.6, sHash(floor(w * vec2(16.0, 10.0)) + seed)) * step(0.45, fract(w.y * 10.0));
          c = mix(vec3(0.04, 0.05, 0.04), vec3(0.9, 0.88, 0.75), text);
          c = mix(c, vec3(0.35, 0.2, 0.1), 1.0 - sBox(w, vec2(0.3, 1.8), vec2(0.2 + mw, 1.7 + mh), 0.004));
        }
        if (W < ${OVEN_WIDTH.toFixed(1)}) {
          vec2 o = vec2(w.x - (W - 0.55), w.y - 1.05);
          float arch = 1.0 - smoothstep(0.62, 0.64, length(o * vec2(1.0, 1.15)));
          if (o.y > -0.02 && arch > 0.5) {
            vec2 b = vec2(w.x / 0.22 + 0.5 * mod(floor(w.y / 0.08), 2.0), w.y / 0.08);
            vec3 brick = mix(vec3(0.5, 0.2, 0.1), vec3(0.62, 0.28, 0.14), sHash(floor(b))) * (0.75 + 0.25 * step(0.12, fract(b.y)) * step(0.06, fract(b.x)));
            float mouth = 1.0 - smoothstep(0.24, 0.26, length((o - vec2(0.0, 0.05)) * vec2(1.0, 1.5)));
            c = mix(brick, vec3(1.6, 0.6, 0.15), mouth * step(0.0, o.y));
          }
        }
      }
      return c;
    }
    if (kind > 7.5) { // garage: bare concrete with a yellow and black band
      vec3 c = vec3(0.3, 0.3, 0.29);
      float band = step(0.4, w.y) * step(w.y, 0.75);
      return mix(c, mix(vec3(0.02), vec3(0.75, 0.6, 0.05), step(0.5, fract((w.x + w.y) / 0.3))), band);
    }
    if (kind > 6.5) {
      if (back > 0.5) {
        // lobby back wall: wood panelling and a pair of lifts
        vec3 c = vec3(0.32, 0.18, 0.09) * (0.88 + 0.14 * step(0.5, fract(w.x / 0.3)));
        float lx = abs(abs(w.x - 0.5 * W) - 0.75);
        float frame = sBox(vec2(lx, w.y), vec2(-1.0, -1.0), vec2(0.56, 2.16), 0.004);
        float door = sBox(vec2(lx, w.y), vec2(-1.0, -1.0), vec2(0.5, 2.1), 0.004);
        c = mix(c, vec3(0.75, 0.74, 0.7), frame);
        c = mix(c, vec3(0.55, 0.57, 0.6) * (0.9 + 0.1 * w.y / 2.1), door);
        c = mix(c, vec3(0.1), door * (1.0 - smoothstep(0.008, 0.012, lx)));        // the doors' seam
        c = mix(c, vec3(1.4, 0.7, 0.2), sBox(vec2(lx, w.y), vec2(-1.0, 2.26), vec2(0.12, 2.34), 0.004)); // floor indicator
        return c;
      }
      // side walls: marble slabs, brass mailboxes on one side, a mirror on the other
      vec2 j = abs(fract(vec2(w.x / 1.0, w.y / 0.6)) - 0.5);
      vec3 c = mix(vec3(0.72, 0.68, 0.62), vec3(0.5, 0.47, 0.43), smoothstep(0.48, 0.5, max(j.x, j.y)));
      if (w.x < 6.0) {
        vec2 box = vec2((w.x - 1.0) / 0.22, (w.y - 1.0) / 0.14);
        float inBank = step(0.0, box.x) * step(box.x, 6.0) * step(0.0, box.y) * step(box.y, 5.0);
        vec2 bf = abs(fract(box) - 0.5);
        c = mix(c, mix(vec3(0.55, 0.42, 0.15), vec3(0.2, 0.15, 0.05), step(0.42, max(bf.x, bf.y))), inBank);
      } else {
        float mirror = sBox(w, vec2(7.8, 0.8), vec2(9.4, 2.3), 0.004);
        float mf = sBox(w, vec2(7.74, 0.74), vec2(9.46, 2.36), 0.004);
        c = mix(mix(c, vec3(0.55, 0.42, 0.15), mf), vec3(0.72, 0.76, 0.8), mirror);
      }
      return c;
    }
    // salon: pink walls, mirrors along the sides, a shelf of bottles at the back
    vec3 c = vec3(0.85, 0.6, 0.62);
    if (back < 0.5) {
      float m = sBox(vec2(fract(w.x / 1.3) * 1.3, w.y), vec2(0.25, 0.9), vec2(1.05, 2.0), 0.005);
      float frame = sBox(vec2(fract(w.x / 1.3) * 1.3, w.y), vec2(0.2, 0.85), vec2(1.1, 2.05), 0.005);
      c = mix(c, vec3(0.9, 0.85, 0.7), frame);
      c = mix(c, vec3(0.7, 0.78, 0.85), m);
      return c;
    }
    return shelves(w, 1.2, 1.8, vec2(0.08, 0.3), seed, kind, c);
  }

  vec3 counterFront(float kind, vec2 w, float ch, float seed) {
    if (kind < 0.5) return w.y > ch - 0.08 ? vec3(0.3, 0.15, 0.06) : azulejo(w);
    if (kind < 1.5) { // a glass case of salgados and sweets, lit inside
      if (w.y < 0.45) return vec3(0.4, 0.4, 0.42);
      vec2 cell = vec2(w.x / 0.16, (w.y - 0.45) / 0.2);
      float bun = 1.0 - smoothstep(0.25, 0.32, length(fract(cell) - vec2(0.5, 0.4)));
      vec3 food = mix(vec3(0.75, 0.45, 0.15), vec3(0.9, 0.75, 0.5), sHash(floor(cell) + seed));
      return mix(vec3(1.1, 0.95, 0.75), food * 1.2, bun * step(fract(cell.y), 0.75));
    }
    if (kind < 2.5) return mix(vec3(0.88), vec3(0.08, 0.5, 0.25), step(abs(w.y - 0.75), 0.06));
    if (kind > 8.5) return w.y > ch - 0.08 ? vec3(0.75, 0.73, 0.7) : vec3(0.42, 0.22, 0.1) * (0.85 + 0.15 * step(0.5, fract(w.x / 0.12))); // pizzeria: wood slats under marble
    if (kind > 6.5) return w.y > ch - 0.06 ? vec3(0.08, 0.075, 0.07) : vec3(0.28, 0.15, 0.07) * (0.88 + 0.12 * step(0.5, fract(w.x / 0.4))); // doorman's desk
    if (kind < 3.5) { // crates of fruit
      float crate = floor(w.x / 0.5);
      if (w.y < 0.45) return vec3(0.42, 0.27, 0.12) * (0.75 + 0.25 * step(0.5, fract(w.y / 0.11)));
      float r = sHash(vec2(crate, seed * 5.0));
      vec3 fruit = r < 0.2 ? vec3(0.6, 0.05, 0.03) : r < 0.4 ? vec3(0.8, 0.35, 0.02) : r < 0.6 ? vec3(0.8, 0.65, 0.1) : r < 0.8 ? vec3(0.2, 0.45, 0.08) : vec3(0.3, 0.06, 0.22);
      float blob = 1.0 - smoothstep(0.3, 0.45, length(fract(w / 0.11) - 0.5));
      return mix(fruit * 0.5, fruit, blob);
    }
    // shop: a dark base under a lit glass top
    return w.y < 0.6 ? vec3(0.12) : mix(vec3(0.9, 0.9, 0.85), vec3(0.3, 0.35, 0.45), step(0.5, fract(w.x / 0.25)) * 0.5);
  }

  vec3 shopLight(float kind) {
    return kind < 1.5 || kind > 8.5 ? vec3(1.0, 0.85, 0.65) : (kind < 2.5 ? vec3(0.95, 1.0, 1.05) : vec3(1.0, 0.92, 0.8));
  }
  // the ceiling and its light panels (q: x across, y up, z into the room)
  vec3 shopCeiling(vec3 q) {
    vec2 lp = abs(fract(vec2(q.x / 1.4, q.z / 1.3)) - 0.5);
    return mix(vec3(0.5), vec3(2.4), step(lp.x, 0.2) * step(lp.y, 0.1));
  }
  vec3 shopFloor(float kind, vec3 q, float W, float garage) {
    vec2 fq = q.xz;
    float size = 0.4;
    vec3 fa = vec3(0.45, 0.44, 0.42), fb = vec3(0.37, 0.36, 0.34);
    if (kind < 0.5 || kind > 8.5) { fa = vec3(0.33, 0.11, 0.05); fb = vec3(0.26, 0.08, 0.04); }        // terracotta
    else if (garage > 0.5) { fa = fb = vec3(0.2); }                                                    // concrete ramp
    else if (kind > 6.5) { fq = vec2(q.x + q.z, q.x - q.z) * 0.7071; size = 0.6; fa = vec3(0.72, 0.7, 0.66); fb = vec3(0.48, 0.46, 0.43); } // marble on the diagonal
    else if (kind > 5.5) { fa = vec3(0.03); fb = vec3(0.75); }                                        // salon checkerboard
    vec2 t = floor(fq / size);
    vec3 col = mix(fa, fb, mod(t.x + t.y, 2.0));
    if (garage > 0.5) col = mix(col, vec3(0.7, 0.55, 0.05), step(abs(q.x - 0.5 * W), 0.06)); // the painted centre line
    return col;
  }

  // The colour seen through a point p0 on the shopfront (x across, y up, z 0),
  // looking along dir (z into the room).
  vec3 shopRoom(vec3 p0, vec3 dir, float W, float D, float kind, float seed) {
    float garage = step(7.5, kind) * step(kind, 8.5);
    float RH = mix(3.1, 2.5, garage);
    float x0 = -0.3, x1 = W + 0.3;
    float sx = dir.x > 1e-4 ? (x1 - p0.x) / dir.x : (dir.x < -1e-4 ? (x0 - p0.x) / dir.x : 1e4);
    float sy = dir.y > 1e-4 ? (RH - p0.y) / dir.y : (dir.y < -1e-4 ? -p0.y / dir.y : 1e4);
    if (garage > 0.5) {
      // the ramp down to the parking levels: the floor drops 22 cm a metre
      float den = dir.y + 0.22 * dir.z;
      if (dir.y <= 1e-4) sy = den < -1e-4 ? -p0.y / den : 1e4;
    }
    float sz = D / dir.z;
    float s = min(sx, min(sy, sz));
    vec3 q = p0 + dir * s;
    float surf = s == sz ? 0.0 : (s == sx ? 1.0 : (dir.y > 0.0 ? 3.0 : 2.0)); // back, side, floor, ceiling
    vec2 w = surf < 0.5 ? q.xy : vec2(q.z + (dir.x > 0.0 ? 0.0 : 7.0), q.y);

    // the counter (bar top, glass case, crates...) is a box front facing the street
    float cz = 0.0, ch = 0.0, ca = 0.0, cb = 0.0;
    // the shops you can walk into (bars, bakeries, pharmacies, pizzerias) have it across the back, as their real
    // rooms do (interiors/interiorPlan.js counterOf())
    if (kind < 2.5 || kind > 8.5) { cz = D - ${ROOM_COUNTER_BACK.toFixed(2)}; ch = kind > 1.5 && kind < 2.5 ? 1.0 : 1.05; ca = -1.0; cb = kind > 8.5 && W >= ${OVEN_WIDTH.toFixed(1)} ? W - 1.9 : W - 1.0; }
    else if (kind < 3.5) { cz = 0.35; ch = 0.8; ca = 0.05; cb = W - 0.05; }
    else if (kind < 4.5) { cz = 1.6; ch = 1.0; ca = 0.3; cb = W - 1.2; }
    else if (kind > 6.5 && kind < 7.5) { cz = 1.8; ch = 1.1; ca = W * 0.08; cb = W * 0.36; }
    if (cz > 0.0) {
      float sc = cz / dir.z;
      vec3 c = p0 + dir * sc;
      if (sc < s && c.y < ch && c.x > ca && c.x < cb) { s = sc; q = c; surf = 4.0; w = c.xy; }
    }
    // clothes shops: mannequins just behind the glass
    vec3 dummyCol = vec3(0.0);
    if (kind > 4.5 && kind < 5.5) {
      float sm = 0.7 / dir.z;
      vec3 m = p0 + dir * sm;
      float mi = floor(m.x / 1.3 + 0.5);
      float mx = m.x - mi * 1.3;
      if (sm < s && mi >= 1.0 && mi * 1.3 < W - 0.4) {
        float torso = sBox(vec2(abs(mx), m.y), vec2(-1.0, 0.85), vec2(0.17 - 0.05 * smoothstep(1.1, 1.45, m.y), 1.45), 0.004);
        float legs = sBox(vec2(abs(abs(mx) - 0.075), m.y), vec2(-1.0, 0.0), vec2(0.05, 0.9), 0.004);
        float head = 1.0 - smoothstep(0.1, 0.104, length(vec2(mx, m.y - 1.64)));
        float neck = sBox(vec2(abs(mx), m.y), vec2(-1.0, 1.4), vec2(0.035, 1.56), 0.004);
        float r = sHash(vec2(mi, seed * 3.0));
        vec3 cloth = 0.2 + 0.65 * vec3(r, sHash(vec2(r, 1.7)), sHash(vec2(r, 2.9)));
        if (max(torso, legs) > 0.5) { s = sm; surf = 5.0; dummyCol = mix(cloth, cloth * 0.6, legs); }
        else if (max(head, neck) > 0.5) { s = sm; surf = 5.0; dummyCol = vec3(0.85); }
        if (surf > 4.5) q = m;
      }
    }

    vec3 light = shopLight(kind);
    vec3 col;
    if (surf > 2.5 && surf < 3.5) {
      if (garage > 0.5) return mix(vec3(0.12), light * 1.6, step(q.z, 1.2) * step(abs(q.x - 0.5 * W), 0.5) * step(0.6, q.z));
      return shopCeiling(q) * light;
    } else if (surf > 1.5 && surf < 2.5) {
      col = shopFloor(kind, q, W, garage);
    } else if (surf > 4.5) {
      col = dummyCol;
    } else if (surf > 3.5) {
      col = counterFront(kind, w, ch, seed);
    } else {
      col = shopWall(kind, w, 1.0 - surf, seed, W);
    }
    // lit from the ceiling: dimmer toward the back and the floor
    col *= mix(1.0, 0.7, clamp(q.z / D, 0.0, 1.0)) * mix(0.7, 1.0, smoothstep(0.0, 1.6, q.y));
    if (garage > 0.5) col *= 0.7 * exp(-q.z * 0.35); // the ramp disappears into the dark
    return col * light;
  }
`

const STOREFRONT = /* glsl */ `
  if (uHideAt.z > 0.5 && distance(vCentre.xz, uHideAt.xy) < 0.05) discard; // its room is real now (interiors/)
  float kind = vShop.x;
  float closed = vShop.y;
  float D = vShop.z;
  float seed = vShop.w;
  float W = vSz.x, H = vSz.y;
  vec2 p = vUvS * vSz;
  float x = p.x, y = p.y;
  vec2 dx = dFdx(p), dy = dFdy(p);
  vec2 footprint = max(abs(dx) + abs(dy), vec2(1e-4));
  float px = max(footprint.x, footprint.y);
  float aa = px * 0.75;
  float fade = smoothstep(0.08, 0.25, px);
  float distanceFade = 1.0 - smoothstep(65.0, 130.0, -vViewPosition.z);
  float near = (1.0 - smoothstep(0.035, 0.14, px)) * distanceFade;
  float wear = vStreet.z, streetSeed = vStreet.w;
  vec3 frameCol = diffuseColor.rgb;
  vec3 col = frameCol;
  float lit = 0.0;
  vec3 emitCol = vec3(0.0);
  if (closed > 0.5) {
    // roller shutter: slats, the roll housing on top, a padlock at the foot
    bool perforated = abs(vStreet.y) > 1.5;
    float pitch = perforated ? 0.19 : mix(0.073, 0.135, streetSeed);
    float slat = 0.70 + 0.30 * smoothstep(0.11, 0.37, fract(y / pitch));
    col = frameCol * mix(0.87, slat, (1.0 - smoothstep(0.018, pitch, footprint.y)) * distanceFade);
    col = mix(col, frameCol * 0.62, step(H - 0.28, y));
    col = mix(col, vec3(0.12), sBox(vec2(abs(x - 0.5 * W), y), vec2(-1.0, 0.03), vec2(0.16, 0.1), aa));
    if (perforated && y > 0.28 && y < H - 0.28) {
      // Transvision slats: staggered horizontal slots within each band of rolled steel.
      float holes = 0.26;
      float resolve = (1.0 - smoothstep(0.009, 0.033, px)) * distanceFade;
      if (resolve > 0.0) {
        float row = floor(y / 0.038);
        vec2 slot = (fract(vec2(x / 0.065 + mod(row, 2.0) * 0.5, y / 0.038)) - 0.5) * vec2(0.065, 0.038);
        vec2 edge = smoothstep(vec2(0.021, 0.010) - 0.5 * footprint, vec2(0.021, 0.010) + 0.5 * footprint, abs(slot));
        holes = mix(holes, (1.0 - edge.x) * (1.0 - edge.y), resolve);
      }
      holes *= mix(1.0, smoothstep(0.05, 0.20, abs(fract(y / pitch) - 0.5)), near);
      col *= 1.0 - 0.58 * holes;
      lit = holes * uNight;
    }
    // pichação: a row of tall, spiky letters with an underline
    if (near > 0.0 && y > 0.47 && y < 1.68 && fract(seed * 7.3) < 0.6) {
      float letters = 5.0 + floor(fract(seed * 5.7) * 4.0);
      float lx = x - 0.2 - fract(seed * 3.1) * max(0.0, W - 0.4 - letters * 0.26);
      float li = floor(lx / 0.26);
      float lf = lx - li * 0.26;
      float top = 1.2 + 0.45 * sHash(vec2(li, seed * 9.0));
      float inTag = step(0.0, lx) * step(li, letters - 1.0);
      float stroke = (1.0 - smoothstep(0.018, 0.018 + aa, abs(lf - 0.13 - 0.07 * sin(y * 10.0 + li * 2.3)))) * step(0.62, y) * step(y, top);
      float bar = (1.0 - smoothstep(0.018, 0.018 + aa, abs(y - top + 0.08 + 0.3 * sHash(vec2(li, 3.0))))) * step(abs(lf - 0.13), 0.1);
      float under = (1.0 - smoothstep(0.02, 0.02 + aa, abs(y - 0.52 - 0.03 * sin(lx * 3.0))));
      float tag = max(max(stroke, bar), under) * inTag;
      vec3 spray = fract(seed * 11.0) < 0.6 ? vec3(0.012) : (fract(seed * 13.0) < 0.5 ? vec3(0.45, 0.02, 0.02) : vec3(0.02, 0.08, 0.35));
      col = mix(col, spray, tag * near);
    }
    if (near > 0.0 && streetSeed < 0.35 + 0.43 * wear && y > 0.55 && y < 2.25) {
      vec2 size = vec2(0.68, 0.93);
      vec2 centre = vec2(W * mix(0.21, 0.79, fract(streetSeed * 7.13)), 1.12 + 0.62 * fract(streetSeed * 13.7));
      vec4 paper = pastedPaper((p - centre) / size, dx / size, dy / size, fract(streetSeed * 29.1), wear, near);
      col = mix(col, paper.rgb, paper.a);
      lit *= 1.0 - paper.a;
    }
  } else {
    bool openFront = kind < 1.5 || (kind > 2.5 && kind < 3.5) || kind > 8.5; // bars, bakeries, grocers and pizzerias open right up
    if (kind > 7.5 && kind < 8.5) {
      // garage: a gate of bars over the ramp, yellow and black stripes up the sides
      float bars = (1.0 - smoothstep(0.018, 0.018 + aa, abs(fract(x / 0.14) - 0.5) * 0.14)) * (1.0 - fade * 0.6);
      float rails = max(max(1.0 - smoothstep(0.03, 0.03 + aa, abs(y - 2.15)), 1.0 - smoothstep(0.03, 0.03 + aa, abs(y - 0.15))), 1.0 - smoothstep(0.03, 0.03 + aa, abs(y - 1.15)));
      float edge = 1.0 - sBox(vec2(x, y), vec2(0.12, -1.0), vec2(W - 0.12, H - 0.12), aa);
      vec3 stripes = mix(vec3(0.02), vec3(0.8, 0.62, 0.05), step(0.5, fract((x + y) / 0.25)));
      col = mix(frameCol, stripes, edge);
      lit = (1.0 - max(bars, rails)) * (1.0 - edge);
    } else if (openFront) {
      // the shutter rolled up out of the way
      float band = step(H - 0.3, y);
      col = frameCol * mix(0.8, 0.6, step(H - 0.08, y));
      lit = 1.0 - band;
    } else {
      // aluminium frame, a transom, a door at one end; the glass reflects the sky at a glancing angle
      float frame = 1.0 - sBox(vec2(x, y), vec2(0.07, 0.12), vec2(W - 0.07, H - 0.07), aa);
      if (kind > 6.5) {
        // apartment lobby: a pair of doors in the middle, glass side panels between mullions
        float dc = abs(x - 0.5 * W);
        frame = max(frame, 1.0 - smoothstep(0.035, 0.035 + aa, abs(y - 2.45)));
        frame = max(frame, (1.0 - smoothstep(0.03, 0.03 + aa, dc)) * step(y, 2.45));
        frame = max(frame, 1.0 - smoothstep(0.04, 0.04 + aa, abs(dc - 0.9)));
        float m = abs(fract((dc - 0.9) / 1.3 + 0.5) - 0.5) * 1.3;
        frame = max(frame, (1.0 - smoothstep(0.03, 0.03 + aa, m)) * step(0.9, dc));
        frame = max(frame, sBox(vec2(dc, y), vec2(0.08, 0.9), vec2(0.11, 1.7), aa)); // long door pulls
      } else {
        frame = max(frame, 1.0 - smoothstep(0.035, 0.035 + aa, abs(y - 2.3)));
        float doorX = W - 1.0;
        frame = max(frame, (1.0 - smoothstep(0.03, 0.03 + aa, abs(x - doorX))) * step(y, 2.3));
        frame = max(frame, sBox(vec2(x, y), vec2(doorX + 0.1, 0.95), vec2(doorX + 0.14, 1.3), aa));
      }
      lit = 1.0 - frame;
    }
  }
  bool shop = kind < 6.5 || kind > 8.5;
  if (shop) {
    float finish = vStreet.x;
    float edge = min(min(x, W - x), H - y);
    float width = finish > 1.5 ? 0.15 : (finish > 0.5 ? 0.085 : 0.045);
    if (edge < width + aa) {
      float frame = 1.0 - smoothstep(width - aa, width + aa, edge);
      vec3 surround = vec3(0.39, 0.43, 0.45);
      if (finish > 0.5 && finish < 1.5) {
        surround = mix(vec3(0.035, 0.12, 0.105), vec3(0.28, 0.065, 0.045), step(0.5, fract(streetSeed * 7.2)));
      } else if (finish > 1.5) {
        surround = mix(vec3(0.63, 0.59, 0.46), vec3(0.23, 0.43, 0.43), step(0.5, fract(streetSeed * 6.3)));
        if (near > 0.0) {
          float joint = max(abs(fract(edge / 0.075) - 0.5), abs(fract((x + y) / 0.075) - 0.5));
          surround *= 1.0 - 0.45 * smoothstep(0.43 - aa, 0.49 + aa, joint) * near;
        }
      }
      float bevel = 1.0 - smoothstep(0.004, 0.019 + aa, abs(edge - width * 0.80));
      surround *= 0.64 + 0.43 * bevel + 0.18 * smoothstep(0.0, 0.12, y);
      if (finish > 0.5 && wear > 0.14 && px < 0.055 && (edge < 0.055 || y < 0.55)) {
        float chip = smoothstep(0.73 - wear * 0.15, 0.83 - wear * 0.15, wNoise(p * 33.0 + streetSeed));
        surround = mix(surround, vec3(0.37, 0.34, 0.30), chip * near);
      }
      col = mix(col, surround, frame);
      lit *= 1.0 - frame;
    }
    if (closed < 0.5 && abs(vStreet.y) > 0.5) {
      // Folding scissor grille, drawn across the portion left in its track.
      float gx = vStreet.y < 0.0 ? x : W - x;
      float end = W * (0.33 + 0.12 * streetSeed);
      if (gx < end + aa && y < H - 0.18 && y > 0.02) {
        float bar = 0.21;
        if (near > 0.0) {
          vec3 lattice = abs(fract(vec3(gx, gx + y * 0.48, gx - y * 0.48) / 0.27 + 0.5) - 0.5) * 0.27;
          float d = min(lattice.x * 0.74, min(lattice.y, lattice.z));
          bar = mix(bar, 1.0 - smoothstep(0.006 - aa, 0.011 + aa, d), near);
        }
        float rail = min(abs(y - 0.10), min(abs(y - H + 0.27), abs(gx - end + 0.024)));
        bar = max(bar, 1.0 - smoothstep(0.013 - aa, 0.024 + aa, rail));
        bar *= (1.0 - smoothstep(end - aa, end + aa, gx)) * distanceFade;
        col = mix(col, vec3(0.14, 0.15, 0.14), bar);
        lit *= 1.0 - bar;
      }
    }
  }
  if (lit < 0.99) {
    col = wStreetGrime(wFade(col, wear * 0.68), p + vec2(streetSeed * 31.0, 0.0), dx, dy, H - y, wear, near);
  }
  if (lit > 0.0) {
    float roomDetail = closed > 0.5 ? near : 1.0;
    // At subpixel scale integrate the perforations to their mean transmission and room tint.
    if (closed > 0.5) emitCol = shopLight(kind) * 0.37;
    if (roomDetail > 0.0) {
      vec3 V = normalize(vWorldP - cameraPosition);
      vec3 dir = vec3(dot(V, vT), V.y, max(-dot(V, vN), 0.03));
      vec3 room = shopRoom(vec3(p, 0.0), dir, W, D, kind, seed);
      if (closed > 0.5) {
        emitCol = mix(emitCol, room * 0.88, roomDetail);
      } else if ((kind > 1.5 && kind < 2.5) || (kind > 3.5 && kind < 7.5)) {
        // The glass reflects the sky at a glancing angle.
        float F = 0.05 + 0.6 * pow(1.0 - dir.z, 4.0);
        vec3 refl = mix(vec3(0.05, 0.045, 0.045), uSky, smoothstep(-0.2, 0.25, V.y));
        emitCol = mix(room, refl, F);
      } else {
        emitCol = room;
      }
    }
  }
  diffuseColor.rgb = mix(col, vec3(0.0), lit);
  vec3 shopEmit = emitCol * lit;
`

function storefrontMaterial(posters) {
  const mat = flatMat({ roughness: 0.6 })
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uSky = { value: FOG_COLOR }
    shader.uniforms.uHideAt = HOLE.hide
    shader.uniforms.uNight = NIGHT
    shader.uniforms.uWearTex = { value: wearTexture() }
    shader.uniforms.uPosters = { value: posters }
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', /* glsl */ `#include <common>
        attribute vec4 aShop;
        attribute vec4 aStreet;
        varying vec4 vShop;
        varying vec4 vStreet;
        varying vec2 vSz;
        varying vec2 vUvS;
        varying vec3 vT;
        varying vec3 vN;
        varying vec3 vWorldP;
        varying vec3 vCentre;`)
      .replace('#include <begin_vertex>', /* glsl */ `#include <begin_vertex>
        vCentre = (modelMatrix * vec4(instanceMatrix[3].xyz, 1.0)).xyz;
        vShop = aShop;
        vStreet = aStreet;
        vSz = vec2(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz));
        vUvS = uv;
        vT = normalize((modelMatrix * vec4(instanceMatrix[0].xyz, 0.0)).xyz);
        vN = normalize((modelMatrix * vec4(instanceMatrix[2].xyz, 0.0)).xyz);
        vWorldP = (modelMatrix * instanceMatrix * vec4(position, 1.0)).xyz;`)
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', /* glsl */ `#include <common>
        uniform vec3 uSky;
        uniform vec4 uHideAt;
        uniform float uNight;
        varying vec4 vShop;
        varying vec4 vStreet;
        varying vec2 vSz;
        varying vec2 vUvS;
        varying vec3 vT;
        varying vec3 vN;
        varying vec3 vWorldP;
        varying vec3 vCentre;
        ${WEAR_GLSL}
        ${POSTER_GLSL}
        ${ROOM_GLSL}`)
      .replace('#include <color_fragment>', '#include <color_fragment>\n' + STOREFRONT)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += shopEmit;')
  }
  mat.customProgramCacheKey = () => 'storefront'
  return mat
}

// A little spill from the opening. Four ground samples tilt the quad with the sidewalk;
// steep thresholds and kerbs don't get a spill across the step.
function shopSpill(it) {
  const W = it.sx + 0.62, D = Math.min(1.95, (it.kerb ?? 3) - 0.2)
  const nx = Math.sin(it.ry), nz = Math.cos(it.ry)
  const x = it.x + nx * (0.04 + D * 0.5), z = it.z + nz * (0.04 + D * 0.5)
  const samples = []
  for (const d of [-D / 2, D / 2]) {
    for (const u of [-W / 2, W / 2]) samples.push(groundAt(x + nz * u + nx * d, z - nx * u + nz * d))
  }
  const y = (samples[0] + samples[1]) / 2
  if (Math.abs(y - (it.y - it.sy / 2)) > 0.46 || Math.max(...samples) - Math.min(...samples) > 0.46) return null
  const c = it.kind === 0 ? 0xffdcc0 : (it.kind === 2 ? 0xdceaff : 0xffecdd)
  return { x, y: y + 0.035, z, sx: W, sy: 1, sz: D, ry: it.ry, c, heights: samples.map((h) => h - y) }
}

function shopSpillMaterial() {
  return new THREE.ShaderMaterial({
    vertexShader: /* glsl */ `
      attribute vec4 aHeights;
      varying vec2 vP;
      varying vec3 vGlow;
      void main() {
        vec2 p = position.xz + 0.5;
        vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.0);
        float near = 1.0 - smoothstep(48.0, ${SHOP_SPILL_FAR.toFixed(1)}, distance(w.xz, cameraPosition.xz));
        vP = p;
        vGlow = instanceColor * near;
        w.y += mix(mix(aHeights.x, aHeights.y, p.x), mix(aHeights.z, aHeights.w, p.x), p.y);
        gl_Position = near > 0.0 ? projectionMatrix * viewMatrix * w : vec4(2.0, 2.0, 2.0, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      varying vec2 vP;
      varying vec3 vGlow;
      void main() {
        float x = abs(vP.x * 2.0 - 1.0);
        float sides = 1.0 - smoothstep(0.54 - 0.22 * vP.y, 1.0, x);
        float along = (1.0 - smoothstep(0.0, 1.0, vP.y)) * smoothstep(0.0, 0.08, vP.y);
        gl_FragColor = vec4(vGlow * sides * along * 1.25, 1.0);
      }`,
    transparent: true,
    depthWrite: false,
    blending: THREE.CustomBlending,
    blendSrc: THREE.DstColorFactor,
    blendDst: THREE.OneFactor,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -2,
  })
}

// ---- everything together ----------------------------------------------------------------

const colourArray = (hex) => {
  const c = linear(hex)
  return [c.r, c.g, c.b]
}

/**
 * Past DETAIL_FAR from the camera a region's small parts (balconies, rails, AC units, signs, shopfronts,
 * fences, awnings, names, bushes) are left out: a pixel spans more than they do, and the whole city's drew a fifth
 * of the frame from three kilometres off. The buildings themselves (their windows are in the shader), their roofs
 * and tanks, always draw.
 */
const detailed = [] // [mesh, x0, z0] for each region's small parts
export function updateBuildingDetail(x, z) {
  for (const [mesh, x0, z0] of detailed) {
    const dx = Math.max(x0 - x, 0, x - x0 - REGION), dz = Math.max(z0 - z, 0, z - z0 - REGION)
    const far = mesh.userData.spill ? (NIGHT.value > 0 ? SHOP_SPILL_FAR : 0) : DETAIL_FAR
    mesh.visible = dx * dx + dz * dz < far * far
  }
}

/** One set of instanced meshes per REGION-metre square. Regions share their materials. */
export function buildingMeshes(plan, details = planDetails(plan.buildings)) {
  const posters = posterAtlas()
  const mats = {
    facade: facadeMaterial(posters), flat: flatMat(), curve: new THREE.MeshStandardMaterial({ roughness: 0.84 }),
    rail: flatMat({ roughness: 0.6 }), tank: flatMat({ roughness: 0.5 }), roof: flatMat({ side: THREE.DoubleSide }),
    awning: awningMaterial(), sign: signMaterial(), name: nameMaterial(), fence: fenceMaterial(),
    storefront: storefrontMaterial(posters), spill: shopSpillMaterial(),
  }
  const regions = new Map()
  const region = (x, z) => {
    const key = `${Math.floor(x / REGION)},${Math.floor(z / REGION)}`
    let r = regions.get(key)
    if (!r) regions.set(key, (r = { buildings: [], details: {}, x0: Math.floor(x / REGION) * REGION, z0: Math.floor(z / REGION) * REGION }))
    return r
  }
  for (const b of plan.buildings) region(b.x, b.z).buildings.push(b)
  const add = (kind, it) => {
    const d = region(it.x, it.z).details
    ;(d[kind] || (d[kind] = [])).push(it)
  }
  for (const [kind, list] of Object.entries(details)) {
    if (kind === 'solids' || kind === 'storefronts' || kind === 'signs') continue
    for (const it of list) add(kind, it)
  }
  for (const it of details.signs || []) {
    const painted = wearHash(it.x + 7.1, it.z) < 0.36
    add('signs', {
      ...it, c: signStyle(it.slot).background, painted: painted ? 1 : 0,
      lit: wearHash(it.x, it.z + 13.6) < (painted ? 0.24 : 0.52) ? 1 : 0, wear: wearAt(it.x, it.z),
    })
  }
  for (const it of details.storefronts || []) {
    const b = plan.buildings[it.building]
    const wear = b ? wearAt(b.x, b.z, { seafront: !!b.ry, raw: b.styleId === STYLE.raw }) : wearAt(it.x, it.z)
    const look = it.slot >= 0 ? shopfrontAt(it) : null
    const street = look ? [look.surround, look.perforated ? 2 : look.grille, wear, look.seed] : [0, 0, wear, it.seed]
    add('storefronts', { ...it, street })
    if (!look) continue
    // Wall-mounted boards stand 0.09 m out; this band stands 0.047 m out.
    add('fascias', {
      x: it.x + Math.sin(it.ry) * 0.035, y: it.y + it.sy / 2 + 0.32, z: it.z + Math.cos(it.ry) * 0.035,
      sx: it.sx + 0.17, sy: 0.609, sz: 1, ry: it.ry,
      c: signStyle(it.slot).background, slot: -1, painted: 0, lit: 0, wear,
    })
    if (!it.closed) {
      const spill = shopSpill(it)
      if (spill) add('spill', spill)
    }
  }
  const out = []
  detailed.length = 0
  for (const r of regions.values()) {
    for (const m of regionMeshes(r.buildings, r.details, mats)) {
      out.push(m)
      if (m.userData.detail) detailed.push([m, r.x0, r.z0])
    }
  }
  return out
}

function regionMeshes(buildings, details, mats) {
  const list = (k) => details[k] || []
  const signPlanes = (l) => makeInstanced(new THREE.PlaneGeometry(1, 1), mats.sign, l, {
    cast: false, attributes: { aSign: [3, (it) => [it.slot, it.painted, it.lit]], aWear: [1, (it) => it.wear] },
  })
  const bodies = []
  for (const b of buildings) {
    const facade = facadeAt(b)
    const main = b.nx > 0.5 ? 1 : b.nx < -0.5 ? 2 : b.nz > 0.5 ? 4 : 8
    const common = {
      ry: b.ry || 0, // the seafront row is turned to face the sea
      c: b.wall,
      more: [b.floors, b.balcony ? main : 0, facade.tiles, (b.shutters ? 1 : 0) + (b.fence ? 2 : 0) + 4 * b.cladding],
      facade: [facade.palette, facade.screen, facade.brise, (facade.wood ? 1 : 0) + (b.marquise ? 2 * main : 0)],
      accent: colourArray(b.accent),
      wear: wearAt(b.x, b.z, { seafront: !!b.ry, raw: b.styleId === STYLE.raw }),
    }
    if (b.inset) {
      // the set-back ground floor (reaching up into the floors above so no seam shows), then the floors above
      const g = b.groundBox
      bodies.push({ ...common, x: g.x, y: b.baseY, z: g.z, sx: g.sx, sy: b.floorY + GROUND_FLOOR + 0.3 - b.baseY, sz: g.sz, info: [b.styleId, b.mask, b.floorY - b.baseY, b.ground] })
      bodies.push({ ...common, x: b.x, y: b.floorY + GROUND_FLOOR, z: b.z, sx: b.sx, sy: b.height - GROUND_FLOOR, sz: b.sz, info: [b.styleId, b.mask, -GROUND_FLOOR, b.ground] })
    } else {
      bodies.push({ ...common, x: b.x, y: b.baseY, z: b.z, sx: b.sx, sy: b.floorY + b.height - b.baseY, sz: b.sz, info: [b.styleId, b.mask, b.floorY - b.baseY, b.ground] })
    }
  }
  for (const p of list('penthouses')) {
    bodies.push({ ...p, info: [STYLE.penthouse, 15, 0, 0], more: [1, 0, 0, 0], facade: [0, 0, 0, 0], accent: colourArray(p.c), wear: 0 })
  }

  const meshes = [
    [bodies, () => makeInstanced(boxGeo(), mats.facade, bodies, {
      attributes: { aInfo: [4, (it) => it.info], aMore: [4, (it) => it.more], aAccent: [3, (it) => it.accent], aWear: [1, (it) => it.wear], aFacade: [4, (it) => it.facade] },
    })],
    [list('slabs'), (l) => makeInstanced(boxGeo(), mats.flat, l, { cast: false })],
    [list('rails'), (l) => makeInstanced(boxGeo(), mats.rail, l, { cast: false })],
    [list('curves'), (l) => makeInstanced(curvedBalconyGeo(), mats.curve, l, { cast: false })],
    [list('fixtures'), (l) => makeInstanced(boxGeo(), mats.flat, l, { cast: false })],
    [list('tanks'), (l) => makeInstanced(new THREE.CylinderGeometry(0.5, 0.5, 1, 8).translate(0, 0.5, 0), mats.tank, l, { cast: false })],
    [list('roofs'), (l) => makeInstanced(gableGeo(), mats.roof, l)],
    [list('awnings'), (l) => makeInstanced(awningGeo(), mats.awning, l, { cast: false, attributes: { aStripes: [1, (it) => it.stripes] } })],
    [list('fascias'), signPlanes],
    [list('signs'), (l) => {
      const mesh = signPlanes(l)
      // The default LessEqual depth test lets the closer sign win even when distant depths round to a tie.
      mesh.renderOrder = 1
      return mesh
    }],
    [list('names'), (l) => makeInstanced(new THREE.PlaneGeometry(1, 1), mats.name, l, { cast: false, attributes: { aSlot: [1, (it) => it.slot] } })],
    [list('fences'), (l) => makeInstanced(new THREE.PlaneGeometry(1, 1), mats.fence, l, { cast: false, attributes: { aGate: [1, (it) => it.gate] } })],
    [list('bushes'), (l) => makeInstanced(new THREE.IcosahedronGeometry(1, 0), mats.flat, l, { cast: false })],
    [list('storefronts'), (l) => makeInstanced(new THREE.PlaneGeometry(1, 1), mats.storefront, l, {
      cast: false,
      attributes: { aShop: [4, (it) => [it.slot === PIZZA_SLOT ? 9 : it.kind, it.closed ? 1 : 0, it.depth, it.seed]], aStreet: [4, (it) => it.street] },
    })],
    [list('spill'), (l) => {
      const m = makeInstanced(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), mats.spill, l, {
        cast: false, receive: false, attributes: { aHeights: [4, (it) => it.heights] },
      })
      m.renderOrder = 3
      m.visible = NIGHT.value > 0
      m.userData.spill = true
      return m
    }],
  ]
  const always = new Set([bodies, list('roofs'), list('tanks')])
  return meshes.filter(([l]) => l.length).map(([l, make]) => {
    const m = make(l)
    m.userData.detail = !always.has(l)
    return m
  })
}
