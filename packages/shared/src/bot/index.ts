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
import { actionDuration, canReach, isAirborne, isCounterable, isFree, isSlapActive } from '../sim/rules'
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
  /** Chance, each time it picks new footwork while out of reach, to step in (else it waits). */
  approachChance: number
  /** Chance, instead of walking in, to jump in with a flying slap (or over the opponent). */
  jumpChance: number
  /** Chance, while in reach but not ready to attack, to step back out (else it stands its ground). */
  retreatChance: number
}

const PROFILES: Record<BotDifficulty, BotProfile> = {
  easy: { reaction: 10, jitter: 5, defendChance: 0.3, dodgeShare: 0.2, punishChance: 0.25, smartPunish: false, attackRate: 0.02, attackCooldown: 55, heavyShare: 0.3, tauntRate: 0.01, blockLinger: 8, approachChance: 0.6, retreatChance: 0.1, jumpChance: 0.06 },
  normal: { reaction: 4, jitter: 3, defendChance: 0.68, dodgeShare: 0.3, punishChance: 0.75, smartPunish: true, attackRate: 0.035, attackCooldown: 30, heavyShare: 0.35, tauntRate: 0.004, blockLinger: 5, approachChance: 0.8, retreatChance: 0.25, jumpChance: 0.1 },
  hard: { reaction: 3, jitter: 3, defendChance: 0.8, dodgeShare: 0.45, punishChance: 0.88, smartPunish: true, attackRate: 0.05, attackCooldown: 18, heavyShare: 0.35, tauntRate: 0.002, blockLinger: 3, approachChance: 0.92, retreatChance: 0.4, jumpChance: 0.1 },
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
/** The bot steps in until it is this far inside its reach, so a small step back does not undo it. */
const APPROACH_MARGIN = 0.15
/** Footwork is re-decided every MIN..MIN+SPREAD ticks, so the bot commits to steps like a person. */
const FOOTWORK_MIN = 9
const FOOTWORK_SPREAD = 12

type Footwork = 'hold' | 'in' | 'out' | 'jump'
/** Jump-in range: from here a diagonal jump comes down on (or just past) the opponent. */
const JUMP_IN = { min: 1.5, max: 2.6 }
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
  let wasBlockstunned = false
  let footwork: Footwork = 'hold'
  let footworkUntil = -1
  let airSlapDone = false

  const forget = () => {
    seenAction = null
    seenTick = -1
    decided = false
    plan = 'none'
    guardUntil = -1
    wasBlockstunned = false
    footwork = 'hold'
    footworkUntil = -1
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
      const inReach = canReach(me, opp)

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
      const jumpIn = opp.action === 'jump' && opp.vy < 0 && dist < JUMP_IN.max - 0.6
      const threat = jumpIn || opp.action === 'windup' || (opp.action === 'slap' && opp.actionTick < SLAP[opp.slapPower].active)
      if (threat && noticed && !decided) {
        decided = true
        if (roll() < p.defendChance) plan = !jumpIn && roll() < p.dodgeShare ? 'dodge' : 'block'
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

      // A block wins the first move: answer it with a quick slap, as a player would.
      const justBlocked = wasBlockstunned && isFree(me.action)
      wasBlockstunned = me.action === 'blockstun'
      if (justBlocked && inReach && !out.dodge && !out.slap && roll() < p.punishChance) out.slap = 'quick'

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

      // 4. Footwork: close the gap to attack, sometimes step back out of range while recharging.
      if (state.tick >= footworkUntil) {
        footworkUntil = state.tick + FOOTWORK_MIN + Math.floor(roll() * FOOTWORK_SPREAD)
        const r = roll()
        if (dist > JUMP_IN.min && dist < JUMP_IN.max && roll() < p.jumpChance) footwork = 'jump'
        else if (dist > REACH - APPROACH_MARGIN) footwork = r < p.approachChance ? 'in' : 'hold'
        else footwork = r < p.retreatChance && state.tick - lastAttackTick < p.attackCooldown ? 'out' : 'hold'
      }
      if (neutral && !out.slap && !out.taunt && state.tick >= guardUntil) {
        if (footwork === 'jump') {
          out.jump = true
          out.move = me.facing
          footwork = 'hold'
          airSlapDone = false
        } else if (footwork === 'in' && dist > REACH - APPROACH_MARGIN) out.move = me.facing
        else if (footwork === 'out') out.move = me.facing === 1 ? -1 : 1
      }

      // 5. In the air: slap on the way down, timed so the hit comes out near the opponent's height.
      if (me.action === 'jump' && isAirborne(me) && me.vy < -0.02 && !airSlapDone) {
        airSlapDone = true
        if (roll() < p.punishChance) out.slap = 'quick'
      }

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
