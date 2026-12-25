/**
 * Match view-state: the single seam between "who runs the match" and "who presents it".
 *
 * WRITERS (exactly one at a time):
 *  - practice driver (game/practice): runs the shared sim locally with a bot
 *  - online session  (net/): applies server snapshots (interpolated) and events
 * READERS:
 *  - characters (position, action, animation), effects, audio, camera, HUD
 *
 * Writers call publishMatchState / emitMatchEvents / setLocalIndex / resetMatchView.
 * Input code calls sendIntent; the active writer registers the sink with setIntentSink.
 */
import { create } from 'zustand'
import {
  MAX_HP,
  TICK_SECONDS,
  type FighterAction,
  type FighterIndex,
  type Intent,
  type MatchPhase,
  type MatchState,
  type MoveDir,
  type SimEvent,
  type SlapPower,
} from '@slap/shared'

interface MatchViewStore {
  state: MatchState | null
  /** Which fighter the local player controls. */
  localIndex: FighterIndex
  /** performance.now() when `state` was published (for sub-tick action timing). */
  publishedAt: number
}

export const useMatchView = create<MatchViewStore>()(() => ({ state: null, localIndex: 0, publishedAt: 0 }))

export function publishMatchState(state: MatchState) {
  useMatchView.setState({ state, publishedAt: performance.now() })
}

export function setLocalIndex(localIndex: FighterIndex) {
  useMatchView.setState({ localIndex })
}

/** Clears match state; characters fall back to showcase idle. */
export function resetMatchView() {
  useMatchView.setState({ state: null, localIndex: 0, publishedAt: 0 })
  intentSink = null
  intentSinkP2 = null
}

/* ---------------- events ---------------- */

type Listener = (e: SimEvent) => void
const listeners = new Set<Listener>()

export function emitMatchEvents(events: readonly SimEvent[]) {
  for (const e of events) {
    for (const l of listeners) {
      // Effects, sound and HUD are independent: a fault in one must not silence the others or stop the match.
      try {
        l(e)
      } catch (err) {
        console.error('match event listener failed', e.type, err)
      }
    }
  }
}

/** Subscribe to presentation events. Returns an unsubscribe function. */
export function onMatchEvent(listener: Listener): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/* ---------------- intents ---------------- */

let intentSink: ((intent: Intent) => void) | null = null

export function setIntentSink(sink: ((intent: Intent) => void) | null) {
  intentSink = sink
}

/** Called by input code (keyboard / touch). No-op when no match is accepting input. */
export function sendIntent(intent: Intent) {
  intentSink?.(intent)
}

/*
 * Player 2 on the same screen (two controllers). Only the practice driver accepts it, and only in
 * "2 players" mode; otherwise the bot plays fighter 1 and these intents go nowhere.
 */
let intentSinkP2: ((intent: Intent) => void) | null = null

export function setIntentSinkP2(sink: ((intent: Intent) => void) | null) {
  intentSinkP2 = sink
}

export function sendIntentP2(intent: Intent) {
  intentSinkP2?.(intent)
}

/* ---------------- render helpers ---------------- */

export interface FighterView {
  x: number
  /** Feet height above the floor, and current velocity (units per tick; vx is knockback or jump drift). */
  y: number
  vx: number
  vy: number
  /** World-space walk direction right now (0 = standing). */
  move: MoveDir
  /** Distance to the opponent (world units). */
  gap: number
  facing: 1 | -1
  action: FighterAction
  /** Seconds since the current action began (smoothed between ticks; frozen during hitstop). */
  actionTime: number
  slapPower: SlapPower
  hp: number
  maxHp: number
  phase: MatchPhase
  isLocal: boolean
}

/** Per-frame read for renderers. Returns null when no match is running. Cheap; no allocation-free guarantee. */
export function getFighterView(index: FighterIndex): FighterView | null {
  const { state, localIndex, publishedAt } = useMatchView.getState()
  if (!state) return null
  const f = state.fighters[index]
  const sinceTick = state.hitstopTicks > 0 ? 0 : Math.min(TICK_SECONDS, (performance.now() - publishedAt) / 1000)
  return {
    x: f.x,
    y: f.y,
    vx: f.vx,
    vy: f.vy,
    move: f.move,
    gap: Math.abs(state.fighters[index === 0 ? 1 : 0].x - f.x),
    facing: f.facing,
    action: f.action,
    actionTime: f.actionTick * TICK_SECONDS + sinceTick,
    slapPower: f.slapPower,
    hp: f.hp,
    maxHp: MAX_HP,
    phase: state.phase,
    isLocal: index === localIndex,
  }
}
