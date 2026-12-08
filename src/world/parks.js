// The city's squares (praças) as plain data. Each is laid out one of three
// ways, as Rio's are: paths crossing at a fountain; diagonal paths meeting at
// a bandstand (coreto); or a ring path round one great shade tree, with a
// playground in a corner. Terrain.jsx paints the paths and lawns from the same
// layout (`parkPaving()` has a GLSL twin there); this file places the benches
// facing the paths, the park lamps, the feature in the middle, and trees in
// the lawns clear of the paths.
import { mulberry32, heightAt, CITY, cityCols, legacyIndex } from './terrain.js'

// sized to the smallest square, one beside two avenues (21 m half a block, less 6.5 m of road and 3 m of sidewalk)
export const PARK = { half: 11.5, path: 1.2, plaza: [4.5, 4.2], ring: 8, ringHalf: 1.1, playground: [9, 9, 2.3] }
export const PARK_TYPE = { fountain: 0, bandstand: 1, ring: 2 }

/** The layout of square `i`, the same on every load. */
export const parkType = (i) => Math.floor(mulberry32(legacyIndex(i) * 31 + 7)() * 3)

/** Metres from (x, z) (relative to the square's middle) to the nearest paving; negative on it. */
export function parkPaving(type, x, z) {
  const r = Math.hypot(x, z)
  if (type === PARK_TYPE.fountain) return Math.min(Math.min(Math.abs(x), Math.abs(z)) - PARK.path, r - PARK.plaza[0])
  if (type === PARK_TYPE.bandstand) return Math.min(Math.min(Math.abs(x - z), Math.abs(x + z)) * Math.SQRT1_2 - PARK.path, r - PARK.plaza[1])
  let d = Math.abs(r - PARK.ring) - PARK.ringHalf
  if (r > PARK.ring) d = Math.min(d, Math.min(Math.abs(x), Math.abs(z)) - PARK.ringHalf)
  return d
}

const TREES = ['sibipiruna', 'sibipiruna', 'flamboyant', 'ipe', 'amendoeira']
const ROOF = [0x2f6b45, 0x9a2f2a, 0x2f5f8a]

/** Plan every square: `squares` lists the city-grid index of each. */
export function planParks(squares) {
  const out = { trees: [], benches: [], lamps: [], fountains: [], bandstands: [], playgrounds: [], solids: [], types: new Map() }
  for (const i of squares) {
    const rnd = mulberry32(legacyIndex(i) * 977 + 13)
    const type = parkType(i)
    out.types.set(i, type)
    const cx = CITY.x0 + ((i % cityCols) + 0.5) * CITY.cell
    const cz = CITY.z0 + (Math.floor(i / cityCols) + 0.5) * CITY.cell
    const y0 = heightAt(cx, cz)
    const at = (x, z) => ({ x: cx + x, y: heightAt(cx + x, cz + z), z: cz + z })
    // a bench facing direction (fx, fz): its front looks along local +z
    const bench = (x, z, fx, fz) => {
      const p = at(x, z)
      out.benches.push({ ...p, ry: Math.atan2(fx, fz), sx: 1, sy: 1, sz: 1, c: 0x7a5232 })
      out.solids.push({ x: p.x, z: p.z, sx: 1.7, sz: 0.6, ry: Math.atan2(fx, fz), top: p.y + 0.5 })
    }
    const lamp = (x, z) => {
      const p = at(x, z)
      out.lamps.push({ ...p, sx: 1, sy: 1, sz: 1, c: 0x23352a })
      out.solids.push({ x: p.x, z: p.z, sx: 0.3, sz: 0.3, ry: 0, top: p.y + 4 })
    }
    const off = PARK.path + 0.55 // benches sit just off the path's edge
    if (type === PARK_TYPE.fountain) {
      for (const [ax, az] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        for (const d of [6.8, 10.2]) {
          for (const s of [-1, 1]) bench(ax * d + az * s * off, az * d + ax * s * off, -az * s, -ax * s)
        }
        lamp(ax * 10.6 + az * 1.7, az * 10.6 + ax * 1.7)
      }
      for (let k = 0; k < 4; k++) {
        const a = Math.PI / 4 + (k * Math.PI) / 2
        lamp(Math.cos(a) * (PARK.plaza[0] - 0.4), Math.sin(a) * (PARK.plaza[0] - 0.4))
      }
      const p = at(0, 0)
      out.fountains.push({ ...p, y: y0, sx: 1, sy: 1, sz: 1, c: 0xc9c2b4 })
      out.solids.push({ x: p.x, z: p.z, sx: 4.4, sz: 4.4, ry: Math.PI / 8, top: y0 + 0.6 })
    } else if (type === PARK_TYPE.bandstand) {
      for (const [ax, az] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
        const ux = ax * Math.SQRT1_2, uz = az * Math.SQRT1_2 // along the diagonal
        for (const d of [7, 11]) {
          for (const s of [-1, 1]) bench(ux * d - uz * s * off, uz * d + ux * s * off, uz * s, -ux * s)
        }
        lamp(ux * 5.2, uz * 5.2)
      }
      const p = at(0, 0)
      out.bandstands.push({ ...p, y: y0, ry: Math.PI / 8, sx: 1, sy: 1, sz: 1, c: ROOF[Math.floor(rnd() * ROOF.length)] })
      out.solids.push({ x: p.x, z: p.z, sx: 6, sz: 6, ry: Math.PI / 8, top: y0 + 0.7 })
    } else {
      for (let k = 0; k < 8; k++) {
        const a = Math.PI / 8 + (k * Math.PI) / 4
        const r = PARK.ring + PARK.ringHalf + 0.55
        bench(Math.cos(a) * r, Math.sin(a) * r, -Math.cos(a), -Math.sin(a))
        lamp(Math.cos(a + Math.PI / 8) * (PARK.ring - PARK.ringHalf - 0.4), Math.sin(a + Math.PI / 8) * (PARK.ring - PARK.ringHalf - 0.4))
      }
      // one great fig in the middle
      const p = at(0, 0)
      out.trees.push({ ...p, species: 'sibipiruna', ry: rnd() * 6, s: 1.3 })
      out.solids.push({ x: p.x, z: p.z, sx: 1, sz: 1, ry: 0, top: p.y + 5 })
      const [gx, gz] = PARK.playground
      const g = at(gx, gz)
      out.playgrounds.push({ ...g, ry: 0, sx: 1, sy: 1, sz: 1, c: 0xd8452c })
      for (const [x, z] of [[-1.6, -1.2], [-1.6, 1.2], [1.4, -1.4], [1.4, 1.4]]) out.solids.push({ x: g.x + x, z: g.z + z, sx: 0.3, sz: 0.3, ry: 0, top: g.y + 2.2 })
    }
    // trees in the lawns, clear of the paths, the middle and the playground
    for (let x = -10; x <= 10; x += 5) {
      for (let z = -10; z <= 10; z += 5) {
        const tx = x + (rnd() - 0.5) * 1.6, tz = z + (rnd() - 0.5) * 1.6
        const roll = rnd(), pick = rnd(), size = rnd(), spin = rnd()
        if (roll > 0.6) continue
        if (parkPaving(type, tx, tz) < 2.2) continue
        if (type !== PARK_TYPE.ring && Math.hypot(tx, tz) < 6.5) continue
        if (type === PARK_TYPE.ring && (Math.hypot(tx, tz) < 6 || Math.hypot(tx - PARK.playground[0], tz - PARK.playground[1]) < 4)) continue
        const species = TREES[Math.floor(pick * TREES.length)]
        const p = at(tx, tz)
        out.trees.push({ ...p, species, ry: spin * 6.28, s: 0.75 + size * 0.35 })
        out.solids.push({ x: p.x, z: p.z, sx: 0.5, sz: 0.5, ry: 0, top: p.y + 3 })
      }
    }
  }
  return out
}
