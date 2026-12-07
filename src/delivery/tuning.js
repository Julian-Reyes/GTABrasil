// Delivery balance. Keep these numbers separate from the bike's handling. `crash`: what coming off the bike
// (bike/crash.js) takes off the cargo's condition, times how hard (0.55..1).
export const CARGO = {
  fragile: { crash: 0.7, landing: { above: 1.5, per: 0.10 }, brake: { above: 7, per: 0.006 }, scrape: { per: 0.03 }, pothole: { per: 0.035 }, par: 1 },
  drinks: { crash: 0.6, lateral: { above: 3.5, per: 0.025 }, brake: { above: 6, per: 0.010 }, landing: { above: 1, per: 0.06 }, scrape: { per: 0.02 }, pothole: { per: 0.045 }, par: 1 },
  pizza: { crash: 0.55, lean: { above: 0.30, per: 0.50 }, landing: { above: 2, per: 0.05 }, scrape: { per: 0.02 }, pothole: { per: 0.03 }, par: 1 },
  frozen: { crash: 0.3, melt: { rate: 0.0008, lateRate: 0.0075 }, landing: { above: 2.5, per: 0.03 }, pothole: { per: 0.015 }, par: 0.9 },
  parcel: { crash: 0.15, scrape: { per: 0.01 }, pothole: { per: 0.008 }, par: 0.75 },
  groceries: { crash: 0.55, landing: { above: 2, per: 0.06 }, scrape: { per: 0.015 }, pothole: { per: 0.04 }, par: 1.1 },
}
export const RING_RADIUS = 3
// Pickups at the shops you can walk into (interiors/) are collected at the counter: a smaller ring, on foot, and
// the par allows for the walk back out to the bike.
export const INSIDE_RADIUS = 1.1
export const WALK_OUT = 10
export const STOP_SPEED = 1.5
export const HOLD_TIME = 1.2
export const OFFER_REFRESH = 45
export const RESULT_TIME = 6
export const CANCEL_PENALTY = 2
export const RESPAWN_PENALTY = 1
export const RESPAWN_TIME = 5
// Courier rating: the average of the last `window` deliveries' stars (lost and
// cancelled orders count as 1). Pay for base and approach is multiplied by
// 1 + slope × (rating − par), held between min and max: 5.0 pays +10%, 4.0 −15%.
export const RATING = { window: 20, prior: 5, par: 4.6, slope: 0.25, min: 0.75, max: 1.1, failed: 1 }
// Rush orders: now and then one offer on the board is urgent (never a parcel).
// Its par is cut to `par` of a normal one, counted from pickup like any other,
// and on time it pays a bonus of bonus + perKm × km (scaled by the courier
// rating like base pay); late, the bonus is gone and the tip and stars are
// scored against the tighter par. `warn` seconds before the deadline the HUD
// and a chime say so.
// Night shift (night mode, env.js): tips on the orders offered at night are multiplied by this.
export const NIGHT_SHIFT = { tips: 1.5 }
export const RUSH = { chance: 0.45, par: 0.7, bonus: 4, perKm: 3, maxRoute: 1300, warn: 15 }
