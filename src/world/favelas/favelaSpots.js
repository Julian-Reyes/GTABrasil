// Delivery addresses in the favelas with streets: houses on their streets,
// spaced out, each with the way in from the city (where its favela's roads
// meet the city's streets or the seafront) and how far it is up the roads
// from there, so a drop-off up the hill is paid for the climb. Plain data.

const LINK = 1.5 // two roads closer than their half widths plus this are joined
const SPACING = 38 // metres between two addresses

/** Shortest distance along the roads from the way in to every road point: { dist, entry } per road, per point. */
export function roadDistances(plan) {
  const { roads, areas } = plan
  const nodes = []
  const base = roads.map((r) => { const b = nodes.length; r.pts.forEach((p, i) => nodes.push({ r, i, p })); return b })
  const adj = nodes.map(() => [])
  const link = (a, b, d) => { adj[a].push(b, d); adj[b].push(a, d) }
  roads.forEach((r, k) => { for (let i = 1; i < r.pts.length; i++) link(base[k] + i - 1, base[k] + i, r.cum[i] - r.cum[i - 1]) })
  // junctions: points of two roads that touch
  const B = 8, grid = new Map(), key = (x, z) => `${Math.floor(x / B)},${Math.floor(z / B)}`
  nodes.forEach((n, k) => { const g = key(n.p.x, n.p.z); if (!grid.has(g)) grid.set(g, []); grid.get(g).push(k) })
  nodes.forEach((n, k) => {
    const bx = Math.floor(n.p.x / B), bz = Math.floor(n.p.z / B)
    for (let j = bz - 1; j <= bz + 1; j++) for (let i = bx - 1; i <= bx + 1; i++) for (const m of grid.get(`${i},${j}`) || []) {
      if (m <= k || nodes[m].r === n.r) continue
      const d = Math.hypot(n.p.x - nodes[m].p.x, n.p.z - nodes[m].p.z)
      if (d < Math.max(n.r.half, nodes[m].r.half) + LINK && Math.abs(n.p.y - nodes[m].p.y) < 1) link(k, m, d)
    }
  })
  // ways in: the first point of every road that starts outside its favela
  const dist = new Float64Array(nodes.length).fill(Infinity)
  const entry = new Array(nodes.length).fill(null)
  const queue = []
  roads.forEach((r, k) => {
    const parts = areas.filter((a) => a.name === r.area)
    if (!r.from && parts.length && parts.every((a) => Math.hypot(r.pts[0].x - a.x, r.pts[0].z - a.z) > a.r)) {
      dist[base[k]] = 0
      entry[base[k]] = { x: r.pts[0].x, z: r.pts[0].z }
      queue.push(base[k])
    }
  })
  // Dijkstra with a plain array (a few thousand nodes, planned once)
  const done = new Uint8Array(nodes.length)
  const open = new Set(queue)
  while (open.size) {
    let u = -1
    for (const k of open) if (u < 0 || dist[k] < dist[u]) u = k
    open.delete(u)
    done[u] = 1
    for (let e = 0; e < adj[u].length; e += 2) {
      const v = adj[u][e], d = dist[u] + adj[u][e + 1]
      if (!done[v] && d < dist[v]) { dist[v] = d; entry[v] = entry[u]; open.add(v) }
    }
  }
  return roads.map((r, k) => r.pts.map((_, i) => ({ dist: dist[base[k] + i], entry: entry[base[k] + i] })))
}

/** Drop-off spots at house doors along the favelas' streets, in planSpots()'s format. */
export function planFavelaSpots(plan, doors) {
  const reach = roadDistances(plan)
  const spots = []
  for (const door of doors) {
    if (spots.some((s) => Math.hypot(s.stop.x - door.x, s.stop.z - door.z) < SPACING)) continue
    const road = plan.roads[door.road]
    // the road point nearest the door
    let best = 0, bd = Infinity
    road.pts.forEach((p, i) => { const d = Math.hypot(p.x - door.x, p.z - door.z); if (d < bd) { bd = d; best = i } })
    const r = reach[door.road][best]
    if (!r.entry || !Number.isFinite(r.dist) || road.kind === 'avenue') continue
    const n = spots.length + 1
    spots.push({
      id: `f:${door.area}:${door.road}:${best}`, kind: 'dropoff',
      name: `Casa ${10 + ((n * 37) % 290)}`, street: road.name, district: door.area.toLowerCase(), favela: door.area,
      door: { x: door.house.x, z: door.house.z }, stop: { x: door.x, z: door.z }, facing: door.house.ry,
      via: r.entry, climb: r.dist,
    })
  }
  return spots
}
