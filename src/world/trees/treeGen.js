// Procedural trees of Rio's streets and squares: sibipiruna, flamboyant,
// ipê-amarelo, amendoeira and the coconut palm.
//
// A tree is a curved, tapering trunk that forks into limbs and thinner
// branches (each a tube along a gentle curve), and a crown of 12–25 foliage
// clusters at the branch tips. A cluster is a noise-deformed body (so its
// silhouette is irregular, never a ball) dressed with alpha-cut leaf cards
// painted per species (treeTextures.js) that break up its outline. The
// shading is baked into vertex colours: ambient occlusion deeper in the crown
// and lower on each cluster, but never black underneath; normals are bent
// toward the crown's centre so the whole crown lights softly as one mass.
// `aSway` (0 at the roots, 1 at the leaf tips) drives the wind in the shader.
//
// buildTree(species, seed, lod) returns separate geometries for the wood,
// the foliage bodies and the leaf cards (one material each, shared by every
// tree), at three levels of detail: 0 close up with leaf cards, 1 bodies
// only, 2 a handful of coarse masses for the distance.
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { mulberry32 } from '../terrain.js'
import { LEAF_TILE, LEAF_COLS, LEAF_ROWS, BARK_TILE, BARK_TILES } from './treeTextures.js'

const { Vector3 } = THREE
const UP = new Vector3(0, 1, 0)

/** The species: shape, size ranges (metres), bark, leaves and colours. */
export const SPECIES = {
  sibipiruna: {
    name: 'Sibipiruna',
    height: [6.5, 8.5], trunk: 0.22, fork: [0.42, 0.52], limbs: [4, 5], spread: [0.5, 0.85], limbLength: [2.4, 3.2],
    subs: [2, 3], clusters: [18, 22], clusterSize: [1.05, 1.45], squash: 0.72, bend: 0.25,
    bark: BARK_TILE.smoothGrey, tiles: [LEAF_TILE.pinnate, LEAF_TILE.pinnate, LEAF_TILE.pinnate, LEAF_TILE.sibipirunaFlowers],
    body: 0x5f8a42, cards: 22,
  },
  flamboyant: {
    name: 'Flamboyant',
    height: [5.2, 6.5], trunk: 0.26, fork: [0.34, 0.42], limbs: [5, 6], spread: [1.0, 1.25], limbLength: [2.8, 3.8],
    subs: [2, 3], clusters: [20, 25], clusterSize: [1.0, 1.35], squash: 0.5, bend: 0.12,
    bark: BARK_TILE.greyBrown, tiles: [LEAF_TILE.fern, LEAF_TILE.flamboyantFlowers, LEAF_TILE.flamboyantFlowers, LEAF_TILE.flamboyantFlowers],
    body: 0x6a7f3c, cards: 22, bloomBody: 0xb8442a,
  },
  ipe: {
    name: 'Ipê-amarelo',
    height: [5.5, 7.2], trunk: 0.2, fork: [0.48, 0.58], limbs: [3, 4], spread: [0.35, 0.7], limbLength: [1.9, 2.7],
    subs: [2, 3], clusters: [13, 17], clusterSize: [0.8, 1.15], squash: 0.85, bend: 0.3,
    bark: BARK_TILE.darkRough, tiles: [LEAF_TILE.ipeFlowers], body: 0xd8a818, cards: 22,
  },
  amendoeira: {
    name: 'Amendoeira',
    height: [6, 8], trunk: 0.24, tiers: [3, 4], whorl: [3, 5], tierSpread: [2.6, 1.4], clusterSize: [0.95, 1.3], squash: 0.68,
    bark: BARK_TILE.greyBrown, tiles: [LEAF_TILE.broad, LEAF_TILE.broad, LEAF_TILE.broad, LEAF_TILE.broadRed], body: 0x55803a, cards: 20,
  },
  palm: { name: 'Coqueiro', height: [8, 11], trunk: 0.2, fronds: [13, 16], bark: BARK_TILE.palm },
}

// ---- small helpers ----------------------------------------------------------------------

const between = (rnd, [a, b]) => a + rnd() * (b - a)
const intBetween = (rnd, [a, b]) => a + Math.floor(rnd() * (b - a + 1))

function hash3(i, j, k) {
  let h = (Math.imul(i, 374761393) + Math.imul(j, 668265263) + Math.imul(k, 2147483647)) | 0
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}
/** 3D value noise in [0, 1]. */
function noise3(x, y, z) {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z)
  const u = x - i, v = y - j, w = z - k
  const su = u * u * (3 - 2 * u), sv = v * v * (3 - 2 * v), sw = w * w * (3 - 2 * w)
  const L = (a, b, t) => a + (b - a) * t
  return L(
    L(L(hash3(i, j, k), hash3(i + 1, j, k), su), L(hash3(i, j + 1, k), hash3(i + 1, j + 1, k), su), sv),
    L(L(hash3(i, j, k + 1), hash3(i + 1, j, k + 1), su), L(hash3(i, j + 1, k + 1), hash3(i + 1, j + 1, k + 1), su), sv),
    sw,
  )
}

/** Geometry accumulator for one material: non-indexed triangles with position, normal, uv, colour and sway. */
class Mesh {
  constructor() {
    this.p = []
    this.n = []
    this.uv = []
    this.c = []
    this.s = []
  }
  vert(p, n, u, v, c, s) {
    this.p.push(p.x, p.y, p.z)
    this.n.push(n.x, n.y, n.z)
    this.uv.push(u, v)
    this.c.push(c, c, c)
    this.s.push(s)
  }
  get count() {
    return this.p.length / 9
  }
  geometry() {
    if (!this.p.length) return null
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3))
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3))
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2))
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3))
    g.setAttribute('aSway', new THREE.Float32BufferAttribute(this.s, 1))
    g.computeBoundingSphere()
    return g
  }
}

// ---- wood --------------------------------------------------------------------------------------

/**
 * A tapering tube along a curve through `points`, radius r0 at the start to r1
 * at the end, bark-mapped from tile `bark`. Sway runs from s0 to s1 along it.
 */
function limb(mesh, rnd, points, r0, r1, sides, segments, bark, s0, s1, tint) {
  const curve = new THREE.CatmullRomCurve3(points)
  const frames = curve.computeFrenetFrames(segments, false)
  const rings = []
  let along = 0, prev = null
  for (let i = 0; i <= segments; i++) {
    const t = i / segments
    const c = curve.getPoint(t)
    if (prev) along += c.distanceTo(prev)
    prev = c
    // a touch of swelling at the base, and knobbly irregularity
    const r = (r0 + (r1 - r0) * Math.pow(t, 0.8)) * (1 + (i === 0 ? 0.18 : 0) + (rnd() - 0.5) * 0.08)
    const ring = []
    for (let k = 0; k <= sides; k++) {
      const a = (k / sides) * Math.PI * 2
      const n = new Vector3().addScaledVector(frames.normals[i], Math.cos(a)).addScaledVector(frames.binormals[i], Math.sin(a)).normalize()
      ring.push({ p: c.clone().addScaledVector(n, r), n, u: (bark + 0.02 + 0.96 * (k / sides)) / BARK_TILES, v: along / (Math.PI * 2 * r0 * 1.6) })
    }
    // darker near the ground, each tree a little different
    rings.push({ ring, shade: tint * (0.78 + 0.22 * Math.min(1, c.y / 1.5)), sway: s0 + (s1 - s0) * t })
  }
  for (let i = 0; i < segments; i++) {
    const A = rings[i], B = rings[i + 1]
    for (let k = 0; k < sides; k++) {
      const a = A.ring[k], b = A.ring[k + 1], c = B.ring[k + 1], d = B.ring[k]
      for (const [q, R] of [[a, A], [c, B], [b, A], [a, A], [d, B], [c, B]]) mesh.vert(q.p, q.n, q.u, q.v, R.shade, R.sway)
    }
  }
}

/** A gently curving path from `start` in direction `dir`, rising or drooping by `bend` at its end. */
function curvePath(rnd, start, dir, length, bend) {
  const side = new Vector3().crossVectors(dir, UP)
  if (side.lengthSq() < 1e-4) side.set(1, 0, 0)
  side.normalize()
  const mid = start.clone().addScaledVector(dir, length * 0.5).addScaledVector(side, (rnd() - 0.5) * length * 0.18)
  const end = start.clone().addScaledVector(dir, length).addScaledVector(UP, bend * length).addScaledVector(side, (rnd() - 0.5) * length * 0.15)
  return [start.clone(), mid, end]
}

/** A direction `spread` radians off vertical, toward azimuth a. */
const outward = (spread, a) => new Vector3(Math.sin(spread) * Math.cos(a), Math.cos(spread), Math.sin(spread) * Math.sin(a))

/**
 * The branching skeleton of a broadleaf tree: draws the wood into `mesh` and
 * returns the branch tips where foliage clusters grow.
 */
function skeleton(mesh, rnd, sp, lod) {
  const H = between(rnd, sp.height)
  const sides = [7, 5, 4][lod]
  const tint = 0.85 + rnd() * 0.2
  const tips = []
  const lean = new Vector3((rnd() - 0.5) * 0.5, 0, (rnd() - 0.5) * 0.5)
  if (sp.tiers) {
    // the amendoeira: a straight trunk with whorls of near-horizontal branches in tiers
    const top = new Vector3(lean.x * 0.4, H, lean.z * 0.4)
    limb(mesh, rnd, [new Vector3(0, 0, 0), new Vector3(lean.x * 0.2, H * 0.5, lean.z * 0.2), top], sp.trunk, sp.trunk * 0.3, sides, 8, sp.bark, 0, 0.25, tint)
    const tiers = intBetween(rnd, sp.tiers)
    for (let t = 0; t < tiers; t++) {
      const f = 0.42 + (t / Math.max(1, tiers - 1)) * 0.5
      const y = H * f
      const at = new Vector3(lean.x * 0.4 * f, y, lean.z * 0.4 * f)
      const reach = sp.tierSpread[0] + (sp.tierSpread[1] - sp.tierSpread[0]) * (t / Math.max(1, tiers - 1))
      const n = intBetween(rnd, sp.whorl)
      const a0 = rnd() * Math.PI * 2
      for (let k = 0; k < n; k++) {
        const a = a0 + (k / n) * Math.PI * 2 + (rnd() - 0.5) * 0.5
        const dir = outward(1.25 + (rnd() - 0.5) * 0.2, a)
        const path = curvePath(rnd, at, dir, reach * (0.85 + rnd() * 0.3), 0.08)
        if (lod < 2) limb(mesh, rnd, path, sp.trunk * 0.38 * (1 - f * 0.5), 0.025, sides, 4, sp.bark, 0.2, 0.55, tint)
        tips.push({ p: path[2], dir, depth: 1 })
        tips.push({ p: path[1].clone().lerp(path[2], 0.35), dir, depth: 1, small: true })
      }
    }
    tips.push({ p: top.clone().add(new Vector3(0, 0.3, 0)), dir: UP, depth: 1 })
    return { tips, height: H }
  }
  // trunk up to the fork, curving a little
  const forkY = H * between(rnd, sp.fork)
  const fork = new Vector3(lean.x, forkY, lean.z)
  limb(mesh, rnd, [new Vector3(0, 0, 0), new Vector3(lean.x * 0.25 + (rnd() - 0.5) * 0.25, forkY * 0.5, lean.z * 0.25 + (rnd() - 0.5) * 0.25), fork], sp.trunk, sp.trunk * 0.72, sides, 8, sp.bark, 0, 0.1, tint)
  const limbs = intBetween(rnd, sp.limbs)
  const a0 = rnd() * Math.PI * 2
  const crownH = H - forkY
  for (let k = 0; k < limbs; k++) {
    const a = a0 + (k / limbs) * Math.PI * 2 + (rnd() - 0.5) * 0.7
    const spread = between(rnd, sp.spread)
    const dir = outward(spread, a)
    const len = between(rnd, sp.limbLength) * (crownH / 3.2) * 0.9
    const path = curvePath(rnd, fork, dir, len, sp.bend)
    const r0 = sp.trunk * 0.55
    limb(mesh, rnd, path, r0, r0 * 0.42, sides, lod === 2 ? 2 : 4, sp.bark, 0.1, 0.35, tint)
    // sub-branches from the outer part of the limb, thinner again
    const subs = intBetween(rnd, sp.subs)
    for (let s = 0; s < subs; s++) {
      const from = path[1].clone().lerp(path[2], 0.3 + rnd() * 0.7)
      const sdir = outward(Math.min(1.45, spread + (rnd() - 0.3) * 0.7), a + (rnd() - 0.5) * 1.6)
      const spath = curvePath(rnd, from, sdir, len * (0.45 + rnd() * 0.3), sp.bend + 0.1)
      if (lod === 0) limb(mesh, rnd, spath, r0 * 0.38, 0.02, 4, 3, sp.bark, 0.35, 0.6, tint)
      tips.push({ p: spath[2], dir: sdir, depth: 2 })
    }
    tips.push({ p: path[2], dir, depth: 1 })
  }
  return { tips, height: H }
}

// ---- foliage ---------------------------------------------------------------------------------

/** A unit icosphere, its triangles as vertex triples, with a key per distinct corner (so noise keeps it closed). */
const ICO = [0, 1].map((detail) => {
  const g = new THREE.IcosahedronGeometry(1, detail)
  const p = g.attributes.position
  return Array.from({ length: p.count }, (_, i) => new Vector3(p.getX(i), p.getY(i), p.getZ(i)))
})

/**
 * Lay out the crown: one cluster per branch tip (dropping or adding a few to
 * stay inside the species' range), each with a centre, radii and a shade.
 */
function crown(rnd, sp, tips) {
  const want = intBetween(rnd, sp.clusters || [14, 18])
  const list = tips.slice()
  // too few tips: fill in between neighbouring ones, a little higher
  while (list.length < want) {
    const a = list[Math.floor(rnd() * tips.length)], b = list[Math.floor(rnd() * tips.length)]
    const p = a.p.clone().lerp(b.p, 0.3 + rnd() * 0.4).add(new Vector3((rnd() - 0.5) * 0.8, 0.5 + rnd() * 0.6, (rnd() - 0.5) * 0.8))
    list.push({ p, dir: a.dir, depth: 2, filler: true })
  }
  while (list.length > want) list.splice(Math.floor(rnd() * list.length), 1)
  const clusters = list.map((t) => {
    const r = between(rnd, sp.clusterSize) * (t.small ? 0.75 : 1)
    return {
      c: t.p.clone().addScaledVector(t.dir, r * 0.25).add(new Vector3(0, r * 0.35, 0)),
      r,
      squash: sp.squash * (0.85 + rnd() * 0.3),
      shade: 0.9 + rnd() * 0.18,
      tile: sp.tiles[Math.floor(rnd() * sp.tiles.length)],
      seed: rnd() * 100,
    }
  })
  const centre = new Vector3()
  for (const k of clusters) centre.add(k.c)
  centre.divideScalar(clusters.length)
  let radius = 0
  for (const k of clusters) radius = Math.max(radius, k.c.distanceTo(centre) + k.r)
  return { clusters, centre, radius }
}

/** Baked ambient occlusion: darker toward the crown's heart and on each cluster's underside, never black. */
function occlusion(p, k, cr) {
  const outer = Math.min(1, p.distanceTo(cr.centre) / cr.radius)
  const below = Math.max(0, Math.min(1, (p.y - (k.c.y - k.r * k.squash)) / (2 * k.r * k.squash)))
  const deep = Math.min(1, k.c.distanceTo(cr.centre) / cr.radius)
  return Math.max(0.62, (0.62 + 0.38 * outer) * (0.84 + 0.2 * below) * (0.9 + 0.12 * deep) * k.shade)
}

/** Bend a normal toward the crown's outward direction, so the crown lights as one soft mass. */
function softNormal(n, p, cr, amount) {
  const out = p.clone().sub(cr.centre).normalize()
  return n.clone().lerp(out, amount).normalize()
}

/**
 * A cluster's body: a noise-deformed icosphere, flattened beneath. Close up
 * it sits inside the leaf cards as the darker depth of the foliage (`inner`);
 * further out it is the foliage.
 */
function clusterBody(mesh, k, cr, detail, grow = 1, inner = 1) {
  const tris = ICO[detail]
  const cache = new Map()
  const shape = (v) => {
    const key = `${v.x.toFixed(4)},${v.y.toFixed(4)},${v.z.toFixed(4)}`
    if (cache.has(key)) return cache.get(key)
    const f = 0.72 + 0.56 * noise3(v.x * 1.6 + k.seed, v.y * 1.6, v.z * 1.6 - k.seed)
    let y = v.y * k.squash
    if (y < -0.3 * k.squash) y = -0.3 * k.squash + (y + 0.3 * k.squash) * 0.35
    const p = new Vector3(v.x * f, y * f, v.z * f).multiplyScalar(k.r * grow).add(k.c)
    cache.set(key, p)
    return p
  }
  for (let i = 0; i < tris.length; i += 3) {
    const a = shape(tris[i]), b = shape(tris[i + 1]), c = shape(tris[i + 2])
    // smooth: each corner's normal points out from the cluster's middle, then toward the crown's outside
    for (const p of [a, b, c]) {
      const n = p.clone().sub(k.c)
      n.y /= k.squash * k.squash
      mesh.vert(p, softNormal(n.normalize(), p, cr, 0.45), 0, 0, occlusion(p, k, cr) * inner, 0.6)
    }
  }
}

/** Leaf cards round a cluster: alpha-cut sprays facing mostly outward, tilted and rolled at random. */
function clusterCards(mesh, rnd, k, cr, count) {
  const away = k.c.clone().sub(cr.centre).normalize()
  const col = k.tile % LEAF_COLS, row = Math.floor(k.tile / LEAF_COLS)
  const u0 = col / LEAF_COLS + 0.004, u1 = (col + 1) / LEAF_COLS - 0.004
  const v1 = 1 - row / LEAF_ROWS - 0.004, v0 = 1 - (row + 1) / LEAF_ROWS + 0.004
  for (let i = 0; i < count; i++) {
    const rand = new Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).normalize()
    const dir = rand.addScaledVector(away, 0.7).addScaledVector(UP, 0.35).normalize()
    const pos = k.c.clone().add(new Vector3(dir.x, dir.y * k.squash, dir.z).multiplyScalar(k.r * (0.45 + rnd() * 0.55)))
    const size = k.r * (1.05 + rnd() * 0.5)
    const n = dir.clone().add(new Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).multiplyScalar(0.9)).normalize()
    let t = new Vector3().crossVectors(n, UP)
    if (t.lengthSq() < 1e-3) t.set(1, 0, 0)
    t.normalize()
    let b = new Vector3().crossVectors(t, n)
    const roll = rnd() * Math.PI * 2
    const tr = t.clone().multiplyScalar(Math.cos(roll)).addScaledVector(b, Math.sin(roll))
    b = new Vector3().crossVectors(tr, n)
    t = tr
    const h = size / 2
    const corner = (sx, sy) => pos.clone().addScaledVector(t, sx * h).addScaledVector(b, sy * h).addScaledVector(UP, sy < 0 ? -0.08 * size : 0)
    const P = [corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)]
    const UV = [[u0, v0], [u1, v0], [u1, v1], [u0, v1]]
    for (const j of [0, 1, 2, 0, 2, 3]) {
      const p = P[j]
      mesh.vert(p, softNormal(n, p, cr, 0.75), UV[j][0], UV[j][1], Math.min(1.08, occlusion(p, k, cr) * 1.08), 1)
    }
  }
}

// ---- the palm -----------------------------------------------------------------------------------

function palm(rnd, sp, lod, wood, canopy, cards) {
  const H = between(rnd, sp.height)
  const lean = new Vector3((rnd() - 0.5) * 2.2, 0, (rnd() - 0.5) * 2.2)
  const top = new Vector3(lean.x, H, lean.z)
  const tint = 0.9 + rnd() * 0.15
  // a slender trunk, curving as coconut palms do, ringed bark
  limb(wood, rnd, [new Vector3(0, 0, 0), new Vector3(lean.x * 0.15, H * 0.45, lean.z * 0.15), new Vector3(lean.x * 0.55, H * 0.8, lean.z * 0.55), top], sp.trunk * 1.3, sp.trunk * 0.75, [7, 5, 4][lod], 10, sp.bark, 0, 0.25, tint)
  const cr = { centre: top.clone(), radius: 4 }
  // the crown's knob and a bunch of coconuts under the fronds
  const knob = { c: top.clone().add(new Vector3(0, 0.15, 0)), r: 0.32, squash: 1, shade: 0.75, seed: rnd() * 10 }
  clusterBody(canopy, knob, cr, 0)
  if (lod < 2) {
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + rnd()
      const nut = { c: top.clone().add(new Vector3(Math.cos(a) * 0.28, -0.25 - rnd() * 0.2, Math.sin(a) * 0.28)), r: 0.13, squash: 1, shade: 0.7, seed: rnd() * 10 }
      clusterBody(canopy, nut, cr, 0)
    }
  }
  const fronds = lod === 2 ? 8 : intBetween(rnd, sp.fronds)
  const segs = [8, 5, 3][lod]
  const col = LEAF_TILE.frond % LEAF_COLS, row = Math.floor(LEAF_TILE.frond / LEAF_COLS)
  const u0 = col / LEAF_COLS + 0.004, u1 = (col + 1) / LEAF_COLS - 0.004
  const v1 = 1 - row / LEAF_ROWS - 0.004, v0 = 1 - (row + 1) / LEAF_ROWS + 0.004
  for (let f = 0; f < fronds; f++) {
    const a = (f / fronds) * Math.PI * 2 + (rnd() - 0.5) * 0.4
    const lower = f % 3 === 0 // older fronds hang lower and yellower
    const rise = lower ? -0.1 + rnd() * 0.25 : 0.45 + rnd() * 0.45
    const len = 3.4 + rnd() * 1.2
    const dir = new Vector3(Math.cos(a), 0, Math.sin(a))
    const side = new Vector3(-dir.z, 0, dir.x)
    const pts = []
    for (let s = 0; s <= segs; s++) {
      const t = s / segs
      // arching out, then drooping under its own weight
      const out = t * len
      const y = Math.sin(rise) * out - 1.35 * t * t * len * 0.5
      pts.push(top.clone().addScaledVector(dir, out * Math.cos(rise * 0.6)).add(new Vector3(0, y, 0)))
    }
    const shade = lower ? 0.82 : 1
    for (let s = 0; s < segs; s++) {
      const t0 = s / segs, t1 = (s + 1) / segs
      const w = (t) => 0.9 * Math.sin(Math.PI * Math.min(1, t * 1.05 + 0.05))
      const row0 = [pts[s].clone().addScaledVector(side, -w(t0)).add(new Vector3(0, -0.18 * w(t0), 0)), pts[s], pts[s].clone().addScaledVector(side, w(t0)).add(new Vector3(0, -0.18 * w(t0), 0))]
      const row1 = [pts[s + 1].clone().addScaledVector(side, -w(t1)).add(new Vector3(0, -0.18 * w(t1), 0)), pts[s + 1], pts[s + 1].clone().addScaledVector(side, w(t1)).add(new Vector3(0, -0.18 * w(t1), 0))]
      const uv = (j, t) => [u0 + (u1 - u0) * (j / 2), v0 + (v1 - v0) * t]
      for (let j = 0; j < 2; j++) {
        const quad = [[row0[j], j, t0], [row0[j + 1], j + 1, t0], [row1[j + 1], j + 1, t1], [row1[j], j, t1]]
        const n = new Vector3().crossVectors(quad[1][0].clone().sub(quad[0][0]), quad[3][0].clone().sub(quad[0][0])).normalize()
        if (n.y < 0) n.negate()
        for (const q of [0, 1, 2, 0, 2, 3]) {
          const [p, jj, tt] = quad[q]
          const [u, v] = uv(jj, tt)
          mesh2(cards, p, softNormal(n, p, cr, 0.35), u, v, shade * (0.72 + 0.3 * tt), tt)
        }
      }
    }
  }
  return H
}
const mesh2 = (m, p, n, u, v, c, s) => m.vert(p, n, u, v, c, s)

// ---- assembly -----------------------------------------------------------------------------------

/**
 * One tree of a species: { wood, canopy, cards, height, triangles }, each a
 * BufferGeometry (or null) for its material. Same species and seed, same tree.
 */
export function buildTree(species, seed = 1, lod = 0) {
  const sp = SPECIES[species]
  const rnd = mulberry32(seed * 7919 + species.length * 31)
  const wood = new Mesh(), canopy = new Mesh(), cards = new Mesh()
  let height
  if (species === 'palm') {
    height = palm(rnd, sp, lod, wood, canopy, cards)
  } else {
    const sk = skeleton(wood, rnd, sp, lod)
    height = sk.height
    const cr = crown(rnd, sp, sk.tips)
    if (lod === 2) {
      // a few coarse masses standing in for the whole crown
      const sorted = cr.clusters.slice().sort((a, b) => b.r - a.r)
      const keep = sorted.filter((_, i) => i % Math.ceil(cr.clusters.length / 6) === 0)
      for (const k of keep) clusterBody(canopy, { ...k, r: k.r * 1.6 }, cr, 0)
    } else {
      for (const k of cr.clusters) {
        clusterBody(canopy, k, cr, lod === 1 ? 0 : 1, lod === 1 ? 1.1 : 0.7, lod === 0 ? 0.82 : 1)
        if (lod === 0) clusterCards(cards, rnd, k, cr, sp.cards)
      }
    }
  }
  const out = { wood: wood.geometry(), canopy: canopy.geometry(), cards: cards.geometry(), height }
  out.triangles = wood.count + canopy.count + cards.count
  return out
}

/** The colour a species' foliage bodies are painted (vertex colours are shade only; this tints them). */
export const bodyColor = (species) => SPECIES[species].body ?? 0x5f8a42

export { mergeGeometries }
