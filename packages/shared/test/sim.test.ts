import { describe, expect, it } from 'vitest'
import {
  ARENA_HALF_WIDTH,
  BLOCK,
  COUNTDOWN_SECONDS,
  COUNTER,
  createMatch,
  DODGE,
  INPUT,
  JUMP,
  MATCH_RULES,
  MAX_HP,
  MOVEMENT,
  NEUTRAL_INPUT,
  REACH,
  ROUND_TIME_SECONDS,
  ROUNDS_TO_WIN,
  SEPARATION,
  SLAP,
  START_X,
  stepMatch,
  TAUNT,
  TICK_RATE,
  type FighterInput,
  type MatchState,
  type SimEvent,
} from '../src'

// ---- helpers --------------------------------------------------------------------------------

const N: FighterInput = { ...NEUTRAL_INPUT }
const inp = (p: Partial<FighterInput> = {}): FighterInput => ({ ...NEUTRAL_INPUT, ...p })
type Inputs = (i: number, s: MatchState) => [FighterInput, FighterInput]

interface Run {
  state: MatchState
  events: SimEvent[]
}

function run(state: MatchState, n: number, inputs: Inputs = () => [N, N]): Run {
  const events: SimEvent[] = []
  let s = state
  for (let i = 0; i < n; i++) {
    const r = stepMatch(s, inputs(i, s))
    s = r.state
    events.push(...r.events)
  }
  return { state: s, events }
}

function until(state: MatchState, pred: (s: MatchState) => boolean, inputs: Inputs = () => [N, N], max = 100_000): Run {
  const events: SimEvent[] = []
  let s = state
  for (let i = 0; !pred(s); i++) {
    if (i >= max) throw new Error('until: condition never met')
    const r = stepMatch(s, inputs(i, s))
    s = r.state
    events.push(...r.events)
  }
  return { state: s, events }
}

const toFighting = (s: MatchState = createMatch({ seed: 42 })): Run => until(s, (x) => x.phase === 'fighting')

/** toFighting() with both fighters stepped in to slapping distance. */
const inRange = (s?: MatchState): Run => {
  const r = toFighting(s)
  const x = (REACH - 0.1) / 2
  const [a, b] = r.state.fighters
  return { ...r, state: { ...r.state, fighters: [{ ...a, x: -x }, { ...b, x }] } }
}

/** Advance past any hitstop so the next assertions see the post-freeze state. */
const drainHitstop = (s: MatchState): MatchState => until(s, (x) => x.hitstopTicks === 0).state

function deepFreeze<T>(o: T): T {
  if (o && typeof o === 'object') {
    Object.freeze(o)
    for (const v of Object.values(o)) deepFreeze(v)
  }
  return o
}

/** Seeded mulberry32 for test input generation (independent of the sim's own RNG). */
function testRng(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function randomInputs(seed: number): Inputs {
  const r = testRng(seed)
  const held = [false, false]
  const moves: FighterInput['move'][] = [0, 0]
  const one = (i: 0 | 1): FighterInput => {
    if (r() < 0.05) held[i] = !held[i]
    if (r() < 0.1) moves[i] = ([-1, 0, 1] as const)[Math.floor(r() * 3)]
    const x = r()
    return {
      slap: x < 0.06 ? 'quick' : x < 0.1 ? 'heavy' : null,
      dodge: x >= 0.1 && x < 0.13,
      jump: x >= 0.14 && x < 0.18,
      taunt: x >= 0.13 && x < 0.135,
      block: held[i],
      move: moves[i],
    }
  }
  return () => [one(0), one(1)]
}

const ofType = <T extends SimEvent['type']>(events: SimEvent[], type: T) => events.filter((e): e is Extract<SimEvent, { type: T }> => e.type === type)

// ---- tests ----------------------------------------------------------------------------------

describe('createMatch', () => {
  it('starts in countdown with full hp at the start marks', () => {
    const s = createMatch({ seed: 7 })
    expect(s.phase).toBe('countdown')
    expect(s.round).toBe(1)
    expect(s.timerTicks).toBe(ROUND_TIME_SECONDS * TICK_RATE)
    expect(s.fighters.map((f) => f.hp)).toEqual([MAX_HP, MAX_HP])
    expect(s.fighters.map((f) => f.x)).toEqual([-START_X, START_X])
    expect(s.fighters.map((f) => f.facing)).toEqual([1, -1])
    expect(s.winner).toBeNull()
  })
})

describe('countdown', () => {
  it('emits roundStart, 3, 2, 1 then 0 when fighting starts', () => {
    const { state, events } = toFighting()
    expect(state.tick).toBe(COUNTDOWN_SECONDS * TICK_RATE)
    expect(state.phaseTick).toBe(0)
    expect(events).toEqual([
      { type: 'roundStart', round: 1 },
      { type: 'countdown', value: 3 },
      { type: 'countdown', value: 2 },
      { type: 'countdown', value: 1 },
      { type: 'countdown', value: 0 },
    ])
  })

  it('ignores inputs during countdown', () => {
    const spam: Inputs = (i) => [inp({ slap: 'heavy', block: true }), inp({ dodge: i % 2 === 0, taunt: i % 2 === 1 })]
    const { state, events } = until(createMatch({ seed: 1 }), (x) => x.phase === 'fighting', spam)
    expect(state.fighters.map((f) => f.action)).toEqual(['idle', 'idle'])
    expect(events.some((e) => e.type === 'slapStart' || e.type === 'taunt')).toBe(false)
  })
})

describe('purity and determinism', () => {
  it('never mutates the input state or inputs', () => {
    let s = toFighting().state
    const gen = randomInputs(3)
    for (let i = 0; i < 3000; i++) {
      const before = JSON.stringify(s)
      const inputs = deepFreeze(gen(i, s))
      const frozen = deepFreeze(structuredClone(s))
      const r = stepMatch(frozen, inputs) // would throw on mutation (strict mode)
      expect(JSON.stringify(frozen)).toBe(before)
      expect(r.state).not.toBe(frozen)
      expect(r.state.fighters).not.toBe(frozen.fighters)
      s = r.state
    }
  })

  it('same seed + same inputs => identical states and events over a long run', () => {
    const a = run(createMatch({ seed: 99 }), 20_000, randomInputs(5))
    const b = run(createMatch({ seed: 99 }), 20_000, randomInputs(5))
    expect(a.state).toEqual(b.state)
    expect(a.events).toEqual(b.events)
  })

  it('different seeds change damage rolls', () => {
    const dmg = (seed: number) => {
      const s = inRange(createMatch({ seed })).state
      return ofType(run(s, 200, (i) => [inp({ slap: i % 20 === 0 ? 'quick' : null }), N]).events, 'hit').map((e) => e.damage)
    }
    const all = new Set([1, 2, 3, 4, 5, 6, 7, 8].map((seed) => dmg(seed).join(',')))
    expect(all.size).toBeGreaterThan(1)
  })
})

describe('walking', () => {
  const walk = (a: -1 | 0 | 1, b: -1 | 0 | 1): Inputs => () => [inp({ move: a }), inp({ move: b })]

  it('a round opens just out of reach, and one step in makes a slap land', () => {
    expect(2 * START_X).toBeGreaterThan(REACH)
    const s = toFighting().state
    const slap: Inputs = (i) => [inp({ slap: i === 0 ? 'quick' : null }), N]
    expect(ofType(run(s, 30, slap).events, 'whiff')).toHaveLength(1)
    const near = until(s, (x) => x.fighters[1].x - x.fighters[0].x <= REACH, walk(1, 0), 30).state
    expect(ofType(run(near, 30, slap).events, 'hit')).toHaveLength(1)
  })

  it('moves in world directions for both seats; retreating is slower; releasing stops', () => {
    const s = toFighting().state
    const r = run(s, 5, walk(1, 1)).state
    expect(r.fighters[0].x - s.fighters[0].x).toBeCloseTo(5 * MOVEMENT.forwardSpeed, 9)
    expect(r.fighters[1].x - s.fighters[1].x).toBeCloseTo(5 * MOVEMENT.backSpeed, 9)
    expect(r.fighters.map((f) => f.move)).toEqual([1, 1])
    const stopped = run(r, 10).state
    expect(stopped.fighters.map((f) => f.x)).toEqual(r.fighters.map((f) => f.x))
    expect(stopped.fighters.map((f) => f.move)).toEqual([0, 0])
  })

  it('stops at body contact without shoving the opponent, and at the stage edge', () => {
    const s = toFighting().state
    const met = run(s, 200, walk(1, 0)).state
    expect(met.fighters[1].x).toBe(START_X)
    expect(met.fighters[1].x - met.fighters[0].x).toBeCloseTo(SEPARATION.min, 9)
    const edge = run(s, 400, walk(-1, 1)).state
    expect(edge.fighters.map((f) => f.x)).toEqual([-ARENA_HALF_WIDTH, ARENA_HALF_WIDTH])
    expect(edge.fighters.map((f) => f.move)).toEqual([0, 0])
  })

  it('cannot walk while slapping, blocking, dodging or stunned', () => {
    const s = inRange().state
    for (const p of [{ slap: 'heavy' }, { block: true }, { dodge: true }, { taunt: true }] as Partial<FighterInput>[]) {
      const r = run(s, 8, (i) => [inp({ move: -1, ...(i === 0 || p.block ? p : {}) }), N]).state
      expect(r.fighters[0].x).toBe(s.fighters[0].x)
      expect(r.fighters[0].move).toBe(0)
    }
  })

  it('hitting a cornered fighter pushes the attacker out of reach instead', () => {
    const s = toFighting().state
    for (const seat of [0, 1] as const) {
      const at = seat === 0 ? [ARENA_HALF_WIDTH - 1.2, ARENA_HALF_WIDTH] : [-ARENA_HALF_WIDTH, -ARENA_HALF_WIDTH + 1.2]
      const cornered: MatchState = { ...s, fighters: [{ ...s.fighters[0], x: at[0] }, { ...s.fighters[1], x: at[1] }] }
      const slap = inp({ slap: 'quick' })
      const r = run(cornered, 40, (i) => (i > 0 ? [N, N] : seat === 0 ? [slap, N] : [N, slap]))
      expect(ofType(r.events, 'hit')).toHaveLength(1)
      expect(r.state.fighters[1].x - r.state.fighters[0].x).toBeGreaterThan(REACH)
    }
  })

  it('walking out of reach makes a heavy slap whiff', () => {
    const { events } = run(inRange().state, 30, (i) => [inp({ slap: i === 0 ? 'heavy' : null }), inp({ move: 1 })])
    expect(ofType(events, 'hit')).toHaveLength(0)
    expect(ofType(events, 'whiff')).toHaveLength(1)
  })
})

describe('jumping', () => {
  const jump = (move: -1 | 0 | 1 = 0): Inputs => (i) => [inp({ jump: i === 0, move: i === 0 ? move : 0 }), N]
  const AIR = 25 // ticks from takeoff to landing

  it('a neutral jump goes up and comes straight back down to idle', () => {
    const s = toFighting().state
    const peak = run(s, AIR / 2, jump()).state.fighters[0]
    expect(peak.action).toBe('jump')
    expect(peak.y).toBeGreaterThan(1.5)
    const r = run(s, AIR + 2, jump())
    expect(r.state.fighters[0]).toMatchObject({ action: 'idle', y: 0, vy: 0, vx: 0, x: -START_X })
    expect(r.events.map((e) => e.type)).toEqual(['jump', 'land'])
  })

  it('a diagonal jump commits its direction and clears the opponent, swapping sides and facing', () => {
    for (const gap of [1.1, 1.35, 2 * START_X]) {
      const s0 = toFighting().state
      const s: MatchState = { ...s0, fighters: [{ ...s0.fighters[0], x: -gap / 2 }, { ...s0.fighters[1], x: gap / 2 }] }
      const r = run(s, AIR + 8, jump(1)).state
      expect(r.fighters[0].x, `gap ${gap}`).toBeGreaterThan(r.fighters[1].x)
      expect(r.fighters.map((f) => f.facing)).toEqual([-1, 1])
      expect(r.fighters[0].x - r.fighters[1].x).toBeGreaterThanOrEqual(SEPARATION.min - 1e-9)
      // Both can still fight from the swapped sides.
      const hit = run(r, 60, (i, x) => [x.fighters[0].x - x.fighters[1].x > 1.3 ? inp({ move: -1 }) : inp({ slap: i % 20 === 0 ? 'quick' : null }), N])
      expect(ofType(hit.events, 'hit').length).toBeGreaterThan(0)
      expect(hit.state.fighters[1].x).toBeLessThan(r.fighters[1].x) // pushed away, toward -X
    }
  })

  it('jumping evades a grounded slap; a rising or landing jumper can be hit', () => {
    const s = inRange().state
    const slapAt = (t: number): Inputs => (i) => [inp({ jump: i === 0 }), inp({ slap: i === t ? 'quick' : null })]
    expect(ofType(run(s, 20, slapAt(1)).events, 'hit')).toHaveLength(0)
    const late = run(s, 40, slapAt(AIR - SLAP.quick.windup - 2))
    expect(ofType(late.events, 'hit')).toHaveLength(1)
  })

  it('allows one slap per jump, which can hit a standing opponent', () => {
    const s = inRange().state
    const mash: Inputs = (i) => [inp({ jump: i === 0, slap: i >= 13 && i <= 22 ? 'quick' : null }), N]
    const r = run(s, 23, mash)
    expect(ofType(r.events, 'slapStart')).toHaveLength(1)
    expect(ofType(r.events, 'hit')).toHaveLength(1)
  })

  it('cannot dodge, block or jump again in the air, and landing cancels an unfinished heavy', () => {
    const s = inRange().state
    const r = run(s, AIR - 2, (i) => [inp({ jump: true, dodge: i > 0, block: true }), N])
    expect(ofType(r.events, 'jump')).toHaveLength(1)
    expect(r.state.fighters[0].action).toBe('jump')
    const heavy = run(s, AIR + 1, (i) => [inp({ jump: i === 0, slap: i === 16 ? 'heavy' : null }), N])
    expect(heavy.state.fighters[0]).toMatchObject({ action: 'recover', y: 0 })
    expect(ofType(heavy.events, 'hit')).toHaveLength(0)
  })

  it('stays inside the arena and lands when jumping at the edge or over a cornered opponent', () => {
    const s0 = toFighting().state
    const s: MatchState = { ...s0, fighters: [{ ...s0.fighters[0], x: ARENA_HALF_WIDTH - 1.1 }, { ...s0.fighters[1], x: ARENA_HALF_WIDTH }] }
    const r = run(s, 60, jump(1)).state
    expect(r.fighters.every((f) => Math.abs(f.x) <= ARENA_HALF_WIDTH && f.y === 0)).toBe(true)
    expect(Math.abs(r.fighters[0].x - r.fighters[1].x)).toBeGreaterThanOrEqual(SEPARATION.min - 1e-9)
    expect(JUMP.driftSpeed).toBeGreaterThan(0)
  })
})

describe('slaps', () => {
  it('a quick slap hits an idle opponent in reach', () => {
    const start = inRange().state
    const r1 = run(start, 1, () => [inp({ slap: 'quick' }), N])
    expect(r1.events).toEqual([{ type: 'slapStart', fighter: 0, power: 'quick' }])
    expect(r1.state.fighters[0].action).toBe('windup')

    const r2 = run(r1.state, SLAP.quick.windup)
    const hits = ofType(r2.events, 'hit')
    expect(hits).toHaveLength(1)
    const hit = hits[0]
    expect(hit).toMatchObject({ attacker: 0, defender: 1, power: 'quick', counter: false })
    expect(hit.damage).toBeGreaterThanOrEqual(Math.round(SLAP.quick.damage * 0.9))
    expect(hit.damage).toBeLessThanOrEqual(Math.round(SLAP.quick.damage * 1.1))
    const [a, d] = r2.state.fighters
    expect(d.hp).toBe(MAX_HP - hit.damage)
    expect(hit.hp).toBe(d.hp)
    expect(d.action).toBe('hitstun')
    expect(d.vx).toBeGreaterThan(0) // pushed away from the attacker (+X)
    expect(a.action).toBe('recover')
    expect(r2.state.hitstopTicks).toBe(SLAP.quick.hitstop)
  })

  it('a slap connects at most once', () => {
    const start = inRange().state
    const { events } = run(start, 60, (i) => [inp({ slap: i === 0 ? 'heavy' : null }), N])
    expect(ofType(events, 'hit')).toHaveLength(1)
  })

  it('hitstop freezes actions, movement and the round clock but advances tick', () => {
    const start = inRange().state
    const hit = until(start, (x) => x.hitstopTicks > 0, (i) => [inp({ slap: i === 0 ? 'heavy' : null }), N]).state
    expect(hit.hitstopTicks).toBe(SLAP.heavy.hitstop)
    const frozen = run(hit, 1, () => [inp({ slap: 'quick' }), inp({ dodge: true })]).state
    expect(frozen.tick).toBe(hit.tick + 1)
    expect(frozen.hitstopTicks).toBe(hit.hitstopTicks - 1)
    expect(frozen.timerTicks).toBe(hit.timerTicks)
    expect(frozen.fighters).toEqual(hit.fighters)
  })

  it('block reduces damage to chip, with blockstun and reduced knockback', () => {
    const start = inRange().state
    const { state, events } = run(start, SLAP.heavy.windup + 1, (i) => [inp({ slap: i === 0 ? 'heavy' : null }), inp({ block: true })])
    expect(ofType(events, 'hit')).toHaveLength(0)
    const blocked = ofType(events, 'blocked')
    expect(blocked).toHaveLength(1)
    expect(blocked[0].chip).toBeLessThanOrEqual(Math.ceil(SLAP.heavy.damage * 1.1 * BLOCK.chipRatio))
    expect(blocked[0].chip).toBeGreaterThanOrEqual(1)
    const d = state.fighters[1]
    expect(d.hp).toBe(MAX_HP - blocked[0].chip)
    expect(d.action).toBe('blockstun')
    expect(d.vx).toBeLessThanOrEqual(SLAP.heavy.knockback * BLOCK.knockbackRatio + 1e-9)
    expect(state.fighters[0].action).toBe('recover')
    expect(state.hitstopTicks).toBe(0)
    // Guard resumes after blockstun while block is still held, and returns to idle on release.
    const held = run(state, BLOCK.blockstun, () => [N, inp({ block: true })]).state
    expect(held.fighters[1].action).toBe('block')
    expect(run(held, 1).state.fighters[1].action).toBe('idle')
  })

  it('block only works from a free state (not while in recover)', () => {
    // Fighter 1 whiffs into recover... simpler: fighter 1 starts a slap then holds block during windup.
    const start = inRange().state
    const { events } = run(start, SLAP.heavy.windup + 2, (i) => [inp({ slap: i === 0 ? 'heavy' : null }), inp({ slap: i === 0 ? 'heavy' : null, block: i > 0 })])
    // Simultaneous heavies trade: block held during windup did not guard.
    expect(ofType(events, 'blocked')).toHaveLength(0)
    expect(ofType(events, 'hit')).toHaveLength(2)
  })

  it('dodging inside the invuln window causes a dodged slap and the long whiff recovery', () => {
    const start = inRange().state
    const heavy = SLAP.heavy
    const dodgeAt = heavy.windup - 4 // dodge actionTick = 4 when the slap becomes active
    const actions: string[] = []
    const { events, state } = run(
      start,
      heavy.windup + heavy.active + heavy.whiffRecover + 2,
      (i) => [inp({ slap: i === 0 ? 'heavy' : null }), inp({ dodge: i === dodgeAt })],
    )
    void state
    expect(ofType(events, 'hit')).toHaveLength(0)
    expect(ofType(events, 'dodged')).toEqual([{ type: 'dodged', attacker: 0, defender: 1 }])
    expect(4 + heavy.active - 1).toBeLessThanOrEqual(DODGE.invulnEnd)

    // Measure how long the attacker stays non-idle after the slap goes active.
    let s = start
    let ticksAfterActive = -1
    for (let i = 0; i < 200; i++) {
      s = stepMatch(s, [inp({ slap: i === 0 ? 'heavy' : null }), inp({ dodge: i === dodgeAt })]).state
      const f = s.fighters[0]
      if (f.action === 'slap' && f.actionTick === 0) ticksAfterActive = 0
      else if (ticksAfterActive >= 0) ticksAfterActive++
      actions.push(f.action)
      if (ticksAfterActive >= 0 && f.action === 'idle') break
    }
    // active window + whiffRecover (overextended slap + recover)
    expect(ticksAfterActive).toBe(heavy.active + heavy.whiffRecover)
    expect(actions).toContain('recover')
  })

  it('a dodge too early (invuln over) gets hit', () => {
    const start = inRange().state
    const { events } = run(start, 40, (i) => [inp({ slap: i === 10 ? 'quick' : null }), inp({ dodge: i === 0 })])
    // Dodge pressed at 0 ends invuln at 11; the quick slap goes active at 17.
    expect(ofType(events, 'hit')).toHaveLength(1)
  })

  it('an out-of-reach slap whiffs and leaves a punishable window (counter hit)', () => {
    const start = inRange().state
    // Push fighter 1 out of reach manually.
    const far: MatchState = { ...start, fighters: [start.fighters[0], { ...start.fighters[1], x: ARENA_HALF_WIDTH }] }
    expect(ARENA_HALF_WIDTH).toBeGreaterThan(REACH)
    const r = run(far, SLAP.heavy.windup + SLAP.heavy.active + 1, (i) => [inp({ slap: i === 0 ? 'heavy' : null }), N])
    expect(ofType(r.events, 'whiff')).toEqual([{ type: 'whiff', attacker: 0 }])
    expect(r.state.fighters[0].action).toBe('slap') // overextended
  })

  it('counter hit: slapping a fighter in windup applies the multiplier and extra hitstop', () => {
    const start = inRange().state
    const { events, state } = run(start, SLAP.quick.windup + 1, (i) => [inp({ slap: i === 0 ? 'quick' : null }), inp({ slap: i === 0 ? 'heavy' : null })])
    const hits = ofType(events, 'hit')
    expect(hits).toHaveLength(1)
    expect(hits[0]).toMatchObject({ attacker: 0, defender: 1, counter: true })
    const base = SLAP.quick.damage * COUNTER.damageMultiplier
    expect(hits[0].damage).toBeGreaterThanOrEqual(Math.round(base * 0.9))
    expect(hits[0].damage).toBeLessThanOrEqual(Math.round(base * 1.1))
    expect(hits[0].damage).toBeGreaterThan(Math.round(SLAP.quick.damage * 1.1))
    expect(state.hitstopTicks).toBe(SLAP.quick.hitstop + COUNTER.extraHitstop)
    expect(state.fighters[1].action).toBe('hitstun') // heavy windup cancelled
  })

  it('counter hit: a blocked heavy is punishable by a quick slap from the blocker', () => {
    expect(BLOCK.blockstun + SLAP.quick.windup).toBeLessThan(SLAP.heavy.recover)
    expect(SLAP.quick.recover).toBeLessThan(BLOCK.blockstun + SLAP.quick.windup) // quick is safe on block
    let s = inRange().state
    s = run(s, SLAP.heavy.windup + 1, (i) => [inp({ slap: i === 0 ? 'heavy' : null }), inp({ block: true })]).state
    expect(s.fighters[1].action).toBe('blockstun')
    expect(s.fighters[0].action).toBe('recover')
    // The blocker buffers a quick slap (as the InputBuffer would) right as blockstun ends.
    const from = BLOCK.blockstun - 3
    const p = run(s, BLOCK.blockstun + SLAP.quick.windup + 2, (i) => [N, inp({ block: true, slap: i >= from && i < from + INPUT.pressBufferTicks ? 'quick' : null })])
    expect(ofType(p.events, 'hit')[0]).toMatchObject({ attacker: 1, defender: 0, counter: true })
  })

  it('simultaneous slaps trade', () => {
    const { events, state } = run(inRange().state, SLAP.quick.windup + 1, (i) => [inp({ slap: i === 0 ? 'quick' : null }), inp({ slap: i === 0 ? 'quick' : null })])
    const hits = ofType(events, 'hit')
    expect(hits.map((h) => h.attacker).sort()).toEqual([0, 1])
    expect(state.fighters.map((f) => f.action)).toEqual(['hitstun', 'hitstun'])
  })

  it('mixed-power trade: each slap keeps its own power', () => {
    const offset = SLAP.heavy.windup - SLAP.quick.windup
    const { events } = run(inRange().state, SLAP.heavy.windup + 1, (i) => [inp({ slap: i === 0 ? 'heavy' : null }), inp({ slap: i === offset ? 'quick' : null })])
    const hits = ofType(events, 'hit')
    expect(hits).toHaveLength(2)
    const h0 = hits.find((h) => h.attacker === 0)!
    const h1 = hits.find((h) => h.attacker === 1)!
    expect(h0.power).toBe('heavy')
    expect(h1.power).toBe('quick')
    expect(h0.damage).toBeGreaterThanOrEqual(Math.round(SLAP.heavy.damage * 0.9))
    expect(h1.damage).toBeLessThanOrEqual(Math.round(SLAP.quick.damage * 1.1))
  })

  it('taunt is cosmetic, emits an event and is cancelled by a hit', () => {
    const start = inRange().state
    const t = run(start, 1, () => [N, inp({ taunt: true })])
    expect(t.events).toEqual([{ type: 'taunt', fighter: 1 }])
    expect(t.state.fighters[1].action).toBe('taunt')
    const h = run(t.state, SLAP.quick.windup + 1, (i) => [inp({ slap: i === 0 ? 'quick' : null }), N])
    expect(h.state.fighters[1].action).toBe('hitstun')
    expect(ofType(h.events, 'hit')[0].counter).toBe(false)
    // Uninterrupted taunt returns to idle after its duration.
    expect(run(t.state, TAUNT.duration).state.fighters[1].action).toBe('idle')
  })

  it('fighters stay where knockback leaves them', () => {
    const start = inRange().state
    const s = run(start, SLAP.heavy.windup + 1, (i) => [inp({ slap: i === 0 ? 'heavy' : null }), N]).state
    const settled = run(s, 60).state
    expect(settled.fighters[1].x).toBeGreaterThan(start.fighters[1].x + 0.3)
    expect(settled.fighters[1].vx).toBe(0)
    expect(run(settled, 120).state.fighters[1].x).toBe(settled.fighters[1].x)
  })

  it('a press arriving on the last recover tick comes out (sim side of input leniency)', () => {
    expect(INPUT.pressBufferTicks).toBeLessThan(SLAP.quick.windup)
    let s = inRange().state
    s = run(s, SLAP.quick.windup + 1, (i) => [inp({ slap: i === 0 ? 'quick' : null }), N]).state // hit, recover
    s = drainHitstop(s)
    // Hold "slap" for pressBufferTicks starting a few ticks before recover ends (as the buffer would).
    const left = SLAP.quick.recover - s.fighters[0].actionTick
    const r = run(s, left + 1, (i) => [inp({ slap: i >= left - 3 ? 'quick' : null }), N])
    expect(ofType(r.events, 'slapStart')).toHaveLength(1)
    expect(r.state.fighters[0].action).toBe('windup')
  })
})

describe('rounds and match flow', () => {
  /** Fighter 0 walks in and mashes quick slaps, fighter 1 stands still. */
  const mash: Inputs = (_, s) => [s.fighters[1].x - s.fighters[0].x <= REACH ? inp({ slap: 'quick' }) : inp({ move: 1 }), N]

  it('KO -> roundEnd -> next round reset -> matchEnd after ROUNDS_TO_WIN', () => {
    let s = inRange().state
    const r = until(s, (x) => x.phase === 'roundOver', mash)
    expect(ofType(r.events, 'ko')).toEqual([{ type: 'ko', winner: 0, loser: 1 }])
    expect(ofType(r.events, 'roundEnd')).toEqual([{ type: 'roundEnd', round: 1, winner: 0, reason: 'ko' }])
    s = r.state
    expect(s.fighters[1].hp).toBe(0)
    expect(s.fighters[1].action).toBe('ko')
    expect(s.fighters[0].action).toBe('victory')
    expect(s.fighters[0].roundsWon).toBe(1)

    // Inputs are ignored during roundOver.
    const ro = until(s, (x) => x.phase !== 'roundOver', mash)
    expect(ofType(ro.events, 'slapStart')).toHaveLength(0)
    s = ro.state
    expect(s.phase).toBe('countdown')
    expect(s.round).toBe(2)
    expect(s.timerTicks).toBe(ROUND_TIME_SECONDS * TICK_RATE)
    expect(s.fighters.map((f) => [f.hp, f.x, f.action, f.vx])).toEqual([
      [MAX_HP, -START_X, 'idle', 0],
      [MAX_HP, START_X, 'idle', 0],
    ])
    expect(s.fighters.map((f) => f.roundsWon)).toEqual([1, 0])

    const c = toFighting(s)
    expect(c.events[0]).toEqual({ type: 'roundStart', round: 2 })
    const end = until(c.state, (x) => x.phase === 'matchOver', mash)
    expect(ofType(end.events, 'matchEnd')).toEqual([{ type: 'matchEnd', winner: 0 }])
    expect(end.state.winner).toBe(0)
    expect(end.state.fighters[0].roundsWon).toBe(ROUNDS_TO_WIN)
    expect(end.state.round).toBe(ROUNDS_TO_WIN)

    // matchOver is terminal.
    const after = run(end.state, 500, mash)
    expect(after.state.phase).toBe('matchOver')
    expect(after.events).toEqual([])
  })

  it('timer expiry: higher hp wins the round', () => {
    const s = inRange().state
    const r = until(s, (x) => x.phase === 'roundOver', (i) => [inp({ slap: i === 0 ? 'quick' : null }), N])
    expect(ofType(r.events, 'roundEnd')).toEqual([{ type: 'roundEnd', round: 1, winner: 0, reason: 'time' }])
    expect(r.state.timerTicks).toBe(0)
    expect(r.state.fighters[0].roundsWon).toBe(1)
    expect(r.state.fighters[0].action).toBe('victory')
    // ~60 s of round clock (+ a few frozen hitstop ticks)
    expect(r.state.tick - s.tick).toBeGreaterThanOrEqual(ROUND_TIME_SECONDS * TICK_RATE)
  })

  it('timer expiry with equal hp awards no point; drawn rounds cannot loop forever', () => {
    const r1 = until(inRange().state, (x) => x.phase === 'roundOver')
    expect(ofType(r1.events, 'roundEnd')).toEqual([{ type: 'roundEnd', round: 1, winner: null, reason: 'time' }])
    expect(r1.state.fighters.map((f) => f.roundsWon)).toEqual([0, 0])

    const end = until(createMatch({ seed: 3 }), (x) => x.phase === 'matchOver')
    expect(end.state.round).toBe(MATCH_RULES.maxRounds)
    expect(ofType(end.events, 'roundEnd')).toHaveLength(MATCH_RULES.maxRounds)
    const m = ofType(end.events, 'matchEnd')
    expect(m).toHaveLength(1)
    expect(end.state.winner).toBe(m[0].winner)
  })

  it('round cap: the fighter with more rounds won takes the match', () => {
    // Round 1: fighter 1 wins on time; then 4 drawn rounds.
    let s = inRange().state
    s = until(s, (x) => x.phase === 'roundOver', (i) => [N, inp({ slap: i === 0 ? 'quick' : null })]).state
    const end = until(s, (x) => x.phase === 'matchOver')
    expect(end.state.winner).toBe(1)
    expect(end.state.round).toBe(MATCH_RULES.maxRounds)
  })
})

describe('fuzz invariants', () => {
  const PHASES = new Set(['countdown', 'fighting', 'roundOver', 'matchOver'])
  const ACTIONS = new Set(['idle', 'windup', 'slap', 'recover', 'block', 'blockstun', 'dodge', 'jump', 'hitstun', 'taunt', 'ko', 'victory'])

  for (const seed of [1, 2, 3, 1234, 987654321]) {
    it(`random inputs keep the state valid (seed ${seed})`, () => {
      let s = createMatch({ seed })
      const gen = randomInputs(seed * 7 + 1)
      let endedAt = -1
      let hits = 0
      for (let i = 0; i < 20_000; i++) {
        const prevPhase = s.phase
        const r = stepMatch(s, gen(i, s))
        s = r.state
        hits += ofType(r.events, 'hit').length
        if (prevPhase === 'fighting' || s.phase === 'fighting') {
          for (const f of s.fighters) {
            expect(f.hp).toBeGreaterThanOrEqual(0)
            expect(f.hp).toBeLessThanOrEqual(MAX_HP)
            expect(Number.isInteger(f.hp)).toBe(true)
          }
        }
        const [f0, f1] = s.fighters
        if (!(Math.abs(f0.x) <= ARENA_HALF_WIDTH && Math.abs(f1.x) <= ARENA_HALF_WIDTH)) throw new Error(`out of arena at ${i}`)
        if (f0.y < 0 || f1.y < 0 || f0.y > 2.5 || f1.y > 2.5) throw new Error(`bad height at ${i}`)
        if ([f0, f1].some((f) => f.action === 'jump' && f.y === 0)) throw new Error(`stuck in jump at ${i}`)
        if (!PHASES.has(s.phase)) throw new Error(`bad phase ${s.phase}`)
        if (!ACTIONS.has(f0.action) || !ACTIONS.has(f1.action)) throw new Error('bad action')
        if (s.timerTicks < 0 || s.hitstopTicks < 0) throw new Error('negative timer')
        if (s.round < 1 || s.round > MATCH_RULES.maxRounds) throw new Error(`bad round ${s.round}`)
        if (s.tick !== i + 1) throw new Error('tick must advance by one')
        if (s.phase === 'matchOver' && endedAt < 0) {
          endedAt = i
          expect(s.winner === 0 || s.winner === 1).toBe(true)
          expect(Math.max(f0.roundsWon, f1.roundsWon)).toBeLessThanOrEqual(ROUNDS_TO_WIN)
        }
        if (endedAt >= 0) expect(s.phase).toBe('matchOver')
      }
      expect(endedAt).toBeGreaterThan(0) // match terminates
      expect(hits).toBeGreaterThan(0)
    })
  }
})
