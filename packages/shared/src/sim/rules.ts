/**
 * Small pure helpers describing combat rules. Used by the sim, the bot and (optionally) the client
 * for animation timing, so everyone agrees on how long an action lasts.
 *
 * NOTE on slap timing (the state has no "did it connect" flag, so the rule is encoded in the action):
 *  - windup (SLAP[p].windup ticks) -> slap.
 *  - slap: the hit is checked on each of the first SLAP[p].active ticks. When it connects (hit or
 *    blocked) the attacker goes straight to 'recover' for SLAP[p].recover ticks.
 *  - If it never connects (whiff or dodged) the attacker stays in 'slap' past the active window,
 *    "overextended", for (whiffRecover - recover) extra ticks, then 'recover' for SLAP[p].recover.
 *    Total recovery after the active window on a whiff is therefore exactly SLAP[p].whiffRecover.
 *    `slap` with actionTick >= active therefore always means "whiffed, punishable".
 *  - During 'hitstun' the defender's `slapPower` holds the power of the slap that hit it (it decides
 *    the hitstun length).
 */
import { BLOCK, DODGE, REACH, REACH_Y, SLAP, TAUNT } from './tuning'
import type { FighterAction, FighterState, SlapPower } from './types'

/** Extra ticks a whiffed slap stays in 'slap' after its active window. */
export function overextendTicks(power: SlapPower): number {
  const s = SLAP[power]
  return Math.max(0, s.whiffRecover - s.recover)
}

/**
 * Total length in ticks of the fighter's current action, or null for open-ended actions
 * (idle, block, ko, victory). A 'slap' still in its active window reports `active`; once it has
 * whiffed it reports `active + overextend`.
 */
export function actionDuration(f: Pick<FighterState, 'action' | 'actionTick' | 'slapPower'>): number | null {
  const s = SLAP[f.slapPower]
  switch (f.action) {
    case 'windup':
      return s.windup
    case 'slap':
      return f.actionTick < s.active ? s.active : s.active + overextendTicks(f.slapPower)
    case 'recover':
      return s.recover
    case 'hitstun':
      return s.hitstun
    case 'blockstun':
      return BLOCK.blockstun
    case 'dodge':
      return DODGE.duration
    case 'taunt':
      return TAUNT.duration
    default:
      return null
  }
}

/** Free fighters accept new commands (slap/dodge/taunt/block). */
export function isFree(action: FighterAction): boolean {
  return action === 'idle' || action === 'block'
}

export function isAirborne(f: Pick<FighterState, 'y' | 'vy'>): boolean {
  return f.y > 0 || f.vy > 0
}

/** How far behind its back a slap still catches a target (bodies passing each other in the air). */
const BEHIND_TOLERANCE = 0.3

/** Whether a slap by `a` would touch `d` where they stand now. Also drives the on-screen range marker. */
export function canReach(a: Pick<FighterState, 'x' | 'y' | 'facing'>, d: Pick<FighterState, 'x' | 'y'>): boolean {
  const ahead = (d.x - a.x) * a.facing
  const up = d.y - a.y
  return ahead <= REACH && ahead >= -BEHIND_TOLERANCE && up <= REACH_Y.above && -up <= REACH_Y.below
}

/** Dodge invulnerability window (inclusive). */
export function isInvulnerable(f: Pick<FighterState, 'action' | 'actionTick'>): boolean {
  return f.action === 'dodge' && f.actionTick >= DODGE.invulnStart && f.actionTick <= DODGE.invulnEnd
}

/** Whether the slap of a fighter in 'slap' is still in its active (hit-checking) window. */
export function isSlapActive(f: Pick<FighterState, 'action' | 'actionTick' | 'slapPower'>): boolean {
  return f.action === 'slap' && f.actionTick < SLAP[f.slapPower].active
}

/** Hitting a fighter in windup, recover or a whiffed (overextended) slap is a counter hit. */
export function isCounterable(f: Pick<FighterState, 'action' | 'actionTick' | 'slapPower'>): boolean {
  return f.action === 'windup' || f.action === 'recover' || (f.action === 'slap' && !isSlapActive(f))
}
