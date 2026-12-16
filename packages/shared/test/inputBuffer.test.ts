import { describe, expect, it } from 'vitest'
import { createInputBuffer, createMatch, INPUT, NEUTRAL_INPUT, SLAP, DODGE, TAUNT, stepMatch, type Intent, type MatchState } from '../src'

describe('inputBuffer', () => {
  it('produces neutral input when nothing was pushed', () => {
    expect(createInputBuffer().take()).toEqual({ ...NEUTRAL_INPUT })
  })

  it('holds block until released', () => {
    const b = createInputBuffer()
    b.push({ type: 'block', held: true })
    for (let i = 0; i < 20; i++) expect(b.take().block).toBe(true)
    b.push({ type: 'block', held: false })
    expect(b.take().block).toBe(false)
  })

  it('keeps a press buffered for pressBufferTicks ticks (input leniency), then drops it', () => {
    const b = createInputBuffer()
    b.push({ type: 'slap', power: 'heavy' })
    for (let i = 0; i < INPUT.pressBufferTicks; i++) expect(b.take()).toEqual({ ...NEUTRAL_INPUT, slap: 'heavy' })
    expect(b.take()).toEqual({ ...NEUTRAL_INPUT })
  })

  it('maps each press type and combines it with a held block', () => {
    const cases: [Intent, Partial<typeof NEUTRAL_INPUT>][] = [
      [{ type: 'slap', power: 'quick' }, { slap: 'quick' }],
      [{ type: 'dodge' }, { dodge: true }],
      [{ type: 'taunt' }, { taunt: true }],
    ]
    for (const [intent, expected] of cases) {
      const b = createInputBuffer()
      b.push({ type: 'block', held: true })
      b.push(intent)
      expect(b.take()).toEqual({ ...NEUTRAL_INPUT, block: true, ...expected })
    }
  })

  it('a newer press replaces an older one and restarts the window', () => {
    const b = createInputBuffer()
    b.push({ type: 'slap', power: 'quick' })
    b.take()
    b.take()
    b.push({ type: 'dodge' })
    for (let i = 0; i < INPUT.pressBufferTicks; i++) expect(b.take()).toEqual({ ...NEUTRAL_INPUT, dodge: true })
    expect(b.take()).toEqual({ ...NEUTRAL_INPUT })
  })

  it('ignores malformed slap powers', () => {
    const b = createInputBuffer()
    b.push({ type: 'slap', power: 'mega' } as unknown as Intent)
    expect(b.take()).toEqual({ ...NEUTRAL_INPUT })
  })

  it('reset clears presses and block', () => {
    const b = createInputBuffer()
    b.push({ type: 'block', held: true })
    b.push({ type: 'taunt' })
    b.reset()
    expect(b.take()).toEqual({ ...NEUTRAL_INPUT })
  })

  it('the leniency window is shorter than any action a press can start (no double fire)', () => {
    expect(INPUT.pressBufferTicks).toBeLessThan(Math.min(SLAP.quick.windup, SLAP.heavy.windup, DODGE.duration, TAUNT.duration))
  })

  it('with the sim: a slap pressed during the last ticks of recover comes out once', () => {
    let s: MatchState = createMatch({ seed: 1 })
    const p0 = createInputBuffer()
    const step = () => {
      const r = stepMatch(s, [p0.take(), NEUTRAL_INPUT])
      s = r.state
      return r.events
    }
    while (s.phase !== 'fighting') step()
    p0.push({ type: 'slap', power: 'quick' })
    while (s.fighters[0].action !== 'recover') step()
    while (s.hitstopTicks > 0) step()
    // Press 3 ticks before recover ends: too early for the sim, but the buffer keeps it.
    while (SLAP.quick.recover - s.fighters[0].actionTick > 3) step()
    p0.push({ type: 'slap', power: 'heavy' })
    let starts = 0
    for (let i = 0; i < 30; i++) starts += step().filter((e) => e.type === 'slapStart' && e.power === 'heavy').length
    expect(starts).toBe(1)
  })
})
