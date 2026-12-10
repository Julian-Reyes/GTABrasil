// The one Traffic, made by City.jsx once the streets and the seafront are
// planned; Bike.jsx steps it with the rider and TrafficView.jsx draws it.
import { setMovers } from '../world/collide.js'

let traffic = null
export const setTraffic = (t) => { traffic = t }
export const currentTraffic = () => traffic

const MOVER_RANGE = 30
const movers = []
const pool = []

/** Hand the vehicles near the rider to the collision code as moving boxes, and `extra` ones (the parked bike, the cars you've left; one or a list) as they are. */
export function syncMovers(t, x, z, extra = null) {
  movers.length = 0
  if (Array.isArray(extra)) movers.push(...extra)
  else if (extra) movers.push(extra)
  for (const v of t ? t.vehicles : []) {
    if (Math.abs(v.x - x) > MOVER_RANGE || Math.abs(v.z - z) > MOVER_RANGE) continue
    const m = pool[movers.length] || (pool[movers.length] = { x: 0, z: 0, hx: 0, hz: 0, c: 1, s: 0, top: 0, kind: 'car', seen: 0 })
    m.x = v.x
    m.z = v.z
    m.hx = v.hw
    m.hz = v.hl
    // three.js rotation.y = heading turns local +z onto the vehicle's forward
    m.c = Math.cos(v.heading)
    m.s = Math.sin(v.heading)
    m.top = v.y + v.height
    m.y0 = v.y // its underside, for bullets (combat/ballistics.js)
    m.ref = v
    movers.push(m)
  }
  setMovers(movers)
}
