# KOSHAY DE!

**রাগের একটাই সমাধান**

A browser-based 3D cartoon slap-fighting game for two players. Formerly "I WANNA SLAP", which the repository, web address and server address still use.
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

The **Bot name** box on the menu renames your practice opponent. Leave it empty to use the bot's own name.

## Controls
| Action | Keyboard | Touch |
| --- | --- | --- |
| Walk | ← → or A D (hold) | ◀ ▶ pad (hold, slide to turn) |
| Quick slap | J or F | SLAP |
| Heavy slap | K or G | HEAVY |
| Block (hold) | ↓, S or L | BLOCK |
| Jump (hold ← / → to flip that way) | ↑ or W | JUMP, or flick up on the pad |
| Dodge | Space | DODGE |
| Taunt | T | TAUNT |
| Pause | Esc or P | ❚❚ |
| Mute | M | 🔈 |

The arc on the floor is your slap reach: blue means step closer, orange means a slap will connect.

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
- [System: Bangla lines (and font and voice credits)](docs/systems/03-bangla-lines.md)
