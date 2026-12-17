/**
 * Deterministic combat simulation. See types.ts for the contract and rules.ts for slap timing.
 *
 * Order of one 'fighting' tick (not in hitstop):
 *   1. blockHeld <- input.block; free fighters turn to face each other
 *   2. advance every fighter's action (actionTick++, finished actions transition; whiffs are
 *      reported when a slap leaves its active window without connecting)
 *   3. free fighters (idle/block) start new actions from their input. Priority: dodge > jump >
 *      slap > taunt > block. A jumping fighter may start one slap. Because this runs after step 2, an action ending this tick can be followed
 *      by a buffered press on the very same tick.
 *   4. hit resolution for slaps in their active window, computed from a snapshot so both fighters
 *      are treated symmetrically (simultaneous slaps trade)
 *   5. movement (jump arc, knockback slide or held walk, arena clamp, separation)
 *   6. KO check, then the round clock (KO wins over a time-out on the same tick)
 *
 * The state passed in is never mutated: stepMatch works on a fresh copy.
 */
import { ARENA_HALF_WIDTH, COUNTDOWN_SECONDS, MAX_HP, ROUND_OVER_SECONDS, ROUND_TIME_SECONDS, ROUNDS_TO_WIN, START_X, TICK_RATE } from '../constants'
import { nextRandom } from './rng'
import { canReach, isAirborne, isCounterable, isFree, isInvulnerable, isSlapActive, overextendTicks } from './rules'
import { BLOCK, COUNTER, DAMAGE_VARIANCE, DODGE, JUMP, MATCH_RULES, MOVEMENT, SEPARATION, SLAP, SLIDE_STOP_SPEED, TAUNT } from './tuning'
import type { FighterAction, FighterIndex, FighterInput, FighterState, MatchConfig, MatchState, MoveDir, SimEvent, SlapPower, StepResult } from './types'

const COUNTDOWN_TICKS = COUNTDOWN_SECONDS * TICK_RATE
const ROUND_OVER_TICKS = ROUND_OVER_SECONDS * TICK_RATE
const ROUND_TICKS = ROUND_TIME_SECONDS * TICK_RATE

const other = (i: FighterIndex): FighterIndex => (i === 0 ? 1 : 0)
const startX = (i: FighterIndex): number => (i === 0 ? -START_X : START_X)

function freshFighter(index: FighterIndex, roundsWon: number): FighterState {
  return {
    hp: MAX_HP,
    action: 'idle',
    actionTick: 0,
    slapPower: 'quick',
    x: startX(index),
    vx: 0,
    y: 0,
    vy: 0,
    facing: index === 0 ? 1 : -1,
    roundsWon,
    move: 0,
    blockHeld: false,
  }
}

function setAction(f: FighterState, action: FighterAction): void {
  f.action = action
  f.actionTick = 0
}

export function createMatch(config: MatchConfig): MatchState {
  return {
    tick: 0,
    phase: 'countdown',
    phaseTick: 0,
    round: 1,
    timerTicks: ROUND_TICKS,
    hitstopTicks: 0,
    fighters: [freshFighter(0, 0), freshFighter(1, 0)],
    rng: config.seed >>> 0,
    winner: null,
  }
}

export function stepMatch(state: MatchState, inputs: readonly [FighterInput, FighterInput]): StepResult {
  const events: SimEvent[] = []
  const s: MatchState = {
    ...state,
    tick: state.tick + 1,
    phaseTick: state.phaseTick + 1,
    fighters: [{ ...state.fighters[0] }, { ...state.fighters[1] }],
  }
  switch (state.phase) {
    case 'countdown':
      stepCountdown(s, state.phaseTick, events)
      break
    case 'fighting':
      stepFighting(s, inputs, events)
      break
    case 'roundOver':
      stepRoundOver(s, events)
      break
    case 'matchOver':
      stepAmbient(s, events)
      break
  }
  return { state: s, events }
}

// ---------------------------------------------------------------------------------------------
// Phases
// ---------------------------------------------------------------------------------------------

/**
 * `roundStart` + `countdown 3` on the first countdown tick, then 2 and 1 each second, and
 * `countdown 0` ("SLAP!") on the tick the phase switches to 'fighting'. Inputs are ignored.
 */
function stepCountdown(s: MatchState, prevPhaseTick: number, events: SimEvent[]): void {
  if (prevPhaseTick === 0) events.push({ type: 'roundStart', round: s.round })
  if (prevPhaseTick % TICK_RATE === 0 && prevPhaseTick < COUNTDOWN_TICKS) {
    events.push({ type: 'countdown', value: COUNTDOWN_SECONDS - prevPhaseTick / TICK_RATE })
  }
  for (const f of s.fighters) f.actionTick++
  if (s.phaseTick >= COUNTDOWN_TICKS) {
    s.phase = 'fighting'
    s.phaseTick = 0
    events.push({ type: 'countdown', value: 0 })
  }
}

function stepFighting(s: MatchState, inputs: readonly [FighterInput, FighterInput], events: SimEvent[]): void {
  // Hitstop: everything (actions, movement, round clock) is frozen; only tick/phaseTick advance.
  if (s.hitstopTicks > 0) {
    s.hitstopTicks--
    return
  }
  const [f0, f1] = s.fighters
  f0.blockHeld = inputs[0].block
  f1.blockHeld = inputs[1].block
  faceOpponent(s)

  advanceAction(s, 0, events)
  advanceAction(s, 1, events)
  applyInput(s, 0, inputs[0], events)
  applyInput(s, 1, inputs[1], events)
  resolveHits(s, events)
  moveFighters(s, [inputs[0].move, inputs[1].move], events)

  const ko0 = f0.hp <= 0
  const ko1 = f1.hp <= 0
  if (ko0 || ko1) {
    if (ko0) setAction(f0, 'ko')
    if (ko1) setAction(f1, 'ko')
    // Double KO (simultaneous trade) awards no round point.
    const winner: FighterIndex | null = ko0 && ko1 ? null : ko0 ? 1 : 0
    if (winner !== null) events.push({ type: 'ko', winner, loser: other(winner) })
    endRound(s, winner, 'ko', events)
    return
  }

  s.timerTicks = Math.max(0, s.timerTicks - 1)
  if (s.timerTicks === 0) {
    // Time-out: higher hp wins the round; exact tie awards no point.
    const winner: FighterIndex | null = f0.hp === f1.hp ? null : f0.hp > f1.hp ? 0 : 1
    endRound(s, winner, 'time', events)
  }
}

function endRound(s: MatchState, winner: FighterIndex | null, reason: 'ko' | 'time', events: SimEvent[]): void {
  s.phase = 'roundOver'
  s.phaseTick = 0
  for (const i of [0, 1] as const) {
    const f = s.fighters[i]
    f.blockHeld = false
    f.move = 0
    if (i === winner) {
      f.roundsWon++
      setAction(f, 'victory')
    } else if (f.action !== 'ko') {
      setAction(f, 'idle')
    }
  }
  events.push({ type: 'roundEnd', round: s.round, winner, reason })
}

/** Round-over: fighters keep animating/sliding (the KO fall), then next round or match end. */
function stepRoundOver(s: MatchState, events: SimEvent[]): void {
  stepAmbient(s, events)
  if (s.phaseTick < ROUND_OVER_TICKS) return

  const [f0, f1] = s.fighters
  let matchWinner: FighterIndex | null = null
  if (f0.roundsWon >= ROUNDS_TO_WIN) matchWinner = 0
  else if (f1.roundsWon >= ROUNDS_TO_WIN) matchWinner = 1
  else if (s.round >= MATCH_RULES.maxRounds) {
    // Round cap reached (only possible after drawn rounds): more rounds won, else seeded coin flip.
    if (f0.roundsWon !== f1.roundsWon) matchWinner = f0.roundsWon > f1.roundsWon ? 0 : 1
    else {
      const [r, next] = nextRandom(s.rng)
      s.rng = next
      matchWinner = r < 0.5 ? 0 : 1
    }
  }

  if (matchWinner !== null) {
    s.phase = 'matchOver'
    s.phaseTick = 0
    s.winner = matchWinner
    const w = s.fighters[matchWinner]
    if (w.action !== 'victory') setAction(w, 'victory')
    events.push({ type: 'matchEnd', winner: matchWinner })
    return
  }

  // Next round: full reset except rounds won.
  s.round++
  s.phase = 'countdown'
  s.phaseTick = 0
  s.timerTicks = ROUND_TICKS
  s.hitstopTicks = 0
  s.fighters = [freshFighter(0, f0.roundsWon), freshFighter(1, f1.roundsWon)]
}

/** Non-fighting phases after a round: animations and slides continue, hitstop still drains. */
function stepAmbient(s: MatchState, events: SimEvent[]): void {
  if (s.hitstopTicks > 0) {
    s.hitstopTicks--
    return
  }
  for (const f of s.fighters) f.actionTick++
  moveFighters(s, [0, 0], events)
}

// ---------------------------------------------------------------------------------------------
// Fighting-tick steps
// ---------------------------------------------------------------------------------------------

function advanceAction(s: MatchState, i: FighterIndex, events: SimEvent[]): void {
  const f = s.fighters[i]
  const slap = SLAP[f.slapPower]
  f.actionTick++
  switch (f.action) {
    case 'windup':
      if (f.actionTick >= slap.windup) setAction(f, 'slap')
      break
    case 'slap':
      // Still in 'slap' at the end of the active window => it never connected.
      if (f.actionTick === slap.active) {
        const defender = s.fighters[other(i)]
        events.push(defender.action === 'dodge' ? { type: 'dodged', attacker: i, defender: other(i) } : { type: 'whiff', attacker: i })
      }
      if (f.actionTick >= slap.active + overextendTicks(f.slapPower)) setAction(f, 'recover')
      break
    // Neither ends in mid-air: one slap per jump, and a fighter slapped out of the air falls first.
    case 'recover':
      if (f.actionTick >= slap.recover && !isAirborne(f)) setAction(f, 'idle')
      break
    case 'hitstun':
      if (f.actionTick >= slap.hitstun && !isAirborne(f)) setAction(f, 'idle')
      break
    case 'blockstun':
      if (f.actionTick >= BLOCK.blockstun) setAction(f, 'idle')
      break
    case 'dodge':
      if (f.actionTick >= DODGE.duration) setAction(f, 'idle')
      break
    case 'taunt':
      if (f.actionTick >= TAUNT.duration) setAction(f, 'idle')
      break
    default:
      break
  }
}

/** Free fighters on the ground turn toward the opponent (after a jump-over, sides are swapped). */
function faceOpponent(s: MatchState): void {
  for (const i of [0, 1] as const) {
    const f = s.fighters[i]
    const dx = s.fighters[other(i)].x - f.x
    if (dx !== 0 && isFree(f.action)) f.facing = dx > 0 ? 1 : -1
  }
}

function applyInput(s: MatchState, i: FighterIndex, input: FighterInput, events: SimEvent[]): void {
  const f = s.fighters[i]
  const jumping = f.action === 'jump'
  if (!isFree(f.action) && !(jumping && input.slap)) return
  if (!jumping && input.dodge) {
    setAction(f, 'dodge')
  } else if (!jumping && input.jump) {
    setAction(f, 'jump')
    f.vy = JUMP.takeoffSpeed
    f.vx = input.move * JUMP.driftSpeed
    events.push({ type: 'jump', fighter: i })
  } else if (input.slap === 'quick' || input.slap === 'heavy') {
    setAction(f, 'windup')
    f.slapPower = input.slap
    events.push({ type: 'slapStart', fighter: i, power: input.slap })
  } else if (input.taunt) {
    setAction(f, 'taunt')
    events.push({ type: 'taunt', fighter: i })
  } else if (f.blockHeld) {
    if (f.action !== 'block') setAction(f, 'block')
  } else if (f.action === 'block') {
    setAction(f, 'idle')
  }
}

type Outcome =
  | { kind: 'hit'; attacker: FighterIndex; power: SlapPower; counter: boolean }
  | { kind: 'blocked'; attacker: FighterIndex; power: SlapPower }

/** Decides what an active slap does to the defender this tick, or null if nothing happens yet. */
function checkSlap(a: FighterState, d: FighterState, attacker: FighterIndex): Outcome | null {
  if (!isSlapActive(a)) return null
  if (!canReach(a, d)) return null // may still connect on a later active tick
  if (d.action === 'ko' || d.action === 'victory') return null
  if (isInvulnerable(d)) return null // reported as 'dodged' when the active window ends
  const towardAttacker = a.x > d.x ? 1 : -1
  const guarding = d.blockHeld && (d.action === 'idle' || d.action === 'block' || d.action === 'blockstun')
  if (guarding && d.facing === towardAttacker) return { kind: 'blocked', attacker, power: a.slapPower }
  return { kind: 'hit', attacker, power: a.slapPower, counter: isCounterable(d) }
}

function rollDamage(s: MatchState, base: number): number {
  const [r, next] = nextRandom(s.rng)
  s.rng = next
  const factor = 1 + (r * 2 - 1) * DAMAGE_VARIANCE.spread
  return Math.max(1, Math.round(base * factor))
}

function resolveHits(s: MatchState, events: SimEvent[]): void {
  // Decide from a snapshot so the order of fighters never matters (simultaneous slaps trade).
  const snap = [{ ...s.fighters[0] }, { ...s.fighters[1] }] as const
  const outcomes: Outcome[] = []
  for (const i of [0, 1] as const) {
    const o = checkSlap(snap[i], snap[other(i)], i)
    if (o) outcomes.push(o)
  }
  // Attackers first: a slap connects at most once, the attacker leaves 'slap' immediately.
  for (const o of outcomes) {
    const a = s.fighters[o.attacker]
    setAction(a, 'recover')
    if (isAirborne(a)) a.vx *= JUMP.hitDriftRatio
  }
  // Then the defenders (so in a trade the hitstun is not overwritten by the recover above).
  for (const o of outcomes) {
    const ai = o.attacker
    const di = other(ai)
    const a = s.fighters[ai]
    const d = s.fighters[di]
    // Power comes from the snapshot outcome: in a mixed trade the live slapPower of a fighter may
    // already have been overwritten by the hitstun bookkeeping below.
    const slap = SLAP[o.power]
    const away = d.x === a.x ? a.facing : Math.sign(d.x - a.x)
    if (o.kind === 'blocked') {
      const chip = Math.max(1, Math.round(rollDamage(s, slap.damage) * BLOCK.chipRatio))
      d.hp = Math.max(0, d.hp - chip)
      setAction(d, 'blockstun')
      d.vx = away * slap.knockback * BLOCK.knockbackRatio
      events.push({ type: 'blocked', attacker: ai, defender: di, chip, hp: d.hp })
    } else {
      const damage = rollDamage(s, slap.damage * (o.counter ? COUNTER.damageMultiplier : 1))
      d.hp = Math.max(0, d.hp - damage)
      setAction(d, 'hitstun')
      d.slapPower = o.power // hitstun length follows the power of the slap received
      d.blockHeld = false
      d.vx = away * slap.knockback
      if (isAirborne(d)) d.vy = JUMP.hitPop
      s.hitstopTicks = Math.max(s.hitstopTicks, slap.hitstop + (o.counter ? COUNTER.extraHitstop : 0))
      events.push({ type: 'hit', attacker: ai, defender: di, damage, power: o.power, counter: o.counter, hp: d.hp })
    }
  }
}

function moveFighters(s: MatchState, walk: readonly [MoveDir, MoveDir], events: SimEvent[]): void {
  const [f0, f1] = s.fighters
  // Walking stops at body contact instead of shoving the opponent across the stage.
  const room = bodiesLevel(f0, f1) ? Math.max(0, Math.abs(f1.x - f0.x) - SEPARATION.min) : Infinity
  for (const i of [0, 1] as const) {
    const f = s.fighters[i]
    f.move = 0
    if (isAirborne(f)) {
      f.x += f.vx
      f.y += f.vy
      f.vy -= JUMP.gravity
      if (f.y <= 0) land(s, i, events)
    } else if (f.vx !== 0) {
      f.x += f.vx
      f.vx *= MOVEMENT.friction
      if (Math.abs(f.vx) < SLIDE_STOP_SPEED) f.vx = 0
    } else if (f.action === 'idle' && walk[i] !== 0) {
      const forward = walk[i] === f.facing
      const step = forward ? Math.min(MOVEMENT.forwardSpeed, room) : MOVEMENT.backSpeed
      const atEdge = !forward && f.x * walk[i] >= ARENA_HALF_WIDTH
      if (step > 1e-6 && !atEdge) {
        f.x += walk[i] * step
        f.move = walk[i]
      }
    }
    if (Math.abs(f.x) > ARENA_HALF_WIDTH) {
      f.x = clampToArena(f.x)
      // Cornered: the rest of the slide pushes the attacker back instead, so the edge is no slap trap.
      const o = s.fighters[other(i)]
      if (!isAirborne(f) && !isAirborne(o) && Math.abs(f.vx) > Math.abs(o.vx)) o.vx = -f.vx
      f.vx = 0
    }
  }
  separate(f0, f1)
}

const clampToArena = (x: number) => Math.max(-ARENA_HALF_WIDTH, Math.min(ARENA_HALF_WIDTH, x))
const bodiesLevel = (a: FighterState, b: FighterState) => Math.abs(a.y - b.y) < SEPARATION.bodyHeight

function land(s: MatchState, i: FighterIndex, events: SimEvent[]): void {
  const f = s.fighters[i]
  f.y = 0
  f.vy = 0
  events.push({ type: 'land', fighter: i })
  if (f.action === 'hitstun' || f.action === 'ko') return // keeps sliding
  f.vx = 0
  if (f.action === 'jump') setAction(f, 'idle')
  else {
    // Landing cuts an unfinished slap short, and always costs a full recover after an air slap:
    // otherwise a jumper could leap away again before anyone who blocked could answer.
    if (isSlapActive(f)) events.push({ type: 'whiff', attacker: i })
    setAction(f, 'recover')
  }
}

/** Pushes overlapping bodies apart toward the side each is already on. */
function separate(f0: FighterState, f1: FighterState): void {
  const dx = f1.x - f0.x
  const overlap = SEPARATION.min - Math.abs(dx)
  if (overlap <= 0 || !bodiesLevel(f0, f1)) return
  const dir = dx === 0 ? f0.facing : Math.sign(dx)
  const push = Math.min(overlap, SEPARATION.maxPush)
  // A jumper slides off a standing fighter; otherwise both give way equally.
  const air0 = isAirborne(f0)
  const share0 = air0 === isAirborne(f1) ? 0.5 : air0 ? 1 : 0
  const x0 = f0.x - dir * push * share0
  const x1 = f1.x + dir * push * (1 - share0)
  // Whatever the stage edge takes away from one is given to the other.
  f0.x = clampToArena(x0 + (clampToArena(x1) - x1))
  f1.x = clampToArena(x1 + (clampToArena(x0) - x0))
  if (!air0 && f0.vx * dir > 0) f0.vx = 0
  if (!isAirborne(f1) && f1.vx * dir < 0) f1.vx = 0
}
