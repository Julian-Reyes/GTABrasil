// The bay's quays as plain data (tested in quays.test.js): where the shore is built as a quay (terrain.js
// BAY_SHORE, kind 'quay': the Glória marina and the Aterro round to Santos Dumont, Praça XV up to Praça Mauá and its
// pier, the port away north-west), a deck of stone from the wall QUAY.wall metres out over the water to QUAY.back
// metres inland, at the quay's height, over the terrain mesh's slope down into the water (terrain.js keeps the land
// level to the line and the water deep past it), with the wall dropping into the water along its outer edge.
//
// Each run of quay is offset from the shore line to both sides: round the outside of each bend (an arc), to where the
// two offsets meet on its inside, so the deck's pieces meet and its wall is one line. collide.js gives the deck's
// height as the ground on it (onQuayDeck(), the same band by the bay's distance), and the sea past the wall is a wall.
import { BAY_SHORE, QUAY, QUAY_Y } from './terrain.js'

/** The deck's top, a few cm over the level land behind it (no fighting where they meet). */
export const DECK_Y = QUAY_Y + 0.03

const leftOf = (ax, az, bx, bz) => {
  const L = Math.hypot(bx - ax, bz - az)
  return { dx: (bx - ax) / L, dz: (bz - az) / L, nx: (bz - az) / L, nz: -(bx - ax) / L, L }
}

/**
 * Offset a run's points `o` metres to the left (negative: right), returning one entry per point: `pts`, the offset
 * point(s) there (an arc round the outside of a bend, the meeting point inside one, the plain offset at the ends),
 * and per segment its first and last offset point.
 */
export function offsetRun(run, o) {
  const segs = []
  for (let k = 0; k < run.length - 1; k++) segs.push(leftOf(run[k][0], run[k][1], run[k + 1][0], run[k + 1][1]))
  const at = []
  for (let i = 0; i < run.length; i++) {
    const [px, pz] = run[i]
    const a = segs[i - 1], b = segs[i]
    if (!a || !b) {
      const s = a || b
      at.push({ pts: [[px + s.nx * o, pz + s.nz * o]], start: [px + s.nx * o, pz + s.nz * o], end: [px + s.nx * o, pz + s.nz * o] })
      continue
    }
    // b turns toward a's left normal → the right side (o < 0) is the outside of the bend
    const leftTurn = a.nx * b.dx + a.nz * b.dz > 0
    const outside = leftTurn ? o < 0 : o > 0
    const s0 = [px + a.nx * o, pz + a.nz * o], s1 = [px + b.nx * o, pz + b.nz * o]
    if (outside) {
      // an arc round the bend, from a's offset to b's
      const t0 = Math.atan2(a.nz * Math.sign(o), a.nx * Math.sign(o)), t1 = Math.atan2(b.nz * Math.sign(o), b.nx * Math.sign(o))
      let dt = t1 - t0
      while (dt > Math.PI) dt -= 2 * Math.PI
      while (dt < -Math.PI) dt += 2 * Math.PI
      const n = Math.max(1, Math.ceil(Math.abs(dt) / 0.3)), r = Math.abs(o), pts = []
      for (let k = 0; k <= n; k++) {
        const t = t0 + (dt * k) / n
        pts.push([px + Math.cos(t) * r, pz + Math.sin(t) * r])
      }
      at.push({ pts, start: s1, end: s0, arc: true })
    } else {
      // where the two offset lines meet (the mitre, kept to three offsets long on a hairpin)
      const sx = a.nx + b.nx, sz = a.nz + b.nz, dot = a.nx * b.nx + a.nz * b.nz
      const k = Math.min(3, 1 / Math.max(1e-3, (1 + dot) / 2) ** 0.5) / Math.max(1e-6, Math.hypot(sx, sz))
      const m = [px + sx * k * o, pz + sz * k * o]
      at.push({ pts: [m], start: m, end: m })
    }
  }
  return { at, segs }
}

/** The runs of quay along the bay's shore, each a list of [x, z] (land on the left). */
export function quayRuns() {
  const runs = []
  let cur = null
  for (let i = 0; i < BAY_SHORE.length - 1; i++) {
    if (BAY_SHORE[i][2] === 'quay') {
      if (!cur) runs.push((cur = [[BAY_SHORE[i][0], BAY_SHORE[i][1]]]))
      cur.push([BAY_SHORE[i + 1][0], BAY_SHORE[i + 1][1]])
    } else cur = null
  }
  return runs
}

/**
 * The quays' plan: per run its shore line `line`, the wall's line `wall` (QUAY.wall out, one polyline), and the
 * deck's pieces: per segment a quad [wall start, wall end, back end, back start], per bend a fan round the outside.
 */
export function planQuays() {
  return quayRuns().map((line) => {
    const sea = offsetRun(line, QUAY.wall), land = offsetRun(line, QUAY.back)
    const wall = []
    sea.at.forEach((p) => wall.push(...p.pts))
    const quads = [], fans = []
    for (let k = 0; k < line.length - 1; k++) {
      const sa = sea.at[k], sb = sea.at[k + 1], la = land.at[k], lb = land.at[k + 1]
      // a segment's own offset points: at its start the bend's `start` (outside) or the mitre, at its end the bend's `end`
      quads.push([sa.start, sb.end, lb.end, la.start])
    }
    for (let i = 1; i < line.length - 1; i++) {
      for (const side of [sea, land]) {
        const p = side.at[i]
        if (p.arc) fans.push({ c: line[i], pts: p.pts })
      }
    }
    return { line, wall, quads, fans, back: land.at.flatMap((p) => p.pts) }
  })
}
