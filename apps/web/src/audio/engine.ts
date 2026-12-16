/**
 * Audio engine: the single AudioContext, master chain, unlock, mute and visibility handling.
 *
 * Master chain:  voices -> sfxBus ─┐
 *                crowd  -> ambBus ─┴-> master (mute fade) -> soft-knee limiter -> destination
 * The limiter is a WaveShaper: unity gain below |0.7|, a tanh knee above, hard ceiling 0.98.
 * Voice levels are set so single sounds sit below the knee; only stacked moments touch it.
 * (A DynamicsCompressorNode was tried first, but in Firefox's OfflineAudioContext it attenuated a
 * slap by ~10 dB even at ratio 1, so its loudness looked unpredictable; the shaper is deterministic.)
 *
 * Rules: no AudioContext exists until the first user gesture (pointerdown/keydown/touch).
 * The context is suspended while the tab is hidden. Mute is persisted in localStorage.
 * This module must not import three or anything from scene/ (it lives in the main chunk).
 */

const MUTE_KEY = 'slap.audio.muted'
const MASTER_LEVEL = 0.8

export interface MasterChain {
  input: GainNode
  sfx: GainNode
  ambience: GainNode
}

/** Builds the bus + dynamics chain on any context (also used with OfflineAudioContext for tests). */
export function buildMasterChain(ctx: BaseAudioContext, destination: AudioNode): MasterChain {
  const input = ctx.createGain()
  const sfx = ctx.createGain()
  const ambience = ctx.createGain()
  sfx.connect(input)
  ambience.connect(input)

  const limiter = ctx.createWaveShaper()
  limiter.curve = softClipCurve()
  limiter.oversample = '2x'

  input.connect(limiter)
  limiter.connect(destination)
  return { input, sfx, ambience }
}

let curve: Float32Array<ArrayBuffer> | null = null
/**
 * Soft-knee limiter curve: exactly linear (unity gain) below |0.7|, then a tanh knee that approaches
 * ±0.98. Inputs beyond ±1 are clamped by the WaveShaper itself, so the output never clips.
 */
function softClipCurve(): Float32Array<ArrayBuffer> {
  if (curve) return curve
  const n = 4096
  const knee = 0.7
  const room = 0.98 - knee
  curve = new Float32Array(n)
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1
    const a = Math.abs(x)
    const y = a <= knee ? a : knee + room * Math.tanh((a - knee) / room)
    curve[i] = Math.sign(x) * y
  }
  return curve
}

/* ---------------- noise buffers (cached per context) ---------------- */

const noiseCache = new WeakMap<BaseAudioContext, AudioBuffer>()

/** 2 s of white noise, cached per context. Play with a random offset so repeats differ. */
export function noiseBuffer(ctx: BaseAudioContext): AudioBuffer {
  let b = noiseCache.get(ctx)
  if (!b) {
    b = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 2), ctx.sampleRate)
    const d = b.getChannelData(0)
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
    noiseCache.set(ctx, b)
  }
  return b
}

/* ---------------- live engine ---------------- */

let ctx: AudioContext | null = null
let chain: MasterChain | null = null
let muted = readMuted()
const muteListeners = new Set<(m: boolean) => void>()
const readyListeners = new Set<() => void>()

function readMuted(): boolean {
  try {
    return localStorage.getItem(MUTE_KEY) === '1'
  } catch {
    return false
  }
}

/** The live context, or null before the first user gesture. */
export function getAudio(): { ctx: AudioContext; chain: MasterChain } | null {
  if (!ctx || !chain || ctx.state === 'closed') return null
  return { ctx, chain }
}

/** True when sounds can actually be heard right now. */
export function isAudible(): boolean {
  return !!ctx && ctx.state === 'running' && !muted
}

/** Creates/resumes the context. Must be called from inside a user-gesture handler. */
export function unlockAudio(): void {
  if (!ctx) {
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!Ctor) return
    try {
      ctx = new Ctor({ latencyHint: 'interactive' })
    } catch {
      return
    }
    chain = buildMasterChain(ctx, ctx.destination)
    chain.input.gain.value = muted ? 0 : MASTER_LEVEL
    for (const l of readyListeners) l()
  }
  if (ctx.state === 'suspended' && document.visibilityState === 'visible') void ctx.resume()
}

/** Run `fn` once the context exists (immediately if it already does). Returns an unsubscribe. */
export function onAudioReady(fn: () => void): () => void {
  if (ctx) {
    fn()
    return () => {}
  }
  readyListeners.add(fn)
  return () => readyListeners.delete(fn)
}

export function isMuted(): boolean {
  return muted
}

export function setMuted(m: boolean): void {
  muted = m
  try {
    localStorage.setItem(MUTE_KEY, m ? '1' : '0')
  } catch {
    /* storage unavailable (private mode): mute just isn't persisted */
  }
  if (ctx && chain) {
    const g = chain.input.gain
    const now = ctx.currentTime
    g.cancelScheduledValues(now)
    g.setValueAtTime(g.value, now)
    g.linearRampToValueAtTime(m ? 0 : MASTER_LEVEL, now + 0.08)
  }
  for (const l of muteListeners) l(m)
}

export function onMuteChange(fn: (m: boolean) => void): () => void {
  muteListeners.add(fn)
  return () => muteListeners.delete(fn)
}

/** Suspend while hidden, resume when visible again. Returns a cleanup function. */
export function installVisibilityHandling(): () => void {
  const onVis = () => {
    if (!ctx) return
    if (document.visibilityState === 'hidden') void ctx.suspend()
    else void ctx.resume()
  }
  document.addEventListener('visibilitychange', onVis)
  return () => document.removeEventListener('visibilitychange', onVis)
}
