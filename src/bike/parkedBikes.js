import * as THREE from 'three'
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { SimplifyModifier } from 'three/examples/jsm/modifiers/SimplifyModifier.js'
import { BikeModel } from './bikeModel.js'
import { bikeMaterials, withDetail } from './bikeGeometry.js'
import { skyEnvironment } from '../world/skyEnvironment.js'

// The parked motorbikes are the player's two bikes, the CG and the RS 600,
// without the rider: each built once per level of detail (fewer segments and
// no small parts further out), its bars turned onto the lock and its pieces
// baked into one geometry per material. On the lacquer, the bike's own paint
// is swapped for the instance's colour, and a second colour (the CG's delivery
// box, the RS's accents) for `aTrim`, so every parked bike can be different.

export const PARKED_KINDS = ['cg', 'sport']
/**
 * Per level, near to far: the detail and smallest part kept (metres) it is
 * built with, or the level it is simplified from and the share of vertices kept.
 */
export const PARKED_LODS = [
  { detail: 0.55, minPart: 0.012 },
  { detail: 0.3, minPart: 0.04 },
  { detail: 0.14, minPart: 0.11 },
  { from: 2, keep: 0.3 },
]
/** Leaning on the side stand (the bike's left, +x), radians. */
export const PARKED_LEAN = 0.2
export const PARKED_STEER = -0.55 // bars on the left lock, as a bike is left on its stand
const STEER = PARKED_STEER

/** The bike's own colours that the instance repaints: 1 = its paint, 2 = the trim colour. */
const REPAINT = {
  cg: { c21f26: 1, '1aa89c': 2 },
  sport: { '131418': 1, c8141c: 2 },
}

/** Which baked group each of the bike's materials goes in (parked, the lamps are off). */
const GROUP = { paint: 'paint', clear: 'paint', matte: 'matte', metal: 'metal', satin: 'satin', glass: 'glass', screen: 'glass', lamp: 'glass', red: 'glass' }
export const PARKED_GROUPS = ['paint', 'matte', 'metal', 'satin', 'glass']

const col = new THREE.Color()

/** The bike built at a detail and baked: { group: BufferGeometry }, life size, facing +z. */
function bake(kind, detail, minPart) {
  const model = withDetail(detail, minPart, () => new BikeModel(kind, { rider: false }))
  model.update(STEER, 0, 0, null)
  model.object.updateMatrixWorld(true)
  const mats = bikeMaterials()
  const keyOf = (m) => Object.keys(mats).find((k) => mats[k] === m)
  const lists = {}
  model.object.traverseVisible((o) => {
    if (!o.isMesh) return
    const group = GROUP[keyOf(o.material)]
    if (!group) return
    const src = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry
    const g = new THREE.BufferGeometry()
    for (const name of ['position', 'normal', 'color']) g.setAttribute(name, src.getAttribute(name).clone())
    g.applyMatrix4(o.matrixWorld)
    ;(lists[group] ||= []).push(g)
  })
  const out = {}
  for (const [group, list] of Object.entries(lists)) out[group] = mergeGeometries(list)
  return out
}

/** Collapse edges until `keep` of the vertices are left (colours and normals carried along). */
function simplify(groups, keep) {
  const modifier = new SimplifyModifier()
  const out = {}
  for (const [group, g] of Object.entries(groups)) {
    const merged = mergeVertices(g, 1e-4)
    out[group] = modifier.modify(merged, Math.floor(merged.getAttribute('position').count * (1 - keep)))
  }
  return out
}

const baked = new Map()

/** { group: BufferGeometry } for one kind of bike at one level of detail, life size, facing +z. */
export function parkedBikeGeometry(kind, lod) {
  const key = `${kind}:${lod}`
  if (!baked.has(key)) {
    const L = PARKED_LODS[lod]
    baked.set(key, L.from !== undefined ? simplify(parkedBikeGeometry(kind, L.from), L.keep) : bake(kind, L.detail, L.minPart))
  }
  const out = {}
  for (const [group, src] of Object.entries(baked.get(key))) {
    const g = src.clone()
    if (group === 'paint') {
      const c = g.getAttribute('color')
      const repaint = new Float32Array(c.count)
      for (let i = 0; i < c.count; i++) repaint[i] = REPAINT[kind][col.setRGB(c.getX(i), c.getY(i), c.getZ(i)).getHexString()] || 0
      g.setAttribute('aRepaint', new THREE.BufferAttribute(repaint, 1))
    }
    out[group] = g
  }
  return out
}

/** Materials for the baked groups; the paint one takes the instance colours. */
export function parkedMaterials() {
  const env = typeof document !== 'undefined' ? skyEnvironment() : null
  const base = bikeMaterials()
  const paint = new THREE.MeshPhysicalMaterial({ vertexColors: true, envMap: env, roughness: 0.32, metalness: 0.2, clearcoat: 1, clearcoatRoughness: 0.06, envMapIntensity: 0.95 })
  paint.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aRepaint;\nattribute vec3 aTrim;')
      .replace('#include <color_vertex>', /* glsl */ `
        vColor = color;
        #ifdef USE_INSTANCING_COLOR
          // (step and mix: a nested ?: on these attributes came out black on some GPUs)
          vColor = mix(mix(color, instanceColor.rgb, step(0.5, aRepaint)), aTrim, step(1.5, aRepaint));
        #endif`)
  }
  paint.customProgramCacheKey = () => 'parked-bike-paint'
  return { paint, matte: base.matte, metal: base.metal, satin: base.satin, glass: base.glass }
}

// ---- the traffic's motoboys --------------------------------------------------------------------
// The CG again, bars straight and a courier on it (feet on the pegs, hands on
// the grips), baked the same way. On top of the parked bike's paint and box,
// the helmet (`aHelmet`) and the jacket (the matte group's instance colour,
// its darker panels shaded down) are the instance's, so every motoboy differs.

/** Which colours the instance repaints, by group: 1 instance colour, 2 aTrim, 3 aHelmet, 4 instance colour darkened. */
const RIDING_REPAINT = {
  paint: { c21f26: 1, '1aa89c': 2, f3f1ec: 3 },
  matte: { '1aa89c': 1, '13756d': 4 },
}
/** Near to far: built at a detail, or simplified from a level. */
export const RIDING_LODS = [{ detail: 0.3, minPart: 0.03 }, { from: 0, keep: 0.25 }]
const ridingBaked = new Map()

function bakeRiding(detail, minPart) {
  const model = withDetail(detail, minPart, () => new BikeModel('cg'))
  model.update(0, 0, 0, null)
  model.object.updateMatrixWorld(true)
  const mats = bikeMaterials()
  const keyOf = (m) => Object.keys(mats).find((k) => mats[k] === m)
  const lists = {}
  model.object.traverseVisible((o) => {
    if (!o.isMesh) return
    const group = GROUP[keyOf(o.material)]
    if (!group) return
    const src = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry
    const p = src.getAttribute('position')
    // the limbs' buffers are sized for the most they can hold: keep only the triangles drawn
    let n = p.count
    while (n >= 3 && p.getX(n - 1) === 0 && p.getY(n - 1) === 0 && p.getZ(n - 1) === 0) n--
    n -= n % 3
    const g = new THREE.BufferGeometry()
    for (const name of ['position', 'normal', 'color']) {
      const a = src.getAttribute(name)
      g.setAttribute(name, new THREE.BufferAttribute(a.array.slice(0, n * a.itemSize), a.itemSize))
    }
    g.applyMatrix4(o.matrixWorld)
    ;(lists[group] ||= []).push(g)
  })
  const out = {}
  for (const [group, list] of Object.entries(lists)) out[group] = mergeGeometries(list)
  return out
}

function ridingBase(lod) {
  if (!ridingBaked.has(lod)) {
    const L = RIDING_LODS[lod]
    ridingBaked.set(lod, L.from !== undefined ? simplify(ridingBase(L.from), L.keep) : bakeRiding(L.detail, L.minPart))
  }
  return ridingBaked.get(lod)
}

/** { group: BufferGeometry } for the motoboy at a level, life size, facing +z, with `aRepaint` where it applies. */
export function ridingBikeGeometry(lod) {
  const out = {}
  for (const [group, src] of Object.entries(ridingBase(lod))) {
    const g = src.clone()
    const map = RIDING_REPAINT[group]
    if (map) {
      const c = g.getAttribute('color')
      const repaint = new Float32Array(c.count)
      for (let i = 0; i < c.count; i++) repaint[i] = map[col.setRGB(c.getX(i), c.getY(i), c.getZ(i)).getHexString()] || 0
      g.setAttribute('aRepaint', new THREE.BufferAttribute(repaint, 1))
    }
    out[group] = g
  }
  return out
}

/** The motoboys' materials: the parked bike's, with the paint and the matte group repainted per instance. */
export function ridingMaterials() {
  const parked = parkedMaterials()
  const repaint = (material, key) => {
    const m = material.clone()
    m.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float aRepaint;\nattribute vec3 aTrim;\nattribute vec3 aHelmet;')
        .replace('#include <color_vertex>', /* glsl */ `
          vColor = color;
          #ifdef USE_INSTANCING_COLOR
            vec3 own = instanceColor.rgb;
            vColor = mix(vColor, own, step(0.5, aRepaint) * (1.0 - step(1.5, aRepaint)));
            vColor = mix(vColor, aTrim, step(1.5, aRepaint) * (1.0 - step(2.5, aRepaint)));
            vColor = mix(vColor, aHelmet, step(2.5, aRepaint) * (1.0 - step(3.5, aRepaint)));
            vColor = mix(vColor, own * 0.68, step(3.5, aRepaint));
          #endif`)
    }
    m.customProgramCacheKey = () => key
    return m
  }
  return { ...parked, paint: repaint(parked.paint, 'riding-paint'), matte: repaint(parked.matte, 'riding-matte') }
}
