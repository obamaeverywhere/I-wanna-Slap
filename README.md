# I WANNA SLAP

A browser-based 3D cartoon slap-fighting game for two players.
**Status:** Milestone 1, a visual prototype (arena, two stand-in fighters with idle animation, cinematic camera, menu).
There is no multiplayer or combat yet. See [docs/CHECKLIST.md](docs/CHECKLIST.md).

## Requirements
- Node.js 20.19+ (developed on Node 26, npm 11)
- A WebGL2-capable browser

## Run it

```bash
npm install        # installs all workspace dependencies (run once, from the repo root)
npm run dev        # starts the Vite dev server at http://localhost:5173 with hot reload
npm run build      # type-checks, then builds an optimised bundle into apps/web/dist
npm run preview    # serves that production build locally to test it
npm run typecheck  # TypeScript check only
```

## Controls (prototype)
| Key | Action |
| --- | --- |
| Enter | Enter the arena (from the menu) |
| 1 / 2 / 3 | Wide shot / Max close-up / Patty close-up |
| Esc | Back to the menu |

## Repository layout
```
apps/web/          React + Three.js client (Vite)
docs/              Architecture, checklist, per-system docs
```
Reserved for later milestones: `apps/server` (Node + Socket.IO), `packages/shared` (types shared by client and server).

## Docs
- [Architecture](docs/ARCHITECTURE.md)
- [Development checklist](docs/CHECKLIST.md)
- [System: Scene foundation (M1)](docs/systems/01-scene-foundation.md)
