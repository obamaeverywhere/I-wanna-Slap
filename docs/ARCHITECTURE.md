# Architecture

## Monorepo
npm workspaces (built into npm, so there is no extra tool to learn). Packages live under `apps/*` today and will extend to `packages/*` later.

| Package | Status | Purpose |
| --- | --- | --- |
| `apps/web` (`@slap/web`) | ✅ M1 | Game client: React 19, TypeScript, Vite 8, three.js r187, React Three Fiber 9, drei 10, postprocessing, Zustand 5 |
| `apps/server` | planned (multiplayer milestone) | Node + TypeScript + Socket.IO, server-authoritative match simulation |
| `packages/shared` | planned (with server) | Shared types: protocol messages, character appearance schema, constants |

## Why these technologies
- **React Three Fiber (R3F):** declares the three.js scene as React components. Each game system becomes a self-contained component with its own per-frame `useFrame` loop. Frame updates mutate three.js objects directly (no React re-render), so it stays fast.
- **drei:** a curated set of R3F helpers. M1 uses `Environment`/`Lightformer` for locally generated reflections, `MeshReflectorMaterial`, `Sparkles` and `PerformanceMonitor`.
- **postprocessing:** bloom, vignette and tone mapping merged into very few passes. This gives the "cinematic" look cheaply.
- **Zustand:** a tiny global store. UI components subscribe reactively, and 3D loops read it non-reactively with `getState()` inside `useFrame`. Changing a camera shot therefore never re-renders the scene graph.
- **Vite:** fast dev server, and code-splitting via dynamic `import()`.

## Client structure (`apps/web/src`)
```
App.tsx                 Shell: lazy-loads the 3D canvas, mounts UI overlays
state/gameStore.ts      Phase (menu|arena), camera shot, quality tier
scene/
  GameCanvas.tsx        <Canvas> setup: DPR, shadows, fog, adaptive resolution
  Fighters.tsx          Places the two stand-in characters
  arena/                Stage, stands, crowd, big screen, light rig, procedural textures, lighting
  characters/           Character contract (types.ts), rig, procedural character, idle animation, presets
  camera/               Shot definitions + CameraRig director
  effects/PostFX.tsx    Post-processing stack per quality tier
ui/                     Menu, arena HUD, loading screen, keyboard shortcuts
styles/global.css       All UI styling
```

## Key design decisions
1. **Character contract first.** `CharacterProps` / `CharacterAppearance` (in `scene/characters/types.ts`) are what the rest of the game consumes. Today `ProceduralCharacter` implements them. Later a `GltfCharacter` (rigged GLB from the creator or photo pipeline) will implement the same props.
2. **Humanoid bone names.** Procedural bones use Mixamo-style names (`Hips`, `Spine`, `LeftForeArm` …), so the animation layer can later target a real skeleton by the same names.
3. **Expressions as an enum.** `neutral | smug | angry | shocked` drive brow and mouth poses now. On GLB characters they will map to blend-shape weight sets.
4. **No external runtime assets.** All textures are generated on canvases at runtime, and reflections use local Lightformers. That means nothing to license, nothing to download, and nothing leaks to third-party CDNs.
5. **The 3D scene is lazy-loaded.** The menu shell paints immediately, and three.js arrives in a separate chunk.
6. **Quality tiers.** `high`: MSAA, bloom, reflective floor, 2048 shadows, full crowd. `low`: SMAA, no bloom or reflections, 1024 shadows, half the crowd. `PerformanceMonitor` also lowers the pixel ratio automatically when FPS drops.
