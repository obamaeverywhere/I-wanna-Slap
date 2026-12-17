/**
 * DEV-only test hook: `window.__slapFxDebug`. Lets you trigger VFX/camera/audio without the real sim.
 *   __slapFxDebug.emit({ type: 'hit', attacker: 0, defender: 1, damage: 18, power: 'heavy', counter: false, hp: 40 })
 *   __slapFxDebug.sandbox()                       // enter the match phase with no driver (state under your control)
 *   __slapFxDebug.publish({ action1: 'ko', vx1: 0.1 })  // publish a hand-built MatchState
 *   __slapFxDebug.slowmo(0.05, 5)                 // freeze-frame effects for screenshots
 * Only installed when import.meta.env.DEV (see MatchEffects.tsx); tree-shaken from production builds.
 */
import { MAX_HP, ROUND_TIME_SECONDS, START_X, TICK_RATE, type FighterAction, type MatchState, type SimEvent } from '@slap/shared'
import { emitMatchEvents, publishMatchState } from '../../game/matchView'
import { useGameStore } from '../../state/gameStore'
import { getCameraShake, getTimeScale, getTrauma, prefersReducedMotion, setSlowMotion } from '../camera/cameraFx'
import type { VfxEngine } from './vfxEngine'

export interface FakeStateOptions {
  x0?: number
  x1?: number
  vx0?: number
  vx1?: number
  action0?: FighterAction
  action1?: FighterAction
  phase?: MatchState['phase']
}

function fakeState(o: FakeStateOptions): MatchState {
  const fighter = (i: 0 | 1) => ({
    hp: MAX_HP,
    action: (i === 0 ? o.action0 : o.action1) ?? 'idle',
    actionTick: 0,
    slapPower: 'quick' as const,
    x: (i === 0 ? o.x0 : o.x1) ?? (i === 0 ? -START_X : START_X),
    vx: (i === 0 ? o.vx0 : o.vx1) ?? 0,
    facing: (i === 0 ? 1 : -1) as 1 | -1,
    roundsWon: 0,
    y: 0,
    vy: 0,
    move: 0 as const,
    blockHeld: false,
  })
  return {
    tick: 1,
    phase: o.phase ?? 'fighting',
    phaseTick: 1,
    round: 1,
    timerTicks: ROUND_TIME_SECONDS * TICK_RATE,
    hitstopTicks: 0,
    fighters: [fighter(0), fighter(1)],
    rng: 1,
    winner: null,
  }
}

export function installFxDebug(engine: VfxEngine): () => void {
  const api = {
    emit: (e: SimEvent) => emitMatchEvents([e]),
    emitMany: (es: SimEvent[]) => emitMatchEvents(es),
    sandbox: () => useGameStore.setState({ phase: 'match', matchMode: null }),
    publish: (o: FakeStateOptions = {}) => publishMatchState(fakeState(o)),
    slowmo: (scale: number, seconds: number) => setSlowMotion(scale, seconds),
    particleCount: () => engine.particleCount,
    quality: (q: 'high' | 'low') => useGameStore.setState({ quality: q }),
    camera: () => ({ ...getCameraShake(), trauma: getTrauma(), timeScale: getTimeScale(), reducedMotion: prefersReducedMotion() }),
  }
  const w = window as unknown as { __slapFxDebug?: typeof api }
  w.__slapFxDebug = api
  return () => {
    if (w.__slapFxDebug === api) delete w.__slapFxDebug
  }
}
