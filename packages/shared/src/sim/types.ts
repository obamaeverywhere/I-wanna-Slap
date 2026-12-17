/**
 * Contract for the deterministic combat simulation.
 *
 * Rules for every implementation:
 *  - Pure and deterministic: same state + same inputs => same output. No Date.now, no Math.random
 *    (use the seeded RNG stored in MatchState.rng), no I/O.
 *  - Fixed timestep: one call to stepMatch advances exactly one tick (TICK_RATE per second).
 *  - The returned state is a NEW object; the input state is never mutated.
 *  - Clients never decide hits. They send intents; only stepMatch decides outcomes.
 */

export type FighterIndex = 0 | 1

/** What a fighter is doing. Animation, audio and VFX key off these values. */
export type FighterAction =
  | 'idle'
  | 'windup' //    slap telegraph; can be read and dodged/blocked
  | 'slap' //      active frames: the hit is resolved during this action
  | 'recover' //   after a slap (longer after a whiff): punishable by a counter-slap
  | 'block' //     guard held
  | 'blockstun' // just absorbed a blocked slap
  | 'dodge' //     lean-back evade with invulnerable frames
  | 'hitstun' //   got slapped
  | 'taunt' //     cosmetic; interruptible
  | 'jump' //      airborne and free to throw one slap; direction is committed at takeoff
  | 'ko' //        knocked out (round lost)
  | 'victory' //   round/match won

export type SlapPower = 'quick' | 'heavy'

/** World-space walk direction: -1 = -X (screen left), +1 = +X (screen right). Same for both players. */
export type MoveDir = -1 | 0 | 1

export interface FighterState {
  hp: number
  action: FighterAction
  /** Ticks elapsed since `action` started (0 on the first tick of an action). */
  actionTick: number
  /** Power of the current/last slap (meaningful during windup/slap/recover). */
  slapPower: SlapPower
  /** World X position (player 0 starts at -START_X). */
  x: number
  /** Horizontal velocity in world units per tick (knockback slide, or jump drift). */
  vx: number
  /** Height of the feet above the floor, and vertical velocity per tick. Both 0 on the ground. */
  y: number
  vy: number
  /** +1 faces +X, -1 faces -X. Fighters turn to face each other when free, so jumping over swaps it. */
  facing: 1 | -1
  roundsWon: number
  /** Direction the fighter is walking this tick on the world X axis (0 = standing). Only non-zero while 'idle'. */
  move: MoveDir
  /** Whether block is currently held (from input). */
  blockHeld: boolean
}

export type MatchPhase = 'countdown' | 'fighting' | 'roundOver' | 'matchOver'

export interface MatchState {
  tick: number
  phase: MatchPhase
  /** Ticks elapsed in the current phase. */
  phaseTick: number
  /** 1-based round number. */
  round: number
  /** Ticks remaining on the round clock (only decreases during 'fighting'). */
  timerTicks: number
  /** Global freeze frames after a hit (both fighters pause; deterministic, so it is fair online). */
  hitstopTicks: number
  fighters: [FighterState, FighterState]
  /** Seeded RNG state (e.g. mulberry32). */
  rng: number
  /** Winner of the match once phase === 'matchOver'. */
  winner: FighterIndex | null
}

/** Per-tick input for one fighter. slap/dodge/jump/taunt are one-shot presses; block and move are held. */
export interface FighterInput {
  slap: SlapPower | null
  dodge: boolean
  jump: boolean
  block: boolean
  taunt: boolean
  move: MoveDir
}

export const NEUTRAL_INPUT: Readonly<FighterInput> = Object.freeze({ slap: null, dodge: false, jump: false, block: false, taunt: false, move: 0 })

/** Events emitted by stepMatch for presentation (VFX, audio, camera, HUD). Never used to decide outcomes. */
export type SimEvent =
  | { type: 'countdown'; value: number } //                         3, 2, 1, then 0 = "SLAP!"
  | { type: 'roundStart'; round: number }
  | { type: 'slapStart'; fighter: FighterIndex; power: SlapPower }
  | { type: 'hit'; attacker: FighterIndex; defender: FighterIndex; damage: number; power: SlapPower; counter: boolean; hp: number }
  | { type: 'blocked'; attacker: FighterIndex; defender: FighterIndex; chip: number; hp: number }
  | { type: 'dodged'; attacker: FighterIndex; defender: FighterIndex }
  | { type: 'whiff'; attacker: FighterIndex }
  | { type: 'taunt'; fighter: FighterIndex }
  | { type: 'jump'; fighter: FighterIndex }
  | { type: 'land'; fighter: FighterIndex }
  | { type: 'ko'; winner: FighterIndex; loser: FighterIndex }
  | { type: 'roundEnd'; round: number; winner: FighterIndex | null; reason: 'ko' | 'time' }
  | { type: 'matchEnd'; winner: FighterIndex }

export interface StepResult {
  state: MatchState
  events: SimEvent[]
}

export interface MatchConfig {
  seed: number
}
