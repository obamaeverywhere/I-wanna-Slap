/**
 * Tiny shared "impact pulse" channel: gameplay effects bump it on big hits and PostFX reads it each frame
 * (chromatic-aberration kick). Plain module state on purpose: no three, no React, no allocation.
 */

let pulse = 0

/** Kick the pulse (0..1). Stronger kicks win; weaker ones never cut a running pulse short. */
export function kickPulse(strength: number): void {
  pulse = Math.max(pulse, Math.min(1, strength))
}

/** Decays the pulse; call once per frame from a single owner (PostFX). Returns the current value. */
export function updatePulse(dt: number): number {
  // Fast exponential fall-off: a heavy hit's kick is gone in ~0.25 s.
  pulse *= Math.exp(-dt * 14)
  if (pulse < 0.002) pulse = 0
  return pulse
}

export function resetPulse(): void {
  pulse = 0
}
