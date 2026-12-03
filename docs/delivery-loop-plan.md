# Delivery loop: implementation plan

Step 2 of the roadmap. This plan is written for an implementing agent (Codex) and a reviewer
(Claude / Julian). It is deliberately specific: file names, data shapes, formulas and starting
numbers are given so the work can proceed without design decisions. Where something is a
judgement call, it says so and gives a default.

**Read first:** `CLAUDE.md` (architecture and conventions, all of it applies), then this plan
top to bottom before writing code. Background on the original design: `../delivery-game/DESIGN.md`,
sections "The game" and "Cargo damage model" (that project designed the cargo idea but never
implemented it; nothing there needs porting).

---

## 0. Ground rules for the implementer

- Work on a branch: `git checkout -b delivery-loop` from `main`. Commit at the end of each phase
  below with a clear message. **Do not push, do not merge to main**; the reviewer does that.
- Dev server: `npx vite --port 5180 --strictPort` (port 5180 is this project's; never 5173).
- `npm test` must pass at the end of every phase. Add tests as specified; keep them in Node
  (no three.js, no DOM) by keeping the logic in plain-data modules.
- Conventions from `CLAUDE.md` that matter most here:
  - Game state is one mutable object (`game` in `src/game.js`). **No per-frame values in React
    state.** The HUD reads `game` on rAF and re-renders on its existing ~12 Hz tick.
  - **Gameplay runs in the fixed 60 Hz step** (`Rider.step` loop in `src/Bike.jsx`), not in
    per-frame render code. Cargo damage, triggers and timers belong in the fixed step.
  - Seeded RNG (`mulberry32` in `src/world/terrain.js`). Never call the shared `rand`. Never add
    or remove `rnd()` calls inside the existing planners (`buildings.js`, `streetProps.js`,
    `coast.js`, `parks.js`): that reshuffles the whole city. Use your own streams.
  - Moving things don't `castShadow`. New scenery goes through instancing.
  - Comments: plain English, explain the why, match the existing file-header style.
  - Update `CLAUDE.md` (Architecture section + Ideas list) in the last phase.
- Don't reformat or restructure unrelated code. Don't change the city layout, bike handling,
  or visuals except where this plan says so.
- If something in this plan turns out to be wrong against the real code, prefer the code's
  reality, make the smallest sensible adjustment, and leave a short note in the final summary.

---

## 1. What we're building (player's view)

1. Title screen gets two buttons: **Start shift** (primary) and **Free ride** (secondary). Free
   ride is today's behaviour, unchanged.
2. In a shift, an **order board** shows 3 offers (bottom-left on desktop; a tappable sheet on
   touch). Each offer: shop name, what it is (cargo kind with an icon/colour), destination
   building + street, distance, estimated pay. Keys **1 / 2 / 3** accept; offers refresh every
   45 s or when one is accepted.
3. Accepting sets a target: the shop. A **marker** stands in the street in front of the shop (a
   glowing ring on the road plus a tall soft beam), the **minimap** shows it, and a **guide
   arrow** at the top of the screen points toward it with the distance.
4. Stop inside the ring (speed below ~1.5 m/s) and hold for ~1.2 s (a progress ring fills):
   **picked up**. The target switches to the destination building's lobby.
5. Ride there. How you ride damages the cargo according to its kind (soup hates landings and hard
   braking, drinks hate hard cornering, pizza hates leaning, açaí melts with time). The active
   order card shows a **condition bar** and a **timer against par time**.
6. Stop in the ring at the lobby, hold ~1.2 s: **delivered**. A **results card** shows time vs
   par, condition, base pay + tip = total, and 1–5 stars. Earnings and delivery count update.
   Then the order board comes back.
7. If cargo condition hits 0 the order **fails** (ruined); a fail card shows, R$ 0, 1 star.
   Players can also **cancel** an active order (key **X**, small penalty).
8. Earnings, deliveries and best stars persist in `localStorage` (needed for unlockables later).
   Esc in a shift goes to the title, which then offers **Resume shift** / **End shift**; End
   shift shows a shift summary.

Out of scope for this step (they're on the Ideas list): traffic, crashes, fines for red lights,
unlock shop, multiple orders at once, night shift, daily challenge, upgrades, the sport bike.
But design the data so they slot in (see §12).

---

## 2. Architecture overview

New folder `src/delivery/`:

| File | Kind | Purpose |
| --- | --- | --- |
| `spots.js` | pure, tested | Builds the list of pickup and drop-off spots from the city plan |
| `cargo.js` | pure, tested | Cargo kinds, per-step damage `stepCargo()` |
| `pay.js` | pure, tested | `computePay()`, `parTime()`, `stars()` |
| `orders.js` | pure, tested | Generates offers from spots with a seeded stream |
| `route.js` | pure, tested | Route distance (Phase 8: path for guidance) |
| `delivery.js` | pure, tested | The shift state machine: `createShift()`, `stepShift()` |
| `tuning.js` | pure | Every delivery number in one place |
| `progress.js` | browser | Load/save persistent progress in `localStorage` |
| `deliveryWorld.js` | registry | Module-level holder for spots + streets, set by `City.jsx` |
| `DeliveryMarkers.jsx` | R3F | Target ring + beam in the world |
| `*.test.js` | tests | One per pure module |

Changes to existing files:

- `src/world/buildings.js`: give lobby storefronts their building-name slot and kerb distance
  (§3.1). **Must not change the RNG sequence.**
- `src/world/City.jsx`: after planning, build spots and register them (`setDeliveryWorld`).
- `src/bike/rider.js`: publish a per-step `sample` for the cargo model (§4.1).
- `src/Bike.jsx`: call `stepShift()` inside the fixed-step loop; teleport/respawn hooks.
- `src/game.js`: `game.mode` (`free` | `shift`), `game.shift` (the shift state), `startShift()`,
  `endShift()`.
- `src/ui/HUD.jsx` (+ `src/styles.css`): title buttons, order board, active order card, guide
  arrow, minimap marker, results/fail/summary cards, touch versions.
- `src/App.jsx`: render `<DeliveryMarkers />` inside the Canvas.

Data flow per fixed step (60 Hz), in `Bike.jsx`:

```
rider.step(STEP, input)                     // existing
if (game.mode === 'shift')
  stepShift(game.shift, { dt: STEP, pos, sample: rider.sample, now }, world)   // new
```

The HUD and markers only *read* `game.shift`.

---

## 3. Phase 1: delivery spots (pure data)

### 3.1 Prerequisite change in `buildings.js` (lobbies)

Today, `entrance()` pushes the lobby storefront with `slot: -1` and then, separately, pushes the
building name into `out.names` with `slot: Math.floor(rnd() * BUILDING_NAMES.length)`. The
delivery system needs to know which name belongs to which lobby, and the lobby's kerb distance.

Change it to keep the RNG order identical:

```js
const lobbyEntry = { x: lobby.x, ..., kind: SHOP_KIND.lobby, closed: false, depth: ..., seed: rnd(), slot: -1 }
out.storefronts.push(lobbyEntry)
...
// the name: evaluate pick() BEFORE rnd() exactly as the object literal did
const letters = pick(rnd, LETTERS)
const nameSlot = Math.floor(rnd() * BUILDING_NAMES.length)
out.names.push({ x: name.x, ..., c: letters, slot: nameSlot })
lobbyEntry.name = nameSlot
lobbyEntry.kerb = (b.walk ?? SIDEWALK) + (b.inset ? GROUND_INSET : 0)
```

(Object-literal properties evaluate in source order: `c: pick(rnd, LETTERS)` runs before
`slot: ...rnd()`. Preserve that order.)

Also check whether the rotated seafront buildings (`b.ry`) create their storefronts through a
different path. `planDetails` plans rotated buildings about the origin and then rotates them.
Make sure `name` and `kerb` survive that rotation step. `kerb` is a distance, so it doesn't rotate.

**Verification (required):** before the change, write a throwaway script that prints a hash of
`JSON.stringify(planDetails(planCity().buildings))` minus the new fields. Run it after the change
and confirm the hash is identical once you strip `name`/`kerb`. Mention this in the commit
message. Existing `buildings.test.js` must still pass.

### 3.2 `src/delivery/spots.js`

```js
/**
 * planSpots({ details, streets, districtAt }) -> { pickups: Spot[], dropoffs: Spot[] }
 *
 * Spot = {
 *   id: string,            // stable: 'p:<index>' / 'd:<index>' by order in details.storefronts
 *   kind: 'pickup' | 'dropoff',
 *   name: string,          // shop sign name (SHOPS[slot][0]) or building name (BUILDING_NAMES[name])
 *   shopKind?: number,     // SHOP_KIND value (pickups)
 *   cargo?: string,        // cargo kind key (pickups), see §4.2
 *   street: string,        // name of the street it fronts (streetNames() from streetSigns.js)
 *   district: string,      // districtAt(x, z)
 *   door: { x, z },        // the storefront centre (on the building face)
 *   stop: { x, z },        // where the bike stops: out from the door, at the kerb edge of the road
 *   facing: number,        // ry of the storefront (its outward normal is (sin ry, cos ry))
 * }
 */
```

**Pickups:** storefronts with `!closed` and a sign whose name maps to a cargo kind (table in §4.2).
That means bars, bakeries, juice bars, pizzerias, açaí, ice cream, pharmacies, some grocers. Skip
salons, fashion and stores.

**Drop-offs:** storefronts with `kind === SHOP_KIND.lobby` and a `name` (after §3.1).

**Stop point:** `door + normal * (kerb + 1.2)`, with `normal = (sin(facing), cos(facing))`. This puts
the stop 1.2 m into the road from the kerb, in the parking strip or near lane. Use `kerb ?? 3.4`.

**Filters** (each one tested):
- District in `ALLOWED_DISTRICTS = ['copacabana', 'ipanema', 'leblon', 'botafogo']` for now.
  Favelas and hills come later as an unlock (§12).
- The stop point is not inside a parked car or other solid. Spots are planned in Node, so don't
  depend on `collide.js`. Pass in the props' solids (`props.solids` from `planStreetProps`, plus
  `coast.solids`) and test the stop point against the rotated boxes, with a 1.0 m clearance. If it's
  blocked, slide the stop point ±2, ±4 m along the kerb (the storefront's tangent) and retry. If it's
  still blocked, drop the spot.
- At most one spot per storefront. Drop-offs must be at least 25 m apart (thin out dense rows
  deterministically: keep the first in storefront order).
- Expect roughly 300–1500 pickups and 400–2000 drop-offs. Log the counts once in dev.

**Street name:** for the stop point, find the nearest grid line. A north–south line is at
`x = CITY.x0 + c * CITY.cell` and an east–west line at `z = CITY.z0 + r * CITY.cell`. Use whichever is
closer, and its name from `streetNames(streets)` (`src/world/streetSigns.js`). For the seafront
row, use the avenue's name: "Av. Atlântica" for Copacabana, "Av. Vieira Souto" for Ipanema,
"Av. Delfim Moreira" for Leblon. These are real avenue names, used only as street names on
addresses; that's fine. Detect seafront spots with `onSeafront(x, z, 6)` from `coast.js`, and pick
the span by `toCoast(...).t`.

**Tests (`spots.test.js`):** build the city plan the way `streetProps.test.js` does.
- Counts fall in the expected ranges.
- Every pickup has a known cargo kind, and every drop-off a building name.
- Every stop point is within 1 m of road distance from the kerb, outside every solid with 0.9 m
  clearance, and in an allowed district.
- Ids are unique and stable across two runs.
- Drop-offs are at least 25 m apart.

### 3.3 Registry `src/delivery/deliveryWorld.js`

```js
let world = null
export const setDeliveryWorld = (w) => { world = w }   // { pickups, dropoffs, streets }
export const deliveryWorld = () => world
```

In `City.jsx` `buildCity()`, after `planCoast`, call
`setDeliveryWorld({ ...planSpots({ details, streets, districtAt, solids: [...props.solids, ...coast.solids] }), streets })`.
Planning must stay cheap; if it takes over about 60 ms, say so in the summary.

---

## 4. Phase 2: cargo and pay (pure sim)

### 4.1 The ride sample (`rider.js`)

At the end of `Rider.step`, fill a preallocated `this.sample`. Don't allocate per step.

```js
this.sample = {
  dt,                 // step length
  speed,              // m/s along heading (this.speed)
  accel,              // m/s², (speed - prevSpeed) / dt; negative is braking
  yawRate,            // rad/s, wrapped (heading - prevHeading) / dt
  lateral,            // m/s², |speed * yawRate|: cornering load
  lean,               // rad, this.lean (absolute value used by cargo)
  grounded,           // bool
  airtime,            // s, current airborne time (0 on the ground)
  landing,            // m/s downward impact on the step it touched down, else 0
  scrape,             // 0..1, wall contact this step (already computed as `scrape`)
}
```

`landing`: `telemetry.landing` is consumed by the audio (`takeLanding()`), so don't reuse it.
Set `this.sample.landing = fallSpeed` on the step where `!wasGrounded` and it lands, and 0 on
every other step. Wrap the heading delta into (−π, π]. Respawn/teleport must zero
`accel`/`yawRate` for one step, otherwise the jump reads as a huge impact. Keep `prevSpeed` and
`prevHeading` and reset them in `respawn()` and in the teleport path.

### 4.2 Cargo kinds (`cargo.js`, numbers in `tuning.js`)

Map from shop sign name (`SHOPS[slot][0]`) to cargo kind:

| Shop names | Cargo kind | Label shown | Hates |
| --- | --- | --- | --- |
| COMIDA A KILO, LANCHONETE DA TIA, PASTELARIA, PADARIA, CAFÉ DA ESQUINA, TAPIOCARIA, CHURRASQUINHO | `fragile` | "Marmita" / "Lanche" | landings, hard braking, wall hits |
| SUCOS NATURAIS, BAR DO ZECA, BOTEQUIM, ÁGUA DE COCO | `drinks` | "Bebidas" | hard cornering (lateral g), hard braking |
| PIZZARIA | `pizza` | "Pizza" | leaning (it slides in the box), landings |
| AÇAÍ, SORVETERIA | `frozen` | "Açaí" / "Sorvete" | time (melts), a little heat from landings |
| FARMÁCIA, DROGARIA | `parcel` | "Remédios" | almost nothing; tight par time |
| MERCADINHO, HORTIFRUTI, AÇOUGUE | `groceries` | "Compras" | landings (eggs), mild |

`stepCargo(state, sample, spec) -> state` (returns a new object; or mutates a passed state if you
prefer, but tests must be deterministic). `state = { condition: 1, elapsed: 0, events: [] }`. Each
damage source subtracts from `condition` and clamps to [0, 1]. Record notable hits (≥ 0.04 in one
event) into `events` as `{ t, what, amount }` for the results card: "Hard landing −12%".

Starting numbers (all in `tuning.js`; expect to tune):

```js
export const CARGO = {
  fragile:   { landing: { above: 1.5, per: 0.10 },    // per m/s of impact above 1.5
               brake:   { above: 7.0, per: 0.006 },   // per (m/s² above 7) per second
               scrape:  { per: 0.03 },                // per (scrape × m/s) per second
               melt: null, lean: null, lateral: null, par: 1.0 },
  drinks:    { lateral: { above: 3.5, per: 0.025 },   // per (m/s² above) per second
               brake:   { above: 6.0, per: 0.010 },
               landing: { above: 1.0, per: 0.06 },
               scrape:  { per: 0.02 }, par: 1.0 },
  pizza:     { lean:    { above: 0.30, per: 0.50 },   // per (rad above) per second
               landing: { above: 2.0, per: 0.05 },
               scrape:  { per: 0.02 }, par: 1.0 },
  frozen:    { melt:    { rate: 0.0015, lateRate: 0.02 }, // per second before / after par time
               landing: { above: 2.5, per: 0.03 }, par: 0.9 },
  parcel:    { scrape:  { per: 0.01 }, par: 0.75 },   // par multiplier: tighter
  groceries: { landing: { above: 2.0, per: 0.06 }, scrape: { per: 0.015 }, par: 1.1 },
}
```

Rules: `brake` uses `max(0, -accel)` and applies only while grounded. `lateral` and `lean` apply only while
grounded. `landing` applies once per landing (`sample.landing > 0`). `scrape` uses `scrape * |speed|`.
`melt` uses `elapsed` against the order's par time, which is passed in: `stepCargo(state, sample, spec, { par })`.

**Tests (`cargo.test.js`):**
- A smooth ride (speed 8, accel 0, lean 0.1, no landings, 60 s) keeps fragile, drinks, pizza,
  parcel and groceries above 0.98.
- One 4 m/s landing costs fragile about 0.25 and parcel nothing.
- Sustained 0.6 rad lean for 3 s costs pizza ~0.45; drinks with lateral 6 m/s² for 3 s costs ~0.19.
- Frozen loses little before par and fast after.
- Condition never leaves [0, 1].
- Same inputs give the same output.

### 4.3 Pay (`pay.js`)

Route distance `d` (m) comes from `route.js` (§6; Phase 2 can use the fallback there).

```js
parTime(d, cargo)  = (d / 8.5 + 25) * CARGO[cargo].par     // seconds; 8.5 m/s ≈ 30 km/h average, 25 s for stops
basePay(d)         = max(7, 5 + 2.4 * d / 1000)            // R$, d is pickup→drop-off route distance
approachPay(d0)    = 0.8 * d0 / 1000                       // R$ for the ride to the pickup (d0 = rider→pickup)
timeScore(t, par)  = t <= par ? 1 : clamp(1 - (t - par) / par, 0, 1)
tip                = 8 * condition² * timeScore            // R$
total              = condition <= 0 ? 0 : round2(basePay + approachPay + tip)
stars              = condition <= 0 ? 1 : clamp(1 + round(4 * (0.6 * condition + 0.4 * timeScore)), 1, 5)
```

Show money as `R$ 12,40` (pt-BR format: `toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })`).

Tests: monotonic in distance, tip falls with time and condition, ruined cargo pays 0 and rates 1
star, a perfect fast delivery rates 5 stars, formatting round-trips.

---

## 5. Phase 3: orders and the shift state machine

### 5.1 Offers (`orders.js`)

`makeOffers(world, riderPos, rnd, count = 3, excludeIds) -> Offer[]`

```js
Offer = { id, pickup: Spot, dropoff: Spot, cargo, routeToPickup, route, par, estPay }
```

- Pickup: random pickup with straight-line distance from the rider in [120, 700] m (widen to
  1200 m if fewer than `count` qualify).
- Drop-off: random drop-off with straight-line distance from the pickup in [300, 1600] m, not the
  same building.
- Distances come from `route.js` `routeDistance(a, b)`.
- `estPay` = `basePay + approachPay + tip(condition 1, timeScore 1)`, shown as "up to".
- The stream is `mulberry32(seed)`, where the seed comes from the shift seed plus an offer counter.
  Same shift seed means the same offers, which is good for tests and for a future daily challenge.
- Offers are distinct: different pickups, and no excluded ids.

### 5.2 Shift state (`delivery.js`)

```js
createShift(seed) -> Shift
Shift = {
  seed, phase: 'offers' | 'toPickup' | 'loading' | 'toDropoff' | 'handover' | 'result',
  offers: Offer[], offersAge: 0,          // seconds since offers were made
  order: null | ActiveOrder,
  result: null | Result,                   // last result, shown on the card
  earnings: 0, deliveries: 0, failed: 0, starsSum: 0,
  hold: 0,                                 // seconds held stopped inside a ring (loading/handover progress)
  clock: 0,                                // shift seconds
  counter: 0,                              // for offer seeds
}
ActiveOrder = { offer, cargo: CargoState, startedAt, pickedAt, target: 'pickup' | 'dropoff' }
Result = { offer, ok, time, par, condition, base, approach, tip, total, stars, events }
```

`stepShift(shift, { dt, pos, sample }, world)` drives it all and returns nothing (mutates the
shift). Transitions:

| From | Condition | To | Side effects |
| --- | --- | --- | --- |
| offers | `offersAge > 45` | offers | regenerate offers (exclude current ids) |
| offers | `acceptOffer(shift, i)` (called from UI/keys) | toPickup | `order` created, `startedAt = clock` |
| toPickup | inside pickup ring (dist(pos, stop) < 3.0) **and** \|speed\| < 1.5 | loading | `hold = 0` |
| loading | still inside and slow, `hold += dt` reaches 1.2 | toDropoff | `pickedAt = clock`, cargo state reset to fresh, message "Pedido coletado!" |
| loading | leaves the ring or speeds up | toPickup | `hold = 0` |
| toDropoff | every step | toDropoff | `stepCargo(...)`; if condition hits 0, go to result with ok: false |
| toDropoff | inside drop-off ring and slow | handover | `hold = 0` |
| handover | `hold` reaches 1.2 | result (ok) | compute pay, add to totals, message "Entregue!" |
| handover | leaves or speeds up | toDropoff | |
| result | `dismissResult(shift)` (key Enter/Space, a tap, or 6 s) | offers | new offers |
| toPickup / toDropoff | `cancelOrder(shift)` (key X) | offers | penalty R$ 2 (earnings can't go below 0), `failed++` |

Cargo only takes damage between pickup and drop-off. Rings: radius 3.0 m, measured on x/z.

`game.shift` holds this object. Expose `acceptOffer`, `cancelOrder` and `dismissResult` for the
HUD.

**Tests (`delivery.test.js`):** use a tiny synthetic world with one pickup and one drop-off, and
scripted positions and samples.
- Full happy path: offers, accept, drive in, stop, hold, picked, drive (with a hard landing), stop,
  hold, result. The totals update, and the landing appears in `result.events`.
- Hold progress resets when you roll out of the ring.
- Ruined cargo fails the order.
- Offers refresh after 45 s.
- Cancel applies the penalty, floored at 0.
- Same seed and same inputs give the same results.

---

## 6. Route distance (`route.js`)

**Phase 3 (required):** `routeDistance(a, b)` = Manhattan distance on the grid, the city's streets
being axis-aligned: `|dx| + |dz|`, times 1.08 for detours. For spots on the seafront avenue, use
straight-line distance times 1.15 when both are on the seafront. Simple, deterministic, and good
enough for pay and par.

**Phase 8 (stretch, see §11):** real routing on the street graph for guidance.

---

## 7. Phase 4: wiring into the game

### 7.1 `game.js`

```js
game.mode = 'free'          // 'free' | 'shift'
game.shift = null           // Shift while in a shift (kept when paused at the title)
export function startShift() { game.mode = 'shift'; game.shift = createShift(seedFromTime()); /* like startRide */ }
export function resumeShift() { game.mode = 'shift'; game.phase = 'riding' }
export function endShift()  { saveProgress(game.shift); game.mode = 'free'; game.summary = summarize(game.shift); game.shift = null }
```

`startRide()` (Free ride) sets `game.mode = 'free'`. If a shift is in progress, Free ride asks
for confirmation first (it would end the shift). Default: the title shows **Resume shift** and
**End shift** while a shift exists, and Free ride is hidden until it ends.

Seed: `Date.now() >>> 0` for a normal shift. Allow `?seed=123` in the URL for testing.

### 7.2 `Bike.jsx` (fixed step)

Inside the existing `while (s.acc >= STEP)` loop, after `rider.step(STEP, s.input)`:

```js
if (game.mode === 'shift' && game.shift) stepShift(game.shift, { dt: STEP, pos: rider.pose /* or rider x/z */, sample: rider.sample }, deliveryWorld())
```

Use the simulation position (rider x/z after the step), not the interpolated render pose.

Respawn (R) during an order keeps the order. Add `RESPAWN_PENALTY = 1` R$ to the order's
deductions and a 5 s time penalty, then message "Guincho: −R$ 1,00". The rider goes back to the
spawn, which can be far away. This is acceptable for now, and "respawn at last safe spot" is on
the Ideas list.

### 7.3 Debug helpers (dev only, `import.meta.env.DEV`)

- `__delivery.world`: the spots.
- `__delivery.goTarget()`: teleport near the current target's stop point, facing the door, using
  `game.teleport`.
- `__delivery.accept(i)`, `__delivery.fastForward(seconds)`.

The reviewer will use these.

---

## 8. Phase 5: markers in the world (`DeliveryMarkers.jsx`)

Rendered inside the Canvas (add to `App.jsx` next to `<Bike />`). It reads `game.shift` every frame
in `useFrame` and shows only the current target:

- **Ground ring** at the stop point: a flat `RingGeometry(2.6, 3.0, 48)` lying on the ground
  (`heightAt` + 0.05, or `groundAt`), additive, `depthWrite: false`, `toneMapped: false`. Green
  `#33e07a` for pickup, blue `#3aa0ff` for drop-off. It pulses: opacity 0.55 + 0.25 sin(3t).
  While holding, an inner fill disc grows with `hold / 1.2`.
- **Beam:** an open `CylinderGeometry(0.6, 0.6, 40, 16, 1, true)` from the ground up, with a
  vertical alpha gradient in a small ShaderMaterial (bright at the bottom, fading by 40 m),
  additive, same colour. It must be visible from a few hundred metres over the rooftops; that's
  its job. It fades out when the rider is within 15 m so it doesn't fill the screen.
- **Door highlight** (nice to have): a soft quad on the storefront or lobby glass, the same colour.
- No shadows. Two or three draw calls at most. Nothing when not in a shift or in the `offers`
  phase.

---

## 9. Phase 6: HUD (`HUD.jsx`, `styles.css`)

Match the existing HUD look: same fonts, the dark translucent panels like `.gauges`, the same
corner radius. Read `game.shift` in render (it re-renders on the existing tick). Desktop and
touch (`touch-ui` class) both matter: everything must be usable with taps and not overlap the
touch controls.

1. **Title card**
   - No shift: **Start shift** is primary; its subtitle is "deliveries · earn R$". **Free ride** is
     secondary.
   - Shift in progress: **Resume shift** and **End shift**.
   - Under the buttons: lifetime "R$ total · N deliveries" from `progress.js`.
   - Remove "deliveries coming soon".
   - After End shift: a summary card (deliveries, failed, earnings, average stars, best delivery) and
     an OK button.
2. **Top-left status** (in a shift): "Turno · R$ 34,20 · 3 entregas". Keep the existing camera hint
   on desktop.
3. **Order board** (phase `offers`), bottom-left on desktop, above the touch controls on touch:
   three cards, each showing:
   - `[1]` and the shop name, with a cargo chip in its colour (fragile orange, drinks teal, pizza
     red, frozen purple, parcel grey, groceries green)
   - "→ EDIFÍCIO CORAL · R. das Acácias"
   - "1,8 km · até R$ 14,60"

   A thin bar shows the 45 s refresh. Keys 1–3, or tap a card.
4. **Active order card** (phases toPickup → handover), top-left under the status:
   - the step: "Coletar em PIZZARIA" or "Entregar em EDIFÍCIO CORAL"
   - the cargo chip and the condition bar (green to amber to red, with a quick shake animation when
     a hit lands, triggered by new entries in `cargo.events`)
   - the timer "1:42 / 2:30", red when over par
   - "X cancelar" on desktop, a Cancel button on touch
5. **Guide arrow**, top centre:
   - It rotates to point at the target relative to the bike's heading. Bearing = atan2 of
     (target − pos) in x/z, minus `game.heading`, using the same conventions as the minimap arrow
     code (forward is (sin h, cos h)).
   - Below it, the distance: "320 m", or "1,2 km" past 1000 m.
   - It hides inside 12 m, where the ring takes over.
6. **Minimap marker:** in `Minimap()`, draw the target as a filled circle (pickup green, drop-off
   blue) at its map position. If it's outside the circle, clamp it to the rim and draw it as a small
   triangle pointing outward. Phase 8 adds the route line.
7. **Loading/handover progress:** a circular progress ring at screen centre-bottom, above the
   gauges, while `hold > 0`, labelled "Coletando…" or "Entregando…".
8. **Result card**, centre:
   - "Entregue!" or "Pedido perdido" (fail)
   - stars
   - shop → building
   - time vs par
   - condition %
   - up to 3 worst `events`
   - "Base R$ 9,10 · Tip R$ 6,20 · **Total R$ 15,30**"

   "Enter / tap to continue". It auto-dismisses after 6 s.
9. **Messages:** reuse `game.message` / `messageT` for "Pedido coletado!", "Entregue!", "Guincho:
   −R$ 1,00" and "Pedido cancelado".

Language: the UI chrome stays in English like the rest of the game, but app-style
labels can be Portuguese for flavour (they're short and obvious in context): "Coletar", "Entregar",
"Entregue!", "Turno". Default: Portuguese for the order/result words listed in this plan, English
for everything else. If unsure, English is acceptable; the reviewer can adjust.

---

## 10. Phase 7: persistence (`progress.js`)

Key: `groundrunner-progress`. Shape (versioned for unlockables later):

```js
{ v: 1, earnings: 0, deliveries: 0, failed: 0, bestStars: 0, shifts: 0,
  unlocked: { bikes: ['cg'], paints: ['red'] } }   // unlocked is unused for now but reserved
```

- Load on startup with try/catch. Corrupt data falls back to defaults.
- Save after each delivery, each fail, and at end of shift.
- No server, no accounts.

---

## 11. Phase 8 (stretch): real route guidance

Only after Phases 1–7 are merged-quality. Build a graph:

- **Nodes:** the grid junctions `(c, r)` where `streets.arms` has any arm. Each node sits at the
  junction centre.
- **Edges:** between neighbouring junctions where `vEdges` / `hEdges` say a street exists. The
  weight is the length. Respect one-way: on an east–west street with `dir = +1`, the edge only goes
  east (follow `streets.ew[r].dir`). Make this a flag, `respectOneWay` (default **true**, since the
  game now shows one-way signs). Motoboys do ride against traffic, so a later "shortcuts and risk"
  feature can toggle it.
- **Seafront:** a chain of nodes along the avenue at each cross street's mouth (`plan.spans[*].openings`,
  `coastPoint(t, N.end)`), linked along the avenue (two-way, since the avenue has lanes both ways)
  and up each cross street to the nearest grid junction.
- **Snapping:** a spot connects to its nearest edge's two end nodes (project the stop point onto the
  segment).
- **Search:** A* with a straight-line heuristic, returning `{ distance, points: [{x, z}...] }`.
  Re-route when the rider is more than 25 m from the path, checked at most once a second, not
  every step.
- **Use it for:**
  - `routeDistance` (replace the Manhattan fallback)
  - a route polyline on the minimap (white, 3 px, under the marker)
  - the guide arrow pointing at the next path point at least 30 m ahead rather than straight at the
    target

**Tests:**
- Paths only use existing street edges.
- Paths respect one-way when the flag is on.
- Paths are never shorter than the straight line.
- A known pair has a stable distance.

---

## 12. Design hooks for later (don't implement, don't block)

- **Unlocks:** `progress.unlocked`; spot `district` gating (`ALLOWED_DISTRICTS` from progress
  later); the sport bike reads `progress.unlocked.bikes`.
- **Red-light fines:** the signal state is computable from `streetSigns.js` `SIGNAL` and each
  junction's offset (the same maths as the shader). Keep `stepShift` able to add `deductions[]`
  to an order (respawn already uses it).
- **Traffic / crashes:** `sample` can grow fields (for example `impact`) without changing
  `stepCargo`'s signature.
- **Daily challenge:** shifts are fully determined by the seed, so a date-based seed gives
  everyone the same orders.
- **Multiple orders / bigger box:** keep `order` a single object now, but don't hard-code
  "one order" assumptions in the HUD more than necessary.

---

## 13. Phase 9: polish, docs, verification

- **Sounds:** short synth chimes through the existing `AudioContext` in `bikeAudio.js` (add
  `playChime(kind)`): rising two notes on pickup, three notes on delivery, a low buzz on a
  fail and on big cargo hits. Respect `game.muted`. Keep it tiny; no audio files.
- **Tuning pass:** ride several orders of each cargo kind. Starting targets:
  - a careful ride delivers at ≥ 85% condition, 4–5 stars
  - a reckless ride with jumps and wall hits delivers soup under 50% or ruins it
  - frozen ruins if you take more than about 1.8× par
  - typical order R$ 8–20; a full 10-minute shift earns R$ 60–120

  Adjust `tuning.js` only.
- **Performance:** no measurable FPS change. The shift step is O(1) per step. Offers are generated
  at most every 45 s (pickup filtering over ~1000 spots is fine). Markers are 2–3 draw calls.
- **Docs:** add `src/delivery/` to `CLAUDE.md` Architecture (a paragraph in the existing style).
  Update the Roadmap line (step 2 done). In Ideas, remove the delivery-loop bullet and keep the
  later ideas. Update the title-screen controls list (1/2/3, X, Enter).
- **Acceptance checklist** (run it yourself and report results in the final summary):
  1. `npm test` passes. New tests exist for spots, cargo, pay, orders, delivery (and route if Phase 8).
  2. `npm run build` succeeds.
  3. Free ride behaves exactly as before: same spawn, no delivery UI.
  4. Start shift shows 3 offers. Accepting shows the marker, beam, arrow and minimap marker.
  5. Riding to the shop, stopping in the ring and holding picks up; the target switches.
  6. Delivering shows a correct result card. Totals update and persist across a reload.
  7. Each cargo kind reacts to its hazard (a sanity check with `__delivery` helpers and some
     deliberate bad riding).
  8. Cancel, respawn-during-order and ruined-cargo paths all work.
  9. Esc → title shows Resume / End shift. End shift shows the summary.
  10. Touch layout: the board, cards and buttons are usable and don't overlap the stick or the
      gas/brake buttons (check in Chrome devtools device mode).
  11. The city layout is unchanged: the hash check from §3.1, and `buildings.test.js` passes.

Final summary for the reviewer: what was done per phase, any deviations from this plan and why,
spot counts, tuning changes, known issues, and the commit list.

---

## 14. Suggested commit sequence

1. `Lobbies know their building name and kerb (RNG order unchanged)`
2. `Delivery spots: pickups at food shops, drop-offs at lobbies`
3. `Cargo kinds, damage model and pay`
4. `Orders and the shift state machine`
5. `Ride sample from the rider; shift runs in the fixed step`
6. `Delivery markers: ring and beam at the target`
7. `Delivery HUD: title buttons, order board, order card, guide arrow, minimap marker, results`
8. `Progress saved between sessions; shift summary`
9. (stretch) `Route guidance on the street graph`
10. `Delivery sounds, tuning, docs`
