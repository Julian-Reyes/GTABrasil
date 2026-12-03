// Little flat illustrations of what an order is, for the HUD's cargo slot and
// the order board: a pizza slice, a juice cup, a foil marmita, an açaí bowl,
// an ice-cream cone, a pharmacy bottle, a bag of groceries. Inline SVG, so
// they're crisp at any size and cost nothing to load.

/** Which picture an offer shows: by the shop where it helps (ice cream, not açaí), else by cargo kind. */
export function cargoIconKind(offer) {
  if (!offer) return 'parcel'
  if (offer.pickup?.name === 'SORVETERIA') return 'icecream'
  return offer.cargo
}

const ICONS = {
  pizza: (
    <>
      {/* a slice, point down: crust along the top, cheese, pepperoni, a drip */}
      <path d="M10 14 Q32 6 54 14 L32 58 Z" fill="#f6c453" />
      <path d="M10 14 Q32 6 54 14 L52 19 Q32 12 12 19 Z" fill="#c9792f" />
      <path d="M9 13 Q32 4 55 13 L53 18 Q32 10 11 18 Z" fill="#e0954a" />
      <circle cx="25" cy="25" r="5" fill="#c8372d" />
      <circle cx="39" cy="27" r="4.5" fill="#c8372d" />
      <circle cx="31" cy="39" r="4" fill="#c8372d" />
      <circle cx="24" cy="24" r="1.4" fill="#e66b5f" />
      <circle cx="38" cy="26" r="1.2" fill="#e66b5f" />
      <path d="M36 44 q2 6 0 9" stroke="#f6c453" strokeWidth="3" strokeLinecap="round" fill="none" />
      <circle cx="20" cy="33" r="1.3" fill="#3f7f3a" />
      <circle cx="43" cy="20" r="1.3" fill="#3f7f3a" />
    </>
  ),
  drinks: (
    <>
      {/* a takeaway juice: domed lid, a striped straw, orange juice behind a clear cup */}
      <path d="M18 22 L46 22 L42 58 L22 58 Z" fill="#e9f3f6" opacity="0.9" />
      <path d="M19.5 30 L44.5 30 L41.6 56 L22.4 56 Z" fill="#f59a2a" />
      <path d="M21 34 L43 34 L42.6 38 L21.4 38 Z" fill="#f8b552" />
      <path d="M16 18 Q32 10 48 18 L48 23 L16 23 Z" fill="#ffffff" />
      <rect x="15" y="21" width="34" height="3" rx="1.5" fill="#cfdde3" />
      <path d="M36 16 L42 2" stroke="#e8463a" strokeWidth="4" strokeLinecap="round" />
      <path d="M38.2 11 L40.2 6" stroke="#ffffff" strokeWidth="4" strokeLinecap="round" />
      <ellipse cx="26" cy="44" rx="2" ry="5" fill="#ffffff" opacity="0.35" />
    </>
  ),
  fragile: (
    <>
      {/* a foil marmita, lid on, steam rising */}
      <path d="M22 18 q-3 -5 0 -10 M32 17 q-3 -5 0 -10 M42 18 q-3 -5 0 -10" stroke="#ffffff" strokeWidth="2.6" strokeLinecap="round" fill="none" opacity="0.8" />
      <path d="M8 30 L56 30 L50 52 L14 52 Z" fill="#c3c9cf" />
      <path d="M8 30 L56 30 L54.5 35 L9.5 35 Z" fill="#9aa2aa" />
      <path d="M14 40 L50 40 M15.5 45 L48.5 45" stroke="#aeb5bc" strokeWidth="1.5" />
      <rect x="5" y="24" width="54" height="7" rx="2.5" fill="#e6e9ec" />
      <rect x="5" y="24" width="54" height="2.5" rx="1.2" fill="#ffffff" />
      <rect x="20" y="26.5" width="24" height="3" rx="1.5" fill="#f0a24a" />
    </>
  ),
  frozen: (
    <>
      {/* a bowl of açaí: purple, granola, banana slices, a spoon */}
      <path d="M50 12 L38 30" stroke="#d8dde2" strokeWidth="4" strokeLinecap="round" />
      <ellipse cx="32" cy="32" rx="24" ry="8" fill="#5b2a6e" />
      <ellipse cx="32" cy="31" rx="21" ry="6" fill="#7b3a92" />
      <circle cx="24" cy="30" r="3.2" fill="#f4e7a1" />
      <circle cx="24" cy="30" r="1.2" fill="#e2cf7c" />
      <circle cx="35" cy="29" r="3.2" fill="#f4e7a1" />
      <circle cx="35" cy="29" r="1.2" fill="#e2cf7c" />
      <path d="M41 32 l2 -1 l1 2 l-2 1 Z M29 33 l2 -1 l1 2 l-2 1 Z M18 32 l2 -1 l1 2 l-2 1 Z" fill="#c78a3c" />
      <path d="M8 32 Q10 56 32 56 Q54 56 56 32 Q50 40 32 40 Q14 40 8 32 Z" fill="#f2f2ee" />
      <path d="M11 40 Q32 48 53 40" stroke="#7b3a92" strokeWidth="3" fill="none" />
    </>
  ),
  icecream: (
    <>
      {/* a cone with two scoops */}
      <path d="M20 30 L44 30 L32 60 Z" fill="#e2a04f" />
      <path d="M24 34 L40 46 M40 34 L26 50 M22 40 L36 56" stroke="#c07e34" strokeWidth="1.6" />
      <circle cx="25" cy="25" r="9" fill="#f7c6d5" />
      <circle cx="39" cy="25" r="9" fill="#8a5a3c" />
      <circle cx="32" cy="15" r="9" fill="#fff4dc" />
      <circle cx="29" cy="12" r="2.4" fill="#ffffff" />
      <circle cx="32" cy="5" r="2.6" fill="#d9302c" />
    </>
  ),
  parcel: (
    <>
      {/* a pharmacy bottle: amber, white label with the green cross, white cap */}
      <rect x="21" y="6" width="22" height="9" rx="2.5" fill="#f4f4f1" />
      <rect x="21" y="9" width="22" height="2" fill="#d6d8d6" />
      <rect x="23" y="14" width="18" height="4" fill="#b8661c" />
      <rect x="16" y="18" width="32" height="40" rx="6" fill="#d07a26" />
      <rect x="16" y="18" width="7" height="40" rx="3.5" fill="#e3964a" opacity="0.6" />
      <rect x="16" y="27" width="32" height="22" fill="#f7f7f3" />
      <path d="M29 31 h6 v5 h5 v6 h-5 v5 h-6 v-5 h-5 v-6 h5 Z" fill="#1e9a52" />
    </>
  ),
  groceries: (
    <>
      {/* a paper bag of groceries: a baguette, greens, an orange */}
      <path d="M38 4 L46 22" stroke="#d9a35a" strokeWidth="6" strokeLinecap="round" />
      <path d="M22 22 q-4 -12 4 -16 q2 8 -1 16 Z M27 22 q2 -12 10 -12 q-3 8 -7 12 Z" fill="#4fa84a" />
      <circle cx="34" cy="21" r="6" fill="#f39a2c" />
      <path d="M12 22 L52 22 L48 58 L16 58 Z" fill="#c99a62" />
      <path d="M12 22 L52 22 L51.4 27 L12.6 27 Z" fill="#b5844c" />
      <path d="M26 36 h12 v10 h-12 Z" fill="#e3c08e" />
      <path d="M28 41 h8" stroke="#b5844c" strokeWidth="1.6" />
    </>
  ),
}

/** The picture for `kind` (cargoIconKind()), `size` pixels square. */
export default function CargoIcon({ kind, size = 64 }) {
  return (
    <svg viewBox="0 0 64 64" width={size} height={size} aria-hidden="true">
      {ICONS[kind] || ICONS.parcel}
    </svg>
  )
}
