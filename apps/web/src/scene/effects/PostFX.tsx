import { Bloom, EffectComposer, SMAA, ToneMapping, Vignette } from '@react-three/postprocessing'
import { ToneMappingMode } from 'postprocessing'
import { useGameStore } from '../../state/gameStore'

/**
 * Post-processing stack.
 * High: MSAA, bloom on emissive and very bright surfaces, vignette, ACES tone mapping.
 * Low: SMAA, vignette and tone mapping only (cheap on mobile GPUs).
 * The Canvas is created with `flat` (no renderer tone mapping) because tone mapping happens here.
 */
export function PostFX() {
  const quality = useGameStore((s) => s.quality)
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
      <Vignette offset={0.25} darkness={0.7} />
      <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
    </EffectComposer>
  )
}
