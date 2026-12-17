# System: Scene foundation (Milestone 1)

> **Partly superseded by the full-game build (2026-12-16):**
> - The arena HUD, camera-shot chips, the 1/2/3 keys and `enterArena` were removed. Matches now use an automatic tracking camera with a KO close-up; see `CameraRig.tsx`.
> - `idleAnimation.ts` moved to `scene/characters/animation/` and is now one part of the full animation system.
> - The phases are now `menu`, `creator`, `lobby` and `match`.
>
> The arena, lighting and character-contract sections below still apply. See `docs/ARCHITECTURE.md` for the current structure.

## What it does
Renders the arena with two idle fighters, a cinematic camera and the title menu. There is no gameplay yet.

## Flow
1. `App` renders the UI overlays and `lazy(() => import('./scene/GameCanvas'))`. A loading screen shows while the 3D chunk downloads.
2. `GameCanvas` creates the `<Canvas>` (no built-in tone mapping, because post-processing handles it) and mounts `Lighting`, `Arena`, `Fighters`, `PostFX` and `CameraRig`.
3. UI buttons call Zustand actions (`enterArena`, `returnToMenu`, `setCameraShot`, `toggleQuality`). `CameraRig` reads the store every frame and eases toward the active shot.

## Characters
- `types.ts`: the contract (`CharacterAppearance`, `CharacterProps`, `Expression`, `CharacterAnimation`).
- `rig.ts`: bone names, ref creation and rest-pose dimensions.
- `ProceduralCharacter.tsx`: skins one sculpted mesh (see `parts/`) to the named bone groups. Materials are created per character and disposed on unmount.
- `idleAnimation.ts`: a pure per-frame function `updateIdle(bones, state, t, dt, handedness, expression)`. The knee angle is solved from the hip drop, `acos((L - drop) / L)`, so the feet stay planted while the body bounces.
- `presets.ts`: the built-in fighters, with Bangladeshi names.

## Camera
- `shots.ts`: menu orbit parameters and the `wide` / `p1` / `p2` shots.
- `CameraRig.tsx`: exponential damping (`MathUtils.damp`) on position, look-at target and FOV, plus a small hand-held drift. In the menu it uses `camera.setViewOffset`: on landscape screens the frame shifts right so the menu doesn't cover the fighters, and on portrait screens it shifts up. On narrow aspect ratios the vertical FOV widens so both fighters stay in frame.

## Extending
- **New camera shot:** add it to `CameraShot` in the store and to `ARENA_SHOTS`, then add a HUD button.
- **New expression:** add it to `Expression` and to `FACE_POSES` in `idleAnimation.ts`.
- **New hair style or accessory:** extend the union in `types.ts` and handle it in `Hair` or `HeadMeshes`.

## Verification performed
See the Milestone 1 "Verified" entry in [CHECKLIST.md](../CHECKLIST.md). It was run on the production build in headless Firefox and covers every button, every shortcut, a pixel-diff check that the idle animation moves, and both desktop and phone viewports.
Not yet done: profiling on real devices (headless FPS is vsync-capped at 60 and says nothing about real hardware).

## Audience (2026-12-18)
- `scene/arena/Crowd.tsx` seats the spectators and turns match events into one "excitement" value (0 to 1) that rises fast and settles slowly.
- `crowd/fanGeometry.ts` is one spectator as a single merged shape. Hairstyles a spectator does not have are folded away in the shader, so everyone shares one draw call.
- `crowd/crowdMaterial.ts` does all movement on the graphics card: clapping, cheering, jumping, waving.
- `crowd/propTextures.ts` draws the Bangla signs and the flag. To add a sign, add a line to `SIGNS`.
