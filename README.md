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

**Arenas:** the **Arena** button on the menu switches between Slap Stadium, Rooftop (ছাদ), Tea Stall (চায়ের দোকান), Wedding Hall (বিয়ে বাড়ি) and Random (a new arena every match). The choice is saved on the device. Online, both players see the room creator's arena, and the creator can change it in the room. Arenas are scenery only: the fighting floor is the same everywhere.

## Controls
| Action | Keyboard | Touch | Controller (Xbox / PlayStation) |
| --- | --- | --- | --- |
| Walk | ← → or A D (hold) | ◀ ▶ pad (hold, slide to turn) | D-pad or left stick |
| Quick slap | J or F | SLAP | X / □, or RB / R1 |
| Heavy slap | K or G | HEAVY | Y / △, or RT / R2 |
| Block (hold) | ↓, S or L | BLOCK | D-pad ↓, LB / L1 or LT / L2 |
| Jump (hold ← / → to flip that way) | ↑ or W | JUMP, or flick up on the pad | A / ✕ or D-pad ↑ |
| Dodge | Space | DODGE | B / ○ |
| Taunt | T | TAUNT | View / Create |
| Pause | Esc or P | ❚❚ | Menu / Options |
| Mute | M | 🔈 | (none) |

**Game controllers** work in any modern browser (the browser only shows a controller after a button is pressed). In menus the D-pad moves, A / ✕ chooses and B / ○ goes back. With **two controllers**, the menu offers **2 Players · same screen**, where the second controller plays the right-hand fighter instead of the bot. Controllers rumble on hits in Chrome and Edge.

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
