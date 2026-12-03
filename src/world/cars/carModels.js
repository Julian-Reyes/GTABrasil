// The parked cars' shapes as plain numbers (no three.js, so the planner and
// the tests can use them in Node). Generic Brazilian city cars, no brand: a
// small four-door hatch (the Onix / HB20 / Gol kind that fills Rio's kerbs),
// a three-box sedan, a compact SUV, and the sedan as a Rio taxi (yellow, a
// blue band down each side, a TAXI light on the roof).
//
// Car frame: x across (±width/2), y up from the road, z along with the front
// at +length/2. Every profile is a list of [z, y] points from the rear to the
// front, interpolated linearly.

/**
 * - top: the silhouette's top line (bumper, boot or tailgate, roof, windscreen, bonnet, nose)
 * - belt: the waistline under the side windows
 * - sill: the bottom of the body between the wheels; bumpers: lower edge [front, rear]
 * - axles: z of the front and rear wheel centres; wheel: tyre radius, rim radius, tyre width
 * - topRatio: half width of the roof over half width of the body (tumblehome)
 * - glass: z of the windscreen's foot and top, the rear glass's top and foot
 * - doors: z of the door shut lines (front edge of the front door, B pillar, rear edge of the rear door)
 */
export const CAR_MODELS = [
  {
    name: 'hatch',
    length: 3.95, width: 1.7, height: 1.48,
    top: [[-1.975, 0.9], [-1.95, 1.05], [-1.74, 1.33], [-1.5, 1.425], [-1.0, 1.465], [-0.1, 1.48], [0.3, 1.45], [1.06, 0.99], [1.55, 0.9], [1.88, 0.8], [1.975, 0.6]],
    belt: [[-1.975, 1.03], [-1.55, 1.04], [1.06, 0.97], [1.975, 0.9]],
    sill: 0.25, bumpers: [0.3, 0.34],
    axles: [1.2, -1.29], wheel: [0.31, 0.2, 0.185],
    topRatio: 0.76,
    glass: { front: [1.03, 0.33], rear: [-1.72, -1.92] },
    doors: [1.0, 0.02, -1.0],
    hatchback: true,
  },
  {
    name: 'sedan',
    length: 4.4, width: 1.73, height: 1.47,
    top: [[-2.2, 0.8], [-2.17, 1.0], [-2.05, 1.06], [-1.55, 1.085], [-1.3, 1.12], [-0.85, 1.42], [-0.55, 1.465], [0.2, 1.47], [0.45, 1.42], [1.16, 0.99], [1.7, 0.9], [2.1, 0.79], [2.2, 0.6]],
    belt: [[-2.2, 1.0], [-1.3, 1.04], [1.16, 0.98], [2.2, 0.91]],
    sill: 0.24, bumpers: [0.3, 0.33],
    axles: [1.36, -1.19], wheel: [0.315, 0.2, 0.195],
    topRatio: 0.75,
    glass: { front: [1.13, 0.46], rear: [-0.62, -1.27] },
    doors: [1.12, 0.12, -0.95],
  },
  {
    name: 'suv',
    length: 4.3, width: 1.8, height: 1.63,
    top: [[-2.15, 1.0], [-2.12, 1.16], [-2.02, 1.5], [-1.82, 1.61], [0.25, 1.63], [0.5, 1.58], [1.15, 1.12], [1.8, 1.04], [2.08, 0.95], [2.15, 0.74]],
    belt: [[-2.15, 1.17], [-1.7, 1.17], [1.15, 1.1], [2.15, 1.02]],
    sill: 0.37, bumpers: [0.4, 0.44],
    axles: [1.3, -1.3], wheel: [0.345, 0.23, 0.215],
    topRatio: 0.78,
    glass: { front: [1.12, 0.52], rear: [-1.98, -2.1] },
    doors: [1.1, 0.12, -1.02],
    hatchback: true, rails: true, cladding: true,
  },
]
// the taxi is the sedan with its livery and roof light
CAR_MODELS.push({ ...CAR_MODELS[1], name: 'taxi', taxi: true })

export const MODEL = Object.fromEntries(CAR_MODELS.map((m, i) => [m.name, i]))

/** Piecewise-linear [z, y] profile at z. */
export function along(points, z) {
  if (z <= points[0][0]) return points[0][1]
  for (let i = 1; i < points.length; i++) {
    const [z1, y1] = points[i]
    if (z <= z1) {
      const [z0, y0] = points[i - 1]
      return y0 + ((y1 - y0) * (z - z0)) / (z1 - z0)
    }
  }
  return points[points.length - 1][1]
}

const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

/** Radius of the wheel arch cut out of the body round each wheel. */
export const archRadius = (m) => m.wheel[0] + 0.075

/**
 * The body's cross-section at z: bottom (yb, raised into the arches over the
 * wheels), top (yt), waistline (belt), half width (w, rounded in plan at the
 * ends), and half width at the top of the side glass (corner), which closes
 * in from the waist to the roof (tumblehome), so the windscreen is widest at
 * its foot.
 */
export function section(m, z) {
  const L2 = m.length / 2
  const yt = along(m.top, z)
  const belt = along(m.belt, z)
  // bottom: bumpers at the ends, the sill between, arches over the wheels
  let yb = m.sill
  if (z > m.axles[0]) yb = m.bumpers[0] + 0.08 * smooth(L2 - 0.15, L2, z)
  if (z < m.axles[1]) yb = m.bumpers[1] + 0.08 * smooth(-L2 + 0.15, -L2, z)
  const R = archRadius(m)
  for (const az of m.axles) {
    const d = Math.abs(z - az)
    if (d < R) yb = Math.max(yb, m.wheel[0] + Math.sqrt(R * R - d * d))
  }
  // plan view: full width through the middle, rounded in over the last 0.45 m
  const e = 0.45
  const over = Math.max(0, Math.abs(z) - (L2 - e)) / e
  const w = (m.width / 2) * (0.86 + 0.14 * Math.sqrt(Math.max(0, 1 - over * over))) * (z > 0 ? 1 - 0.025 * (z / L2) : 1)
  const roof = m.height
  const k = Math.min(1, Math.max(0, (yt - belt) / (roof - belt)))
  const corner = w * (0.95 + (m.topRatio - 0.95) * k)
  return { yb, yt, belt, w, corner }
}

/** How much of the section at z is glasshouse rather than bonnet or boot (0 to 1). */
export const glasshouse = (s) => smooth(0.03, 0.2, s.yt - s.belt)
