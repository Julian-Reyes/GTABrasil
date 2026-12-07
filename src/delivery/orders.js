// Seeded order offers, independent from every city-planning random stream.
import { routeDistance } from './route.js'
import { computePay, parTime } from './pay.js'
import { RUSH, WALK_OUT } from './tuning.js'

const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)
const point = (p) => p.stop || p

export function makeOffers(world, riderPos, rnd, count = 3, excludeIds = [], factor = 1, tips = 1) {
  const excluded = new Set(excludeIds)
  const origin = point(riderPos)
  const eligible = (max) => world.pickups.filter((p) => {
    const d = dist(origin, p.stop)
    return d >= 120 && d <= max
  })
  let pickups = eligible(700)
  if (pickups.length < count) pickups = eligible(1200)
  const available = [...pickups]
  const offers = []
  while (available.length && offers.length < count) {
    const [pickup] = available.splice(Math.floor(rnd() * available.length), 1)
    const dropoffs = world.dropoffs.filter((d) => {
      const distance = dist(pickup.stop, d.stop)
      return distance >= 300 && distance <= 1600 && d.id !== pickup.id && !excluded.has(`${pickup.id}:${d.id}`)
    })
    if (!dropoffs.length) continue
    const dropoff = dropoffs[Math.floor(rnd() * dropoffs.length)]
    const routeToPickup = routeDistance(origin, pickup)
    const route = routeDistance(pickup, dropoff)
    const par = parTime(route, pickup.cargo) + (pickup.inside ? WALK_OUT : 0)
    const estPay = computePay({ distance: route, approach: routeToPickup, condition: 1, time: 0, par, factor, tips }).total
    offers.push({ id: `${pickup.id}:${dropoff.id}`, pickup, dropoff, cargo: pickup.cargo, routeToPickup, route, par, estPay, factor, tips, rush: false })
  }
  // now and then one of them is urgent: a tighter par for a bonus
  const candidates = offers.filter((o) => o.cargo !== 'parcel' && o.route <= RUSH.maxRoute)
  if (candidates.length && rnd() < RUSH.chance) {
    const o = candidates[Math.floor(rnd() * candidates.length)]
    o.rush = true
    o.par *= RUSH.par
    o.estPay = computePay({ distance: o.route, approach: o.routeToPickup, condition: 1, time: 0, par: o.par, factor, tips, rush: true }).total
  }
  return offers
}
