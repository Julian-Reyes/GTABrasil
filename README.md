# Groundrunner

A low-poly motorcycle delivery game in Rio de Janeiro, built with three.js and React Three Fiber. Ride a delivery bike along the Copacabana and Ipanema beachfront, through the city streets, round the Lagoa and up the hills to the foot of the favelas, with Pão de Açúcar and Corcovado above you. Step 1, a drivable bike on the map, is done; deliveries are next.

```bash
npm install
npm run dev     # play locally
npm test        # unit tests (Node test runner)
npm run build   # dist/index.html, a single self-contained file
```

**Controls:** W / ↑ throttle, S / ↓ / Space brake (hold it when stopped to back up), A/D or ←/→ steer (hold full lock for a tighter turn), V camera (far, near, first person), R respawn, M mute, Esc menu.

**Touchscreen:** drag the bottom stick sideways to steer, and hold Gas or Brake with your other thumb. Menu, Respawn, Camera and Mute are on screen. To try it on a phone during development, run `npm run dev -- --host 0.0.0.0` and open the network URL on the same Wi-Fi.

The handling, engine and gearbox, synthesised engine sound, bike and rider model and chase camera are ported from the companion `delivery-game` project. Terrain, city, water and sky are all procedural (no asset files). The ocean and sky are custom GLSL shaders.
