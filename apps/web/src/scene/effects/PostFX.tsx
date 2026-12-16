import { useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { Bloom, ChromaticAberration, EffectComposer, SMAA, ToneMapping, Vignette } from '@react-three/postprocessing'
import { ToneMappingMode, type ChromaticAberrationEffect } from 'postprocessing'
import { Vector2 } from 'three'
import { useGameStore } from '../../state/gameStore'
import { updatePulse } from './fxPulse'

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
    <EffectComposer multisampling={4}>
      <Bloom mipmapBlur luminanceThreshold={0.9} luminanceSmoothing={0.2} intensity={0.75} radius={0.7} />
      <ChromaticAberration ref={ca} offset={caOffset.current} radialModulation modulationOffset={0.2} />
      <Vignette offset={0.25} darkness={0.7} />
      <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
    </EffectComposer>
  )
}
