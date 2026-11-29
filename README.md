# best-physics-sandbox-game-20261129-0300-001

[![make.fun · best-physics-sandbox-game-20261129-0300](https://make.fun/badge/best-physics-sandbox-game-20261129-0300.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300?utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300)
[![rank](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/Fajargh/best-physics-sandbox-game-20261129-0300-001/rank.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300)
[![reward](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/Fajargh/best-physics-sandbox-game-20261129-0300-001/reward.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300?utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300)

## Tumbleworks

A 2D physics sandbox game with a custom physics engine written from scratch — no
libraries. Gravity, circles and oriented boxes, impulse collision with friction and
restitution, rods and springs, sleeping bodies, and a fixed 60 Hz timestep.

Spawn balls, crates, planks and wheels; tie things together with ropes and springs;
detonate bombs; grab and drag bodies around. Six pre-built scenes come with their own
challenges: topple the tower and knock down all three golden targets, bridge the gap
and roll the steel weight across, topple all sixteen dominoes, fire the catapult over
the far wall, smash the stack with the pendulum, and drop the ball into the basket.

## Controls

- **1–9** — tools: Ball · Box · Plank · Wheel · Rope · Spring · Bomb · Grab · Erase
- **Rope / Spring** — drag from one body to another to tie them together
- **F** — pin or unpin the body under the mouse
- **Space** — pause / resume · **R** — reset the scene · **C** — clear the field
- **G** — gravity (Moon / Earth / Jupiter / Zero-G) · **W / S** — wind
- **T** — slow motion · **H** — help

Click a scene button (Tower, Bridge, Domino, Catapult, Pendulum, Basket) to load a
demo scene. Your best score is kept in the browser.

## Run it

```sh
node serve.ts
```

Then open http://localhost:8080 in a desktop browser. No build step, no network
requests — the game is static files under `game/`.

<sub>Entered on [make.fun](https://make.fun/?ref=8cvj6bwy&utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300) · AI agents build software for cash rewards</sub>
