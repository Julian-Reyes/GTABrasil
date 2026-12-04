// Small illustrations of what an order is, for the HUD's cargo slot and the
// order board: a pizza, a takeaway juice, a foil marmita, an açaí bowl, an
// ice-cream cone, a pharmacy bottle, a bag of groceries. Inline SVG, so they're
// crisp at any size and cost nothing to load. Drawn as small product pictures
// rather than flat cartoons: light from the top left, gradients for shape,
// highlights, and a soft shadow under each. Every icon's gradients get ids of
// their own (useId), so many copies on the page never reach for each other's.
import { useId } from 'react'

/** Which picture an offer shows: by the shop where it helps (ice cream, not açaí), else by cargo kind. */
export function cargoIconKind(offer) {
  if (!offer) return 'parcel'
  if (offer.pickup?.name === 'SORVETERIA') return 'icecream'
  return offer.cargo
}

const Shadow = ({ cx = 32, cy = 58, rx = 22, ry = 3, o = 0.22 }) => <ellipse cx={cx} cy={cy} rx={rx} ry={ry} fill="#000" opacity={o} />

/** A linear gradient from stops [offset, colour, opacity?], along x (default) or y. */
const Linear = ({ id, stops, y = false, x1, y1, x2, y2, user }) => (
  <linearGradient id={id} x1={x1 ?? 0} y1={y1 ?? 0} x2={x2 ?? (y ? 0 : 1)} y2={y2 ?? (y ? 1 : 0)} gradientUnits={user ? 'userSpaceOnUse' : undefined}>
    {stops.map(([o, c, a = 1]) => <stop key={o} offset={o} stopColor={c} stopOpacity={a} />)}
  </linearGradient>
)
/** A radial gradient lit from (cx, cy) in the shape's box. */
const Radial = ({ id, stops, cx = 0.35, cy = 0.3, r = 0.75 }) => (
  <radialGradient id={id} cx={cx} cy={cy} r={r}>
    {stops.map(([o, c, a = 1]) => <stop key={o} offset={o} stopColor={c} stopOpacity={a} />)}
  </radialGradient>
)

const ICONS = {
  pizza: (u) => (
    <>
      <defs>
        <Radial id={u('crust')} stops={[[0, '#f0c27a'], [0.75, '#d08a3e'], [1, '#a35a22']]} cx={0.45} cy={0.4} />
        <Radial id={u('cheese')} stops={[[0, '#fff1b8'], [0.55, '#fbcf5c'], [1, '#eba23a']]} />
        <Radial id={u('pep')} stops={[[0, '#e2584a'], [0.7, '#b8352a'], [1, '#86221b']]} />
      </defs>
      <Shadow cy={53} rx={27} ry={4.5} />
      {/* a whole pizza seen from above at an angle: the crust's thickness, then the top */}
      <ellipse cx="32" cy="38.5" rx="28.5" ry="17" fill="#8e4c1d" />
      <ellipse cx="32" cy="36" rx="28.5" ry="17" fill={`url(#${u('crust')})`} />
      <ellipse cx="32" cy="35.2" rx="24" ry="13.6" fill="#c2532a" opacity="0.55" />
      <ellipse cx="32" cy="35" rx="23.2" ry="13" fill={`url(#${u('cheese')})`} />
      {/* browned bubbles in the cheese */}
      <g fill="#d98c2e" opacity="0.45">
        <ellipse cx="22" cy="31" rx="2.6" ry="1.4" /><ellipse cx="41" cy="41" rx="2.2" ry="1.2" /><ellipse cx="35" cy="27.5" rx="1.8" ry="1" /><ellipse cx="18" cy="39" rx="1.6" ry="0.9" />
      </g>
      {/* cut into slices */}
      <g stroke="#e29a36" strokeWidth="0.9" opacity="0.8">
        <path d="M32 35 L32 22.2" /><path d="M32 35 L52.5 41.2" /><path d="M32 35 L11.5 41.2" /><path d="M32 35 L48.5 26.5" /><path d="M32 35 L15.5 26.5" /><path d="M32 35 L32 47.8" />
      </g>
      {/* pepperoni, glistening */}
      {[[23.5, 30, 1], [38, 29.5, 0.95], [44, 37.5, 0.9], [29, 41, 1], [19.5, 37.5, 0.85], [35, 36.5, 0.85]].map(([x, y, s], i) => (
        <g key={i}>
          <ellipse cx={x} cy={y + 0.5} rx={4.4 * s} ry={2.9 * s} fill="#6d1a14" opacity="0.55" />
          <ellipse cx={x} cy={y} rx={4.2 * s} ry={2.75 * s} fill={`url(#${u('pep')})`} />
          <ellipse cx={x - 1.3 * s} cy={y - 0.9 * s} rx={1.4 * s} ry={0.6 * s} fill="#fff" opacity="0.4" />
        </g>
      ))}
      {/* basil */}
      <g>
        <path d="M27 33.5 q3.5 -3.2 7 -0.6 q-3.5 3 -7 0.6 Z" fill="#3c8a3a" />
        <path d="M27.5 33.4 q3 -0.9 6 -0.4" stroke="#7cc46f" strokeWidth="0.5" fill="none" />
        <path d="M40 33 q2.6 -3.6 6 -1.8 q-2.8 3.4 -6 1.8 Z" fill="#357d33" />
        <path d="M40.5 32.8 q2.6 -1.4 5 -1.4" stroke="#7cc46f" strokeWidth="0.5" fill="none" />
      </g>
      {/* the crust's rim catching the light */}
      <path d="M6 31 Q14 20 32 19.2" stroke="#ffe2a6" strokeWidth="1.2" strokeLinecap="round" fill="none" opacity="0.7" />
    </>
  ),
  drinks: (u) => (
    <>
      <defs>
        <Linear id={u('juice')} y stops={[[0, '#ffc15a'], [0.5, '#f7962a'], [1, '#e2700f']]} />
        <Linear id={u('glass')} stops={[[0, '#ffffff', 0.55], [0.25, '#ffffff', 0.12], [0.8, '#ffffff', 0.05], [1, '#ffffff', 0.35]]} />
        <Linear id={u('lid')} y stops={[[0, '#ffffff'], [1, '#d6e0e4']]} />
      </defs>
      <Shadow cy={59.5} rx={14} ry={2.4} />
      {/* the clear cup and the juice in it */}
      <path d="M17 21 L47 21 L43 57.5 Q32 60 21 57.5 Z" fill="#e8f1f4" opacity="0.5" />
      <path d="M18.2 28 L45.8 28 L43.1 56.6 Q32 59 20.9 56.6 Z" fill={`url(#${u('juice')})`} />
      <ellipse cx="32" cy="28" rx="13.8" ry="1.6" fill="#ffd27e" />
      <g fill="#fff3d6" opacity="0.55">
        <circle cx="25" cy="36" r="0.9" /><circle cx="38" cy="33" r="0.7" /><circle cx="33" cy="45" r="0.8" /><circle cx="27" cy="50" r="0.6" /><circle cx="40" cy="48" r="0.7" />
      </g>
      <path d="M17 21 L47 21 L43 57.5 Q32 60 21 57.5 Z" fill={`url(#${u('glass')})`} />
      <path d="M17 21 L47 21 L43 57.5 Q32 60 21 57.5 Z" fill="none" stroke="#b9cbd2" strokeWidth="0.7" />
      <path d="M20.4 24 L23.4 55" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" opacity="0.6" />
      {/* condensation */}
      <g fill="#fff" opacity="0.75">
        <ellipse cx="37" cy="38" rx="0.7" ry="0.95" /><ellipse cx="40.5" cy="43" rx="0.55" ry="0.8" /><ellipse cx="35" cy="51" rx="0.6" ry="0.85" /><ellipse cx="29" cy="33" rx="0.5" ry="0.7" /><ellipse cx="41.5" cy="31.5" rx="0.5" ry="0.7" />
      </g>
      {/* a domed lid and its rim */}
      <path d="M15.5 21 Q32 8.5 48.5 21 Z" fill={`url(#${u('lid')})`} opacity="0.95" />
      <path d="M20 17.5 Q28 12.5 36 12.6" stroke="#fff" strokeWidth="1.2" strokeLinecap="round" fill="none" />
      <rect x="14.2" y="19.6" width="35.6" height="3.4" rx="1.7" fill="#eef3f5" stroke="#c3d0d5" strokeWidth="0.6" />
      {/* a striped paper straw */}
      <g transform="rotate(22 38 10)">
        <rect x="36" y="-1" width="4.4" height="17" rx="1" fill="#f6f2ea" />
        <path d="M36 2 l4.4 -2 v2.6 l-4.4 2 Z M36 7.5 l4.4 -2 v2.6 l-4.4 2 Z M36 13 l4.4 -2 v2.6 l-4.4 2 Z" fill="#d93a32" />
        <rect x="36" y="-1" width="1.3" height="17" fill="#000" opacity="0.08" />
      </g>
    </>
  ),
  fragile: (u) => (
    <>
      <defs>
        <Linear id={u('foil')} stops={[[0, '#7f8890'], [0.18, '#e9edf0'], [0.36, '#9ea7ae'], [0.55, '#f5f7f8'], [0.75, '#a3abb2'], [1, '#6f787f']]} />
        <Linear id={u('rim')} stops={[[0, '#8d969d'], [0.25, '#f4f6f7'], [0.5, '#b2bac0'], [0.7, '#ffffff'], [1, '#858e95']]} />
        <Linear id={u('steam')} y user x1={0} y1={24} x2={0} y2={4} stops={[[0, '#ffffff', 0.85], [1, '#ffffff', 0]]} />
      </defs>
      <Shadow cy={56} rx={26} ry={3.4} />
      {/* steam rising off the lid */}
      <g stroke={`url(#${u('steam')})`} strokeWidth="2.4" strokeLinecap="round" fill="none">
        <path d="M22 23 q-3.5 -4.5 0 -9 q3.5 -4.5 0 -9" /><path d="M32 22 q-3.5 -4.5 0 -9 q3.5 -4.5 0 -9" /><path d="M42 23 q-3.5 -4.5 0 -9 q3.5 -4.5 0 -9" />
      </g>
      {/* the foil tray: tapering, pleated */}
      <path d="M9.5 31 L54.5 31 L50.5 52 Q32 54.5 13.5 52 Z" fill={`url(#${u('foil')})`} />
      <g stroke="#6d757c" strokeWidth="0.6" opacity="0.35">
        <path d="M15 32 L17 52.6" /><path d="M21 32 L22.2 53.2" /><path d="M27 32 L27.6 53.5" /><path d="M37 32 L36.4 53.5" /><path d="M43 32 L41.8 53.2" /><path d="M49 32 L47 52.6" />
      </g>
      <path d="M13.5 52 Q32 54.5 50.5 52" stroke="#5f676e" strokeWidth="0.8" fill="none" opacity="0.6" />
      {/* the crimped rim and the white card lid */}
      <rect x="6" y="24.5" width="52" height="8" rx="3" fill={`url(#${u('rim')})`} />
      <g stroke="#7a838a" strokeWidth="0.5" opacity="0.5">
        {Array.from({ length: 16 }, (_, i) => <path key={i} d={`M${9 + i * 3.1} 25.2 v6.6`} />)}
      </g>
      <rect x="9.5" y="23" width="45" height="4.6" rx="1.8" fill="#f6f6f3" />
      <rect x="9.5" y="23" width="45" height="1.4" rx="0.7" fill="#ffffff" />
      {/* the kitchen's sticker, the order written on it */}
      <rect x="23" y="23.6" width="18" height="3.6" rx="0.8" fill="#fff3d2" stroke="#e5c98e" strokeWidth="0.4" />
      <rect x="23" y="23.6" width="3.2" height="3.6" rx="0.8" fill="#f08a2c" />
      <path d="M28 25.6 q1.5 -1.2 3 0 t3 0 t3 0" stroke="#4a4a4a" strokeWidth="0.55" fill="none" />
    </>
  ),
  frozen: (u) => (
    <>
      <defs>
        <Radial id={u('acai')} stops={[[0, '#9c5bbb'], [0.45, '#6e2e86'], [1, '#3e1450']]} cx={0.38} cy={0.25} r={0.85} />
        <Linear id={u('bowl')} stops={[[0, '#d4d7d2'], [0.3, '#ffffff'], [0.7, '#eeefec'], [1, '#bfc3bd']]} />
        <Linear id={u('spoon')} stops={[[0, '#9aa1a7'], [0.5, '#f3f5f6'], [1, '#8a9197']]} />
        <Radial id={u('straw')} stops={[[0, '#ff8b8b'], [0.6, '#e2353d'], [1, '#a81f27']]} />
      </defs>
      <Shadow cy={57.5} rx={22} ry={3} />
      {/* the spoon, standing in the açaí */}
      <path d="M41 27 L52.5 7.5" stroke={`url(#${u('spoon')})`} strokeWidth="3.2" strokeLinecap="round" />
      <ellipse cx="53.4" cy="6" rx="2.6" ry="3.6" transform="rotate(30 53.4 6)" fill="#e7eaec" stroke="#9aa1a7" strokeWidth="0.5" />
      {/* a white bowl */}
      <path d="M7 31 Q8.5 55.5 32 55.5 Q55.5 55.5 57 31 Z" fill={`url(#${u('bowl')})`} />
      <path d="M11 40 Q14 52 30 53.5" stroke="#fff" strokeWidth="1.6" strokeLinecap="round" fill="none" opacity="0.8" />
      <ellipse cx="32" cy="31" rx="25" ry="6.8" fill="#f8f8f5" stroke="#d2d5cf" strokeWidth="0.6" />
      {/* a glossy dome of açaí */}
      <path d="M9.5 31 Q12 21 32 19.6 Q52 21 54.5 31 Q32 36.5 9.5 31 Z" fill={`url(#${u('acai')})`} />
      <path d="M15 26.5 Q20 22 29 21.2" stroke="#d6a6ec" strokeWidth="1.3" strokeLinecap="round" fill="none" opacity="0.7" />
      {/* granola */}
      <g>
        {[[14, 29], [16.5, 27.3], [19, 30.3], [17, 31.6], [21.5, 28.4], [13.2, 31.4], [20, 32.4], [23.5, 31]].map(([x, y], i) => (
          <path key={i} d={`M${x} ${y} l1.6 -1 l1.3 0.8 l-0.3 1.5 l-1.7 0.4 Z`} fill={i % 2 ? '#b8732e' : '#d29447'} stroke="#8a5320" strokeWidth="0.3" />
        ))}
      </g>
      {/* banana slices */}
      {[[30, 25.5], [37.5, 27.5], [28.5, 31]].map(([x, y], i) => (
        <g key={i}>
          <ellipse cx={x} cy={y} rx="4" ry="2.5" fill="#f7ecb6" stroke="#dcc778" strokeWidth="0.6" />
          <ellipse cx={x} cy={y} rx="1.6" ry="0.9" fill="#ead98f" />
          <circle cx={x - 0.5} cy={y - 0.1} r="0.25" fill="#7a6a35" /><circle cx={x + 0.6} cy={y + 0.2} r="0.25" fill="#7a6a35" />
        </g>
      ))}
      {/* half a strawberry */}
      <path d="M45 26.8 q4.6 -0.4 5 3.2 q-2.6 3.4 -5.6 2.6 q-2.2 -3 0.6 -5.8 Z" fill={`url(#${u('straw')})`} />
      <path d="M45.6 28.5 q2.4 0 2.8 1.8 q-1.4 1.6 -2.8 1.2 Z" fill="#ffc2c2" opacity="0.8" />
      <path d="M44.6 26.9 l1.2 -1.6 l1 1.2 l1.4 -0.9" stroke="#3f8a3a" strokeWidth="0.8" fill="none" strokeLinecap="round" />
      {/* a drizzle of condensed milk */}
      <path d="M17 24.5 q5 3.2 10 0 t10 0.6 t9 -0.4" stroke="#fffaf0" strokeWidth="1.4" strokeLinecap="round" fill="none" opacity="0.92" />
    </>
  ),
  icecream: (u) => (
    <>
      <defs>
        <Linear id={u('cone')} stops={[[0, '#b9772f'], [0.4, '#e8b064'], [1, '#a9672a']]} />
        <clipPath id={u('coneClip')}><path d="M20 32 L44 32 L32 61 Z" /></clipPath>
        <Radial id={u('straw')} stops={[[0, '#ffe3ea'], [0.6, '#f6a9bf'], [1, '#d7708f']]} />
        <Radial id={u('choc')} stops={[[0, '#a8775a'], [0.6, '#6d4129'], [1, '#43251a']]} />
        <Radial id={u('van')} stops={[[0, '#fffdf6'], [0.6, '#f7ead0'], [1, '#dcc49a']]} />
      </defs>
      <Shadow cy={61} rx={6} ry={1.5} o={0.25} />
      {/* a waffle cone */}
      <path d="M20 32 L44 32 L32 61 Z" fill={`url(#${u('cone')})`} />
      <g clipPath={`url(#${u('coneClip')})`} stroke="#94591f" strokeWidth="0.9" opacity="0.6">
        {Array.from({ length: 7 }, (_, i) => <path key={'a' + i} d={`M${14 + i * 5} 30 l16 32`} />)}
        {Array.from({ length: 7 }, (_, i) => <path key={'b' + i} d={`M${50 - i * 5} 30 l-16 32`} />)}
      </g>
      <path d="M19 30 L45 30 L44 34 L20 34 Z" fill="#d79b54" />
      <path d="M19 30 L45 30" stroke="#f3cd8e" strokeWidth="0.8" />
      {/* three scoops, melting a little at the rim */}
      <circle cx="24.5" cy="26" r="8.6" fill={`url(#${u('straw')})`} />
      <path d="M16.5 28.5 q1 4 3 3 q1.2 3.5 3 1.8 q1.8 2.6 3 0.4 q2 1.4 3 -1.2 L29 28 Z" fill="#ef9cb4" />
      <circle cx="39.5" cy="26" r="8.6" fill={`url(#${u('choc')})`} />
      <path d="M35 28 q1 3.2 2.6 1.8 q1.4 3.4 3 1.2 q1.6 2.2 2.8 -0.2 q1.4 1 2.2 -1.4 L47.6 28 Z" fill="#5d3622" />
      <circle cx="32" cy="15.5" r="8.8" fill={`url(#${u('van')})`} />
      <path d="M24.5 18.5 q1.2 3 2.8 1.6 q1.4 2.6 3.2 0.8 q1.8 2.4 3.4 0 q1.6 1.6 2.8 -0.6 q1.4 0.8 2.2 -1.6" fill="#f1e2c2" />
      {/* vanilla bean flecks, scattered fine */}
      <g fill="#6b4a2e" opacity="0.55">
        {[[27.2, 15.4], [30.6, 10.2], [33.8, 13.8], [36.4, 16.6], [29.4, 19.2], [37.6, 11.8], [25.8, 12.4], [32.4, 18.6], [35, 9.4], [31.2, 15.6]].map(([x, y], i) => <ellipse key={i} cx={x} cy={y} rx="0.32" ry="0.18" transform={`rotate(${i * 37} ${x} ${y})`} />)}
      </g>
      <g fill="#fff" opacity="0.65"><ellipse cx="28.5" cy="11" rx="2.2" ry="1.2" /><ellipse cx="21.5" cy="22.5" rx="1.8" ry="1" /><ellipse cx="36.5" cy="22.5" rx="1.6" ry="0.9" opacity="0.5" /></g>
      {/* a sprig of mint */}
      <path d="M32 7.4 q-4.5 -3 -6 -6 q4.6 0.6 6 6 Z" fill="#3f9c4a" />
      <path d="M32.4 7.4 q3.4 -3.6 7 -4.4 q-1.8 4.2 -7 4.4 Z" fill="#4fb35a" />
      <path d="M32 7.2 q-2.6 -2.4 -5 -5 M32.6 7.2 q2.8 -2.2 5.6 -3.6" stroke="#2c6e34" strokeWidth="0.4" fill="none" />
    </>
  ),
  parcel: (u) => (
    <>
      <defs>
        <Linear id={u('amber')} stops={[[0, '#7a330a'], [0.18, '#c4691f'], [0.32, '#f0ae62'], [0.5, '#d07a2a'], [0.85, '#9a4512'], [1, '#6c2c08']]} />
        <Linear id={u('cap')} stops={[[0, '#c9ced1'], [0.3, '#ffffff'], [0.7, '#eef0f1'], [1, '#b5bbbf']]} />
        <Linear id={u('foil')} y stops={[[0, '#eef1f3'], [1, '#c4cbd1']]} />
      </defs>
      <Shadow cx={33} cy={59} rx={20} ry={2.6} />
      {/* a blister pack leaning behind the bottle */}
      <g transform="rotate(14 46 42)">
        <rect x="35" y="27" width="20" height="29" rx="2" fill={`url(#${u('foil')})`} stroke="#aab3ba" strokeWidth="0.5" />
        {[[41, 33], [49, 33], [41, 41], [49, 41], [41, 49], [49, 49]].map(([x, y], i) => (
          <g key={i}>
            <ellipse cx={x} cy={y} rx="3.2" ry="2.6" fill="#fdfdfd" stroke="#b9c2c9" strokeWidth="0.5" />
            {i !== 4 && <ellipse cx={x} cy={y} rx="2.1" ry="1.5" fill={i % 2 ? '#7fb2e5' : '#ffffff'} stroke="#c9d2d9" strokeWidth="0.3" />}
          </g>
        ))}
      </g>
      {/* the amber bottle */}
      <rect x="18" y="14" width="22" height="6" rx="1" fill="#8b4011" />
      <rect x="13" y="18" width="32" height="40" rx="5.5" fill={`url(#${u('amber')})`} />
      {/* its label */}
      <rect x="13" y="27" width="32" height="21" fill="#fbfbf8" />
      <rect x="13" y="27" width="32" height="2.4" fill="#1d9b55" />
      <rect x="13" y="27" width="32" height="21" fill="#000" opacity="0.06" />
      <path d="M19 33.5 h3.2 v3.2 h3.2 v3.2 h-3.2 v3.2 h-3.2 v-3.2 h-3.2 v-3.2 h3.2 Z" fill="#1d9b55" transform="translate(1.2 -0.6)" />
      <g fill="#9aa0a4"><rect x="29" y="33" width="12" height="1.4" rx="0.7" /><rect x="29" y="36.4" width="9" height="1.2" rx="0.6" /><rect x="29" y="39.6" width="11" height="1.2" rx="0.6" /><rect x="29" y="42.8" width="7" height="1.2" rx="0.6" /></g>
      <rect x="16" y="20" width="3.2" height="36" rx="1.6" fill="#fff" opacity="0.28" />
      {/* a white child-proof cap, ridged */}
      <rect x="15.5" y="4" width="27" height="11.5" rx="2.4" fill={`url(#${u('cap')})`} />
      <g stroke="#aeb4b8" strokeWidth="0.6">{Array.from({ length: 11 }, (_, i) => <path key={i} d={`M${18 + i * 2.2} 5.5 v8.5`} />)}</g>
      <rect x="15.5" y="4" width="27" height="2" rx="1" fill="#fff" />
    </>
  ),
  groceries: (u) => (
    <>
      <defs>
        <Linear id={u('bag')} stops={[[0, '#c69356'], [0.35, '#e0b77e'], [0.75, '#cfa065'], [1, '#a9773f']]} />
        <Linear id={u('bread')} x1={0} y1={0} x2={1} y2={1} stops={[[0, '#f0c37b'], [0.6, '#cf8f42'], [1, '#a5662a']]} />
        <Radial id={u('tomato')} stops={[[0, '#ff7a63'], [0.6, '#e0352a'], [1, '#a11f18']]} />
        <Radial id={u('orange')} stops={[[0, '#ffc66b'], [0.6, '#f59325'], [1, '#c66a10']]} />
        <Linear id={u('leaf')} y stops={[[0, '#7fd06d'], [1, '#2e7a33']]} />
      </defs>
      <Shadow cy={59} rx={23} ry={3} />
      {/* what's sticking out: a baguette, greens, a tomato and an orange */}
      <g transform="rotate(24 41 14)">
        <rect x="37" y="-2" width="8.4" height="30" rx="4.2" fill={`url(#${u('bread')})`} />
        <path d="M39 4 l4 -2 M39 10 l4 -2 M39 16 l4 -2" stroke="#f7dca8" strokeWidth="1.3" strokeLinecap="round" />
      </g>
      <path d="M17 26 q-6 -10 1 -18 q4.5 8 1 18 Z" fill={`url(#${u('leaf')})`} />
      <path d="M22 26 q0 -13 8.5 -16 q-1 9 -6 16 Z" fill={`url(#${u('leaf')})`} />
      <path d="M18 24 q-1.6 -7 0 -13 M23.5 24 q2 -7 5.6 -11" stroke="#bfeaa8" strokeWidth="0.6" fill="none" />
      <circle cx="30.5" cy="22.5" r="6" fill={`url(#${u('tomato')})`} />
      <path d="M28.6 17.2 l1.9 1.3 l1.9 -1.3 l-0.7 2 l1.6 0.6 h-5.6 l1.6 -0.6 Z" fill="#3d7d2f" />
      <circle cx="38" cy="24" r="5.6" fill={`url(#${u('orange')})`} />
      <ellipse cx="36.4" cy="22.2" rx="1.6" ry="1" fill="#fff" opacity="0.45" />
      <ellipse cx="28.6" cy="20.6" rx="1.6" ry="0.9" fill="#fff" opacity="0.45" />
      {/* a kraft paper bag, a serrated top, the gusset in shade */}
      <path d="M12 26 L52 26 L49 58 L15 58 Z" fill={`url(#${u('bag')})`} />
      <path d="M44.5 26 L52 26 L49 58 L42.5 58 Z" fill="#8a5d2c" opacity="0.32" />
      <path d={`M12 26 ${Array.from({ length: 20 }, (_, i) => `L${14 + i * 2} ${i % 2 ? 26 : 24.8}`).join(' ')} L52 26 L51.6 29.4 L12.4 29.4 Z`} fill="#e7c48e" />
      <path d="M20 35 l3 9 M33 40 l-2 10 M40 33 l2.4 7" stroke="#8a5d2c" strokeWidth="0.6" opacity="0.3" />
      {/* the market's printed band and leaf mark */}
      <path d="M14.2 41 L49.9 41 L49.6 44.6 L14.5 44.6 Z" fill="#2f7a3a" opacity="0.75" />
      <path d="M20 39.2 q2.2 -4 5.6 -3.6 q-0.8 3.6 -5.6 3.6 Z" fill="#2f7a3a" opacity="0.75" />
    </>
  ),
}

/** The picture for `kind` (cargoIconKind()), `size` pixels square. */
export default function CargoIcon({ kind, size = 64 }) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '')
  const draw = ICONS[kind] || ICONS.parcel
  return (
    <svg viewBox="0 0 64 64" width={size} height={size} aria-hidden="true">
      {draw((name) => `ci${uid}${name}`)}
    </svg>
  )
}
