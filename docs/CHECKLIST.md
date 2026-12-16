# Development checklist

Legend: ✅ done & verified · 🟡 partial · ⬜ not started

## Milestone 1: Foundation & visual prototype ✅ (2026-12-16)
- ✅ Monorepo (npm workspaces), `.gitignore`, git initialised
- ✅ React + TypeScript + Vite client (`apps/web`)
- ✅ React Three Fiber configured; full-screen canvas; 3D chunk lazy-loaded
- ✅ Arena: stage with procedural logo mat, padded bumper, LED strips, tiered stands, instanced animated crowd, big screen, lighting truss with light shafts, dust sparkles, reflective floor (high tier)
- ✅ Lighting: warm key spot (shadows), magenta/cyan rim lights, hemisphere fill, local Lightformer environment
- ✅ Two temporary fighters (original procedural designs) behind a typed character contract
- ✅ Idle animation: bounce with planted feet, breathing, sway, head motion, twitchy raised slap hand, guard hand, blinking, eye darts, expressions (smug/angry)
- ✅ Cinematic camera: orbiting menu shot, wide + two close-up arena shots, damped dolly transitions, hand-held drift, menu-aware off-centre framing, portrait-screen FOV compensation
- ✅ Main menu (Enter the Arena, Graphics High/Low) and arena HUD (nameplates, camera shots, back to menu); keyboard shortcuts
- ✅ Post-processing: bloom, vignette, ACES tone mapping (high); SMAA + vignette (low)
- ✅ Verified on the production build (`npm run build` + `npm run preview`, from the repo root) in headless Firefox:
  - Rendered at 1600×900 and 390×844. Inspected the menu, all three arena shots, the low tier in the arena, and both phone close-ups.
  - Every menu and HUD button clicked (Enter the Arena, Graphics, ← Menu, Wide/Max/Patty), plus the Enter, Esc, 1, 2 and 3 keys.
  - Idle motion confirmed by pixel-diffing two frames 0.4 s apart: the fighter regions change; a static stage-floor control region doesn't.
  - No page errors. One harmless library warning (see below).
- 🟡 Implemented but not observed: adaptive pixel ratio (`PerformanceMonitor`) never triggered in testing; the touch-only hiding of key hints hasn't been tested on a real touch device

### Known limitations / follow-ups
- Characters are procedural stand-ins, not rigged GLBs, and the meshes are not merged (≈100 draw calls per fighter). Fine for two fighters; revisit with real assets.
- R3F 9.8 internally uses the deprecated `THREE.Clock` and logs one console warning. This is harmless and should go away when R3F updates.
- Headless FPS readings are capped at 60 and don't represent real devices. Real-device profiling (desktop and mobile) is still to do.
- The UI uses system fonts. A licensed, self-hosted display font would improve the branding.
- Max's eyebrows sit partly under his headband, so his "smug" expression is subtle in close-ups.
- On portrait phones, the jumbotron text sits behind the HUD nameplates in the wide shot.
- Brief note: the architecture write-up was produced alongside Milestone 1 rather than before it. From M2 on, the plan comes first.

## Milestone 2: Character creator (manual) ⬜
- ⬜ Appearance schema validation (shared package)
- ⬜ Creator UI: face shape, hair style/colour, eye colour, skin tone, clothing, accessories, proportions
- ⬜ Live 3D preview using the character contract
- ⬜ Local save of created characters

## Milestone 3: Character pipeline (GLB) ⬜
- ⬜ Standard rig spec (bone names, blend-shape names) documented
- ⬜ `GltfCharacter` implementing `CharacterProps`
- ⬜ Animation clips (idle, slap, dodge, block, hit, KO) + blending
- ⬜ Asset optimisation (meshopt/Draco, KTX2 textures)

## Milestone 4: Local combat prototype ⬜
- ⬜ Character controller & Rapier physics
- ⬜ Slap, dodge, block; hit detection; damage; knockback & reactions
- ⬜ Facial reactions, camera shake, hit-stop, particles, audio
- ⬜ Rounds & match flow

## Milestone 5: Multiplayer ⬜
- ⬜ `apps/server` (Node + Socket.IO), private rooms, invite links, 2-player cap
- ⬜ Ready-up sync, server-authoritative state & attack validation, duplicate-event protection
- ⬜ Interpolation, client prediction, disconnect/reconnect

## Milestone 6: Photo-based characters ⬜
- ⬜ Private upload flow with validation and minimal retention
- ⬜ Generation/commission pipeline → rigged GLB with blend shapes (human-in-the-loop; no "one-photo magic")

## Later
- ⬜ PostgreSQL persistence · ⬜ Deploy (Vercel + Node host) · ⬜ Performance passes on real devices
