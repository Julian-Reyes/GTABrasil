// Delivery balance. Keep these numbers separate from the bike's handling.
export const CARGO = {
  fragile: { landing: { above: 1.5, per: 0.10 }, brake: { above: 7, per: 0.006 }, scrape: { per: 0.03 }, par: 1 },
  drinks: { lateral: { above: 3.5, per: 0.025 }, brake: { above: 6, per: 0.010 }, landing: { above: 1, per: 0.06 }, scrape: { per: 0.02 }, par: 1 },
  pizza: { lean: { above: 0.30, per: 0.50 }, landing: { above: 2, per: 0.05 }, scrape: { per: 0.02 }, par: 1 },
  frozen: { melt: { rate: 0.0008, lateRate: 0.0075 }, landing: { above: 2.5, per: 0.03 }, par: 0.9 },
  parcel: { scrape: { per: 0.01 }, par: 0.75 },
  groceries: { landing: { above: 2, per: 0.06 }, scrape: { per: 0.015 }, par: 1.1 },
}
export const RING_RADIUS = 3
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
