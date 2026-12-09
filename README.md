# GTA Brasil

An open-world, GTA-style browser game set in Rio de Janeiro, built with three.js and React Three Fiber.

It is a fork of [groundrunner](https://github.com/Julian-Reyes/groundrunner), a motorcycle delivery game, and keeps its history. The procedural South Zone map comes with it: the Copacabana and Ipanema beachfront, the city streets, the Lagoa, the favelas, Pão de Açúcar and Corcovado, traffic, crowds, and day and night.

## Roadmap

1. **Map**: grow and refine Rio into a full open-world map.
2. **Gameplay**: GTA-style play (on foot and in vehicles, stealing cars, combat, police and wanted levels, missions), replacing the delivery loop.
3. **AAA visuals**: much better graphics, assets, and detail at every scale, so it looks and feels like a real AAA game.

## Run it

```bash
npm install
npm run dev     # http://localhost:5320
npm test        # unit tests (Node test runner)
npm run build   # dist/index.html, a single self-contained file
```

**Riding:** W / ↑ throttle, S / ↓ / Space brake (hold it when stopped to back up), A/D or ←/→ steer, V camera, F off and on the bike, R respawn, M mute, Esc menu.

**On foot:** click the game to take the mouse. The mouse looks around, WASD moves (Shift runs), right mouse aims, left mouse fires, R reloads, the mouse wheel changes weapon, and Tab opens the weapon wheel (the world slows while it's open): hold it, point at a gun and let go, or tap it and click one. You always step off the bike unarmed.

**Shooting from the bike:** the pistol and the SMG work one-handed on the bike. With the mouse captured, scroll or hold Tab to draw one (a quick tap of Tab is still the phone). The mouse then looks around the bike, right mouse aims, left mouse fires, R reloads, and the keys keep riding. There are three guns for now: a pistol, a submachine gun and an assault rifle. Esc lets the mouse go and pauses.

To try it on a phone during development, run `npm run dev -- --host 0.0.0.0` and open the network URL on the same Wi-Fi.

## Remotes

- `origin`: this repo (GTABrasil).
- `groundrunner`: the upstream game. `git pull groundrunner main` brings in new groundrunner work.
