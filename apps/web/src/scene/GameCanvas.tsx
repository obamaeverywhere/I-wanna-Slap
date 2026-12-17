import { Suspense, useState } from 'react'
import { Canvas } from '@react-three/fiber'
import { PerformanceMonitor } from '@react-three/drei'
import { PCFShadowMap } from 'three'
import { useGameStore } from '../state/gameStore'
import { Arena } from './arena/Arena'
import { Lighting } from './arena/Lighting'
import { Fighters } from './Fighters'
import { CameraRig } from './camera/CameraRig'
import { PostFX } from './effects/PostFX'
import { MatchEffects } from './effects/MatchEffects'
import { ReachMarker } from './effects/ReachMarker'
import { CreatorPreview } from '../creator/CreatorPreview'

/**
 * Full-screen WebGL canvas. Lazy-loaded by App so the menu shell paints before
 * three.js finishes downloading.
 */
export default function GameCanvas() {
  const quality = useGameStore((s) => s.quality)
  const phase = useGameStore((s) => s.phase)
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
    >
      <color attach="background" args={['#0d0718']} />
      <fog attach="fog" args={['#0d0718', 14, 34]} />
      <PerformanceMonitor
        onDecline={() => setDprScale((s) => Math.max(0.6, s - 0.15))}
        onIncline={() => setDprScale((s) => Math.min(1, s + 0.1))}
      />
      <Suspense fallback={null}>
        <Lighting />
        <Arena />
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
