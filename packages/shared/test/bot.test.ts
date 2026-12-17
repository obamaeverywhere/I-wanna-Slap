import { describe, expect, it } from 'vitest'
import { createBot, createMatch, DODGE, isFree, NEUTRAL_INPUT, stepMatch, type BotDifficulty, type FighterInput, type MatchState, type SimEvent } from '../src'

const DIFFS: BotDifficulty[] = ['easy', 'normal', 'hard']

function botMatch(a: BotDifficulty, b: BotDifficulty, seed: number, maxTicks = 40_000) {
  let s = createMatch({ seed })
  const b0 = createBot(a, seed * 31 + 1)
  const b1 = createBot(b, seed * 17 + 2)
  const inputs: [FighterInput, FighterInput][] = []
  const events: SimEvent[] = []
  while (s.phase !== 'matchOver' && s.tick < maxTicks) {
    const i: [FighterInput, FighterInput] = [b0.decide(s, 0), b1.decide(s, 1)]
    inputs.push(i)
    const r = stepMatch(s, i)
    s = r.state
    events.push(...r.events)
  }
  return { state: s, inputs, events }
}

/** Bot (fighter 1) vs a scripted dummy (fighter 0) that throws a slap every `every` fighting ticks. */
function vsDummy(difficulty: BotDifficulty, seed: number, power: 'quick' | 'heavy', every = 50, ticks = 6000) {
  let s = createMatch({ seed })
  const bot = createBot(difficulty, seed)
  const events: SimEvent[] = []
  const reactions: number[] = [] // opponent windup actionTick when the bot first defends
  let defendedThisWindup = false
  let n = 0
  for (let t = 0; t < ticks && s.phase !== 'matchOver'; t++) {
    const out = bot.decide(s, 1)
    const opp = s.fighters[0]
    if (opp.action === 'windup') {
      if (opp.actionTick === 0) defendedThisWindup = s.fighters[1].action === 'block'
      if (!defendedThisWindup && (out.dodge || (out.block && s.fighters[1].action !== 'block'))) {
        reactions.push(opp.actionTick)
        defendedThisWindup = true
      }
    }
    const dummy: FighterInput = { ...NEUTRAL_INPUT, slap: s.phase === 'fighting' && n++ % every === 0 ? power : null }
    const r = stepMatch(s, [dummy, out])
    s = r.state
    events.push(...r.events)
  }
  const ofDummy = events.filter((e) => 'attacker' in e && e.attacker === 0)
  const defended = ofDummy.filter((e) => e.type === 'blocked' || e.type === 'dodged').length
  const landed = ofDummy.filter((e) => e.type === 'hit').length
  const counters = events.filter((e) => e.type === 'hit' && e.attacker === 1 && e.counter).length
  return { defendRate: defended / Math.max(1, defended + landed), counters, reactions, events, state: s }
}

/** Like vsDummy, but flags hits landing on the bot while it is in dodge before invulnStart. */
function vsDummyTrace(difficulty: BotDifficulty, seed: number, power: 'quick' | 'heavy') {
  let s = createMatch({ seed })
  const bot = createBot(difficulty, seed)
  const events: { tick: number; earlyDodgeHit: boolean }[] = []
  let n = 0
  for (let t = 0; t < 6000 && s.phase !== 'matchOver'; t++) {
    const out = bot.decide(s, 1)
    const dummy: FighterInput = { ...NEUTRAL_INPUT, slap: s.phase === 'fighting' && n++ % 50 === 0 ? power : null }
    const before = s
    const r = stepMatch(s, [dummy, out])
    s = r.state
    for (const e of r.events) {
      if (e.type === 'hit' && e.attacker === 0) {
        // The defender's action on the tick of the hit is overwritten; look at what it would have been.
        const prev = before.fighters[1]
        const wasDodging = (prev.action === 'dodge' && prev.actionTick + 1 < DODGE.invulnStart) || (out.dodge && isFree(prev.action))
        events.push({ tick: s.tick, earlyDodgeHit: wasDodging })
      }
    }
  }
  return { events, state: s }
}

describe('bot', () => {
  it('bot vs bot matches finish for every pairing', () => {
    for (const a of DIFFS) {
      for (const b of DIFFS) {
        for (const seed of [1, 2, 3]) {
          const { state, events } = botMatch(a, b, seed)
          expect(state.phase, `${a} vs ${b} seed ${seed}`).toBe('matchOver')
          expect(events.some((e) => e.type === 'hit')).toBe(true)
        }
      }
    }
  })

  it('is deterministic for the same seed', () => {
    const x = botMatch('hard', 'normal', 9)
    const y = botMatch('hard', 'normal', 9)
    expect(x.inputs).toEqual(y.inputs)
    expect(x.state).toEqual(y.state)
  })

  it('sends neutral input outside the fighting phase', () => {
    const bot = createBot('hard', 1)
    let s: MatchState = createMatch({ seed: 1 })
    for (let i = 0; i < 89; i++) {
      expect(bot.decide(s, 0)).toEqual({ ...NEUTRAL_INPUT })
      s = stepMatch(s, [NEUTRAL_INPUT, NEUTRAL_INPUT]).state
    }
  })

  it('reacts to windups no faster than its reaction delay, and harder bots defend more', () => {
    const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] // enough to separate the levels from dice luck
    const rate: Record<string, number> = {}
    for (const d of DIFFS) {
      let sum = 0
      for (const seed of SEEDS) {
        const r = vsDummy(d, seed, 'heavy')
        sum += r.defendRate
        const minReaction = d === 'easy' ? 10 : d === 'normal' ? 4 : 3
        for (const tick of r.reactions) expect(tick).toBeGreaterThanOrEqual(minReaction)
      }
      rate[d] = sum / SEEDS.length
    }
    expect(rate.hard).toBeGreaterThan(0.6)
    expect(rate.hard).toBeGreaterThan(rate.normal)
    expect(rate.normal).toBeGreaterThan(rate.easy)
    expect(rate.easy).toBeLessThan(0.5)
  })

  it('hard bot can block quick slaps and punishes with counter hits', () => {
    const q = vsDummy('hard', 5, 'quick')
    expect(q.defendRate).toBeGreaterThan(0.3)
    const h = vsDummy('hard', 5, 'heavy')
    expect(h.counters).toBeGreaterThan(0)
  })

  it('never dodges into a slap before its invulnerability starts', () => {
    for (const d of DIFFS) {
      for (const power of ['quick', 'heavy'] as const) {
        for (const seed of [1, 2, 3]) {
          const { events, state } = vsDummyTrace(d, seed, power)
          void state
          expect(events.filter((e) => e.earlyDodgeHit)).toEqual([])
        }
      }
    }
  })

  it('does not spam attacks', () => {
    for (const d of DIFFS) {
      let s = createMatch({ seed: 4 })
      const bot = createBot(d, 4)
      let starts = 0
      let fightingTicks = 0
      for (let t = 0; t < 3000 && s.phase !== 'matchOver'; t++) {
        if (s.phase === 'fighting') fightingTicks++
        const r = stepMatch(s, [NEUTRAL_INPUT, bot.decide(s, 1)])
        s = r.state
        starts += r.events.filter((e) => e.type === 'slapStart').length
      }
      expect(starts).toBeGreaterThan(0)
      // At most one attack per ~half second even against a passive opponent.
      expect(starts).toBeLessThanOrEqual(fightingTicks / 15)
    }
  })

  it('decisions depend only on the visible state and its own seed', () => {
    // Two bots with the same seed fed the same states must agree regardless of the opponent's inputs.
    const a = createBot('normal', 77)
    const b = createBot('normal', 77)
    let s1 = createMatch({ seed: 2 })
    for (let t = 0; t < 2000; t++) {
      const oa = a.decide(s1, 1)
      const ob = b.decide(s1, 1)
      expect(oa).toEqual(ob)
      s1 = stepMatch(s1, [{ ...NEUTRAL_INPUT, slap: t % 40 === 0 ? 'quick' : null }, oa]).state
    }
  })
})
