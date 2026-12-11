// Stair treads are favela ground surfaces, so a flight has continuous
// collision without overlapping boxes stopping a walker at each riser.
// For wheels the upright risers and stair edges are steep ground. The
// collision height stays the same for walkers, vehicles, cameras and rays.
const CELL = 8
const bucketKey = (i, j) => i * 1009 + j

export function stairSurfaces(flights) {
  const cells = new Map()
  for (const flight of flights) {
    const stair = { ...flight, c: Math.cos(flight.ry), s: Math.sin(flight.ry) }
    const r = Math.hypot(flight.sx + 0.05, flight.sz) / 2
    for (let i = Math.floor((flight.x - r) / CELL); i <= Math.floor((flight.x + r) / CELL); i++) {
      for (let j = Math.floor((flight.z - r) / CELL); j <= Math.floor((flight.z + r) / CELL); j++) {
        const k = bucketKey(i, j)
        if (!cells.has(k)) cells.set(k, [])
        cells.get(k).push(stair)
      }
    }
  }

  return (x, z, ground, onFoot, out) => {
    const list = cells.get(bucketKey(Math.floor(x / CELL), Math.floor(z / CELL)))
    if (!list) return ground
    for (const st of list) {
      const dx = x - st.x, dz = z - st.z
      const along = dx * st.c - dz * st.s, across = dx * st.s + dz * st.c
      const t = (along + st.run / 2) / st.run
      const foot = along + st.run / 2 + 0.4, head = st.run / 2 + 0.45 - along
      const side = st.sz / 2 - Math.abs(across)
      if (foot < 0 || head < 0 || side < 0) continue
      const tread = Math.max(0, Math.min(st.steps, 1 + Math.floor(t * st.steps)))
      const y = st.y + (st.top - st.y) * tread / st.steps
      if (!out) return Math.max(y, ground)
      if (onFoot()) {
        out.nx = 0; out.ny = 1; out.nz = 0
      } else {
        // Face the closest edge near the boundary, and the lower end on the
        // flight itself. slideRider treats vertical entry faces as walls.
        const inward = Math.min(foot, head, side)
        const gradX = inward < 0.30 && head === inward ? -1 : inward >= 0.30 || foot === inward ? 1 : 0
        const gradZ = gradX ? 0 : -Math.sign(across)
        out.nx = -(gradX * st.c + gradZ * st.s)
        out.ny = 0.012
        out.nz = gradX * st.s - gradZ * st.c
      }
      return Math.max(y, ground)
    }
    return ground
  }
}
