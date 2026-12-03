// Deterministic street distance estimate until graph routing is added.
const waterfront = new Set(['Av. Atlântica', 'Av. Vieira Souto', 'Av. Delfim Moreira'])
const point = (p) => p.stop || p
export function routeDistance(a, b) {
  const pa = point(a), pb = point(b)
  const dx = pa.x - pb.x, dz = pa.z - pb.z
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
