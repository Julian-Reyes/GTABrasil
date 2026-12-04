// Deterministic street distance estimate until graph routing is added.
const waterfront = new Set(['Av. Atlântica', 'Av. Vieira Souto', 'Av. Delfim Moreira'])
const point = (p) => p.stop || p
// A favela address is reached by its way in from the city (`via`) and then the
// climb up its streets (`climb`, metres along the roads).
export function routeDistance(a, b) {
  const pa = point(a), pb = point(b)
  const dx = pa.x - pb.x, dz = pa.z - pb.z
  if (a.favela && a.favela === b.favela) return Math.hypot(dx, dz) * 1.4
  if (a.via || b.via) {
    const va = a.via || pa, vb = b.via || pb
    return (Math.abs(va.x - vb.x) + Math.abs(va.z - vb.z)) * 1.08 + (a.climb || 0) + (b.climb || 0)
  }
  if (waterfront.has(a.street) && waterfront.has(b.street)) return Math.hypot(dx, dz) * 1.15
  return (Math.abs(dx) + Math.abs(dz)) * 1.08
}

// Positive CSS rotation points right on screen. The bike's right side is
// (-cos heading, sin heading) in world x/z, since heading 0 faces south.
export function guideBearing(pos, target, heading) {
  const a = point(pos), b = point(target)
  const dx = b.x - a.x, dz = b.z - a.z
  const forward = dx * Math.sin(heading) + dz * Math.cos(heading)
  const right = -dx * Math.cos(heading) + dz * Math.sin(heading)
  return Math.atan2(right, forward)
}
