// Draws Santa Teresa (santaTeresa.js): its houses with sobrado() from build.js (painted walls, cornices, stone
// quoins and plinths, shuttered windows with stone frames, some lit at night, iron balconies, tile roofs), the
// foundations where the hill falls away under them, the garden walls along the streets with their iron gates and
// tile caps, the colonial lamps and the bars' tables on the Largo dos Guimarães. Merged by material and split into
// strips across the hill, so the renderer leaves out the ones out of view; the streets themselves are the favelas'
// road meshes.
import { builder, nightMaterial, sobrado, TILE, IRON } from './build.js'
import { skyEnvironment } from '../skyEnvironment.js'
import { makeInstanced } from '../instancing.js'
import { propMaterial, tableGeo, chairGeo } from '../propParts.js'
import { parkLampGeo } from '../parkMeshes.js'

const STRIP = 160 // metres of the hill per strip, west to east
const FOUNDATION = '#8d857a'
/** Past this far from the camera a strip's houses are drawn simple (their glazing, no frames or shutters). */
export const ST_DETAIL_FAR = 280
const lods = [] // { near, far, x, z }: each strip's two versions and its middle

export function santaTeresaMeshes(st) {
  lods.length = 0
  if (!st) return []
  const strips = new Map()
  const strip = (x) => {
    const k = Math.floor(x / STRIP)
    if (!strips.has(k)) strips.set(k, { matte: builder(), glass: builder(), farMatte: builder(), farGlass: builder(), base: builder(), xs: 0, zs: 0, n: 0 })
    return strips.get(k)
  }
  for (const h of st.houses) {
    const s = strip(h.x)
    sobrado(s.matte, s.glass, h)
    sobrado(s.farMatte, s.farGlass, { ...h, simple: true })
    s.xs += h.x; s.zs += h.z; s.n++
  }
  // rough render over stone where the hill falls away under a house
  for (const f of st.foundations) strip(f.x).base.box(f.x, f.z, f.w, f.d, f.y0, f.y1, f.ry, FOUNDATION)
  // the garden walls: rendered, a tile cap along the top; the gates iron bars (seen only near)
  for (const w of st.walls) {
    const { matte, base } = strip(w.x)
    if (w.gate) {
      const n = Math.max(4, Math.round(w.sx / 0.16))
      for (let k = 0; k <= n; k++) {
        const a = -w.sx / 2 + (k / n) * w.sx
        matte.box(w.x + Math.cos(w.ry) * a, w.z - Math.sin(w.ry) * a, 0.04, 0.04, w.y, w.y + w.sy, w.ry, IRON)
      }
      for (const y of [w.y + 0.15, w.y + w.sy - 0.1]) matte.box(w.x, w.z, w.sx, 0.06, y, y + 0.08, w.ry, IRON)
      continue
    }
    base.box(w.x, w.z, w.sx, w.sz, w.y, w.y + w.sy, w.ry, w.paint)
    base.box(w.x, w.z, w.sx + 0.1, w.sz + 0.22, w.y + w.sy, w.y + w.sy + 0.12, w.ry, TILE)
  }
  const env = skyEnvironment()
  const matteMat = nightMaterial()
  const glassMat = nightMaterial({ roughness: 0.18, metalness: 0.45, envMap: env, envMapIntensity: 0.9 })
  const out = []
  for (const s of strips.values()) {
    // the houses near or simple; the foundations and garden walls always (the gates' bars only near)
    if (s.base.count) out.push(s.base.mesh(matteMat))
    const near = [s.matte.count && s.matte.mesh(matteMat), s.glass.count && s.glass.mesh(glassMat, { cast: false })].filter(Boolean)
    const far = s.n ? [s.farMatte.mesh(matteMat, { cast: false }), s.farGlass.mesh(glassMat, { cast: false })] : []
    for (const m of far) m.visible = false
    out.push(...near, ...far)
    if (s.n) lods.push({ near, far, x: s.xs / s.n, z: s.zs / s.n })
  }
  const props = propMaterial()
  const one = (list, c) => list.map((it) => ({ ...it, sx: 1, sy: 1, sz: 1, c }))
  if (st.lamps.length) out.push(makeInstanced(parkLampGeo(), props, one(st.lamps, 0x23352a), { cast: false }))
  if (st.tables.length) out.push(makeInstanced(tableGeo(), props, one(st.tables, 0xc8261f), { cast: false }))
  if (st.chairs.length) out.push(makeInstanced(chairGeo(), props, one(st.chairs, 0xc8261f), { cast: false }))
  return out
}

/** Each frame: the strips near the camera drawn in full, the rest simple. */
export function updateSantaTeresaDetail(camera) {
  for (const l of lods) {
    const near = Math.hypot(camera.position.x - l.x, camera.position.z - l.z) < ST_DETAIL_FAR + STRIP / 2
    if (l.near[0].visible === near) continue
    for (const m of l.near) m.visible = near
    for (const m of l.far) m.visible = !near
  }
}
