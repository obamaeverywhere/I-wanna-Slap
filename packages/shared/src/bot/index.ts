/**
 * Practice-mode opponent AI. Decides one FighterInput per tick from the match state.
 *
 * Fairness rules:
 *  - It only reads what a human sees on screen: actions, animation progress (actionTick), slap
 *    power (the windup pose differs), positions and hp. It never reads the opponent's inputs.
 *  - Reactions are delayed: a new opponent action is only "noticed" after a reaction delay
 *    (measured in the opponent's animation ticks, so hitstop does not count) plus seeded jitter.
 *  - Each opportunity (one opponent windup, one punishable recover...) gets ONE dice roll, so
 *    the bot cannot re-roll every tick until it succeeds.
 *  - Deterministic: its own seeded RNG; the same calls in the same order give the same inputs.
 */
import { DODGE, REACH, SLAP } from '../sim/tuning'
import { actionDuration, isCounterable, isFree, isSlapActive } from '../sim/rules'
import { nextRandom } from '../sim/rng'
import { NEUTRAL_INPUT, type FighterIndex, type FighterInput, type FighterState, type MatchState, type SlapPower } from '../sim/types'

export type BotDifficulty = 'easy' | 'normal' | 'hard'

export interface Bot {
  decide(state: MatchState, self: FighterIndex): FighterInput
}

interface BotProfile {
  /** Ticks of opponent animation before the bot notices a new action. */
  reaction: number
  /** Extra random reaction ticks in [0, jitter]. */
  jitter: number
  /** Chance to defend against a noticed windup. */
  defendChance: number
  /** Share of defenses that are dodges (the rest are blocks). */
  dodgeShare: number
  /** Chance to punish a noticed whiff / recover / taunt with a quick slap. */
  punishChance: number
  /** Only punish when the remaining punish window is long enough for a quick slap. */
  smartPunish: boolean
  /** Per-tick chance to start an attack in neutral (when in reach and off cooldown). */
  attackRate: number
  /** Minimum ticks between two of its own attacks (anti-spam). */
  attackCooldown: number
  /** Share of neutral attacks that are heavy. */
  heavyShare: number
  /** Per-tick chance to taunt when the opponent is out of reach. */
  tauntRate: number
  /** Ticks the guard stays up after the threat is over. */
  blockLinger: number
}

const PROFILES: Record<BotDifficulty, BotProfile> = {
  easy: { reaction: 10, jitter: 5, defendChance: 0.3, dodgeShare: 0.2, punishChance: 0.25, smartPunish: false, attackRate: 0.02, attackCooldown: 55, heavyShare: 0.3, tauntRate: 0.01, blockLinger: 8 },
  normal: { reaction: 6, jitter: 3, defendChance: 0.6, dodgeShare: 0.3, punishChance: 0.6, smartPunish: true, attackRate: 0.035, attackCooldown: 30, heavyShare: 0.35, tauntRate: 0.004, blockLinger: 5 },
  hard: { reaction: 3, jitter: 3, defendChance: 0.75, dodgeShare: 0.45, punishChance: 0.88, smartPunish: true, attackRate: 0.05, attackCooldown: 18, heavyShare: 0.35, tauntRate: 0.002, blockLinger: 3 },
}

/**
 * Dodge timing window, in ticks of opponent windup remaining when the bot presses dodge.
 * A dodge pressed with `r` ticks remaining is at dodge actionTick r - 1 on the first active tick
 * (the press applies on the next step) and at r - 2 + active on the last one; both must be inside
 * the invuln window.
 */
function dodgeWindow(power: SlapPower): { latest: number; earliest: number } {
  return { latest: DODGE.invulnStart + 1, earliest: DODGE.invulnEnd + 2 - SLAP[power].active }
}

type VisibleAction = FighterState['action'] | 'whiffed'
type Plan = 'none' | 'block' | 'dodge' | 'punish'

export function createBot(difficulty: BotDifficulty, seed: number): Bot {
  const p = PROFILES[difficulty]
  let rng = seed >>> 0
  const roll = (): number => {
    const [r, next] = nextRandom(rng)
    rng = next
    return r
  }

  // Memory about the opponent's current action instance.
  let seenAction: VisibleAction | null = null
  let seenTick = -1
  let noticeAt = 0 // opponent actionTick at which the bot notices this action
  let decided = false
  let plan: Plan = 'none'
  let guardUntil = -1 // state.tick until which block stays held
  let lastAttackTick = -1_000_000
  let lastRound = -1

  const forget = () => {
    seenAction = null
    seenTick = -1
    decided = false
    plan = 'none'
    guardUntil = -1
  }

  return {
    decide(state, selfIndex) {
      if (state.phase !== 'fighting') {
        forget()
        return { ...NEUTRAL_INPUT }
      }
      if (state.round !== lastRound) {
        lastRound = state.round
        forget()
        lastAttackTick = state.tick
      }
      const me = state.fighters[selfIndex]
      const opp = state.fighters[selfIndex === 0 ? 1 : 0]
      const dist = Math.abs(me.x - opp.x)
      const inReach = dist <= REACH

      // New opponent action instance? (visible state changed, or the same action restarted).
      // A slap that leaves its active window without connecting looks different (overextended).
      const visible: VisibleAction = isSlapActive(opp) || opp.action !== 'slap' ? opp.action : 'whiffed'
      if (visible !== seenAction || opp.actionTick < seenTick) {
        seenAction = visible
        decided = false
        plan = 'none'
        noticeAt = opp.actionTick + p.reaction + Math.floor(roll() * (p.jitter + 1))
      }
      seenTick = opp.actionTick
      const noticed = opp.actionTick >= noticeAt

      const out: FighterInput = { ...NEUTRAL_INPUT }

      // 1. Defense against a visible windup (or an active slap if the bot is still slow).
      const threat = opp.action === 'windup' || (opp.action === 'slap' && opp.actionTick < SLAP[opp.slapPower].active)
      if (threat && noticed && !decided) {
        decided = true
        if (roll() < p.defendChance) plan = roll() < p.dodgeShare ? 'dodge' : 'block'
      }
      if (threat && (plan === 'block' || plan === 'dodge')) {
        const remaining = opp.action === 'windup' ? SLAP[opp.slapPower].windup - opp.actionTick : 0
        const win = dodgeWindow(opp.slapPower)
        if (plan === 'dodge' && remaining < win.latest) plan = 'block' // too late to dodge cleanly
        if (plan === 'dodge') {
          if (remaining <= win.earliest && isFree(me.action)) {
            out.dodge = true
            plan = 'none'
          }
        } else {
          guardUntil = state.tick + p.blockLinger
        }
      }

      // 2. Punish a visible whiff / recover / taunt.
      const punishable = (isCounterable(opp) && opp.action !== 'windup') || opp.action === 'taunt'
      if (punishable && noticed && !decided) {
        decided = true
        if (inReach && roll() < p.punishChance) plan = 'punish'
      }
      if (plan === 'punish' && punishable && isFree(me.action) && inReach && !out.dodge) {
        const left = punishWindowLeft(opp)
        if (!p.smartPunish || left > SLAP.quick.windup) out.slap = 'quick'
        plan = 'none'
      }

      // 3. Neutral: occasional attacks (off cooldown, in reach), occasional taunts.
      const neutral = !threat && !punishable && isFree(me.action) && !out.dodge && !out.slap
      if (neutral && state.tick >= guardUntil) {
        if (inReach && state.tick - lastAttackTick >= p.attackCooldown && opp.action !== 'dodge' && roll() < p.attackRate) {
          out.slap = roll() < p.heavyShare ? 'heavy' : 'quick'
        } else if (!inReach && opp.action !== 'windup' && roll() < p.tauntRate) {
          out.taunt = true
        }
      }
      if (out.slap) lastAttackTick = state.tick

      // Guard is held while planned (releasing it does nothing if the bot is busy).
      out.block = !out.slap && !out.dodge && !out.taunt && state.tick < guardUntil
      return out
    },
  }
}

/** Ticks until the opponent can act again (approximate for open-ended actions). */
function punishWindowLeft(opp: FighterState): number {
  if (opp.action === 'slap') {
    const total = actionDuration(opp) ?? 0
    return total - opp.actionTick + SLAP[opp.slapPower].recover
  }
  const total = actionDuration(opp)
  return total === null ? 0 : total - opp.actionTick
}
