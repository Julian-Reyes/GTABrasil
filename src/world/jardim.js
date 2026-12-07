// The Jardim Botânico as plain data (tested in Node): what's in the garden
// whose footprint terrain.js sets (JARDIM), in its own frame (u along the
// avenue of imperial palms from the gate, v across it, + north). Only the
// garden's most famous things, squeezed like the rest of the map:
//
//  - the Aleia Barbosa Rodrigues, the long avenue of imperial palms (tall,
//    straight grey trunks, a green crownshaft, a small crown) from the gate on
//    Rua Jardim Botânico toward the hills, and the cross avenue lined the same
//  - the cast-iron fountain where the two meet (Chafariz das Musas)
//  - the lake with the giant round leaves of the vitória-régia (Lago Frei Leandro)
//  - the glass orchid house (orquidário)
//  - a ring path round it all, lawns under trees, and the wall round the garden
//    with the gate facing the lagoon
//
// `jardimGround()` says what the ground is anywhere in it (path, lawn, lake),
// and JARDIM_GROUND_GLSL is its twin for the terrain shader, so the paths the
// shader paints are the ones the trees keep off. Its own stream (8008).
import { JARDIM, jardimLocal, jardimToWorld, jardimDist, heightAt, mulberry32 } from './terrain.js'

export const GARDEN = {
  avenue: { u0: -JARDIM.hu - 6, u1: 150, half: 6, palmV: 9.5, palmStep: 10 }, // the palm avenue along u
  cross: { u: -40, half: 4, palmU: 7.5, palmStep: 10 }, // the cross avenue along v
  fountain: { u: -40, v: 0, plaza: 16, basin: 6.5 },
  lake: { u: 70, v: 68, ru: 34, rv: 20, path: 4.5 }, // an ellipse, the path round it
  orchid: { u: 62, v: -68, lu: 24, lv: 9 }, // the glass house, its length along u
  ring: { inset: 18, corner: 22, half: 2.5 },
  spur: 2.2, // the paths from the avenue to the lake and the glass house
  gate: { half: 6.5 },
  wall: { h: 2.4, t: 0.5 },
}

// distance helpers (metres; negative inside)
const capsule = (u, v, u0, v0, u1, v1, r) => {
  const du = u1 - u0, dv = v1 - v0
  const t = Math.max(0, Math.min(1, ((u - u0) * du + (v - v0) * dv) / (du * du + dv * dv)))
  return Math.hypot(u - u0 - du * t, v - v0 - dv * t) - r
}
const roundRect = (u, v, hu, hv, c) => {
  const qx = Math.abs(u) - (hu - c), qz = Math.abs(v) - (hv - c)
  return Math.hypot(Math.max(qx, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qz), 0) - c
}
/** Metres outside the lake's edge (an ellipse, measured roughly: scaled by its shorter radius). */
export function lakeDist(u, v) {
  const L = GARDEN.lake
  return (Math.hypot((u - L.u) / L.ru, (v - L.v) / L.rv) - 1) * L.rv
}
/** Metres outside the nearest path or paved ground (negative on it). */
export function pathDist(u, v) {
  const { avenue: A, cross: C, fountain: F, lake: L, orchid: O, ring: R } = GARDEN
  let d = capsule(u, v, A.u0, 0, A.u1, 0, A.half)
  d = Math.min(d, capsule(u, v, C.u, -JARDIM.hv, C.u, JARDIM.hv, C.half))
  d = Math.min(d, Math.hypot(u - F.u, v - F.v) - F.plaza)
  d = Math.min(d, Math.abs(roundRect(u, v, JARDIM.hu - R.inset, JARDIM.hv - R.inset, R.corner)) - R.half)
  d = Math.min(d, Math.abs(lakeDist(u, v) - L.path) - 2)
  d = Math.min(d, capsule(u, v, L.u, A.half, L.u, L.v - L.rv - L.path, GARDEN.spur))
  d = Math.min(d, capsule(u, v, O.u, -A.half, O.u, O.v + O.lv / 2, GARDEN.spur))
  d = Math.min(d, roundRect(u - O.u, v - O.v, O.lu / 2 + 3, O.lv / 2 + 3, 1)) // the glass house's forecourt
  return d
}
/** What the ground is at (x, z): 'outside', 'lake', 'path' or 'lawn'. */
export function jardimGround(x, z) {
  if (jardimDist(x, z) > 0) return 'outside'
  const { u, v } = jardimLocal(x, z)
  if (lakeDist(u, v) < 0) return 'lake'
  return pathDist(u, v) < 0 ? 'path' : 'lawn'
}

const f = (n) => n.toFixed(2)
/** The same layout for the terrain shader: jardimGround(vec2 uv) → (path distance, lake distance). */
export const JARDIM_GROUND_GLSL = /* glsl */ `
  float jCapsule(vec2 p, vec2 a, vec2 b, float r) {
    vec2 pa = p - a, ba = b - a;
    return length(pa - ba * clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0)) - r;
  }
  float jRoundRect(vec2 p, vec2 h, float c) {
    vec2 q = abs(p) - (h - c);
    return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - c;
  }
  vec2 jardimLocal(vec2 xz) {
    vec2 d = xz - vec2(${f(JARDIM.x)}, ${f(JARDIM.z)});
    return vec2(dot(d, vec2(${f(JARDIM.du[0])}, ${f(JARDIM.du[1])})), dot(d, vec2(${f(JARDIM.dv[0])}, ${f(JARDIM.dv[1])})));
  }
  float jLake(vec2 p) {
    return (length((p - vec2(${f(GARDEN.lake.u)}, ${f(GARDEN.lake.v)})) / vec2(${f(GARDEN.lake.ru)}, ${f(GARDEN.lake.rv)})) - 1.0) * ${f(GARDEN.lake.rv)};
  }
  float jPath(vec2 p) {
    float d = jCapsule(p, vec2(${f(GARDEN.avenue.u0)}, 0.0), vec2(${f(GARDEN.avenue.u1)}, 0.0), ${f(GARDEN.avenue.half)});
    d = min(d, jCapsule(p, vec2(${f(GARDEN.cross.u)}, ${f(-JARDIM.hv)}), vec2(${f(GARDEN.cross.u)}, ${f(JARDIM.hv)}), ${f(GARDEN.cross.half)}));
    d = min(d, length(p - vec2(${f(GARDEN.fountain.u)}, ${f(GARDEN.fountain.v)})) - ${f(GARDEN.fountain.plaza)});
    d = min(d, abs(jRoundRect(p, vec2(${f(JARDIM.hu - GARDEN.ring.inset)}, ${f(JARDIM.hv - GARDEN.ring.inset)}), ${f(GARDEN.ring.corner)})) - ${f(GARDEN.ring.half)});
    d = min(d, abs(jLake(p) - ${f(GARDEN.lake.path)}) - 2.0);
    d = min(d, jCapsule(p, vec2(${f(GARDEN.lake.u)}, ${f(GARDEN.avenue.half)}), vec2(${f(GARDEN.lake.u)}, ${f(GARDEN.lake.v - GARDEN.lake.rv - GARDEN.lake.path)}), ${f(GARDEN.spur)}));
    d = min(d, jCapsule(p, vec2(${f(GARDEN.orchid.u)}, ${f(-GARDEN.avenue.half)}), vec2(${f(GARDEN.orchid.u)}, ${f(GARDEN.orchid.v + GARDEN.orchid.lv / 2)}), ${f(GARDEN.spur)}));
    d = min(d, jRoundRect(p - vec2(${f(GARDEN.orchid.u)}, ${f(GARDEN.orchid.v)}), vec2(${f(GARDEN.orchid.lu / 2 + 3)}, ${f(GARDEN.orchid.lv / 2 + 3)}), 1.0));
    return d;
  }
  float jardimDist(vec2 p) {
    return jRoundRect(p, vec2(${f(JARDIM.hu)}, ${f(JARDIM.hv)}), ${f(JARDIM.corner)});
  }
`

const SPECIES = ['sibipiruna', 'sibipiruna', 'flamboyant', 'ipe', 'amendoeira', 'amendoeira']

/**
 * The garden: { palms: [{ x, y, z, s }], trees (for TreeField), fountain, lake: { x, y, z, ry, ru, rv, pads },
 * orchid: { x, y, z, ry, lu, lv }, walls: [{ x, y, z, ry, len }], gate: { x, y, z, ry }, solids }. `ry` turns a thing's
 * local x onto the garden's u.
 */
export function planJardim() {
  const rnd = mulberry32(8008)
  const at = (u, v) => { const p = jardimToWorld(u, v); return { ...p, y: heightAt(p.x, p.z) } }
  const ry = Math.atan2(-JARDIM.du[1], JARDIM.du[0]) // three's rotation.y that turns +x onto u
  const out = { palms: [], trees: [], walls: [], solids: [], ry }
  const solid = (u, v, su, sv, h, kind = 'tree', y) => {
    const p = at(u, v)
    out.solids.push({ x: p.x, z: p.z, sx: su, sz: sv, ry, top: (y ?? p.y) + h, kind })
  }
  const { avenue: A, cross: C, fountain: F, lake: L, orchid: O } = GARDEN
  // the imperial palms: both sides of the avenue, and of the cross avenue, clear of the fountain's plaza
  const palm = (u, v) => {
    if (Math.hypot(u - F.u, v - F.v) < F.plaza + 3) return
    if (pathDist(u, v) < 0.8) return // a gap where a path crosses the line
    const p = at(u, v)
    out.palms.push({ ...p, s: 0.92 + rnd() * 0.16, turn: rnd() * Math.PI * 2 })
    solid(u, v, 0.8, 0.8, 20)
  }
  for (let u = A.u0 + 16; u <= A.u1 - 4; u += A.palmStep) for (const side of [-1, 1]) palm(u, side * A.palmV)
  for (let v = -JARDIM.hv + 26; v <= JARDIM.hv - 26; v += C.palmStep) for (const side of [-1, 1]) palm(C.u + side * C.palmU, v)
  // the fountain in the middle of its plaza
  out.fountain = { ...at(F.u, F.v), r: F.basin }
  solid(F.u, F.v, F.basin * 1.5, F.basin * 1.5, 0.75, 'wall') // the basin's rim
  solid(F.u, F.v, 2.6, 2.6, 4.7, 'wall') // the iron fountain in it
  // the lake: its stone rim (a wall to the rider), the vitória-régia's leaves on it
  const lp = at(L.u, L.v)
  out.lake = { ...lp, ry, ru: L.ru, rv: L.rv, pads: [] }
  for (let k = 0; k < 28; k++) {
    const a = (k / 28) * Math.PI * 2
    const u = L.u + Math.cos(a) * (L.ru + 0.4), v = L.v + Math.sin(a) * (L.rv + 0.4)
    const len = (Math.PI * 2 * Math.sqrt((L.ru ** 2 + L.rv ** 2) / 2)) / 28 + 0.6
    const p = at(u, v)
    out.solids.push({ x: p.x, z: p.z, sx: len, sz: 0.5, ry: ry + Math.atan2(-L.rv * Math.cos(a), -L.ru * Math.sin(a)), top: p.y + 0.45, kind: 'wall' })
  }
  for (let k = 0; k < 60 && out.lake.pads.length < 26; k++) {
    const a = rnd() * Math.PI * 2, r = Math.sqrt(rnd()) * 0.85
    const u = L.u + Math.cos(a) * L.ru * r, v = L.v + Math.sin(a) * L.rv * r
    const s = 0.7 + rnd() * 0.9
    if (out.lake.pads.some((q) => Math.hypot(q.u - u, q.v - v) < (q.s + s) * 1.05)) continue
    const p = jardimToWorld(u, v)
    out.lake.pads.push({ u, v, x: p.x, z: p.z, y: lp.y, s, turn: rnd() * Math.PI * 2 })
  }
  // the glass orchid house
  out.orchid = { ...at(O.u, O.v), ry, lu: O.lu, lv: O.lv }
  solid(O.u, O.v, O.lu, O.lv, 4.5, 'wall')
  // the wall round the garden, broken by the gate facing the lagoon
  const W = GARDEN.wall, hu = JARDIM.hu, hv = JARDIM.hv, c = JARDIM.corner
  const pts = []
  const arc = (cu, cv, a0) => { for (let k = 0; k <= 4; k++) { const a = a0 + (k / 4) * (Math.PI / 2); pts.push([cu + Math.cos(a) * c, cv + Math.sin(a) * c]) } }
  arc(hu - c, hv - c, 0); arc(-hu + c, hv - c, Math.PI / 2); arc(-hu + c, -hv + c, Math.PI); arc(hu - c, -hv + c, Math.PI * 1.5)
  // (the corners go round anticlockwise in (u, v) from +u; the gate is in the side at u = -hu, between the 2nd and 3rd arcs)
  const segs = []
  for (let k = 0; k < pts.length; k++) segs.push([pts[k], pts[(k + 1) % pts.length]])
  for (const [[u0, v0], [u1, v1]] of segs) {
    if (Math.abs(u0 + hu) < 0.01 && Math.abs(u1 + hu) < 0.01) {
      // the gate's side: two stretches of wall either side of the opening
      const lo = Math.min(v0, v1), hi = Math.max(v0, v1)
      for (const [a, b] of [[lo, -GARDEN.gate.half - 0.6], [GARDEN.gate.half + 0.6, hi]]) addWall(-hu, a, -hu, b)
    } else addWall(u0, v0, u1, v1)
  }
  function addWall(u0, v0, u1, v1) {
    const len = Math.hypot(u1 - u0, v1 - v0)
    if (len < 0.3) return
    const mu = (u0 + u1) / 2, mv = (v0 + v1) / 2
    const p = at(mu, mv)
    const wry = ry + Math.atan2(-(v1 - v0), u1 - u0)
    out.walls.push({ x: p.x, y: p.y, z: p.z, ry: wry, len: len + W.t })
    out.solids.push({ x: p.x, z: p.z, sx: len + W.t, sz: W.t, ry: wry, top: p.y + W.h, kind: 'wall' })
  }
  out.gate = { ...at(-hu, 0), ry, half: GARDEN.gate.half }
  for (const side of [-1, 1]) solid(-hu, side * (GARDEN.gate.half + 0.4), 1.2, 1.2, 4.2, 'wall')
  // trees in the lawns: a jittered grid, off the paths, the lake, the palms and the glass house
  const STEP = 13
  for (let u = -hu + 8; u < hu - 4; u += STEP) {
    for (let v = -hv + 8; v < hv - 4; v += STEP) {
      const tu = u + (rnd() - 0.5) * STEP * 0.8, tv = v + (rnd() - 0.5) * STEP * 0.8
      const p = jardimToWorld(tu, tv)
      if (jardimDist(p.x, p.z) > -4 || pathDist(tu, tv) < 3.5 || lakeDist(tu, tv) < L.path + 4) continue
      if (Math.abs(tv) < A.palmV + 4 && tu < A.u1 + 4) continue
      if (Math.abs(tu - C.u) < C.palmU + 4) continue
      if (Math.abs(tu - O.u) < O.lu / 2 + 6 && Math.abs(tv - O.v) < O.lv / 2 + 6) continue
      if (rnd() < 0.18) continue // a clearing
      const y = heightAt(p.x, p.z)
      out.trees.push({ x: p.x, y, z: p.z, ry: rnd() * 6.28, s: 0.95 + rnd() * 0.5, species: SPECIES[Math.floor(rnd() * SPECIES.length)] })
      out.solids.push({ x: p.x, z: p.z, sx: 0.6, sz: 0.6, ry: 0, top: y + 3, kind: 'tree' })
    }
  }
  return out
}
