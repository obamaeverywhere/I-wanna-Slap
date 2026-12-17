/**
 * Frame data and tuning, in TICKS (TICK_RATE per second) and world units.
 * Shared contract: the sim decides outcomes with these numbers, and the client animates
 * with them (e.g. a windup pose lasts exactly SLAP.quick.windup ticks).
 * The sim workstream may retune VALUES; the exported NAMES/SHAPE must stay stable.
 */

export interface SlapTuning {
  /** Telegraph before the hit can land. */
  windup: number
  /** Ticks during which the hit is checked. */
  active: number
  /** Recovery after a connected or blocked slap. */
  recover: number
  /** Recovery after a whiff or dodged slap (punishable window). */
  whiffRecover: number
  damage: number
  /** Defender hitstun on a clean hit. */
  hitstun: number
  /** Defender knockback impulse in world units per tick. */
  knockback: number
  /** Global freeze frames on a clean hit. */
  hitstop: number
}

export const SLAP: Record<'quick' | 'heavy', SlapTuning> = {
  quick: { windup: 7, active: 3, recover: 9, whiffRecover: 16, damage: 8, hitstun: 12, knockback: 0.06, hitstop: 3 },
  heavy: { windup: 15, active: 4, recover: 20, whiffRecover: 30, damage: 18, hitstun: 20, knockback: 0.14, hitstop: 6 },
}

/**
 * Max distance between fighters (|x0 - x1|) at which a slap can connect. Tuned to where the palm
 * visibly lands: the animation, the floor marker and the sim must agree, or range can't be learned.
 * Smaller than the starting gap (2 * START_X): a round opens one step out of range.
 */
export const REACH = 1.35

export const BLOCK = {
  /** Fraction of damage taken through a block. */
  chipRatio: 0.2,
  /** Shorter than SLAP.quick.recover: whoever blocks gets to act first, so mashing loses to guarding. */
  blockstun: 5,
  /** Knockback multiplier when blocked. Small, so the blocker is still close enough to slap back. */
  knockbackRatio: 0.1,
}

export const DODGE = {
  duration: 14,
  /** Inclusive tick range (actionTick) during which the dodger cannot be hit. */
  invulnStart: 2,
  invulnEnd: 11,
}

export const COUNTER = {
  /** Damage multiplier when hitting a fighter in 'recover' or 'windup'. */
  damageMultiplier: 1.5,
  extraHitstop: 2,
}

export const MOVEMENT = {
  /** Velocity multiplier per tick (knockback slide decay). */
  friction: 0.82,
  /** Walk speed toward / away from the opponent, in units per tick. Retreating is slower. */
  forwardSpeed: 0.06,
  backSpeed: 0.045,
}

/** Jump arc: 24 ticks (0.8 s) in the air, peaking at 1.8 units, about 2.4 units long when diagonal. */
export const JUMP = {
  takeoffSpeed: 0.3,
  gravity: 0.025,
  /** Horizontal drift per tick for a diagonal jump. Enough to clear a rival from slapping distance. */
  driftSpeed: 0.1,
  /** Drift kept after landing a slap in the air, so the attacker drops beside the target. */
  hitDriftRatio: 0.3,
  /** Upward pop given to a fighter slapped out of the air. */
  hitPop: 0.08,
}

/** Vertical slap reach: how far the target's feet may be above / below the attacker's. */
export const REACH_Y = { above: 0.7, below: 1.0 }

export const TAUNT = { duration: 30 }

/** Seconds the KO'd fighter stays down before the round-over phase ends (covered by ROUND_OVER_SECONDS). */
export const KO = { fallTicks: 18 }

/*
 * ---- Additions owned by the sim workstream (new exports only; the names above are unchanged). ----
 */

/**
 * Bodies keep `min` apart while their feet are within `bodyHeight` of each other; higher than that,
 * one can pass over the other. Overlap after a jump is resolved at `maxPush` per tick (no popping).
 */
export const SEPARATION = { min: 1.05, bodyHeight: 0.9, maxPush: 0.2 }

/** Below this |vx| (units/tick) a knockback slide is considered finished and snapped to 0. */
export const SLIDE_STOP_SPEED = 0.002

/** Damage is multiplied by a seeded random factor in [1 - spread, 1 + spread], then rounded. */
export const DAMAGE_VARIANCE = { spread: 0.1 }

/**
 * Match length cap so a match can never loop forever on drawn rounds (exact-hp time-outs or
 * double KOs award no round point). After round `maxRounds`, if nobody has ROUNDS_TO_WIN yet,
 * the fighter with more rounds won takes the match; if still level, a seeded coin flip from
 * MatchState.rng decides ("judges' decision").
 */
export const MATCH_RULES = { maxRounds: 5 }

/**
 * Input leniency: a one-shot press (slap/dodge/taunt) is re-sent by the InputBuffer for this many
 * ticks, so a press made during the last frames of a busy action still comes out. Must stay
 * SHORTER than the shortest action a press can start (SLAP.quick.windup), otherwise one press
 * could fire twice.
 */
export const INPUT = { pressBufferTicks: 5 }
