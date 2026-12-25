import { useEffect, useRef, useState } from 'react'
import { useFrame } from '@react-three/fiber'
import { Bloom, ChromaticAberration, EffectComposer, SMAA, ToneMapping, Vignette } from '@react-three/postprocessing'
import { ToneMappingMode, type ChromaticAberrationEffect, type EffectComposer as Composer } from 'postprocessing'
import { Vector2 } from 'three'
import { useGameStore } from '../../state/gameStore'
import { updatePulse } from './fxPulse'
import { useSharpness } from '../perf/resolution'

/** Peak chromatic-aberration offset (UV units) at pulse 1. Kept small: a kick, not a filter. */
const CA_PEAK = 0.0045

/**
 * Post-processing stack.
 * High: MSAA, bloom on emissive and very bright surfaces, impact chromatic-aberration pulse, vignette, ACES tone mapping.
 * Low: SMAA, vignette and tone mapping only (cheap on mobile GPUs).
 * The Canvas is created with `flat` (no renderer tone mapping) because tone mapping happens here.
 *
 * The impact pulse (fxPulse.ts, kicked on heavy/counter hits and KO) is always mounted on 'high' and
 * driven by mutating the effect's offset uniform: toggling the effect would rebuild the composer.
 */
export function PostFX() {
  const quality = useGameStore((s) => s.quality)
  const ca = useRef<ChromaticAberrationEffect>(null)
  // Full edge smoothing only at full sharpness. Set on the live composer: passing it as a prop would rebuild
  // every effect and freeze the game for a moment.
  const [composer, setComposer] = useState<Composer | null>(null) // arrives a moment after mounting
  const samples = useSharpness((s) => s.level) === 0 ? 4 : 2
  useEffect(() => {
    if (import.meta.env.DEV) (window as unknown as { __slapComposer?: unknown }).__slapComposer = composer
    if (composer && quality === 'high' && composer.multisampling !== samples) composer.multisampling = samples
  }, [samples, quality, composer])
  const caOffset = useRef(new Vector2(0, 0))

  useFrame((_, dt) => {
    const p = updatePulse(Math.min(dt, 0.1))
    const effect = ca.current
    if (!effect) return
    // Horizontal-dominant split, like a camera knocked sideways.
    effect.offset.set(p * CA_PEAK, p * CA_PEAK * 0.35)
  })

  if (quality === 'low') {
    return (
      <EffectComposer multisampling={0}>
        <SMAA />
        <Vignette offset={0.3} darkness={0.6} />
        <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
      </EffectComposer>
    )
  }
  return (
    <EffectComposer ref={setComposer} multisampling={4}>
      <Bloom mipmapBlur luminanceThreshold={0.9} luminanceSmoothing={0.2} intensity={0.75} radius={0.7} />
      <ChromaticAberration ref={ca} offset={caOffset.current} radialModulation modulationOffset={0.2} />
      <Vignette offset={0.25} darkness={0.7} />
      <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
    </EffectComposer>
  )
}
