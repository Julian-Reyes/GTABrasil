# GTA Brasil — visual and gameplay production plan

## Objective

Make the existing three.js browser game look and feel like a polished, distinctive Rio open world game. "AAA level" is the art and interaction target: here it means GTA V-like art direction at browser scale. That covers believable light and materials, grounded contact, readable human-scale detail and responsive animation. It does not mean a large studio's content volume across the whole map in one pass.

**What matters most** (the owner's priority): rich, realistic and extremely detailed visuals that look like the actual Rio de Janeiro. A Carioca should recognise the street from a screenshot: its paving, buildings, wiring, people, vehicles and light. Where a choice has to be made, spend effort on near-field realism and Rio-specific detail (see Rio authenticity) before breadth.

The order of work:
1. Build one production-quality vertical slice.
2. Prove its asset and performance pipeline.
3. Expand district by district.

The direction is decided (see Decisions):
- Realism first: real materials, light and detail; stylisation only where the frame budget forces it.
- Two editions: a hosted, streamed full edition and a procedural single-file lite edition.
- Free CC0 libraries, Mixamo, procedural generation and our own Blender scripts for art.
- High targets a modern GPU; the current MacBook is the minimum spec.

**First slice:** a contiguous ride from Posto 6 through the Copacabana waterfront toward Arpoador and the Forte de Copacabana. It includes:
- a street;
- a shop interior;
- pedestrians and traffic;
- motorcycle and on-foot play;
- one complete delivery or encounter.

Check it at golden hour and at night, in all three bike camera views and the on-foot camera, on desktop and on touch. If the current map makes a nearby route more suitable, record the chosen coordinates and the reason before implementation.

The slice is complete when it passes the visual rubric, the full gameplay route and the measured hardware targets below. It is then the production standard for every later district.

## Decisions

These are settled. Don't reopen them inside a package; raise a change here instead.

| Topic | Decision | Reason |
| --- | --- | --- |
| Art style | **Realism first.** Physically based materials, real proportions and light, and dense Rio-specific detail near the player. Stylisation (simplified forms, painted textures) only where the frame or download budget forces it, mostly at distance. | Updated 10 December 2026: the owner's priority is realistic, extremely detailed visuals that look like the real Rio. Realism is concentrated where the eye is (the first 50–150 m) and degrades gracefully beyond, which keeps it reachable in WebGL2 at browser download sizes. |
| Asset authoring | **Three routes, chosen per asset:**<br>• **Our own Blender scripts** (see P1, Offline asset authoring) for anything you could measure with a ruler: facade kit pieces, kiosks, street furniture, signs, vehicles, the Forte.<br>• **Mixamo** for characters and their animation.<br>• **Runtime procedural** (today's code) for the city's layout and everything the lite edition draws.<br>Image-to-3D generators (Tripo, Hunyuan3D and similar) only after their licence is checked and recorded. | Code-built assets are measurable, repeatable and free of licence questions. Blender adds bevels, real normals, baked occlusion and wear that runtime boxes can't. Generators are poor at measured shapes and their terms vary. |
| Delivery | **Two editions.**<br>• **Full:** hosted (Vercel or a CDN); compressed textures and models stream by region behind a loading screen.<br>• **Lite:** today's single self-contained HTML, procedural only. | The full edition can carry real textures, models and animation. The lite edition keeps the "one file, host anywhere" build and is the fallback when an asset fails. |
| Asset sources | **Free and procedural:**<br>• CC0 material and sky libraries (Poly Haven, ambientCG);<br>• Mixamo for character rigs and animation clips;<br>• much richer procedural generation for everything planned in code.<br>No paid or commissioned art in this plan. | No budget is required. Every asset's licence is recorded (rule 7). Mixamo's terms allow use in games; record each download. |
| Hardware | **High:** a modern GPU (Apple Silicon M1 or later, or an RTX 3060 class card) at 1080p, 60 fps.<br>**Minimum spec:** the AMD Radeon Pro 560 MacBook used in P0 (Low at 60 fps, Medium at 40 fps or more).<br>**Phone:** Low at 30 fps. | The P0 MacBook measured 22 fps on High today, so tuning High for it would cap the visuals. It stays the floor that Low and Medium must serve. |
| Renderer | **Stay on WebGL2** with the current React Three Fiber and postprocessing stack. Revisit WebGPU after P11. | 25 source files carry custom GLSL or `onBeforeCompile` patches (facades, terrain, water, clouds, people, trees, interiors). three's WebGPURenderer needs node materials, so moving means porting every shader, with no visual gain on its own. |
| Characters | **Skinned glTF** (one Mixamo-rigged base, outfit variants) for the courier, police and the nearest civilians. The crowd plays the **same clips baked into vertex-animation textures**, so it stays one InstancedMesh. | Real animation up close at a bounded cost. The crowd keeps the current instancing (`peopleMeshes.js` already poses every figure in its vertex shader from `aPose`). |
| Package IDs | P0–P13 keep their numbers; **P0b** is inserted after P0. | Existing reports in docs/revamp/ cite the IDs. |

Still open, to be recorded here once settled:
- The High reference machine (a modern GPU to measure High on).
- The supported phone (P0 needs one).

## Status

As of 10 December 2026.

| Package | Status | Remaining |
| --- | --- | --- |
| P0 Baseline and capture | **Done except mobile and still captures** | Mobile capture and the full still image set (day and night, including `hud=1`). |
| P0b Frame budget recovery | **Partly done.** Low runs at about 60 fps at 1280 × 633 on the P0 MacBook. The High DPR cap raised route performance from 23.6 to 33.2 fps. | The owner deferred GC hitches (live heap and allocation rate), the ParkedBikes LOD build stall, Medium measurement and dynamic resolution on 10 December 2026. Visual work can proceed. |
| P1–P12 | Not started | Existing lighting, water and gameplay predate this plan and aren't counted as finished upgrades. |
| P13.1 Cars | **Mostly done** (da862c8) | In: stealing, carjacking, handling, damage, running people down, police recognising the car. Same-route performance shows no regression.<br>Gaps:<br>• a touch handbrake, and the touch Get off / Ride button labelled for cars;<br>• deliveries made from a car, not yet tested;<br>• the courier seen getting in and out (they appear in the car);<br>• a car-driving performance scenario. |
| P13.2–P13.5 | Not started | |

## Current codebase: read this before implementing

This repository uses React Three Fiber (three 0.169, postprocessing 6, @react-three/postprocessing 2), not a bare WebGLRenderer app.

| Area | Current implementation | Required approach |
| --- | --- | --- |
| Renderer and effects | `src/App.jsx`: an R3F Canvas (`antialias: false`, `stencil: true`) and an EffectComposer with Bloom, Vignette, ACES filmic ToneMapping and SMAA. There is no ambient occlusion and no colour grading. `src/quality.js`: Auto / Low / Medium / High. Device pixel ratio is capped at 1 / 1.25 / 2; the shadow map is 2048 / 2048 / 4096, Basic or PCFSoft. | Tune and profile the existing pipeline. Add passes inside the one composer. Don't add a second composer or tone-map twice. |
| Light and atmosphere | `src/Lights.jsx`: one sun (DirectionalLight) and a hemisphere light; linear fog.<br>• One static shadow map, 1040 m across, centred on the player and snapped to whole texels: 0.25 m per texel on High, 0.5 m on Low and Medium.<br>• Redrawn only every 64 m of travel (`REDRAW_DIST`).<br>• Moving things (bike, cars, people) cast no shadow; they get blob or contact shadows. | A near shadow cascade for moving casters (P2) needs its own update policy. Keep the far map's redraw-on-move. |
| Reflections | `src/world/skyEnvironment.js` paints a small canvas sky, used only as the envMap of the bike and the cars. **There is no `scene.environment`.** The ~24 files of MeshStandardMaterial (buildings, terrain, seafront) get no image-based light, only the hemisphere light, which is a large part of why walls look flat and grey. | Image-based light from PMREM of the painted sky (P2), with the hemisphere light reduced to match. People use MeshLambertMaterial, which ignores image-based light: they change material in P6. |
| Shading | `flatShading` in 25 files. Most custom looks are MeshStandardMaterial patched with `onBeforeCompile`, so three's shadow and light chunks apply to them. Custom ShaderMaterials remain in fx, light pools, clouds, the Colombo, people, markers and interiors. | Smooth shading with creased normals on near-field geometry (P3–P6). Flat shading may stay on distant LODs. |
| Surfaces and water | `Terrain.jsx`, `coastMeshes.js`, `Water.jsx`: road, beach, wear, waves, foam, Fresnel and sun-glint shaders, all procedural (no bitmap textures). `weathering.js` is the shared wear library. | Improve the visible weaknesses. Preserve shoreline, lagoon and road-paint behaviour, and the coverage-antialiased lines. |
| World scale | Buildings, props, trees, cars, bikes and people use instancing, streaming, LODs or atlases (`src/world/`, `src/traffic/`, `src/people/`). Buildings are split into 1 km regions, with small parts hidden past `DETAIL_FAR` (700 m). | Preserve the planners and the streaming. Invest in near-field silhouettes, materials and placement. |
| Gameplay | Bike, on foot, delivery, combat, police, interiors, traffic, cars (`src/car/`, da862c8) and live radio work in their own `src/` folders. | Improve animation and feedback without casually rewriting simulation or removing a game mode. |
| Assets and build | No GLB, HDR or bitmap art is checked in. `vite.config.js` builds one HTML file with `vite-plugin-singlefile`: about 2.25 MB raw, 750 KB gzipped. three 0.169 already ships `KTX2Loader`, `GLTFLoader`, the meshopt decoder, the Basis transcoder and the `CSM` addon; `n8ao` is installed as a dependency of `@react-three/postprocessing`. | P1 adds the full edition's asset path without breaking the lite build. |

Baseline on 10 December 2026: `npm test` passes **286 tests** and `npm run build` passes. These prove logic and bundling, not runtime fps or image quality.

The P0 harness, view list, protocol and captures are in docs/revamp/ (see docs/revamp/README.md). On the P0 MacBook (AMD Radeon Pro 560, Chrome, 1280 × 633):

| Tier | FPS | p95 | p99 | Where |
| --- | --- | --- | --- | --- |
| High, device pixel ratio 2 | 22.0–22.5 | 55–56 ms | 94–106 ms | 8b41a92 |
| Low, device pixel ratio 1 | 44.2 | 27 ms | — | 8b41a92 |
| Both, after the car feature | no change | | | da862c8 |

Both tiers draw about 3.75 million triangles in about 390 draw calls.

## Visual gap analysis

From the P0 captures (`route-high-da862c8.png`, `copa-city-high-live-working.png`, `headless-smoke-copa-city-low.png`), ranked by visible gain per unit of work. Lighting comes first because it lifts every surface at once.

| # | Weakness | Fixed view(s) | Package | Expected effect |
| --- | --- | --- | --- | --- |
| 1 | Flat, grey ambient: no image-based light, no ambient occlusion. Shaded walls are one tone, and nothing darkens where walls meet the ground or balconies meet the facade. | copa-city, copa-street | P2 | Large: material response, exposure, grounding |
| 2 | Moving things cast no shadow (bike, rider, cars, people), and the static shadow is coarse near the camera (0.25–0.5 m per texel). | copa-bike, copa-traffic, copa-person | P2, P5 | Large: grounding |
| 3 | A lilac-grey cast and flat contrast. The road reads near black, the calçadão pure black and white. There's no grading per time of day and no aerial perspective, so distant towers don't recede. | route, copa-ocean | P2 | Large: colour and exposure, depth |
| 4 | Untextured ground: asphalt is a flat dark plane (its grain is too fine to read); the calçadão waves are vector-crisp, with no stones, joints or wear; kerbs are bare. | route, copa-street | P3 | Large: material response |
| 5 | Windows are flat dark rectangles, with no frame, recess, reflection, curtains or room behind. | copa-city, copa-street, night-street | P4 | Large: Rio specificity, realism |
| 6 | Buildings are boxes with slab balconies: no cornices, pilotis, frames, parapets or rooftop silhouettes at eye level, and the same module repeats. | copa-city, fort | P4 | Large: silhouette |
| 7 | Facets on hills, trees and props (`flatShading`). The Morro's grass is a flat green cone, and there's no grass or undergrowth anywhere. | arpoador, copa-city | P3 | Medium: silhouette, material |
| 8 | Blocky people with simple procedural poses; the crowd reads as tokens. | copa-person, route | P6 | Large: animation, life |
| 9 | No small-scale life on the ground: no tyre marks, stains, puddles, litter, leaves or sand blown onto the paving. | copa-street, route | P3 | Medium: grounding |
| 10 | Cars and the bike hold up comparatively well, but they have no interiors, simple glass and no visible damage. | copa-bike, copa-traffic | P5 | Medium |

Performance gap:
- High runs at 22 fps against a 60 target. Going from High to Low quarters the pixels but only doubles the frame rate, so pixel shading and the per-frame base cost (3.75 million triangles, CPU) both bind.
- The p99 of 94–106 ms points to hitches: the 4096 shadow map redrawn with the whole city every 64 m, and the streaming refills.
- **No package may add GPU cost until P0b has recovered a budget.**

## Rio authenticity

The goal is a street a Carioca recognises, not a generic tropical city. Realism here comes from many small, correct, local details at eye level, more than from any single rendering technique.

### References and measurements

Keep the reference library in `docs/revamp/reference/`:
- the owner's own photos, and links (not copies) to rights-cleared images such as Wikimedia Commons, each with its licence noted;
- a sheet of measured dimensions per item (stone size, kerb height, pole spacing, kiosk size), which becomes the item's `parts.json` for the Blender route (P1);
- Google Street View and Maps may be looked at for layout and proportion, but never traced, copied or shipped (their terms forbid it).

Photos only inform shapes, sizes and colours. A shipped texture is CC0 or made by us.

### Detail catalogue for the slice (Copacabana to Arpoador)

**Ground:**
- Pedra portuguesa: small hand-cut white limestone and black basalt stones of about 5–8 cm, set in sand. On the calçadão the waves run parallel to the beach. Include missing stones, sunken patches and concrete repairs.
- Granite kerbs, worn rounded and chipped.
- Storm drains (bueiros) with iron grates; manhole covers with generic stamped lettering.
- Sand drifting onto the paving at the beach accesses; wet patches under the beach showers; gum spots and stains.

**Buildings** (Copacabana's 1940s–70s apartment blocks):
- Pilotis, cobogó breeze-block walls, pastilhas (small glazed mosaic tiles on facades and columns), brise-soleil.
- Lobbies of marble or granite with the doorman's desk, behind iron grilles and fences with spear tips, often a guard booth (guarita).
- Window AC boxes with drip stains under them.
- Balconies glazed in later with mismatched aluminium frames; laundry and plants on the balconies.
- Black mould streaks down the upper facades from the humidity; salt-weathered paint on the seafront row.
- Rooftop water tanks and machine rooms; satellite dishes; the building's name in metal letters (already in).

**Street:**
- Overhead wiring (fiação): tangled bundles on concrete poles. Sparse on Avenida Atlântica, dense on the side streets.
- The orelhão (Brazil's shell-shaped public telephone, generic, no operator branding) and newsstands (bancas).
- Bus stops, and **city buses**, which are missing today and are a large part of Rio's street scene, plus Kombi-style vans.
- Yellow taxis with the blue band (already in), motoboys with delivery boxes (already in), the orange bike-share docks (already in).
- Parking and no-stopping signs in the Brazilian style, and red-and-white barriers.

**Beach:**
- Barracas with numbered flags, cangas, chairs and umbrellas in rental colours.
- Vendors with mate tanks and bags of biscuits (generic), queijo coalho grills with smoke, coconut carts.
- Altinha circles kicking a ball in the air, footvolley nets (in), lifeguard posts (in), showers (in).

**Nature:**
- Granite inselbergs (Pão de Açúcar, Dois Irmãos, the Pedra do Arpoador) with dark vertical water and lichen streaks and bromeliads in the cracks.
- Mata Atlântica on the hills as a dense, varied canopy, not one green.
- Almond trees (amendoeiras) dropping red and brown leaves onto the paving; palms with dead fronds hanging.

**People:**
- Rio's range of skin tones and builds.
- Beachwear in the streets (sunga, bikini, flip-flops), football shirts in generic colours with no club crests.
- Uniforms: building doormen, orange-clad street sweepers (generic), the Polícia Militar's colours for the police.

**Light and air:**
- A high, harsh tropical sun at midday, and golden hour going down behind Dois Irmãos.
- Sea-spray haze along the beach, and humidity bluing the mountains.
- At night, the mix of old sodium and new white LED street lights; lit kiosks and bars.

**Sound (P8):** buses, vendors calling their wares, samba from the bars, the surf.

### Rules

- Invent every shop, building, brand and vendor name, and web-check each one before shipping it (see rule 12). No real brand marks, club crests or utility logos.
- **The Carioca test:** at each look gate, show the fixed-view stills to someone who knows Rio and write down what reads wrong. Fix the worst item before adding new ones.

## Rendering technology roadmap

What each visual technique is, where it lands, what it may cost and what the lite edition does instead.
- Budgets are GPU milliseconds on the High reference machine at 1080p. Re-set them from P0b's per-pass measurements before implementing.
- "Lite" is the single-file edition. "Same" means the technique is code-only and ships in both editions, its cost scaled by tier.

| Technique | Package | Tiers | Budget (High) | Lite edition |
| --- | --- | --- | --- | --- |
| Dynamic resolution: the render scale follows frame time, in 0.1 steps changed at most every 2 s; the High pixel ratio is capped at 1.5 | P0b | Low, Medium, High | Saves | Same |
| Shadow redraw spread over frames, or fewer casters, so there are no 64 m hitches | P0b | All | Saves | Same |
| Image-based light: PMREM of the painted sky as `scene.environment`, repainted on the time switch; hemisphere light rebalanced | P2 | All | ~0.1 | Same |
| Screen-space ambient occlusion: `<N8AO>` at half resolution, inside the existing composer, before tone mapping | P2 | Medium (half resolution, low samples), High | 1.5 | Same |
| Near shadow cascade: two cascades from three's `CSM` addon (its chunk picks one per fragment). The near cascade (~60 m, 2048) is redrawn every frame through `LightShadow.autoUpdate` and holds the moving casters on their own layer. The far one keeps today's redraw on movement. | P2 | Medium (near at 1024), High | 1.0 | Same |
| Colour grading: a 3D lookup table per time of day (`LUT3DEffect` in postprocessing), authored from the art board | P2 | All | 0.2 | Same |
| Aerial perspective and height fog: distance haze tinted by the sun direction, thicker low over the sea and in the valleys | P2 | All | 0.3 | Same |
| Physically based ground sets (albedo, normal, packed occlusion / roughness / metalness) as KTX2, sampled in world space with a macro variation mask against tiling, blended with the existing procedural paint and wear | P3 | Medium, High (Low: albedo only, smaller mips) | 1.0 | Today's procedural shading, improved |
| Projected decals: tyre marks, oil, puddles, litter, leaves, sand drift; one instanced decal mesh per atlas, as `potholeMeshes.js` already does | P3 | All (density by tier) | 0.5 | Same, from a canvas atlas |
| Grass and undergrowth: instanced blades near the player on lawns, the median and hillsides, fading by distance | P3 | Medium, High | 1.0 | Off |
| Window shader: frame and recess by parallax, sky reflection by Fresnel from the environment, apartment rooms by interior mapping (as the shops already are), curtains, blinds and night lights per window | P4 | All (interior mapping Medium and High) | 1.0 | Same |
| Near-LOD facade geometry: cornices, frames, pilotis, parapets and rooftop kit as instanced pieces within ~150 m of the camera; today's shader boxes beyond | P4 | Medium, High (Low: shader only) | 1.0 | Same, procedural kit |
| Smooth shading with creased normals and normal / roughness detail on near-field props, bike and cars | P3–P5 | All | ~0 | Same |
| Skinned characters (Mixamo-rigged glTF) for the courier, police and the nearest civilians; vertex-animation-texture crowd from the same clips | P6 | All (skinned count by tier) | 1.0 | Today's procedural figure, improved |
| Motion blur by camera velocity at speed | P7 | High only, optional | 0.7 | Off |
| Wet look and rain (wet roughness, puddles, spray) | P10 | Medium, High | 1.0 | Off |

**Starting frame budget, High, 16.6 ms:**

| Item | Time |
| --- | --- |
| CPU and simulation | 4.0 ms |
| Shadows (both cascades) | 1.5 ms |
| Opaque geometry | 6.0 ms |
| Ambient occlusion | 1.5 ms |
| Transparents and foliage | 1.5 ms |
| Post-processing (bloom, grading, SMAA, vignette) | 2.0 ms |
| Headroom | 0.1 ms |

Low and Medium get their budgets from P0b on the minimum-spec MacBook.

## Agent execution rules

1. **One bounded package at a time.** Before starting:
   - read README.md, the relevant CLAUDE.md sections, the listed source files and git status;
   - state the behaviour found, the exact files to change and the implementation strategy in the task notes;
   - then execute the routine work.
2. **Keep visual meshes separate from gameplay facts.** These stay authoritative:
   - collision in `src/world/collide.js`;
   - ground heights and road lanes;
   - police navigation;
   - delivery zones and doors;
   - camera anchors.

   Change those data intentionally when new visible geometry demands it.
3. **Keep world generation deterministic.** New prop placements need their own seeds or streams and clearance checks; adding a sign must not reshuffle unrelated streets. Stream or cull detail according to the existing architecture.
4. **Show visual gains with evidence.** Use fixed before and after gameplay camera images, day and night where relevant. Measure frame time and memory on the same route. Don't claim "60 fps" from a static view or from `renderer.info` alone.
5. **Preserve Auto / Low / Medium / High.** Expensive features need tier scaling or a fallback, and must fit the roadmap's budget. Test touch for any gameplay or UI change.
6. **Keep free ride and the delivery shift** during this revamp. Replacing delivery with wider GTA-style missions would be a separate product decision.
7. **Track every shipped asset:** its origin, creator, licence, attribution, edits, source file and export, in `docs/revamp/assets.md`. Use original or properly licensed material (CC0, Mixamo per its terms). Don't ship unlicensed brand marks, recordings, music or scans.
8. **Report at the end of each task:** the files changed, images or video, route measurements and hardware, tests and build, manual checks, and the remaining issues. Don't claim lint or TypeScript checks: this repo has no such scripts.
9. **One agent per working tree.** Several agents (Claude, Codex) work on this repo. Each works in its own `git worktree` on its own branch, and merges or rebases onto main. Never stash, revert, reformat or commit another agent's uncommitted changes. If you find some, leave them and say so.
10. **Both editions must work.** Every asset-backed feature keeps a working procedural path:
    - it's what the lite edition ships, and what the full edition shows while an asset loads or after one fails;
    - collision and triggers never depend on an asset having loaded.
11. **A number and a look gate for every task.**
    - Each task states a check that prints a number proving it done (instances placed, triangles, ms, hidden copies, test count). A screenshot can look finished while a count shows the work isn't.
    - Where the look matters, the task stops at a look gate: it renders the fixed-view stills and waits for the owner's approval before scaling up.
    - Build one piece first (one street, one facade type, one asset); scale only after it passes its numbers and the owner's eyes, because every later piece copies the first one's mistakes.
12. **Standard checks on every new piece of world:**
    - count instances hidden inside other meshes or buildings (target close to 0: they cost frames and show nothing);
    - leave the game running 10 minutes with traffic and crowds, then count anyone stuck inside geometry (target 0);
    - web-search every invented name on signs, kiosks, buildings and liveries, since made-up names often match real businesses;
    - drive the route both ways at speed and once slowly, looking for poles in the camera's path, flickering where two surfaces overlap, and distant textures that shimmer.

## Measurement and acceptance gates

**P0 creates the harness.** Record a deterministic camera position, direction, time of day, quality, viewport, pixel ratio and world seed for at least these views:
- waterfront toward the city;
- waterfront toward the ocean;
- a narrow street;
- the Forte / Arpoador hero view;
- a bike closeup;
- a character closeup;
- a shop interior;
- traffic in motion;
- a night street.

Requirements:
- Keep reference images and profiling reports in docs/revamp/.
- A URL or command reproduces each view, the fixed ride route and a fixed car-driving route. `npm run build:profile` includes the harness and `npm run preview:profile` serves it. `npm run build` leaves the harness out.
- Disable live radio and network variability for profiling.
- Record the machine check (`calibrationMs`) in every capture. Run before and after captures back to back and reject any run whose check exceeds 1.5× normal.

**Measure on a production build only** (the profiling build), never on the dev server: the dev server serves unbundled modules and React's development mode, so its frame times aren't the game's. Measure after warmup while moving, on each declared device:
- median and 95th percentile frame time, and 1% low fps;
- GPU time per pass (`EXT_disjoint_timer_query_webgl2` where the browser exposes it; otherwise turn passes off one at a time and compare), and CPU time;
- draw calls, triangles, and geometry and texture counts;
- JS heap where available;
- cold and warm load, and transferred bytes, for each edition.

`renderer.info` is useful but does not measure GPU frame time.

**Hardware targets:**

| Tier | Device | Target |
| --- | --- | --- |
| High | Modern GPU reference (machine to be named in Decisions), 1080p | 60 fps average, p95 ≤ 20 ms |
| Medium | P0 MacBook (Radeon Pro 560), 1280 × 633 at pixel ratio 1.25 | 40 fps or more, p95 ≤ 33 ms |
| Low | P0 MacBook, pixel ratio 1 | 60 fps average, p95 ≤ 20 ms |
| Low | Supported phone (to be named) | 30 fps average, p95 ≤ 40 ms |

On every tier and device:
- no sustained shader-compilation hitch on the route;
- no p99 spike over 50 ms after P0b;
- no console errors or missing assets;
- no resource count that grows after repeated travel.

If a device cannot meet its target, document the bottleneck and the supported floor before adding visual cost. Set per-feature budgets from the measured baseline (see the roadmap), not from arbitrary global draw-call counts.

**Visual rubric:** score each fixed view from 1 to 5 for:
- shape and silhouette;
- material response;
- colour and exposure;
- physical grounding;
- animation;
- placement and density;
- Rio specificity;
- readability;
- day and night consistency.

A package must improve its target scores without a major regression. Judge assets at normal game camera distance as well as in the labs (`?bikelab`, `?carlab`, `?treelab`).

**Manual gameplay route:**
1. Free ride: accelerate, brake and turn; switch all cameras.
2. Dismount, walk, aim, fire, reload, remount.
3. Steal a car, drive, crash, get out.
4. Enter and leave the shop.
5. Pick up and drop off an order.
6. Trigger the police, then evade them.
7. Use the touch controls.
8. Respawn; switch time of day and quality.
9. Check the HUD and minimap.

Add targeted tests where planners, collision, LOD or state logic change. Run `npm test` and `npm run build` (both editions, once P1 lands) at each package boundary.

## Ordered work packages

Each package is a reviewable agent task. Split one further if its diff grows beyond a coherent review. Paths are relative to `src/` unless stated otherwise.

Sequence:
1. P0 and P0b make room.
2. P1 unlocks the art.
3. P2 (light) comes before P3–P6 (surfaces, facades, vehicles, people).
4. Then P7–P9 (feel, sound, UI), then P10–P11 finish and ship the slice.
5. P12 expands the world.

P13's slices are gameplay. They run as separate tasks in their own worktrees at any time, and never inside a visual pull request.

Every package below has the same four parts: **Approach**, **Files**, **Budget** and **Done when**.

### P0 — Baseline, reproducible capture, and art direction

Done except for mobile capture and the full still image set. The profiling build, automated capture, per-pass GPU timing and fixed car route are in place. The desktop Low and High baselines were remeasured on the profiling build and are in docs/revamp/README.md.

**Approach:**
- The capture protocol for the harness Codex started (`dev/RevampHarness.jsx`) covers:
  - desktop baselines on the profiling build (`npm run build:profile`, served by `npm run preview:profile`);
  - mobile Low capture;
  - the still image set at High, day and night, also with `hud=1`;
  - cold and warm load timing with a network trace;
  - per-pass GPU timing (a timer query wrapped round each composer pass, and round the scene and shadow renders);
  - a fixed car-driving route that drives a car through `Car.step()` with scripted input, as the bike route moves the bike.
- Write the one-page art direction board in docs/revamp/, defining:
  - scale, and the Rio reference locations;
  - colour and contrast for day and night;
  - the material and weather language;
  - signage;
  - character proportions;
  - the primary hero frame.

  References must be rights-cleared if they will ship.

- Start the reference library and measurement sheets (see Rio authenticity) for the slice's items.

**Files:** `dev/RevampHarness.jsx`, `App.jsx` (harness hookup only), `vite.config.js` and `package.json` (the profiling build), `docs/revamp/`.

**Budget:** the harness must be absent from release builds and normal play.

**Done when:**
- another agent can reproduce every view and both routes from written steps;
- the baseline numbers name the device, browser, viewport, pixel ratio and tier, and include GPU time per pass;
- tests and build pass.

### P0b — Frame budget recovery

Make room before anything adds cost.

Partly done. Low runs at about 60 fps at 1280 × 633 on the P0 MacBook (57.7 fps on the bike route after the fixes). Capping High DPR at 1.5 raised that route from 23.6 to 33.2 fps. On 10 December 2026 the owner deferred the GC hitches (live heap and allocation rate), the ParkedBikes LOD build stall, Medium measurement and dynamic resolution so visual work can proceed.

**Approach:**
1. **Find where the time goes.** From P0's per-pass timings: scene, shadow, bloom, SMAA, and the fragment cost of the facade and terrain shaders. Test the facade and terrain cost by swapping in a plain material.
2. **Remove the hitches:**
   - spread the far shadow redraw over several frames, or keep only casters that matter at that distance (no props or small parts in the far map);
   - spread streaming refills (TreeField, StreetProps, CarField, ParkedBikes, People) so no two land in one frame, and time-slice the large ones.
3. **Set a triangle budget per category** (buildings, trees, parked bikes ~300k, people, props) and enforce it with LOD distances and caps.
4. **Cut fragment cost with distance:**
   - skip the weathering, pichação and window detail where a pixel covers more than a few centimetres (as `weathering.js` already does);
   - cheaper terrain detail past 200 m.
5. **Dynamic resolution** (see the roadmap).
6. **Check `QualitySync`'s Auto mode** against the new tiers.

**Files:** `App.jsx`, `quality.js`, `Lights.jsx`, `world/buildingMeshes.js`, `world/Terrain.jsx`, `world/trees/TreeField.jsx`, `world/StreetProps.jsx`, `world/ParkedBikes.jsx`, `people/People.jsx`.

**Budget:** recovers time; adds none.

**Done when:**
- the P0 MacBook runs the route on Low at 60 fps and on Medium at 40 fps or more;
- High's p99 has no spike over 50 ms;
- before and after per-pass tables are in docs/revamp/;
- there is no visible change at the fixed views beyond resolution scaling.

### P1 — Asset format, loader, and two-edition build

**Approach:**
- **The build:** one build flag, `EDITION=full|lite` (`import.meta.env`):
  - `lite` is today's `vite-plugin-singlefile` build, procedural only;
  - `full` is a normal multi-file Vite build, with assets in `public/assets/` (later a CDN) and a JSON manifest;
  - npm scripts `build:full`, `build:lite`, and `build` (both).
- **The asset module** (`assets/`):
  - loads by manifest key through GLTFLoader (meshopt decoder) and KTX2Loader (Basis transcoder, shipped with three 0.169);
  - reports progress for the loading UI;
  - retries once, then falls back to the procedural path;
  - never blocks collision or triggers.
- **Streaming:** by the existing 1 km building regions, plus a prefetch ring round the player; textures stay resident by tier, with mip caps on Low.
- **Asset conventions** in docs/revamp/assets.md:
  - metres, +y up, heading 0 facing +z, origins at the base;
  - naming, UVs and tangents;
  - material slots (albedo sRGB; normal and packed occlusion / roughness / metalness linear);
  - KTX2 encoding (UASTC for normals, ETC1S for albedo), mipmaps;
  - LOD triangle counts, collider proxies, bounds, animation events;
  - and the licence log (rule 7).
- **Hosting:** deploy the full edition to Vercel with cache headers, and document the deploy and failure path.
- **Offline asset authoring** (see below): set up the Blender route and build its first asset.
- **Prove it with:**
  - one CC0 KTX2 material set (asphalt from ambientCG or Poly Haven) on the slice's road;
  - one Mixamo GLB (the courier base);
  - one asset built by our Blender scripts (a Copacabana kiosk or the orelhão);
  - on desktop and phone.

**Offline asset authoring (Blender, run by an agent).**

The richest gains in realism come from assets with real geometric detail: bevelled edges, recesses, proper normals, baked occlusion and wear. Runtime box geometry can't give that. Measurable objects are built by Python scripts that drive Blender headless, kept in the repo and rerunnable. This is still procedural; it just runs offline, at full quality, and ships as GLB.

- **Tools** (all free):
  - Blender, **pinned to 4.5 LTS**, run headless as `blender -b --python script.py` (GPL; its output is ours). Blender 5.0 and later run only on Apple Silicon, and the P0 MacBook is an Intel Mac. 4.5 LTS is the last version for Intel Macs, maintained until about July 2027, and Homebrew installs it there (`brew install --cask blender`, macOS 13 or later). Write the scripts against 4.5's Python API, so they run on every machine in use. On this Mac, Cycles renders on the CPU only (GPU rendering on AMD cards was removed in Blender 4.3); EEVEE and Workbench previews use the GPU.
  - `gltfpack` from meshoptimizer (MIT) to compress the exported GLB with meshopt: the npm package is a WebAssembly build that runs on any machine with Node, so it can be a dev dependency (`npx gltfpack`);
  - `toktx` from KTX-Software (Apache 2.0) to encode textures as KTX2: installed from Khronos's GitHub release packages (not in Homebrew), or built from source with CMake, which its build guide documents for Intel Macs.

  Installed on the P0 MacBook on 10 December 2026:
  - Blender 4.5.17 LTS through Homebrew (`/usr/local/bin/blender`);
  - KTX-Software 4.4.2 (`toktx`, `ktx`): copied from Khronos's signed, notarised x86_64 package into `/usr/local`, as its installer would place it;
  - gltfpack 1.3.0 as a dev dependency.

  Tested end to end: a scripted, bevelled test model was rendered headless in EEVEE (GPU) and Cycles (CPU, about 2 s at 256 px), exported as GLB, compressed by `gltfpack -cc` (18.9 KB → 4.9 KB), and loaded by three's GLTFLoader with the meshopt decoder. A render was encoded by `toktx` to KTX2 as UASTC and as ETC1S, with mipmaps.
- **Layout:**
  - `tools/blender/`: one script per asset or kit, a shared library (bevels, materials, baking, export), and a `CLAUDE.md` with the Blender path and the rules below;
  - `art/<asset>/`: the asset's measurement sheet (`parts.json`), its reference images, and approved preview renders;
  - `public/assets/`: the built output, listed in the manifest;
  - a `npm run assets` script that rebuilds every asset from its script.

  The `.blend` files are optional and regenerable; the scripts are the source.
- **The loop for each asset:**
  1. **Numbers first.** From flat, straight-on references and measured sizes, write `parts.json`: every part with its size in metres, position from the base centre, material, and what it attaches to. The owner checks it before any geometry: a wrong number costs one line here and a rebuild later.
  2. **One part per run.** Model with primitives and modifiers: bevel the hard edges, mirror what's symmetric, array what repeats.
  3. **Render and compare.** After every change, render a 768 px preview from the reference's angle, compare, and list the differences in centimetres. Fix, at most three rounds a part, then stop and show the owner.
  4. **Check the assembly by numbers:** gaps between attached parts (0, nothing floating), overlaps, triangle count and overall size against `parts.json`.
  5. **Bake and export:**
     - occlusion, curvature-driven wear and dirt baked into the textures;
     - LODs (LOD0 for the near field, then reduced copies);
     - a collider proxy;
     - export GLB with metres, +y up and the origin at the base, then compress with `gltfpack` and `toktx`;
     - print the file size, triangles per LOD and texture sizes.
  6. **Look gate in the game.** The asset counts as done only when it appears correctly in the production build at the gameplay camera's distance (rule 11), with its runtime-procedural fallback in place for the lite edition.
- **What goes this route:**
  - the facade kit (cornices, frames, sills, pilotis, cobogó panels, balcony rails, rooftop kit);
  - kiosks, barracas, lifeguard posts, the orelhão, newsstands, bus stops, utility poles and their hardware;
  - street furniture and signs;
  - vehicles (buses, vans, the hero cars), and the Forte's buildings.
- **What doesn't go this route:**
  - Buildings and streets as a whole stay planned at runtime (`buildings.js` and the rest); Blender makes the kit pieces they place.
  - Characters come from Mixamo, cleaned and adjusted in Blender by the same scripted approach (scale, normals, reduced copies, outfit materials).

**Files:** `vite.config.js`, `package.json`, new `assets/`, `App.jsx` (loading UI hookup), `docs/revamp/assets.md`, new `tools/blender/` and `art/`.

**Budget:** full-edition first load ≤ 15 MB transferred for the slice; lite edition stays under 3 MB raw.

**Done when:**
- cold load, warm load, a failed request, the dev build, and both served production builds all work;
- decoded memory, transfer and load time are measured;
- licences are recorded;
- no invisible obstacle or broken trigger occurs while loading.

### P2 — Light, colour, shadows and post effects

Lighting first: the largest gain for the effort (gap analysis #1–3).

**Approach:**
1. **Colour-space audit.** Document where sRGB conversion, linear data, exposure, shader output conversion and the composer's tone mapping happen, and make each happen exactly once. This covers every CanvasTexture and DataTexture producer (13 files make CanvasTextures) and the custom shader outputs.
2. **Image-based light.** PMREM the painted sky in `skyEnvironment.js` into `scene.environment`, repainted on the time switch; rebalance the hemisphere light and `envMapIntensity` so walls gain sky fill and speculars without washing out.
3. **Ambient occlusion.** `<N8AO>` at half resolution in the existing composer, tuned for metre scale (radius ~1.5 m) so walls darken at the ground and under balconies.
4. **Near shadow cascade** from the `CSM` addon (see the roadmap):
   - moving casters (bike, rider, courier, cars, nearest people) go on the near cascade's layer;
   - blob and contact shadows remain beyond it.
5. **Colour grading** per time of day from the art board, through a lookup table; aerial perspective and height fog in place of the plain linear fog, with the Sky's horizon still matching the fog colour (as `env.js` requires).
6. **Calibrate the shared material responses:** road, plaster, brick, sand, glass, painted metal, rubber, damp.
7. **Bloom** only for true emissives.
8. **Fix shadow shimmer, peter-panning or fog mismatch** where measured.

**Files:** `App.jsx`, `Lights.jsx`, `world/env.js`, `world/skyEnvironment.js`, `world/Sky.jsx`, `quality.js`, `world/headlight.js` (keep its spot-light patch working with CSM).

**Budget:** per the roadmap: image-based light 0.1, ambient occlusion 1.5, near cascade 1.0, grading 0.2, fog 0.3 ms on High.

**Done when:**
- day and night, and the tier swatches, are stable;
- the bike, cars and people cast real shadows near the camera;
- headlights are legible without washing the screen, and reflective metal never goes black;
- resizing and switching tier keep colour consistent;
- before and after images and timings are attached;
- the rubric gains on colour and exposure, material response and grounding at every fixed view.

### P3 — Ground, coast, water, and vegetation

**Approach:**
- **Ground materials.** CC0 PBR sets (asphalt, worn asphalt with patches, pedra portuguesa black and white stone, granite kerb, sand, concrete slab, saibro) as KTX2 in the full edition:
  - sampled in world space in `Terrain.jsx`'s and `coastMeshes.js`'s shaders, under today's procedural layout and paint (which stays authoritative);
  - a macro variation mask against tiling;
  - mosaic joints and individual stones on the calçadão;
  - kerb wear, drains and sand drifting onto the paving.

  The lite edition gets the same layout with improved procedural grain.
- **Decals** (tyre marks, oil, puddles, litter, leaves), placed deterministically on their own stream, clear of zebras and paint, as one instanced decal mesh like the potholes.
- **Vegetation:**
  - grass and undergrowth near the player on lawns, the median and hillsides;
  - palms and street trees improved through crown shape, bark and leaf normals, leaf translucency against the sun, and smoother LOD transitions (`trees/treeGen.js`, `treeMaterials.js`);
  - smooth shading and better colour for the hills (no visible facets near the camera).
- **Water:** tune the surf and foam at the gameplay camera, rather than replacing the water system.
- **Placement:** all details through deterministic anchors and height sampling, clear of roads, bike lanes, ramps, stairs, doors, police paths and delivery triggers.

**Files:** `world/Terrain.jsx`, `world/coastMeshes.js`, `world/Water.jsx`, `world/potholeMeshes.js` (decal pattern), `world/trees/`, `world/parks.js`, `world/terrainColor.js`, `world/collide.js` (read only).

**Budget:** ground sets 1.0, decals 0.5, grass 1.0 ms on High.

**Done when:**
- there are no floating or clipping props, no obvious tiling, no LOD pops and no changed ground height on the fixed route;
- the tier targets hold;
- each new solid or repeated placement has a planner test;
- the lite edition renders the same layout.

### P4 — Hero landmark, facades, and Rio dressing

**Approach:**
- **Window shader** (in `FACADE`, `buildingMeshes.js`):
  - a frame and recess by parallax;
  - sky reflection by Fresnel from `scene.environment`;
  - apartment rooms behind the glass by interior mapping (reuse `ROOM_GLSL`);
  - curtains, blinds, shutters and AC units varied by building;
  - lights at night per window.
- **Modular facade kit**, near LOD within ~150 m, its pieces built by the Blender route (P1):
  - cornices, window frames and sills, pilotis and lobby columns, cobogó panels, pastilha-tiled columns, balcony rails with depth, balconies glazed in with mismatched frames, parapets, rooftop machine rooms, water tanks and antennas;
  - planned as data in `buildings.js` (its own stream per building, as now), drawn as instanced pieces;
  - today's shader boxes beyond 150 m, with a cheap distant representation.
- **Detail at the scale it's seen:**
  - every facade gets a recessed entrance, a wall return, a sill and the underside of its eave or slab; a parapet gets a coping;
  - stains under downpipes and AC drips, mould streaks from the humidity, and variation in roughness across render and cladding;
  - sign faces glow, with their frames a separate material, and light pools on the threshold and the ground in front;
  - only some windows are lit, varied across the street, so roofs and skyline stay readable at night;
  - where two floors or surfaces overlap, one owns the visible face (cut the paving at a plinth or end the raised floor at the threshold), so nothing flickers at shallow angles;
  - instance what repeats; spend unique geometry on the profiles a rider can name.
- **Wayfinding:** a landmark or big sign is visible about 3 s before the turn it marks (about 33 m at 40 km/h, more on the Atlântica), and the delivery stops have room to pull in and rejoin the traffic.
- **Hero pieces:** give the Forte / Arpoador end one recognisable silhouette — the Forte's walls and fortress, and the Pedra do Arpoador's rock form with a proper rock material (granite with dark water streaks and lichen) — replacing prominent primitive forms.
- **Dressing:** dress the route from the Rio authenticity catalogue, on deliberate anchors: wiring, orelhões, newsstands, bus stops, barracas and vendors, signs, planters, wall wear and human-scale props. Reuse the existing sign and decal atlases.

The detail, wayfinding and drive checks here adapt Meng To's open "Build a Japanese driving town" skill (github.com/MengTo/Skills, MIT).

**Files:** `world/buildingMeshes.js`, `world/buildings.js`, `world/landmarks/fort.js` / `fortMeshes.js`, `world/coastMeshes.js`, `world/streetProps.js`, `interiors/`.

**Budget:** window shader 1.0, facade kit 1.0 ms on High; the kit is off on Low.

**Done when:**
- the hero reads from the road and close up;
- visible art agrees with the arch and door collision, camera occlusion, the minimap and the delivery markers;
- the district feels placed rather than scattered;
- each asset has LOD and memory data;
- the drive passes: a lap in each direction at normal speed, a slow approach to each stop, and a night pass, finding the next turn, reading each district change and pulling over without trouble (and rule 12's checks);
- the Carioca test finds nothing major that reads as "not Rio".

### P5 — Player bike, vehicles, and motion

**Approach:**
- **The bike and rider:**
  - smooth shading kept (they're already the exception);
  - normal and roughness detail on tyres, engine and seat;
  - suspension travel and wheel rotation checked against speed;
  - brake, indicator and headlight states visible;
  - the rider's lean;
  - scuffs after a crash.
- **Cars** (`world/cars/carGen.js`, `carMaterial.js`, `carTextures.js`):
  - simple interiors (seats, dashboard, steering wheel; a driver for traffic);
  - glass with tint and environment reflection;
  - lamps that light up;
  - visible damage states driven by `Car.health` (dented panels, a cracked windscreen, smoke already in);
  - the near shadow cascade for the nearest cars;
  - two or three common archetypes first, with close, mid and far models.
- **Keep** fast instanced traffic and the current physics and camera anchors. Prioritise form and motion over hidden tiny details.

**Files:** `bike/bikeModel.js`, `bike/bikeGeometry.js`, `bike/sportBike.js`, `world/cars/`, `traffic/TrafficView.jsx`, `car/playerCar.js`.

**Budget:** vehicles inside the opaque budget; interiors only on LOD 0.

**Done when:**
- wheels meet the road;
- controls and light states match the visible animation;
- LOD transitions are unobtrusive, and streaming has no hitch;
- the bike and car physics tests pass;
- chase and first-person footage are attached.

### P6 — People, player animation, and interaction

**Approach:**
- **The skinned base.** One Mixamo-rigged glTF base (P1), with outfit variants by material slot and morph or shape keys for build. Clips:
  - idle, walk, run, stop and turn;
  - mount and dismount (bike), get in and out (car);
  - aim, fire, reload;
  - hit, fall and recover;
  - sit, lie, gestures.
- **Animation layers:** a state machine with upper-body and lower-body layers.
  - Aiming keeps the IK hands on the weapon (`courierModel.js`'s existing IK).
  - Riding keeps hands on the bars and feet on the pegs.
  - Planted feet: no sliding.
  - Animation events drive footsteps, brass and the door.
- **Who gets it:** the courier, police officers and the nearest civilians (a count by tier) use skinned meshes.
- **The crowd** uses the same clips baked into vertex-animation textures, sampled in `peopleMeshes.js`'s vertex shader through `aPose` (kind, phase, pace, flags), so it stays one InstancedMesh with blob shadows. People change from MeshLambertMaterial to MeshStandardMaterial for image-based light.
- **Variety:** visible clothing, gait, age, shape and skin tone variety for Rio (see the catalogue in Rio authenticity).
- **Clips Mixamo lacks** (a motoboy swinging onto the bike, a carjacking pull-out, vendors' gestures): record them from phone video with GVHMR (github.com/zju3dv/GVHMR) only once its licence is checked and recorded; otherwise make them as procedural or hand-keyed clips.
- **Lite edition:** keeps today's procedural figures, improved in proportion.

**Files:** `foot/courierModel.js`, `bike/bikeModel.js` (the rider), `people/peopleMeshes.js`, `people/People.jsx`, `people/crowd.js`, `police/`, `combat/playerCombat.js`, `assets/`.

**Budget:** skinned characters plus the crowd 1.0 ms on High; skinned count 8 / 4 / 1 on High / Medium / Low.

**Done when:**
- there is no conspicuous foot sliding or pose snapping at normal view;
- action and control timing agree;
- crowd variety is visible at game distance;
- gameplay timing changes have targeted tests.

### P7 — Game feel and one complete slice encounter

**Approach:**
- **Tune:**
  - acceleration and braking feedback;
  - camera damping and occlusion, and the sense of speed (field of view, optional motion blur on High);
  - hit and impact timing, and crash recovery;
  - muzzle and impact effects, dust and sparks;
  - wanted and pursuit readability.
- **Build one short complete encounter** using the existing delivery, police and car logic, with a clear start, stakes, failure, recovery and success.
- **Add a reduced-motion and reduced-flash option** for strong shake and flashes.
- **Get an unfamiliar tester** to play it.

**Files:** `bike/crash.js`, `bike/chaseCamera.js`, `foot/walker.js`, `combat/`, `police/`, `traffic/`, `delivery/`, `car/`, `game.js`.

**Budget:** motion blur 0.7 ms on High, off elsewhere.

**Done when:**
- the tester can finish the encounter from in-game cues;
- aiming stays readable;
- pursuit and damage feedback are distinct;
- input stays responsive at the target frame time;
- the relevant simulation tests and a full playthrough pass.

### P8 — Audio and music

**Approach:**
- Define original or CC0 sounds for:
  - engine load and tyre surface (bike and car);
  - suspension and crashes;
  - footsteps by surface;
  - crowd, shop and shoreline;
  - wind, guns and UI.
- Keep the good synthesis (`bikeAudio.js`, `ambience.js`, `gunAudio.js`) as a layer, and as the lite edition's sound.
- Prepare recorded CC0 sounds offline with scripts: Spotify's Pedalboard (GPL-3.0; a tool, not shipped) for layering, room and distance, and librosa (ISC) to find onsets so shots and steps line up with their frames.
- Add:
  - spatial falloff;
  - interior filtering;
  - mixing and ducking, with smooth transitions;
  - separate controls for effects, ambience, music and voice.
- Live radio stays optional online content; the offline slice needs a coherent soundscape, and cleared music if any is included.

**Files:** `bike/bikeAudio.js`, `audio/`, `combat/gunAudio.js`, `police/policeAudio.js`, `police/policeVoice.js`, `radio/`.

**Budget:** audio CPU under 1 ms a frame; full-edition audio ≤ 5 MB for the slice.

**Done when:**
- sounds follow the player and the camera, on the bike, on foot and in a car;
- shop and day / night transitions are smooth;
- there is no clipping or pile-up of voices;
- mute, pause and offline behaviour work;
- rights and transfer size are documented.

### P9 — UI, map, loading, and onboarding

**Approach:**
- **Consistency:** a consistent title screen, selection, loading screen (P1's progress), HUD, minimap, phone, weapon wheel, police indicators, prompts and results.
- **Design:** type hierarchy, spacing, safe areas, contrast, responsive layout and animation.
- **Teach in the game:** ride, dismount, aim, steal a car, interact.
- **Strings:** a Portuguese and English string strategy.
- **Check states:** keyboard, touch (including the car controls of P13.1), focus and pause.

**Files:** `ui/`, `styles.css`, `game.js`, `input.js`, `ui/TouchControls.jsx`, `ui/MapView.jsx`.

**Budget:** the DOM HUD stays out of the per-frame React state.

**Done when:**
- a new tester understands the slice without the README;
- essential controls appear when needed;
- the HUD is legible on bright sand and at night;
- prompts don't hide targets;
- supported phone aspect ratios work.

### P10 — Night scene and optional rain

**Approach:**
- **Night and golden hour** as coherent scenes:
  - stable exposure;
  - lamp pools (`lightPools.js`), and window lights from P4;
  - visible pedestrians;
  - shop and vehicle lights;
  - the horizon;
  - ambience.
- **Lights:** a few important local lights; cheaper emissive and decal effects elsewhere. Thousands of shadow-casting lights are out of budget.
- **Rain**, only after the dry scenes meet budget:
  - wet roughness and puddles that follow the terrain;
  - spray and tyre sound;
  - the road's wet reflections broken up by aggregate and dry patches, not a mirror;
  - visibility;
  - tier scaling.

**Files:** `world/env.js`, `Lights.jsx`, `world/skyEnvironment.js`, `world/lightPools.js`, `world/Water.jsx`, `audio/`.

**Budget:** rain 1.0 ms on Medium and High; off on Low and in the lite edition.

**Done when:**
- the whole route is navigable and attractive at night;
- interactions and hazards are readable;
- light sources and their effects match;
- the time switch has no sudden reflection or palette error;
- the targets hold across tiers.

### P11 — Optimisation and production readiness

**Approach:** profile the completed slice on every declared device and fix the largest measured costs. Check:
- shader-compilation stutter (warm up the programs behind the loading screen);
- transparent foliage overdraw;
- the shadow caster lists;
- post-processing cost;
- texture residency and culling bounds;
- CPU hot paths;
- loading and prefetch;
- cleanup after travel and tier switches.

Then tune Low, Medium and High. Test:
- both served production editions;
- cold and warm caches;
- asset failure and retry;
- the WebGL capability fallback;
- supported browsers.

**Files:** as found by profiling.

**Budget:** all tiers at their targets.

**Done when:**
- the agreed frame, memory, load and size targets are met;
- there are no missing requests and no growing GPU resources;
- all existing and targeted tests pass;
- both builds and the full manual route pass;
- any hardware floor or unresolved limitation is recorded.

### P12 — District rollout

Only after the slice passes, reuse its asset kit, review rubric and budgets elsewhere.

Suggested order, by exposure and Rio identity:
1. the rest of Copacabana and Ipanema;
2. Lapa and the historic core;
3. Santa Teresa;
4. Flamengo and Botafogo;
5. the port and the Museu do Amanhã;
6. the hillsides and favela edges;
7. Lagoa and the Jardim Botânico;
8. the distant skyline.

For each district:
1. Capture baseline views.
2. Choose one or two hero forms; a ground, facade, vegetation and signage set; crowd and audio cues; and a gameplay use.
3. Implement deterministic placement.
4. Profile.
5. Test collision and travel.
6. Review the images before moving on.

Keep unfinished districts in a visible backlog.

**Done when (each district):**
- its fixed views reach the slice's rubric scores;
- the tier targets hold on its own route;
- travel to and from it leaves no growing resources;
- both editions render it.

### P13 — Broader open world mechanics

Each slice is its own package, playable and tested before the next is expanded, built in its own worktree and never folded into a visual polish pull request. For each, define its success states, input and UI, animation, audio, AI and save migration. Keep the current delivery loop until a product decision explicitly replaces it.

1. **P13.1 Cars** (in at da862c8). Finish it:
   - a touch handbrake button, and the touch Get off / Ride button reading Get in / Get out for cars;
   - deliveries picked up and dropped off from a car, tested (`stepShift()` takes the player's position), or refused with a clear message;
   - the courier walking to the door and getting in or out, using P6's clips once they exist, a simple slide until then;
   - a car-driving route in the P0 harness, measured.

   Later (CLAUDE.md lists them): a car model's own handling and engine note, the driver fighting back, burst tyres and fire, a garage to keep a car, motorbikes to steal, the car radio.
2. **P13.2 Traffic and pedestrian reactions** to blocked roads, crashes, threats and pursuit: honking, swerving, stopping, fleeing, drivers bailing out; pedestrians cowering, hands up, phoning the police. Player journey: cause a crash or draw a gun at a junction, and see the street react and recover. Tests: the traffic and crowd state machines.
3. **P13.3 Police escalation** with readable counterplay:
   - roadblocks and a helicopter with a searchlight at 4–5 stars;
   - boxing in and PIT manoeuvres;
   - shooting from cars;
   - officers taking cover and flanking;
   - witnesses phoning it in.

   Player journey: reach 5 stars and escape by a learnable route. Tests: `wanted.js` and `pursuit.js` additions.
4. **P13.4 Mission framework:**
   - a mission is data: objectives, checkpoints, fail conditions, retry from a checkpoint, rewards;
   - progress saved with a version number and migration in `progress.js` (old saves load);
   - a mission marker, briefing, objective HUD and result card, reusing the delivery cards.

   Then author three or four Rio-specific missions in the polished slice. Tests: the mission runner, saving and migration.
5. **P13.5 Economy and unlocks**, only where they serve missions: buying guns and ammo, car and bike upgrades, rewards that unlock districts. Tests: pay and unlock rules, save migration.

**Done when (each slice):**
- there is a complete player journey;
- existing free ride, delivery, combat, police and car behaviour don't regress;
- simulation and persistence changes have automated tests;
- performance is measured on the same route.

## Art asset request format and initial priorities

Every asset ticket specifies:
- source and licence;
- physical dimensions and pivot;
- runtime format, texture dimensions and colour spaces;
- LOD triangle counts;
- collision proxy;
- animation clips and events;
- target screenshot;
- measured download and decoded memory cost;
- its lite-edition fallback.

| Priority | Group | Required focus | Source | Lite fallback |
| --- | --- | --- | --- | --- |
| 1 | Ground and kerb material kit | Correct world scale, variation without tiling, seams and contact | ambientCG / Poly Haven (CC0), KTX2 | Procedural shading (today's, improved) |
| 1 | Player motorcycle and rider | Silhouette and motion in chase and first person; preserve physics, camera and hit anchors | Procedural (`bikeModel.js`), with normal and roughness detail | Same model, no detail maps |
| 1 | Forte / Arpoador and waterfront facades | Recognisable forms and eye-level depth; simple collision and far LOD | Blender scripts (`tools/blender/`) for the facade kit and the Forte, plus CC0 materials (plaster, pastilha tile, granite) | Shader facades and the runtime procedural kit |
| 1 | Palms and street trees | The existing instancing, wind and three LOD bands; better leaf and trunk form | Procedural (`treeGen.js`), CC0 bark and leaf textures | Canvas atlases (today's) |
| 2 | Courier, police and civilians | One rigged base, outfit variants, crowd clips as vertex-animation textures | Mixamo (record each download), procedural outfits | Procedural figures (today's) |
| 2 | Traffic car, taxi and police car | Shared materials and rig, readable lights, wheels and interiors, instanced LOD | Procedural (`carGen.js`), CC0 materials; buses and vans from Blender scripts | Same models, simpler materials |
| 2 | Kiosk, furniture, signs, clutter | Reusable anchored kit, exact ground and table contact, safe placement | Blender scripts for kiosks, barracas, the orelhão, newsstands, bus stops and poles; canvas atlases for signs | Runtime procedural props (today's) |
| 3 | Shop interior hero kit | Camera, collision, light and sound transition | Procedural (`interiorMeshes.js`), CC0 materials | Same |
| 3 | Sky and environment | Image-based-light consistency with the painted sky | Painted sky (procedural); CC0 HDRI from Poly Haven only if it beats it | Painted sky |

## Copyable task prompt

> Implement P[number and title] from Rio-Revamp.md for the defined vertical slice. Work in your own git worktree and branch; never stash, revert or commit another agent's changes. Inspect git status and the listed source first. State the number that will prove the task done, build one piece first, and stop at the look gate with fixed-view stills before scaling up. Record current behaviour, exact files to change and approach, then finish the package using the existing R3F renderer, deterministic world planners and authoritative simulation and collision data, within the roadmap's frame budget. Capture reproducible before and after game camera views with P0, and report hardware, route frame times, per-pass GPU time, draw calls, triangles, relevant memory and load deltas and visual rubric changes. Check both the full and the lite editions. Run targeted tests, npm test, npm run build, and the affected manual regression steps. Finish with files changed, evidence, measurements, tests and remaining issues. Do not claim unmeasured FPS or remove a working game mode.

Assign one package and its exact scene or view as one coding task, not this whole roadmap. Art creation and code integration may be separate tasks, but an art asset is complete only when it appears correctly in the production build at gameplay camera distance.

## Sources consulted

These shaped parts of this plan. None of their code or text ships in the game.
- Rhino (@0xRhinoX), "How to Make Anything in 3D With Claude and Blender" (X article, 27 November 2026): the headless Blender loop, numbers before geometry (`parts.json`), one part per run with a render to compare, the code-versus-generator rule, and checking web exports by size. Used in P1's offline asset authoring.
- Kensei (@0xKense1), "Build an AI Game Dev Studio with a Team of Agents" (X article, 14 November 2026) and the "12 free GitHub repos" post (9 December 2026): a printed number per task, look gates, building one piece before scaling, measuring only production builds, and the hidden-instance, stuck-character and invented-name checks (rules 11 and 12); meshoptimizer, GVHMR, Pedalboard and librosa as tools. The Unreal-specific parts don't apply to this browser game.
- Meng To (@MengTo), "Build a Japanese driving town" skill, github.com/MengTo/Skills (MIT): the detail-at-scale, wayfinding and drive checks adapted in P4 and P10.
