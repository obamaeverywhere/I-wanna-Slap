# Architecture

## Monorepo (npm workspaces)
| Package | Purpose |
| --- | --- |
| `packages/shared` (`@slap/shared`) | Shared by client and server. Covers constants, the **deterministic combat simulation**, frame data, the input buffer, the practice bot, the character appearance schema and validator, and the Socket.IO protocol types. It ships as TypeScript source, with no build step. |
| `apps/web` (`@slap/web`) | Game client. Uses React 19, TypeScript, Vite 8, three.js r187, React Three Fiber 9, drei 10, postprocessing and Zustand 5. |
| `apps/server` (`@slap/server`) | Authoritative multiplayer server. Uses Node, TypeScript and Socket.IO 4, and runs via `tsx`. |

## Core idea: one simulation, two drivers
```
                 ┌──────────── @slap/shared ────────────┐
                 │ createMatch / stepMatch (pure, 30 Hz) │
                 │ createInputBuffer, createBot          │
                 └───────┬──────────────────────┬───────┘
        practice (offline)│                      │online
  apps/web/game/practice  │                      │ apps/server (authoritative)
  sim + bot in the browser│                      │ sim per room; clients send intents
                 ▼                               ▼
          apps/web/game/matchView.ts  ◄── apps/web/net (snapshots, interpolation)
          (match state + event stream + intent sink)
                 │
     characters · effects · audio · camera · HUD  (read only)
```
- **Deterministic simulation:** stepping is pure, uses a fixed tick and a seeded RNG, and never touches `Date` or `Math.random`. The same code decides practice matches in the browser and online matches on the server.
- **Clients send intents, never outcomes.** Every intent carries an increasing `seq`, and the server drops duplicates and rate-limits. Damage, hits and health are decided only by `stepMatch`.
- **`matchView` is the single seam.** Exactly one driver writes to it: the practice driver, or the online session. Presentation code (characters, VFX, audio, camera, HUD) only reads it, and input code only calls `sendIntent`.
- **Physics engine: none.** Rapier was considered and left out. Slap combat needs simple 1D knockback, which a deterministic custom model in the shared simulation handles. A general physics engine would add about 2 MB of WASM and complicate the authoritative netcode.

## Client structure (`apps/web/src`)
| Path | Owner / role |
| --- | --- |
| `App.tsx`, `state/gameStore.ts`, `config.ts` | Integration. Phases (`menu`, `creator`, `lobby`, `match`), the selected fighters, quality, and the server URL. |
| `game/matchView.ts` | Integration. The match state store, event bus and intent sink. |
| `game/arenas.ts`, `scene/arena/` | Arena choice (saved per device) and one scene per arena (`StadiumArena`, `RooftopArena`, `TeaStallArena`, `WeddingArena`), switched by `ArenaScene`. Lights, sky and fog per arena in `looks.ts`; shared pieces in `parts.tsx`; drawn textures in `sceneryTextures.ts`. The crowd takes a seating layout per arena. |
| `game/practice/`, `game/input/`, `ui/match/` | Practice driver (sim + bot, or a second controller in 2-player mode), keyboard, touch and game controller input (`GamepadInput.tsx`, mapping in `padMap.ts`, menu navigation in `padNav.ts`), match HUD, results, pause. |
| `net/`, `ui/lobby/` | Online session (socket, snapshots, interpolation, reconnect) and the lobby UI. |
| `creator/`, `photo/`, `scene/characters/parts/`, `ProceduralCharacter.tsx` | Character creator, on-device photo colour sampling, and character meshes. |
| `scene/characters/animation/` | Per-action animation, blending and facial reactions, timed from the shared frame data. |
| `scene/effects/`, `scene/camera/cameraFx.ts`, `audio/` | Particles, comic words, shake/focus/slow-mo, post-processing (`PostFX.tsx`; the costly extras are gated by `richFx.ts`), and synthesised audio. |
| `scene/perf/`, `game/matchClock.ts` | Smoothness: merged static scenery, sharpness that follows the frame rate, exact position following, and the match step that runs just before each drawn frame. |
| `scene/arena/`, `scene/camera/CameraRig.tsx`, `scene/Fighters.tsx`, `scene/GameCanvas.tsx` | Arena, camera direction and canvas setup. |

## Rules that keep modules independent
1. Appearance types live in `@slap/shared`, because the server validates them with `sanitizeAppearance`.
2. Procedural bones use Mixamo-style names (`rig.ts`), so a future rigged GLB character can implement the same `CharacterProps` and animation interface.
3. No external runtime assets. Textures are drawn on canvases, sounds are synthesised, and reflections come from local Lightformers. That means nothing to license and nothing that leaks to CDNs.
4. Each UI module imports its own CSS file. `styles/global.css` holds only design tokens and shared controls.

## Configuration
- `VITE_SERVER_URL` (build time) sets the multiplayer server URL. In `npm run dev` it defaults to `http://<host>:3001`; when unset in a production build, online play is shown as unavailable.
- Server environment: `PORT` (default 3001) and `CLIENT_ORIGINS` (a comma-separated CORS allowlist).
