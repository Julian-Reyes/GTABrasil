# Rio revamp baseline capture

This is the P0 capture protocol for Rio-Revamp.md. The harness runs in Vite development mode and in the profiling build. `npm run build` leaves it out. The original game remains at http://localhost:5320/ without a revamp query.

## Run

1. Start npm run dev for visual checks, or use the profiling preview below for timing. Open a URL below. The revamp query starts free ride, moves the bike to a fixed position, fixes the camera, and mutes audio. The HUD is hidden by default; add hud=1 to show it. Add stats=1 for an onscreen frame interval and renderer counter readout. Add quality=low, medium, or high to force a tier for this page load. Add time=day or night to override a view's default.
2. Wait until the city and near detail have appeared, then wait another five seconds before taking a screenshot or reading timing. Keep browser zoom at 100% and record viewport dimensions and DPR. Avoid switching tabs during a measurement.
3. After warmup, run `window.__revamp.calibrate()` for the machine check. For a JSON report, run window.__revamp.report() in the console, or window.__revamp.download() to save it. window.__revamp.clear() starts a fresh sample window. On the route view, use window.__revamp.restartRoute() to return the bike to the start and clear samples. The route stops adding samples at the endpoint. The report keeps up to 3,600 recent frame intervals and includes draw calls, triangles, geometry/texture counts, viewport, DPR, browser, tier and time.
4. Use the same preset, time, quality, viewport, browser and hardware before and after a change. Save screenshots as docs/revamp/captures/<view>-<time>-<quality>-<version>.png and JSON alongside them. Include the date and commit or worktree note in a short capture log.

## Fixed views

| View ID | URL suffix | Purpose |
| --- | --- | --- |
| copa-city | ?revamp=copa-city&quality=high | Seafront looking toward city and facade massing |
| copa-ocean | ?revamp=copa-ocean&quality=high | Beach, water, horizon and sun response |
| copa-street | ?revamp=copa-street&quality=high | Eye level walls, shops, signs and sidewalk |
| copa-traffic | ?revamp=copa-traffic&quality=high | Moving traffic and wide avenue composition |
| copa-bike | ?revamp=copa-bike&quality=high | Player bike from near game camera distance |
| copa-person | ?revamp=copa-person&quality=high | On foot courier, pose and material |
| arpoador | ?revamp=arpoador&quality=high | Pedra silhouette and vegetation |
| fort | ?revamp=fort&quality=high | Forte hero architecture and grounds |
| night-street | ?revamp=night-street&quality=high | Street lights, exposure and legibility |
| shop-interior | ?revamp=shop-interior&quality=high | Nearest enterable shop to the selected waterfront point |
| route | ?revamp=route&quality=high | Scripted 37 second Copacabana streaming pass |

The route camera moves from shore coordinate t=60 to t=470 at 11 metres per second, taking about 37 seconds after restart. It teleports the bike every four metres to exercise city streaming and camera rendering. This isolates rendering/streaming cost; it is **not** a bike physics or input latency benchmark. Run the normal manual ride separately for those. Download the route report after it reaches the endpoint. Camera and game position settle a few frames after a teleport; wait before still captures.

## Hardware and baseline log

Fill this table for at least one desktop and one supported phone. A browser FPS readout cannot reveal GPU execution time; use browser performance tools for CPU/GPU attribution when a frame exceeds budget.

| Device / GPU | Browser | Viewport / DPR | Tier | Route avg FPS | p95 ms | p99 ms | Calls / triangles | Textures / geos | Cold load | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| AMD Radeon Pro 560 (ANGLE Metal) | Chrome 159 | 1280 × 633 / 2 | High | 22.0 | 56.4 | 106.4 | 394 / 3.75M at endpoint | 59 / 466 at endpoint | Not measured | Full fixed route, 824 frames after warmup, commit 8b41a92 plus P0 harness. See captures/route-high-8b41a92.json and .png. |
| AMD Radeon Pro 560 (ANGLE Metal) | Chrome 159 | 1280 × 633 / 2 | High | 22.5 | 55.3 | 93.7 | 389 / 3.74M at endpoint | 59 / 466 at endpoint | Not measured | Repeat after other work quieted down, 844 frames. See captures/route-high-8b41a92-repeat.json. |
| AMD Radeon Pro 560 (ANGLE Metal) | Chrome 159 | 1280 × 633 / 1 | Low | 44.2 | 27.0 | 30.7 | 389 / 3.75M at endpoint | 59 / 466 at endpoint | Not measured | Same desktop and route, 1,645 frames. See captures/route-low-8b41a92.json and .png. |
| Supported phone pending | | | Low | | | | | | | Mobile capture is still needed. |

These desktop runs used the actual AMD GPU in a visible Chrome tab. The report contains frame intervals, not separate CPU/GPU timings; draw calls, triangles and resource counts are a snapshot at the route endpoint. System memory was 62% free before the repeat and 58% free after the Low run. The High repeat changed only 0.5 FPS from the first run. Switching to Low and DPR 1 nearly doubled FPS with similar draw calls and triangles. This strongly suggests pixel shading, render resolution, shadow filtering, or postprocessing cost is the larger constraint on this machine; a GPU timer or pass-by-pass profile is needed to identify which one. High is well below the provisional 60 FPS target, so P1/P2 art work should budget for optimization. The route teleports the rider and does not benchmark real input or bike physics.

## Performance after the car feature

Commit da862c8 adds stealing and driving cars. The P0 route was rerun on that commit with the same Chrome profile, AMD Radeon Pro 560, 1280 × 633 viewport, fixed route, High/Low presets, and warmup/restart protocol. System memory was 70% free before the new capture.

| Tier | Before car feature (8b41a92) | After car feature (da862c8) | Result |
| --- | --- | --- | --- |
| High, DPR 2 | 22.0–22.5 FPS; p95 55.3–56.4 ms | 22.0 FPS; p95 56.5 ms | Within the earlier run-to-run variation. |
| Low, DPR 1 | 44.2 FPS; p95 27.0 ms | 44.2 FPS; p95 27.4 ms | No meaningful change on this route. |

The new reports and endpoint images are captures/route-high-da862c8.json, route-high-da862c8.png, route-low-da862c8.json, and route-low-da862c8.png. This closes the *same-route regression measurement* for the car commit. The route is still a scripted bike traversal, so these numbers do not measure a carjacking animation or sustained driving in a stolen car; those need a separate scenario if car-specific performance becomes a concern.

An initial smoke image is in captures/headless-smoke-copa-city-low.png. It was rendered at 1280 × 633, DPR 1, Low, golden hour in headless Chrome 159 with software WebGL, from a temporary snapshot of commit 8b41a92 plus the P0 harness. The page mounted and selected the intended view. Headless Chrome did not advance a representative animation loop (the report had zero frame intervals), so this image is **not** a performance baseline. The full route capture above was then made in visible Chrome. A separate copa-city-high-live-working.png records the concurrently changing worktree and is for visual inspection only; do not compare its timing with the fixed commit route.

First visual notes from that smoke image: the city has recognizable massing and a useful seafront layout, but many facades read as flat repeated window bands; the nearest pedestrian is a dark, angular silhouette against the bright road; ground surfaces and building edges have little contact detail at eye level. These are candidates for P2, P4, and P6. Recheck them in normal desktop High before assigning scores or changing assets.

Record screenshots for the ten still views at High on desktop, and at least copa-city, copa-ocean, copa-bike, night-street, and route on mobile Low. Repeat with hud=1 for UI review. Record separate cold and warm load times from navigation to first fully populated frame, with a network trace showing any failed requests. Check console errors. Live radio is muted by the harness.

## Profiling build and automated captures (Claude, 2026-12-10)

`npm run build:profile` makes the release build with the capture harness and keeps names for the JS profiler. `npm run preview:profile` serves it on port 5321 with the `Document-Policy: js-profiling` header.

```sh
node scripts/capture.mjs <label> [views] [qualities] [--port= --width= --height=]
```

The script opens its own Chrome window with a temporary profile and the real GPU. The default 1280 × 720 window gives a 1280 × 633 viewport. For each view and quality, it loads the page, waits for the city to settle, runs the machine check, then runs the route to its endpoint or samples a still view for 12 seconds. It saves `<view>-<quality>-<label>.json` and `<view>-<quality>-<label>.png` in `docs/revamp/captures/`. Views and qualities are comma-separated and default to `route,car-route` and `low,high`.

`?revamp=car-route` puts the courier in a car with `game.devCar` and drives along the Atlantica's eastbound lanes from t=60 to t=470 at 14 m/s, braking for traffic.

`__revamp.calibrate()` runs a fixed workload and records its time as `calibrationMs` in every capture report. Normal is about 265 ms on the P0 MacBook. In some phases this machine runs about 2.4× slower, possibly from thermal throttling or background load. Earlier Low readings that day of 23–25 fps with 45 ms of CPU per frame came from one of those phases. The earlier 44.2 fps Low baseline may also have been affected. Always capture before and after back to back and reject any run whose check reads over 1.5× normal.

The reports also record `build` and `gpu`. With `EXT_disjoint_timer_query_webgl2`, `gpu` gives median, p95 and p99 GPU milliseconds per composer pass and in `totalMs`. It also includes `cpuMs` (main-thread milliseconds per frame), `shadowRedraws` and `scenePassOnShadowRedraw`. Add `&gpu=0` to turn off timer queries.

The console exposes these tools on `__revamp`.

- `cpuProfile(seconds)` takes a JS sampling profile and needs the profiling preview.
- `frameCosts(seconds)` measures milliseconds per `useFrame` callback. `spikes(seconds, overMs)` lists long frames and the callbacks that took the time.
- `programChurn(seconds)` shows materials whose shader program three re-resolves per draw.
- `census()` and `shadowCpu()` inspect the scene and shadow CPU cost. `sweep()` was too noisy to be useful on this machine. `scene` and `gl` are available for inspection.

`scripts/heap-profile.mjs` takes an allocation sample and heap snapshot in its own Chrome window. In Node, `scripts/heap-census.mjs` measures retained heap per planning step and `scripts/alloc-traffic.mjs` measures traffic garbage per simulated second.

These runs were captured back to back on the AMD Radeon Pro 560 in Chrome at 1280 × 633, with a normal machine check (263–269 ms). Frame times are median / p95 / p99 in ms. GPU and CPU times are medians in ms.

| Run | Before (417c52d) | After (d1807a4) |
| --- | --- | --- |
| route Low, DPR 1 | 58.0 fps, 16.7 / 22.3 / 27.0 (GPU 13.5, CPU 8.4) | 57.7 fps, 16.7 / 22.4 / 30.2 (GPU 13.5, CPU 7.9) |
| car-route Low, DPR 1 | 57.9 fps, 16.6 / 22.2 / 29.8 (GPU 13.3, CPU 7.5) | 56.4 fps, 16.6 / 23.5 / 38.5 (GPU 13.3, CPU 7.3) |
| route High | DPR 2, 23.6 fps, 41.7 / 53.2 / 132.8 (GPU 35.6, CPU 9.9) | DPR 1.5, 33.2 fps, 28.6 / 40.3 / 60.3 (GPU 23.9, CPU 9.2) |
| car-route High | DPR 2, 23.8 fps, 41.0 / 51.1 / 54.2 (GPU 35.2) | DPR 1.5, 32.9 fps, 29.0 / 39.0 / 42.3 (GPU 23.8) |

The JSON reports and PNGs are in `docs/revamp/captures/` under `<view>-<quality>-<commit>`.

- Low is GPU-bound near vsync. At High DPR 2 in a larger 1554 × 856 viewport, the main scene pass took 38.6 ms of 52 ms GPU time. Bloom + Vignette + ToneMapping and SMAA took about 7 ms each. Shadow redraws added about 12 ms GPU on Low and 1–6 ms CPU, below the cost of the measured hitches. No shaders compiled during the route.
- Full garbage collections took about 400 ms. The live heap was about 370 MB, with 270 MB of typed-array data, mostly geometry kept on the CPU after upload, and about 5.3 million small heap objects, including 2 million boxed numbers. Plan data included 33 MB for `planDetails`, 21 MB for street props and 16 MB for favelas.
- Allocations ran at 15–32 MB/s while riding. The traffic probe and index generated about 13 MB per simulated second in Node with 146 vehicles. Other sources included three.js uniform uploads, terrain lookups (`toCoast`, `coastZ`, `heightAt`) and `Math.hypot`. `ParkedBikes` LOD builds caused 150–500 ms frames for about a second after a teleport.
- Commit `d1807a4` set `forceSinglePass` on transparent `DoubleSide` materials and lowered High `maxDpr` from 2 to 1.5. Three draws those materials in two passes by default and bumps `material.version` each time. The cable-car glass was re-resolving its shader program 12 times per frame.

## Initial art direction for review

- **Place and time:** Rio's South Zone at late golden hour and night. Keep terrain, coast curve, avenue widths and landmark geometry recognizable. The target frame should have a clear foreground, useful human scale middle distance and Rio shaped horizon.
- **Color and exposure:** warm low sun on pale plaster, granite and sand; cooler open sky and water; night streets should remain navigable under practical lamps. Keep bright signs and headlights controlled so lit geometry retains detail.
- **Materials:** worn but inhabited, with specific contact marks: patched asphalt, mosaic joints, salt and sand at the seafront, rain streaks under sills, polished vehicle paint against matte rubber and concrete. Surface grain must read at the riding camera without repeating obvious texture tiles.
- **Form:** prioritize bike/rider silhouette, palms, Forte and Arpoador profile, shop openings, balcony depth, curb and seawall edges. Use geometry for silhouette and contact; shaders and decals for small repeated wear.
- **Life:** purposeful clustering around kiosks, crossings, benches and shops. People need recognizable poses and reactions, not just more instances. Keep navigable spaces clear.
- **Review:** judge each item from both chase and on foot views. Use rights cleared photographic references in the eventual art board; this text is the first style brief and does not authorize copying photographed artwork, brand marks or signage.

## Visual review scorecard

Score each capture 1–5 for silhouette, material response, exposure, grounding, animation, placement, Rio specificity, legibility and day/night consistency. Save notes explaining the lowest two scores and the next asset or code change needed. Fix the strongest visible weakness in the hero frame before adding citywide effects.
