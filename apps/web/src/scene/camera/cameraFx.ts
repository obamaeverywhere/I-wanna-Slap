/**
 * Camera & time effects API. CameraRig and characters READ from here every frame;
 * effects code TRIGGERS through here (see scene/effects/cameraEvents.ts for the event mapping).
 *
 * - Shake: "trauma" model. Triggers add trauma (0..1); the visible amplitude is trauma², so small
 *   taps are subtle and big hits are violent. Trauma decays linearly over the requested duration.
 *   Motion comes from smooth value noise (not Math.random per frame), so it reads as a camera
 *   jolt rather than jitter, and includes a little roll.
 * - Focus: a timed close-up request on one fighter (CameraRig does the framing).
 * - Slow motion: a visual-only time scale that holds, then eases back to 1.
 * All timers advance in REAL time (never slowed by slow motion).
 * `prefers-reduced-motion: reduce` cuts shake to a fraction and removes roll.
 */
import type { FighterIndex } from '@slap/shared'

export interface CameraShake {
  x: number
  y: number
  z: number
  /** Roll in radians applied after lookAt. */
  roll: number
}

/* ---------------- tuning ---------------- */

/** Positional amplitude (world units) at trauma 1. */
const SHAKE_POS = 0.15
/** Roll amplitude (radians) at trauma 1. */
const SHAKE_ROLL = 0.04
/** Noise frequency (Hz-ish) of the shake motion. */
const SHAKE_FREQ = 22
/** The focus close-up is much nearer the subject, so positional shake is scaled down there. */
const FOCUS_SHAKE_SCALE = 0.35
/** Seconds slow motion takes to ease back to 1 after its hold. */
const SLOWMO_EASE_OUT = 0.45

/* ---------------- state ---------------- */

let trauma = 0
/** Trauma lost per second (set by the most recent / strongest trigger). */
let traumaDecay = 1 / 0.35
let noiseTime = 0

let focus: FighterIndex | null = null
let focusLeft = 0

let slowScale = 1
let slowHold = 0
let slowEase = 0
let timeScale = 1

const shake: CameraShake = { x: 0, y: 0, z: 0, roll: 0 }

const reducedMotionQuery =
  typeof window !== 'undefined' && typeof window.matchMedia === 'function' ? window.matchMedia('(prefers-reduced-motion: reduce)') : null

/** True when the user asked the OS for reduced motion (re-read live, it can change). */
export function prefersReducedMotion(): boolean {
  return reducedMotionQuery?.matches ?? false
}

/* ---------------- smooth noise ---------------- */

/** Cheap deterministic hash -> [-1, 1]. */
function hash(n: number): number {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453
  return (s - Math.floor(s)) * 2 - 1
}

/** 1D value noise with smoothstep interpolation, range ~[-1, 1]. `seed` picks an independent channel. */
function noise1(t: number, seed: number): number {
  const i = Math.floor(t)
  const f = t - i
  const u = f * f * (3 - 2 * f)
  const a = hash(i + seed * 57.3)
  const b = hash(i + 1 + seed * 57.3)
  return a + (b - a) * u
}

/* ---------------- triggers ---------------- */

/** Trauma-style shake. intensity ~0.1 (tap) .. 1 (KO). Stacks with current trauma (capped at 1). */
export function shakeCamera(intensity: number, durationSec = 0.35): void {
  if (!(intensity > 0)) return
  const add = Math.min(1, intensity)
  const active = trauma > 0.02
  trauma = Math.min(1, trauma + add)
  // Decay so the added trauma lasts ~durationSec. While a shake is running, keep the slower of the two
  // rates, so a small tap never cuts a big KO shake short.
  const rate = add / Math.max(0.05, durationSec)
  traumaDecay = active ? Math.min(traumaDecay, rate) : rate
}

/** Temporarily frame one fighter in close-up (e.g. on KO); null returns to the default framing. */
export function focusFighter(index: FighterIndex | null, durationSec = 2): void {
  focus = index
  focusLeft = index === null ? 0 : Math.max(0, durationSec)
}

/** Visual slow motion for secondary/idle motion and VFX (never affects the simulation). */
export function setSlowMotion(scale: number, durationSec: number): void {
  slowScale = Math.min(1, Math.max(0.02, scale))
  slowHold = Math.max(0, durationSec)
  slowEase = 0
  timeScale = slowScale
}

/** Clears every camera/time effect immediately (e.g. when leaving a match). */
export function resetCameraFx(): void {
  trauma = 0
  focus = null
  focusLeft = 0
  slowScale = 1
  slowHold = 0
  slowEase = 0
  timeScale = 1
  shake.x = shake.y = shake.z = shake.roll = 0
}

/* ---------------- per-frame ---------------- */

/** Advance internal timers. Called exactly once per frame by CameraRig before any getter. */
export function updateCameraFx(dt: number): void {
  const d = Math.max(0, Math.min(dt, 0.1))

  // Focus timer.
  if (focus !== null) {
    focusLeft -= d
    if (focusLeft <= 0) focus = null
  }

  // Slow motion: hold, then smoothstep back to 1.
  if (slowScale < 1) {
    if (slowHold > 0) {
      slowHold -= d
      timeScale = slowScale
    } else {
      slowEase += d / SLOWMO_EASE_OUT
      if (slowEase >= 1) {
        slowScale = 1
        timeScale = 1
      } else {
        const u = slowEase * slowEase * (3 - 2 * slowEase)
        timeScale = slowScale + (1 - slowScale) * u
      }
    }
  } else timeScale = 1

  // Shake.
  trauma = Math.max(0, trauma - traumaDecay * d)
  noiseTime += d * SHAKE_FREQ
  if (trauma <= 0) {
    shake.x = shake.y = shake.z = shake.roll = 0
    return
  }
  const reduced = prefersReducedMotion()
  const amp = trauma * trauma * (reduced ? 0.2 : 1)
  const posAmp = SHAKE_POS * amp * (focus !== null ? FOCUS_SHAKE_SCALE : 1)
  shake.x = posAmp * noise1(noiseTime, 1)
  shake.y = posAmp * noise1(noiseTime, 2)
  shake.z = posAmp * 0.5 * noise1(noiseTime, 3)
  shake.roll = reduced ? 0 : SHAKE_ROLL * amp * noise1(noiseTime * 0.8, 4)
}

/** Current shake offset. Returns the same object every call (do not keep or mutate it). */
export function getCameraShake(): CameraShake {
  return shake
}

export function getCameraFocus(): FighterIndex | null {
  return focus
}

/** Multiplier for visual dt (1 = normal). */
export function getTimeScale(): number {
  return timeScale
}

/** Current trauma (0..1), for effects that want to sync with the shake (e.g. a PostFX pulse). */
export function getTrauma(): number {
  return trauma
}
