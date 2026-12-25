import { useEffect, useRef, useState } from 'react'
import { useFrame } from '@react-three/fiber'
import { Bloom, BrightnessContrast, ChromaticAberration, EffectComposer, HueSaturation, SMAA, ToneMapping, Vignette } from '@react-three/postprocessing'
import { ToneMappingMode, type ChromaticAberrationEffect, type EffectComposer as Composer } from 'postprocessing'
import { Vector2 } from 'three'
import { useGameStore } from '../../state/gameStore'
import { updatePulse } from './fxPulse'
import { isPhoneScreen, isTouchDevice, useRichFx } from './richFx'
import { useSharpness } from '../perf/resolution'

/** Peak chromatic-aberration offset (UV units) at pulse 1. Kept small: a kick, not a filter. */
const CA_PEAK = 0.0045

type AmbientShading = typeof import('./AmbientShading').AmbientShading

/** Loaded only where it is used, so phones don't download it. If it can't load, the game just goes without. */
function useAmbientShading(wanted: boolean): AmbientShading | null {
  const [mod, setMod] = useState<{ Shading: AmbientShading } | null>(null)
  useEffect(() => {
    if (!wanted || mod) return
    let live = true
    import('./AmbientShading').then((m) => live && setMod({ Shading: m.AmbientShading }), () => {})
    return () => {
      live = false
    }
  }, [wanted, mod])
  return wanted && mod ? mod.Shading : null
}

/**
 * Post-processing stack.
 * Rich (computers that keep up, see richFx.ts): High plus ambient shading (N8AO, half resolution).
 * Phones on High: no chromatic aberration; no bloom once the sharpness governor has stepped down.
 * High: MSAA, bloom on real light sources (brighter than white; pale floors stay below the threshold), impact chromatic-aberration pulse, vignette, ACES tone mapping.
 * Low: SMAA, vignette and tone mapping only (cheap on mobile GPUs).
 * The Canvas is created with `flat` (no renderer tone mapping) because tone mapping happens here.
 *
 * The impact pulse (fxPulse.ts, kicked on heavy/counter hits and KO) is always mounted on 'high' and
 * driven by mutating the effect's offset uniform: toggling the effect would rebuild the composer.
 */
export function PostFX() {
  const quality = useGameStore((s) => s.quality)
  const Shading = useAmbientShading(useRichFx())
  const ca = useRef<ChromaticAberrationEffect>(null)
  // Less edge smoothing below full sharpness, except on phones: their chips smooth almost for free, and
  // without it the lower sharpness turns into visible stairs. Set on the live composer: passing it as a prop would rebuild
  // every effect and freeze the game for a moment.
  const [composer, setComposer] = useState<Composer | null>(null) // arrives a moment after mounting
  const level = useSharpness((s) => s.level)
  const samples = level === 0 || isTouchDevice() ? 4 : 2
  // Phones never get the colour-split kick (a full-screen pass for a brief effect), and a phone that can't keep up
  // gives up the glow before any sharpness (see PHONE_DPR in GameCanvas).
  const phone = isPhoneScreen()
  const glow = !phone || level === 0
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
        <HueSaturation saturation={0.1} />
        <BrightnessContrast contrast={0.06} />
      </EffectComposer>
    )
  }
  return (
    <EffectComposer ref={setComposer} key={Shading ? 'rich' : glow ? 'high' : 'lite'} multisampling={4}>
      {Shading ? <Shading /> : <></>}
      {glow ? <Bloom mipmapBlur luminanceThreshold={1.35} luminanceSmoothing={0.35} intensity={0.8} radius={0.72} /> : <></>}
      {phone ? <></> : <ChromaticAberration ref={ca} offset={caOffset.current} radialModulation modulationOffset={0.2} />}
      <Vignette offset={0.25} darkness={0.62} />
      <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
      <HueSaturation saturation={0.1} />
      <BrightnessContrast contrast={0.06} />
    </EffectComposer>
  )
}
