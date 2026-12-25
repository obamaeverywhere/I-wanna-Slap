import { Suspense, useEffect, useRef, useState } from 'react'
import { Canvas } from '@react-three/fiber'
import { PerformanceMonitor } from '@react-three/drei'
import { PCFShadowMap } from 'three'
import { useGameStore } from '../state/gameStore'
import { ArenaScene } from './arena/ArenaScene'
import { ARENA_LOOKS } from './arena/looks'
import { useShownArena } from '../game/arenas'
import { Lighting } from './arena/Lighting'
import { Fighters } from './Fighters'
import { CameraRig } from './camera/CameraRig'
import { PostFX } from './effects/PostFX'
import { dropRichFx, useRichFx } from './effects/richFx'
import { MatchEffects } from './effects/MatchEffects'
import { ReachMarker } from './effects/ReachMarker'
import { CreatorPreview } from '../creator/CreatorPreview'

/**
 * Full-screen WebGL canvas. Lazy-loaded by App so the menu shell paints before
 * three.js finishes downloading.
 */
/** How long a lost 3D context may take to come back before the view is rebuilt on Low. */
const RESTORE_WAIT_MS = 2500

/** The GPU can drop the context (usually out of memory on phones). Rebuild on Low if it doesn't come back. */
export default function GameCanvas() {
  const [generation, setGeneration] = useState(0)
  const cleanup = useRef<(() => void) | null>(null)
  useEffect(() => () => cleanup.current?.(), [])

  const watch = (canvas: HTMLCanvasElement) => {
    cleanup.current?.()
    let timer = 0
    const onLost = (e: Event) => {
      e.preventDefault() // lets the browser give the context back
      const visible = document.visibilityState === 'visible'
      timer = window.setTimeout(() => {
        // Lost while on screen means the device ran out; a background tab losing it says nothing about that.
        if (visible) useGameStore.getState().forceLowQuality()
        setGeneration((g) => g + 1)
      }, RESTORE_WAIT_MS)
    }
    const onRestored = () => window.clearTimeout(timer)
    canvas.addEventListener('webglcontextlost', onLost)
    canvas.addEventListener('webglcontextrestored', onRestored)
    cleanup.current = () => {
      window.clearTimeout(timer)
      canvas.removeEventListener('webglcontextlost', onLost)
      canvas.removeEventListener('webglcontextrestored', onRestored)
    }
  }
  return <Scene key={generation} onCanvas={watch} />
}

/** DEV only, for speed tests: `?pin` keeps the resolution fixed. */
const PIN_RESOLUTION = import.meta.env.DEV && new URLSearchParams(window.location.search).has('pin')

function Scene({ onCanvas }: { onCanvas: (c: HTMLCanvasElement) => void }) {
  const quality = useGameStore((s) => s.quality)
  const phase = useGameStore((s) => s.phase)
  const rich = useRichFx()
  const maxDpr = quality === 'high' ? 2 : 1.25
  // Adaptive resolution: PerformanceMonitor lowers the pixel ratio when FPS drops and restores it on recovery.
  const [dprScale, setDprScale] = useState(1)
  const dpr = Math.max(0.75, Math.min(window.devicePixelRatio, maxDpr) * dprScale)

  return (
    <Canvas
      className="game-canvas"
      flat
      dpr={dpr}
      shadows={{ type: PCFShadowMap }}
      gl={{ antialias: false, powerPreference: 'high-performance', stencil: false }}
      camera={{ fov: 34, near: 0.1, far: 120, position: [0, 2, 8] }}
      onCreated={(state) => {
        onCanvas(state.gl.domElement)
        if (import.meta.env.DEV) (window as unknown as { __slapGfx?: unknown }).__slapGfx = state
      }}
    >
      <ArenaAtmosphere />
      <PerformanceMonitor
        // The extras must earn their place: they go below about 50 fps. Resolution only drops below 40.
        bounds={(hz) => (hz > 100 ? [60, 100] : [rich ? Math.min(hz, 60) * 0.85 : 40, 60])}
        onDecline={() => !PIN_RESOLUTION && !dropRichFx() && setDprScale((s) => Math.max(0.6, s - 0.15))}
        onIncline={() => setDprScale((s) => Math.min(1, s + 0.1))}
      />
      <Suspense fallback={null}>
        <Lighting />
        <ArenaScene />
        <Fighters />
        {phase === 'creator' && <CreatorPreview />}
        {phase === 'match' && <ReachMarker />}
        <MatchEffects />
        <PostFX />
      </Suspense>
      <CameraRig />
    </Canvas>
  )
}

/** Background colour and fog of the current arena. */
function ArenaAtmosphere() {
  const look = ARENA_LOOKS[useShownArena()]
  return (
    <>
      <color attach="background" args={[look.background]} />
      <fog attach="fog" args={[look.fog.color, look.fog.near, look.fog.far]} />
    </>
  )
}
