/**
 * In-scene match VFX (hit sparks, impact rings, comic words, droplets, dust, KO stars, confetti)
 * plus the event -> camera/time mapping. Subscribes to onMatchEvent; renders through one pooled
 * particle draw call and a handful of word sprites (see vfxEngine.ts).
 * Mounted inside the Canvas in every phase; clears itself when a match ends or is left.
 */
import { useEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { onMatchEvent, useMatchView } from '../../game/matchView'
import { useGameStore } from '../../state/gameStore'
import { getTimeScale, resetCameraFx } from '../camera/cameraFx'
import { VfxEngine } from './vfxEngine'
import { cameraReact } from './cameraEvents'
import { resetPulse } from './fxPulse'
import { installFxDebug } from './fxDebug'

/** Particle density per quality tier. */
const DENSITY = { high: 1, low: 0.45 } as const

export function MatchEffects() {
  const scene = useThree((s) => s.scene)
  const engine = useMemo(() => new VfxEngine(scene), [scene])
  const wasLive = useRef(false)

  useEffect(() => {
    const off = onMatchEvent((e) => {
      engine.onEvent(e)
      cameraReact(e)
    })
    const offDebug = import.meta.env.DEV ? installFxDebug(engine) : undefined
    return () => {
      off()
      offDebug?.()
    }
  }, [engine])

  useEffect(() => () => engine.dispose(), [engine])

  useFrame(({ camera }, rawDt) => {
    const dt = Math.min(rawDt, 0.1)
    const { phase, quality } = useGameStore.getState()
    const state = useMatchView.getState().state
    const live = phase === 'match' && state !== null
    // Leaving a match (quit, rematch reset, menu) hard-clears effects, slow-mo, focus and pulses.
    if (wasLive.current && !live) {
      engine.clear()
      resetCameraFx()
      resetPulse()
    }
    wasLive.current = live
    engine.density = DENSITY[quality]
    engine.update(dt, dt * getTimeScale(), live ? state : null, camera)
  })

  return <primitive object={engine.root} />
}
