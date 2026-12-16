/**
 * Frame data converted to seconds. Every timed pose reads from here so animation lines up with
 * the deterministic sim exactly (values are retunable in @slap/shared; never hardcode ticks).
 *
 * Sim facts the poses rely on (see packages/shared/src/sim/rules.ts):
 *  - A slap that connects (hit or blocked) does so on its first active tick, and the attacker goes
 *    straight from 'windup' to 'recover' (actionTick 0). recover t = 0 is therefore the CONTACT
 *    pose, and it is the frame frozen during hitstop.
 *  - 'slap' is only seen on a whiff/dodge: active window, then "overextended" until whiffRecover.
 *  - 'ko' starts on the hit tick (no hitstun first) and hitstop freezes it at t = 0.
 *  - During 'hitstun', the defender's slapPower is the power of the slap received.
 */
import { BLOCK, DODGE, KO, SLAP, TAUNT, TICK_RATE, overextendTicks, type SlapPower } from '@slap/shared'

const s = (ticks: number) => ticks / TICK_RATE

export const windupSec = (p: SlapPower) => s(SLAP[p].windup)
export const activeSec = (p: SlapPower) => s(SLAP[p].active)
export const overextendSec = (p: SlapPower) => s(overextendTicks(p))
export const recoverSec = (p: SlapPower) => s(SLAP[p].recover)
export const hitstunSec = (p: SlapPower) => s(SLAP[p].hitstun)

export const blockstunSec = () => s(BLOCK.blockstun)
export const dodgeSec = () => s(DODGE.duration)
export const dodgeInvulnStartSec = () => s(DODGE.invulnStart)
export const dodgeInvulnEndSec = () => s(DODGE.invulnEnd + 1)
export const tauntSec = () => s(TAUNT.duration)
export const koFallSec = () => s(KO.fallTicks)
