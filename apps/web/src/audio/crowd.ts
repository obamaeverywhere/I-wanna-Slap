/**
 * Crowd ambience bed: looping noise through vowel-like band-passes ("murmur"), with slow random
 * amplitude drift so it breathes like a room full of people. swell() makes it react to hits;
 * roar() is the big KO / match-end cheer. Levels are kept low: it's a bed, not a feature.
 */
import { noiseBuffer } from './engine'

/** Bed level per context (0 = silent). */
export const CROWD_LEVEL = { off: 0, menu: 0.07, match: 0.11 } as const

export class Crowd {
  private readonly ctx: BaseAudioContext
  /** Overall bed level (follows the game phase). */
  private readonly bed: GainNode
  /** Excitement layer: brighter band, driven by swells. */
  private readonly cheer: GainNode
  private readonly cheerFilter: BiquadFilterNode
  private readonly sources: AudioScheduledSourceNode[] = []

  constructor(ctx: BaseAudioContext, out: AudioNode) {
    this.ctx = ctx
    this.bed = ctx.createGain()
    this.bed.gain.value = 0
    this.bed.connect(out)

    // Murmur: three formant-ish bands, each with its own slow wobble.
    const bands: [number, number, number][] = [
      [380, 1.4, 0.55],
      [950, 1.8, 0.4],
      [2300, 2.2, 0.16],
    ]
    bands.forEach(([freq, q, level], i) => {
      const src = this.loop(i * 0.37)
      const bp = ctx.createBiquadFilter()
      bp.type = 'bandpass'
      bp.frequency.value = freq
      bp.Q.value = q
      const g = ctx.createGain()
      g.gain.value = level
      // Slow LFO on the band level (0.13..0.31 Hz), so the murmur rises and falls.
      const lfo = ctx.createOscillator()
      lfo.frequency.value = 0.13 + i * 0.09
      const depth = ctx.createGain()
      depth.gain.value = level * 0.35
      lfo.connect(depth)
      depth.connect(g.gain)
      lfo.start()
      this.sources.push(lfo)
      src.connect(bp)
      bp.connect(g)
      g.connect(this.bed)
    })

    // Cheer layer (silent until swell/roar).
    this.cheer = ctx.createGain()
    this.cheer.gain.value = 0
    this.cheerFilter = ctx.createBiquadFilter()
    this.cheerFilter.type = 'bandpass'
    this.cheerFilter.frequency.value = 1400
    this.cheerFilter.Q.value = 0.8
    const cheerSrc = this.loop(1.1)
    cheerSrc.connect(this.cheerFilter)
    this.cheerFilter.connect(this.cheer)
    this.cheer.connect(out)
  }

  /** Fades the bed to `level` over `seconds`. */
  setLevel(level: number, seconds = 1.2): void {
    const now = this.ctx.currentTime
    const g = this.bed.gain
    g.cancelScheduledValues(now)
    g.setValueAtTime(g.value, now)
    g.linearRampToValueAtTime(level, now + seconds)
  }

  /** Short excited reaction (0..1) after a hit. */
  swell(amount: number, at = this.ctx.currentTime): void {
    this.excite(at, 0.05 + amount * 0.07, 0.12, 0.5 + amount * 0.6, 1300 + amount * 600)
  }

  /** Big cheer for a KO / match end. */
  roar(at = this.ctx.currentTime): void {
    this.excite(at, 0.2, 0.35, 2.8, 1900)
  }

  dispose(): void {
    for (const s of this.sources) {
      try {
        s.stop()
      } catch {
        /* already stopped */
      }
    }
    this.bed.disconnect()
    this.cheer.disconnect()
  }

  private excite(at: number, peak: number, attack: number, release: number, brightness: number): void {
    const g = this.cheer.gain
    // Never drop a louder cheer that is already in progress.
    const current = g.value
    g.cancelScheduledValues(at)
    g.setValueAtTime(current, at)
    g.linearRampToValueAtTime(Math.max(current, peak), at + attack)
    g.setTargetAtTime(0, at + attack, release / 3)
    const f = this.cheerFilter.frequency
    f.cancelScheduledValues(at)
    f.setValueAtTime(f.value, at)
    f.linearRampToValueAtTime(brightness, at + attack)
    f.setTargetAtTime(1200, at + attack, release / 3)
  }

  private loop(offset: number): AudioBufferSourceNode {
    const src = this.ctx.createBufferSource()
    src.buffer = noiseBuffer(this.ctx)
    src.loop = true
    src.start(this.ctx.currentTime, offset)
    this.sources.push(src)
    return src
  }
}
