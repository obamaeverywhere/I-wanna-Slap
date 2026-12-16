/**
 * Maps SimEvents to camera/time effects (shake, KO focus, slow motion) and the PostFX pulse.
 * Called from MatchEffects' onMatchEvent subscription.
 */
import type { SimEvent } from '@slap/shared'
import { focusFighter, prefersReducedMotion, resetCameraFx, setSlowMotion, shakeCamera } from '../camera/cameraFx'
import { kickPulse, resetPulse } from './fxPulse'

export function cameraReact(e: SimEvent): void {
  switch (e.type) {
    case 'hit': {
      const heavy = e.power === 'heavy'
      const intensity = (heavy ? 0.62 : 0.38) + (e.counter ? 0.2 : 0)
      shakeCamera(intensity, heavy ? 0.45 : 0.3)
      // A hair of slow motion sells the weight of big hits (visual only; hitstop is in the sim).
      if (e.counter) setSlowMotion(0.35, 0.12)
      else if (heavy) setSlowMotion(0.55, 0.06)
      if ((heavy || e.counter) && !prefersReducedMotion()) kickPulse(e.counter ? 1 : 0.7)
      break
    }
    case 'blocked':
      shakeCamera(0.16, 0.2)
      break
    case 'dodged':
      shakeCamera(0.06, 0.15)
      break
    case 'ko':
      // Close-up on the loser, hold slow-mo while they fall, big jolt. All of it fits inside ROUND_OVER_SECONDS.
      focusFighter(e.loser, 2.1)
      setSlowMotion(0.3, 0.85)
      shakeCamera(1, 0.9)
      if (!prefersReducedMotion()) kickPulse(1)
      break
    case 'roundStart':
      resetCameraFx()
      resetPulse()
      break
    default:
      break
  }
}
