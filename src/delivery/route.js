// Deterministic street distance estimate until graph routing is added.
const waterfront = new Set(['Av. Atlântica', 'Av. Vieira Souto', 'Av. Delfim Moreira'])
const point = (p) => p.stop || p
export function routeDistance(a, b) {
  const pa = point(a), pb = point(b)
  const dx = pa.x - pb.x, dz = pa.z - pb.z
  if (waterfront.has(a.street) && waterfront.has(b.street)) return Math.hypot(dx, dz) * 1.15
  return (Math.abs(dx) + Math.abs(dz)) * 1.08
}
