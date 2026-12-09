import { coastZ, inland, onQuayShore, favelaAt, lagoaShoreDist, runwayDist, aterroSite } from '../world/terrain.js'
import { terrainAt, allSolids } from '../world/collide.js'
import { favelaWorld } from '../world/favelas/favelaWorld.js'
import { coastKindAt } from '../world/coast.js'
import { jardimGround } from '../world/jardim.js'
import { cityEdge } from '../world/cityEdge.js'
import { fort } from '../world/landmarks/fort.js'
import { aterroSurface } from '../world/landmarks/flamengo.js'
import { airToWorld, RUNWAY, TAXIWAY, APRONS, TERMINAL } from '../world/landmarks/airport.js'

// A street map of the whole ridable area (terrain, sea, beach and seafront,
// favelas, every building, the favelas' streets), baked once into a canvas at
// BAKE.mpp metres a pixel the first time it is asked for after City.jsx has
// registered the buildings. The HUD's minimap and the full map (MapView.jsx:
// the phone's map app and the menu's map) both draw it.

export const BAKE = { x0: -3300, x1: 3500, z0: -3400, z1: 1000, mpp: 4 } // metres per pixel
const SOLID_COLORS = { building: '#6b655c', house: '#9a5a3c', wall: '#55504a', bridge: '#e4e0d6' }
const JARDIM_COLORS = { lawn: [132, 170, 104], path: [196, 160, 128], lake: [60, 120, 120] }
const ATERRO_COLORS = { road: [150, 148, 144], median: [130, 165, 110], kerb: [150, 148, 144], calcadao: [222, 220, 212], bike: [190, 90, 70], lawn: [122, 162, 94], path: [214, 208, 192], pitch: [96, 150, 80], plaza: [204, 198, 186] }
const COAST_COLORS = { sand: [236, 214, 162], calcadao: [222, 220, 212], bike: [190, 90, 70], road: [150, 148, 144], median: [130, 165, 110], sidewalk: [214, 208, 196] }
function bake() {
  const w = Math.round((BAKE.x1 - BAKE.x0) / BAKE.mpp)
  const h = Math.round((BAKE.z1 - BAKE.z0) / BAKE.mpp)
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const ctx = c.getContext('2d')
  const img = ctx.createImageData(w, h)
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const x = BAKE.x0 + (i + 0.5) * BAKE.mpp
      const z = BAKE.z0 + (j + 0.5) * BAKE.mpp
      const y = terrainAt(x, z)
      const coast = Math.abs(coastZ(x) - z) < 130 ? coastKindAt(x, z) : ''
      let r, g, b, jg, ld, at
      if (coast && y > -0.2) [r, g, b] = COAST_COLORS[coast]
      else if (y < 0) { const k = Math.min(1, -y / 30); r = 40 - 20 * k; g = 150 - 60 * k; b = 170 - 30 * k }
      else if (inland(x, z) < 60.5 && y < 5 && !onQuayShore(x, z)) { r = 236; g = 214; b = 162 }
      else if (y < 8 && aterroSite(x, z, 6) && (at = aterroSurface(x, z)) && (at === 'road' || at === 'median' || at === 'kerb' || cityEdge(x, z) > 2)) [r, g, b] = ATERRO_COLORS[at] // the Aterro do Flamengo
      else if (y < 8 && runwayDist(x, z) < 150) { r = 128; g = 156; b = 92 } // the airfield's grass
      else if (favelaAt(x, z, 0, y)) { r = 176; g = 120; b = 88 }
      else if ((jg = jardimGround(x, z)) !== 'outside') [r, g, b] = JARDIM_COLORS[jg] // the botanical garden
      else if (y < 22 && (ld = lagoaShoreDist(x, z)) > 28 && ld < 38) { r = 150; g = 148; b = 144 } // the lagoon's ring avenue
      else if (y < 22) {
        // streets (everything not built on), giving way past the city's edge to green as on the ground
        const k = Math.max(0, Math.min(1, (cityEdge(x, z) - 7) / 5))
        r = 196 - 96 * k; g = 190 - 40 * k; b = 178 - 98 * k
      }
      else { const k = Math.min(1, y / 800); r = 60 + 120 * k; g = 105 + 90 * k; b = 55 + 110 * k }
      const o = (j * w + i) * 4
      img.data[o] = r; img.data[o + 1] = g; img.data[o + 2] = b; img.data[o + 3] = 235
    }
  ctx.putImageData(img, 0, 0)
  // Forte de Copacabana: its lawns out over the sea, the road down them, the fortress
  const F = fort()
  ctx.setTransform(1 / BAKE.mpp, 0, 0, 1 / BAKE.mpp, -BAKE.x0 / BAKE.mpp, -BAKE.z0 / BAKE.mpp)
  const poly = (pts, fill) => {
    ctx.fillStyle = fill
    ctx.beginPath()
    pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.z) : ctx.moveTo(p.x, p.z)))
    ctx.closePath()
    ctx.fill()
  }
  poly(F.outline.map(([x, z]) => ({ x, z })), 'rgb(120,160,92)')
  const road = F.paths[0]
  poly([F.at(road.u0, road.v0), F.at(road.u1, road.v0), F.at(road.u1, road.v1), F.at(road.u0, road.v1)], 'rgb(214,208,192)')
  poly(F.fortress.corners, 'rgb(150,142,124)')
  // Santos Dumont: the aprons, the taxiway and its loops, the runway, the terminal's sidewalk
  const air = (u0, u1, v0, v1) => [airToWorld(u0, v0), airToWorld(u1, v0), airToWorld(u1, v1), airToWorld(u0, v1)]
  for (const a of APRONS) poly(air(a.u0, a.u1, a.v0, a.v1), 'rgb(182,180,172)')
  {
    const T = TAXIWAY, pts = []
    for (let k = 0; k <= 12; k++) { const th = (k / 12) * Math.PI; pts.push(airToWorld(T.u1 + Math.sin(th) * T.r, T.r - Math.cos(th) * T.r)) }
    for (let k = 0; k <= 12; k++) { const th = (k / 12) * Math.PI; pts.push(airToWorld(T.u0 - Math.sin(th) * T.r, T.r + Math.cos(th) * T.r)) }
    ctx.strokeStyle = 'rgb(112,110,108)'
    ctx.lineWidth = T.half * 2
    ctx.beginPath()
    pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.z) : ctx.moveTo(p.x, p.z)))
    ctx.stroke()
  }
  poly(air(RUNWAY.u0 - RUNWAY.blast, RUNWAY.u1 + RUNWAY.blast, -RUNWAY.half, RUNWAY.half), 'rgb(92,92,94)')
  poly(air(TERMINAL.u0 - 8, TERMINAL.u1 + 8, TERMINAL.v1, TERMINAL.v1 + 7.6), 'rgb(214,208,196)')
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  for (const s of allSolids()) {
    const fill = SOLID_COLORS[s.kind]
    if (!fill) continue // trees and poles are too small to show
    ctx.fillStyle = fill
    // world (lx, lz) -> (x, z) is [c s; -s c], which is a canvas transform of the same form
    ctx.setTransform(s.c / BAKE.mpp, -s.s / BAKE.mpp, s.s / BAKE.mpp, s.c / BAKE.mpp, (s.x - BAKE.x0) / BAKE.mpp, (s.z - BAKE.z0) / BAKE.mpp)
    ctx.fillRect(-s.hx, -s.hz, s.hx * 2, s.hz * 2)
  }
  // the favelas' streets, over their houses' colour
  const fw = favelaWorld()
  if (fw) {
    ctx.setTransform(1 / BAKE.mpp, 0, 0, 1 / BAKE.mpp, -BAKE.x0 / BAKE.mpp, -BAKE.z0 / BAKE.mpp)
    ctx.lineCap = ctx.lineJoin = 'round'
    for (const r of [...fw.plan.roads].sort((a, b) => a.rank - b.rank)) {
      ctx.strokeStyle = r.kind === 'avenue' || r.kind === 'edge' ? 'rgb(150,148,144)' : 'rgb(206,198,184)'
      ctx.lineWidth = Math.max(r.half * 2, 1.6 * BAKE.mpp)
      ctx.beginPath()
      r.pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.z) : ctx.moveTo(p.x, p.z)))
      ctx.stroke()
    }
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  return c
}

let image = null
/** The baked map canvas (x → BAKE.x0 + px · mpp, z likewise), or null until the city is built. */
export function cityMapImage() {
  if (!image && allSolids().length) image = bake()
  return image
}
