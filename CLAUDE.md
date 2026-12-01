# Groundrunner

A low-poly browser motorcycle delivery game in Rio de Janeiro's South Zone at golden hour. It grew out of Céu do Rio (the flight game in `../skyrunner`): same procedural map, but you ride a delivery bike through it. The bike's handling, engine, sound, model and camera are ported from `../delivery-game` (TypeScript, vanilla three.js + Rapier) into this JS / React Three Fiber codebase. Portfolio piece: three.js with React Three Fiber, custom GLSL shaders, and procedural terrain. Everything is generated in code, with no model files yet.

Roadmap: step 1 (done) is a drivable motorcycle on the map. Next comes the delivery loop: orders, pickup and drop-off points, cargo that reacts to how you ride, and pay. See delivery-game's DESIGN.md for that design.

## Commands
- `npm install`, then `npm run dev` for local dev (Vite, http://localhost:5173)
- `npm test` runs the Node test runner over `src/**/*.test.js` (engine, acceleration, collision, touch input)
- `npm run build` outputs `dist/index.html`, one self-contained file (vite-plugin-singlefile) you can host anywhere
- Debug in the browser console with `window.__game`, the live game state. `__game.teleport(x, z, heading)` drops the rider on the ground at a point; `__game.rider` is the live `Rider`

## World coordinates
- +x = east, -z = north (inland/mountains), +z = south (Atlantic). Units are about 1 m vertically; horizontal distances are compressed about 2x versus the real city.
- The map is 7000 × 7000, centred on the origin. Arpoador is near x≈-120, Pão de Açúcar at (2060, -70), Corcovado at (340, -1480), Dois Irmãos around (-1800, -200), Pedra da Gávea at (-2950, -760).

## Architecture
- `src/world/terrain.js` is the single source of truth for geography. `heightAt(x,z)` is analytic: coastline curve + peaks + noise. It also holds the favela zones, landmark names, and the city grid (`cityTop` / `cityFoot` / `cityFootZ`). Change geography here and everything else follows (mesh, water depth, minimap, collision).
- `src/world/collide.js` is what the rider and camera collide with. `terrainGrid()` samples `heightAt` once at the terrain mesh's vertices; Terrain.jsx builds its mesh from the same array and `terrainAt()` interpolates with the same triangle split, so the bike sits exactly on the ~16.7 m faces you see. Solids are boxes turned about the vertical (towers, favela houses, trees, palms, umbrella poles, Jockey stands) registered by City.jsx via `addSolid()` while it builds, in a 16 m spatial hash. Roofs can be ridden on; walls push the rider's circle out. The sea (terrain under 0.6 m, above the swell), slopes steeper than 0.75 to ride up, and the map edge are walls too. `slideRider()` slides along all of them; `rayDistance()` / `solidTopAt()` keep the camera out of walls.
- `src/world/Terrain.jsx` builds a 420×420 flat-shaded mesh with vertex colours chosen by height, slope, and zone. Ground detail is drawn on top in the fragment shader (`GROUND_FRAG`): streets only along block edges that have a tower, plots under towers, grass squares, the Jockey Club racetrack, the lagoon's park / cycle path / ring avenue, and the Copacabana wave promenade. It is driven by the per-vertex `aGround` and `aLake` attributes and a one-texel-per-block `uCityMap` texture filled from `cityTop` / `cityFoot` / `cityPlaza`.
- `src/world/Water.jsx` is a custom ShaderMaterial ocean: vertex waves, faceted normals via dFdx/dFdy, bathymetry baked to a DataTexture for depth colour and shore foam, fresnel, sun glint, and three.js fog chunks.
- `src/world/Sky.jsx` is a gradient sky dome whose horizon colour equals the fog colour (see `env.js`) so the fog blends seamlessly.
- `src/world/City.jsx` builds everything instanced: tower blocks (which also fill `cityTop` and register solids), favela houses with blue water tanks, palms, beach umbrellas, clouds, boats, the Pão de Açúcar cable car, hang gliders over São Conrado, and Christ the Redeemer on the Corcovado summit. Tower and favela facades (windows, lit glass, storeys, base shading, roofs) are drawn in the fragment shader via `facadeMat()` with the `TOWER_FACADE` / `FAVELA_FACADE` GLSL chunks; the buildings themselves are still plain instanced boxes. Extra scenery detail uses its own `mulberry32` stream so the shared `rand` sequence, and therefore the city layout, doesn't shift.
- `src/Bike.jsx` is the player: it reads keyboard and touch input, runs the rider at a fixed 60 Hz step with interpolated rendering (as delivery-game does), drives the chase camera and engine sound, places the blob shadow, does the title-screen camera orbit, and copies the rider's state onto `game`.
- `src/bike/` is the port from delivery-game. Keep it in step with the originals when the handling changes there:
  - `rider.js` (from `src/bike/rider.ts`): throttle / brake / drag, steering that tightens when full lock is held, lean, terrain following, airtime off crests, sliding along walls, paddling backwards when the brake is held at a standstill. Heading 0 faces +z (south); forward is (sin h, 0, cos h).
  - `tuning.js` (from `src/sim/tuning.ts` plus rider constants): every handling and engine number. Deliberate differences from delivery-game: the bike is scaled to `BIKE_SCALE` (0.55); the engine drives through the current gear (`driveAccel()`, so only 5th reaches 100 km/h, about 12 s from a standstill) instead of a flat acceleration; and steering is gentler, eases in over ~0.1 s and widens at speed.
  - `engine.js` (from `src/sim/engine.ts`): revs, automatic gearbox, clutch slip, shift cut. Pure, tested.
  - `bikeAudio.js` (from `src/audio/bikeAudio.ts`): synthesised single-cylinder engine, wind, tyre squeal, wall scrape, landing thump, rough-ground rumble (sand and dirt, where delivery-game has cobbles), foot scuffs. `bikeAudio.start()` runs on the Ride button.
  - `bikeModel.js` (from `src/bike/bikeModel.ts`): the commuter bike and the rider with IK arms and legs, six draw calls, flat shaded here.
  - `chaseCamera.js` (from `src/bike/chaseCamera.ts`): far / near chase on a spring arm, and first person. V cycles views (saved in localStorage).
- `src/ui/HUD.jsx` is a DOM overlay (title, speed / gear / revs gauges, minimap, landmark toasts). It reads the mutable `game` object on rAF, so there's no React state in the hot path. The minimap is a 4 m/px street map baked once from the terrain grid and the registered solids when the first ride starts, drawn north-up around the rider.
- `src/quality.js` defines the Low / Medium / High graphics levels (pixel-ratio cap, shadow map size and filter, SMAA preset) and saves the player's choice. `App.jsx` applies the active level; Auto starts at Medium and falls back to Low if the frame rate stays under about 50 fps. The picker is on the title screen.
- `src/Lights.jsx` re-renders the sun shadow map only when the rider has moved 64 m (static casters only). The bike's own shadow is a blob quad in `Bike.jsx`; the bike receives shadows but doesn't cast. Don't give moving objects `castShadow`.
- Post-processing lives in `App.jsx`: Bloom, Vignette, ACES tone mapping, SMAA. Materials that should glow use `toneMapped={false}` and emissive values above 1.

## Conventions
- Game state is one mutable object (`game` in `game.js`). Don't put per-frame values in React state.
- New scenery goes through `makeInstanced()` in City.jsx; don't add thousands of meshes. If the rider shouldn't drive through it, also `addSolid()` it.
- Gameplay runs in the fixed step (`Rider.step`); don't put it in per-frame render code.
- Keep the low-poly look: `flatShading`, low segment counts, no textures unless deliberate.
- Seeded RNG (`mulberry32`) keeps the city identical on every load. Towers use one stream per block, and favelas, trees and palm extras have their own streams, so editing one thing doesn't reshuffle the others.

## Ideas / next steps
- Delivery loop (step 2): order picker, pickup / drop-off markers and a guide arrow, cargo condition from the rider's telemetry (`rider.telemetry` already publishes speed, braking, airtime, landings and scrapes), pay and a results screen
- Streets through the favelas: right now the houses are wall to wall, so the favelas are solid blocks you ride around. Alleys and stairs like delivery-game's hillside would open them up
- Traffic (cars on the avenues, motorbikes on the hills), as in delivery-game
- Wheelies, crashes and respawn at the last safe spot
- Gravity along slopes (the delivery-game handling ignores it; fine on its roads, less so on open hillsides)
- Night mode: emissive windows in the favelas and along Avenida Atlântica, beach lights, headlight; this is where the bloom will shine
- Deploy: Vercel, or a subpath of julianreyes.dev; record a 20–30 s clip for social
