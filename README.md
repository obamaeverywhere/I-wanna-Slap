# I WANNA SLAP

A browser-based 3D cartoon slap-fighting game for two players.
**Status:**
- **Playable:** practice vs a bot, the character creator, and 1v1 online play through private invite links. Online play needs the game server running.
- **Progress:** see [docs/CHECKLIST.md](docs/CHECKLIST.md).

## Requirements
- Node.js 20.19+ (developed on Node 26, npm 11)
- A WebGL2-capable browser

## Run it
```bash
npm install          # installs every workspace (run once, from the repo root)
npm run dev          # game client → http://localhost:5173
npm run dev:server   # multiplayer server → http://localhost:3001 (needed for Play Online)
npm test             # sim, bot, appearance and server tests
npm run typecheck    # all packages
npm run build        # production client → apps/web/dist (set VITE_SERVER_URL to enable online)
```

## Controls
| Action | Keyboard | Touch |
| --- | --- | --- |
| Quick slap | J or ← | SLAP |
| Heavy slap | K or → | HEAVY |
| Block (hold) | L or ↓ | BLOCK |
| Dodge | Space or ↑ | DODGE |
| Taunt | T | TAUNT |
| Pause | Esc or P | ❚❚ |
| Mute | M | 🔈 |

## Repository layout
```
apps/web/          React + Three.js client (Vite)
docs/              Architecture, checklist, per-system docs
apps/server/       Authoritative multiplayer server (Node + Socket.IO)
packages/shared/   Combat sim, bot, protocol and appearance schema (shared by client and server)
```

## Docs
- [Architecture](docs/ARCHITECTURE.md)
- [Development checklist](docs/CHECKLIST.md)
- [System: Scene foundation (M1)](docs/systems/01-scene-foundation.md)
- [System: Multiplayer server + deploy guide](docs/systems/server.md)
- [System: Photo pipeline](docs/systems/photo-pipeline.md)
