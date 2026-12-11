// Procedural trees for Rio's streets and squares. Broadleaf crowns are built
// from sprays along the outer branches. All three LODs share the same wood
// layout and crown, with progressively coarser alpha-cut foliage cards.
// `aSway` runs from 0 at the roots to 1 at the tips.
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { mulberry32 } from '../terrain.js'
import { LEAF_TILE, BARK_TILE, BARK_TILES, leafUV } from './treeTextures.js'

const { Vector3 } = THREE
const UP = new Vector3(0, 1, 0)

/** The species: shape, size ranges (metres), bark, leaves and colours. */
export const SPECIES = {
  sibipiruna: {
    name: 'Sibipiruna',
    height: [6.7, 8.7], trunk: 0.22, fork: [0.41, 0.50], limbs: [5, 6], spread: [0.78, 1.02], limbLength: [2.7, 3.2],
    subs: [2, 3], spray: 0.53, squash: 0.76, bend: 0.14, leader: true,
    bark: BARK_TILE.smoothGrey, tile: LEAF_TILE.pinnate, accent: LEAF_TILE.sibipirunaFlowers,
    accentShare: [0, 0.58], accentChance: 0.45, accentHeight: 0.56,
    cards: [1400, 250, 78], cardHeight: 0.88, cardSize: 0.94,
  },
  flamboyant: {
    name: 'Flamboyant',
    height: [5.0, 6.1], trunk: 0.28, fork: [0.33, 0.39], limbs: [5, 6], spread: [1.19, 1.38], limbLength: [3.45, 4.25],
    subs: [2, 3], spray: 0.59, squash: 0.55, bend: 0.03, arch: 0.20, shootSpread: [1.40, 1.64],
    foliageStart: [0.34, 0.28], visibleShoots: true,
    bark: BARK_TILE.greyBrown, tile: LEAF_TILE.fern, accent: LEAF_TILE.flamboyantFlowers,
    accentShare: [0.31, 0.88], accentChance: 0.74,
    cards: [1550, 292, 96], cardHeight: 0.73,
  },
  ipe: {
    name: 'Ipê-amarelo',
    height: [5.8, 7.7], trunk: 0.21, fork: [0.43, 0.54], limbs: [3, 4], spread: [0.30, 0.92], limbLength: [1.9, 2.8],
    subs: [2, 3], spray: 0.50, squash: 0.83, bend: 0.15,
    foliageStart: [0.73, 0.66], visibleShoots: true,
    bark: BARK_TILE.darkRough, tile: LEAF_TILE.ipeLeaves, accent: LEAF_TILE.ipeFlowers,
    accentShare: [0.33, 0.92], accentChance: 0.74,
    cards: [1020, 210, 64], cardSize: 0.84,
  },
  amendoeira: {
    name: 'Amendoeira',
    height: [6.4, 8.5], trunk: 0.24, tiers: [3, 4], whorl: [3, 5], tierSpread: [3.15, 1.25], spray: 0.56, squash: 0.46,
    bark: BARK_TILE.greyBrown, tile: LEAF_TILE.broad, accent: LEAF_TILE.broadRed,
    accentShare: [0.12, 0.34], accentChance: 0.64,
    cards: [1270, 300, 90], cardHeight: 0.59,
  },
  oiti: {
    name: 'Oiti',
    height: [6.2, 8.3], trunk: 0.26, fork: [0.43, 0.52], limbs: [4, 5], spread: [0.65, 0.93], limbLength: [2.5, 3.2],
    subs: [2, 3], spray: 0.62, squash: 0.92, bend: 0.23,
    bark: BARK_TILE.darkRough, tile: LEAF_TILE.oiti, cards: [1420, 258, 72],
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
  vert(p, n, u, v, c, s, tint = null) {
    this.p.push(p.x, p.y, p.z)
    this.n.push(n.x, n.y, n.z)
    this.uv.push(u, v)
    if (tint) this.c.push(c * tint[0], c * tint[1], c * tint[2])
    else this.c.push(c, c, c)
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
function curvePath(rnd, start, dir, length, bend, arch = 0) {
  const side = new Vector3().crossVectors(dir, UP)
  if (side.lengthSq() < 1e-4) side.set(1, 0, 0)
  side.normalize()
  const mid = start.clone().addScaledVector(dir, length * 0.5).addScaledVector(side, (rnd() - 0.5) * length * 0.18)
  mid.y += arch * length
  const end = start.clone().addScaledVector(dir, length).addScaledVector(UP, bend * length).addScaledVector(side, (rnd() - 0.5) * length * 0.15)
  return [start.clone(), mid, end]
}

/** A direction `spread` radians off vertical, toward azimuth a. */
const outward = (spread, a) => new Vector3(Math.sin(spread) * Math.cos(a), Math.cos(spread), Math.sin(spread) * Math.sin(a))

/** Return the same foliage-bearing branches at every LOD, even where wood is omitted. */
function skeleton(mesh, rnd, barkRnd, sp, lod, form) {
  const H = between(rnd, sp.height)
  const sides = [7, 5, 4][lod]
  const tint = 0.85 + rnd() * 0.2
  const branches = []
  const lean = new Vector3((rnd() - 0.5) * 0.5, 0, (rnd() - 0.5) * 0.5)
  if (form) lean.multiplyScalar(2.6)
  const tube = (points, r0, r1, sides, segments, s0, s1) =>
    limb(mesh, barkRnd, points, r0, r1, sides, segments, sp.bark, s0, s1, tint)
  if (sp.tiers) {
    // Stagger the whorls while holding each layer close to horizontal.
    const top = new Vector3(lean.x, H, lean.z)
    const trunk = [new Vector3(), top.clone().multiplyScalar(0.5), top]
    tube(trunk, sp.trunk, sp.trunk * 0.12, sides, lod === 2 ? 6 : 8, 0, 0.34)
    const tiers = intBetween(rnd, sp.tiers)
    for (let t = 0; t < tiers; t++) {
      const level = t / (tiers - 1)
      const f = 0.37 + level * 0.57
      const reach = THREE.MathUtils.lerp(sp.tierSpread[0], sp.tierSpread[1], level) * form.reach
      const n = intBetween(rnd, sp.whorl)
      const a0 = rnd() * Math.PI * 2
      for (let k = 0; k < n; k++) {
        const a = a0 + (k / n) * Math.PI * 2 + (rnd() - 0.5) * 0.5
        const at = top.clone().multiplyScalar(f + (rnd() - 0.5) * 0.025)
        const dir = outward(1.51 + (rnd() - 0.5) * 0.20, a)
        const path = curvePath(rnd, at, dir, reach * (0.83 + rnd() * 0.34), 0.02)
        tube(path, sp.trunk * 0.43 * (1 - f * 0.5), 0.016, sides, [3, 2, 1][lod], 0.2, 0.6)
        branches.push({ path, start: 0.33 })
        const from = path[1].clone().lerp(path[2], 0.32 + rnd() * 0.30)
        const offshoot = curvePath(rnd, from, outward(1.38 + rnd() * 0.25, a + (rnd() - 0.5) * 1.7), 0.50 + rnd() * 0.51, 0.03)
        if (lod === 0) tube(offshoot, sp.trunk * 0.09, 0.008, 3, 2, 0.4, 0.72)
        branches.push({ path: offshoot, start: 0.25 })
      }
    }
    branches.push({ path: trunk, start: 0.86 })
    return { branches, height: H }
  }

  const forkY = H * between(rnd, sp.fork)
  const fork = new Vector3(lean.x, forkY, lean.z)
  const trunk = [new Vector3(), new Vector3(lean.x * 0.25 + (rnd() - 0.5) * 0.25, forkY * 0.5, lean.z * 0.25 + (rnd() - 0.5) * 0.25), fork]
  tube(trunk, sp.trunk, sp.trunk * 0.72, sides, lod === 2 ? 6 : 8, 0, 0.1)
  const limbs = intBetween(rnd, sp.limbs)
  const a0 = rnd() * Math.PI * 2
  const [limbStart, shootStart] = sp.foliageStart ?? [0.61, 0.30]
  for (let k = 0; k < limbs; k++) {
    const a = a0 + (k / limbs) * Math.PI * 2 + (rnd() - 0.5) * 0.7
    const leader = sp.leader && k === 0
    const spread = between(rnd, leader ? [0.19, 0.32] : sp.spread)
    const len = between(rnd, sp.limbLength) * ((H - forkY) / 3.2) * (leader ? 0.82 : 0.9) * (form?.reach ?? 1)
    const path = curvePath(rnd, fork, outward(spread, a), len, sp.bend, sp.arch)
    const r0 = sp.trunk * 0.55
    tube(path, r0, r0 * 0.32, sides, [4, 3, 2][lod], 0.1, 0.47)
    branches.push({ path, start: leader ? 0.44 : limbStart })
    const subs = intBetween(rnd, sp.subs)
    for (let s = 0; s < subs; s++) {
      const from = path[1].clone().lerp(path[2], 0.16 + (s + rnd()) / subs * 0.72)
      const shootSpread = leader ? [0.70, 1.10] : sp.shootSpread
      const angle = shootSpread ? between(rnd, shootSpread) : Math.min(1.45, spread + (rnd() - 0.3) * 0.84)
      const turn = (s % 2 ? 1 : -1) * (0.28 + rnd() * 0.65)
      const sdir = outward(angle, a + turn + (leader ? s * Math.PI * 2 / subs : 0))
      const offshoot = curvePath(rnd, from, sdir, len * (0.43 + rnd() * 0.31), sp.bend + 0.04)
      if (lod === 0) tube(offshoot, r0 * 0.34, 0.011, 4, 3, 0.38, 0.73)
      else if (sp.visibleShoots) tube(offshoot, r0 * 0.34, 0.011, 3, lod === 1 ? 2 : 1, 0.38, 0.73)
      branches.push({ path: offshoot, start: shootStart })
    }
  }
  return { branches, height: H }
}

// ---- foliage ---------------------------------------------------------------------------------

/**
 * Cluster centres follow the terminal branches in overlapping groups.
 * Side shoots alternate along the branch and tuck some foliage into the crown.
 */
function crown(rnd, sp, branches, form) {
  const clusters = []
  const centre = new Vector3()
  let low = Infinity, high = -Infinity, width = 0
  for (const { path, start } of branches) {
    const curve = new THREE.CatmullRomCurve3(path)
    const count = Math.max(2, Math.ceil(curve.getLength() * (1 - start) / 0.27))
    for (let i = 0; i < count; i++) {
      const t = THREE.MathUtils.lerp(start, 1, (i + rnd() * 0.6) / (count - 0.4))
      const dir = curve.getTangent(t)
      const side = new Vector3().crossVectors(UP, dir).normalize()
      const r = sp.spray * (0.76 + rnd() * 0.43) * (form?.density ?? 1)
      const c = curve.getPoint(t).addScaledVector(side, (i % 2 ? 1 : -1) * r * (0.12 + rnd() * 0.51))
      c.y += r * (0.15 + rnd() * 0.64)
      clusters.push({ c, dir, r, shade: 0.9 + rnd() * 0.19, accentRoll: rnd(), inner: i === 0 })
      centre.add(c)
      low = Math.min(low, c.y - r * sp.squash)
      high = Math.max(high, c.y + r * sp.squash)
    }
  }
  for (const k of clusters) {
    k.accent = k.accentRoll < (form?.accentShare ?? 0) &&
      (k.c.y - low) / (high - low) >= (sp.accentHeight ?? 0)
  }
  centre.divideScalar(clusters.length)
  for (const { c, r } of clusters) width = Math.max(width, Math.hypot(c.x - centre.x, c.z - centre.z) + r)
  return { clusters, centre, width, low, high }
}

/** Darken crowded interior shoots and the underside, with light and dark patches across the outer crown. */
function crownLight(p, k, cr) {
  const x = (p.x - cr.centre.x) / cr.width
  const z = (p.z - cr.centre.z) / cr.width
  const h = (p.y - cr.low) / (cr.high - cr.low)
  const shell = THREE.MathUtils.smoothstep(Math.hypot(x, z, (h - 0.47) * 1.35), 0.18, 0.86)
  const fromAbove = THREE.MathUtils.smoothstep(h, 0.14, 0.96)
  const patches = noise3(p.x * 1.8 + 12, p.y * 1.8, p.z * 1.8) - 0.5
  return THREE.MathUtils.clamp((0.42 + 0.36 * shell + 0.26 * fromAbove + patches * 0.32) * k.shade, 0.32, 1.05)
}

function sprayCard(mesh, rnd, sp, k, cr, width, { tile, spread, core, tint }) {
  // Both the positions and the card's long axis follow the shoot, with
  // enough spread and roll to break up the silhouette from every side.
  const jitter = new Vector3(rnd() - 0.5, (rnd() - 0.5) * sp.squash, rnd() - 0.5)
  const pos = k.c.clone().addScaledVector(jitter, k.r * spread)
  if (core) {
    pos.x = THREE.MathUtils.lerp(pos.x, cr.centre.x, 0.42)
    pos.z = THREE.MathUtils.lerp(pos.z, cr.centre.z, 0.42)
  }
  const along = k.dir.clone().add(new Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).multiplyScalar(1.65)).normalize()
  const across = new Vector3().crossVectors(along, UP)
  if (across.lengthSq() < 1e-4) across.set(1, 0, 0)
  across.normalize().applyAxisAngle(along, (rnd() - 0.5) * Math.PI)
  const n = new Vector3().crossVectors(across, along)
  const out = pos.clone().sub(cr.centre)
  out.y *= 1.28
  out.normalize()
  if (n.dot(out) < 0) n.negate()
  const half = width * (0.42 + rnd() * 0.15)
  const [u0, v0, u1, v1] = leafUV(tile)
  const corners = [
    [-1, -1, u0, v0], [1, -1, u1, v0], [1, 1, u1, v1], [-1, 1, u0, v1],
  ].map(([x, y, u, v]) => {
    const p = pos.clone().addScaledVector(across, x * half).addScaledVector(along, y * half)
    if (sp.cardHeight) p.y = pos.y + (p.y - pos.y) * sp.cardHeight
    const light = crownLight(p, k, cr)
    return { p, u, v, light, sway: 0.58 + 0.37 * (y + 1) / 2 }
  })
  if (sp.cardHeight) {
    n.y /= sp.cardHeight
    n.normalize()
  }
  const normal = n.lerp(out, 0.62).normalize()
  for (const i of [0, 1, 2, 0, 2, 3]) {
    const { p, u, v, light, sway } = corners[i]
    mesh.vert(p, normal, u, v, light, sway, tint)
  }
}

function crownCards(mesh, rnd, sp, cr, lod, form) {
  const { clusters } = cr
  const add = (k, width, core = false) => {
    let tint = null
    if (lod !== 0 && !k.accent) {
      const { x, y, z } = k.c
      const growth = THREE.MathUtils.smoothstep(noise3(x * 2.4, y * 2.4 + 61, z * 2.4), 0.48, 0.82)
      // A little warmer new growth among the green sprays.
      const warm = sp.tile === LEAF_TILE.broad ? 0.21 : 0.13
      // The coarse cards average fewer small shadows at their switch distance.
      const shade = lod === 2 ? 0.95 : 1
      tint = [(1 + warm * growth) * shade, (1 + 0.045 * growth) * shade, (1 - 0.16 * growth) * shade]
    }
    sprayCard(mesh, rnd, sp, k, cr, width * (0.83 + k.r * 0.29) * (sp.cardSize ?? 1) * (form?.density ?? 1), {
      tile: k.accent ? sp.accent : sp.tile,
      spread: lod === 0 ? 1.8 : 1.58,
      core, tint,
    })
  }
  const count = sp.cards[lod]
  for (let i = 0; i < count; i++) {
    // Sample the full branch network at each LOD, including its outer tips.
    const k = clusters[Math.floor(((i + 0.5) / count) * clusters.length)]
    add(k, [0.70, 1.18, 1.66][lod])
  }
  if (lod === 2 && !form) {
    // Keep the oiti's dense interior at distance.
    const inner = clusters.filter((k) => k.inner)
    const count = Math.min(inner.length, 18)
    for (let i = 0; i < count; i++) {
      add(inner[Math.floor((i + 0.5) / count * inner.length)], 1.22, true)
    }
  }
}

// The palm's crownshaft and coconuts are small solid meshes.
const palmBodyVertices = new THREE.IcosahedronGeometry(1, 0).attributes.position
function palmBody(mesh, k, top) {
  for (let i = 0; i < palmBodyVertices.count; i++) {
    const n = new Vector3().fromBufferAttribute(palmBodyVertices, i)
    const f = 0.72 + 0.56 * noise3(n.x * 1.6 + k.seed, n.y * 1.6, n.z * 1.6 - k.seed)
    const y = n.y < -0.3 ? -0.3 + (n.y + 0.3) * 0.35 : n.y
    const p = new Vector3(n.x, y, n.z).multiplyScalar(f * k.r).add(k.c)
    const normal = n.lerp(p.clone().sub(top).normalize(), 0.45).normalize()
    mesh.vert(p, normal, 0, 0, 0.62, 0.6)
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
  // the crown's knob and a bunch of coconuts under the fronds
  const knob = { c: top.clone().add(new Vector3(0, 0.15, 0)), r: 0.32, seed: rnd() * 10 }
  palmBody(canopy, knob, top)
  if (lod < 2) {
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + rnd()
      const nut = { c: top.clone().add(new Vector3(Math.cos(a) * 0.28, -0.25 - rnd() * 0.2, Math.sin(a) * 0.28)), r: 0.13, seed: rnd() * 10 }
      palmBody(canopy, nut, top)
    }
  }
  const fronds = lod === 2 ? 8 : intBetween(rnd, sp.fronds)
  const segs = [8, 5, 3][lod]
  const [u0, v0, u1, v1] = leafUV(LEAF_TILE.frond)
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
          cards.vert(p, n.clone().lerp(p.clone().sub(top).normalize(), 0.35).normalize(), u, v, shade * (0.72 + 0.3 * tt), tt)
        }
      }
    }
  }
  return H
}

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
    const barkRnd = mulberry32(seed * 13007 + 571)
    const formRnd = mulberry32(seed * 11777 + 16)
    const form = sp.accentShare ? {
      // The flowering season puts two of the city's three flamboyant and ipê variants at peak.
      accentShare: sp.accentShare[Number(formRnd() < sp.accentChance)] * (0.93 + formRnd() * 0.07),
      reach: 0.91 + formRnd() * 0.18,
      density: 0.91 + formRnd() * 0.18,
    } : null
    const sk = skeleton(wood, rnd, barkRnd, sp, lod, form)
    height = sk.height
    const cr = crown(rnd, sp, sk.branches, form)
    crownCards(cards, rnd, sp, cr, lod, form)
  }
  const out = { wood: wood.geometry(), canopy: canopy.geometry(), cards: cards.geometry(), height }
  out.triangles = wood.count + canopy.count + cards.count
  return out
}

export { mergeGeometries }
