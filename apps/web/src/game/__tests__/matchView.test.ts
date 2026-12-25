import { afterEach, describe, expect, it } from 'vitest'
import { createMatch, TICK_SECONDS, type MatchState } from '@slap/shared'
import { fighterX, getFighterView, publishMatchState, resetMatchView, setExactPublishing, setMotion } from '../matchView'

const at = (x: number, actionTick = 0, extra: Partial<MatchState> = {}): MatchState => {
  const s = createMatch({ seed: 1 })
  return { ...s, ...extra, fighters: [{ ...s.fighters[0], x, actionTick }, s.fighters[1]] }
}
afterEach(resetMatchView)

describe('movement between ticks', () => {
  it('moves evenly from one tick to the next, and the animation time runs with it', () => {
    publishMatchState(at(0.1, 6))
    const xs = [0, 0.25, 0.5, 0.75, 1].map((a) => {
      setMotion(at(0, 5), a)
      return getFighterView(0)!
    })
    xs.forEach((v, i) => {
      expect(v.x).toBeCloseTo(0.025 * i)
      expect(v.actionTime).toBeCloseTo((6 + 0.25 * i) * TICK_SECONDS)
    })
    expect(fighterX(0)).toBeCloseTo(0.1)
  })

  it('does not slide fighters back to their marks in a new round', () => {
    publishMatchState(at(-1, 0, { round: 2 }))
    setMotion(at(-0.8, 9, { round: 1 }), 0.5)
    expect(fighterX(0)).toBe(-1)
  })

  it('freezes the animation during the hit pause', () => {
    publishMatchState(at(0, 3, { hitstopTicks: 2 }))
    setMotion(at(0, 3), 0.7)
    expect(getFighterView(0)!.actionTime).toBeCloseTo(3 * TICK_SECONDS)
  })

  it('shows online snapshots exactly as blended, and forgets it after the match', () => {
    setMotion(at(-0.2), 0.5)
    setExactPublishing()
    publishMatchState(at(0, 3.5))
    expect(getFighterView(0)!.x).toBe(0)
    expect(getFighterView(0)!.actionTime).toBeCloseTo(3.5 * TICK_SECONDS)
    resetMatchView()
    expect(fighterX(0)).toBeNull()
  })
})
