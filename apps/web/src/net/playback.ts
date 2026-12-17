/**
 * Snapshot playback for online matches: buffers server snapshots and presentation events and turns them
 * into one smooth MatchState per animation frame.
 *
 * Choices (see report / ARCHITECTURE "Clients send intents, never outcomes"):
 *  - Render clock: a smoothed estimate of "when tick N arrives here" (base + N * tick). The base follows
 *    the EARLIEST arrivals immediately and drifts slowly towards later ones, so network jitter does not
 *    shake the clock. We render INTERP_DELAY_TICKS behind that clock (~83 ms) and never extrapolate past
 *    the newest snapshot.
 *  - Interpolation: fighter x is lerped between the two snapshots bracketing the render tick; every other
 *    field comes from the newer one. x snaps (no lerp) across round/phase changes. actionTick is published
 *    fractionally for a continuing action outside hitstop, so getFighterView's per-frame action time is
 *    smooth even though we publish every frame (actionTick is only read through getFighterView).
 *  - Events: queued by tick and released when the published (newer) snapshot reaches that tick, so the
 *    slap VFX/audio line up with the delayed visuals. Each message is emitted at most once (dedupe by tick).
 *    Events older than STALE_EVENT_TICKS behind the clock (e.g. after a hidden tab) are dropped.
 *  - No client-side prediction: every outcome and every pose comes from the server.
 *  - After matchOver the server stops sending snapshots; the presentation clock (phaseTick/actionTick only)
 *    keeps running locally so the results screen and victory/KO animations play.
 */
import { TICK_SECONDS, type FighterState, type MatchState, type SimEvent } from '@slap/shared'

const TICK_MS = TICK_SECONDS * 1000
export const INTERP_DELAY_TICKS = 2.5
const MAX_SNAPSHOTS = 64
const STALE_EVENT_TICKS = 20
/** Upward drift of the clock base per snapshot (fraction of the error). */
const BASE_DRIFT = 0.03

interface QueuedEvents {
  tick: number
  events: SimEvent[]
}

export interface PlaybackFrame {
  state: MatchState
  events: SimEvent[]
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t

export class SnapshotPlayback {
  private snaps: MatchState[] = []
  private base: number | null = null
  private eventQueue: QueuedEvents[] = []
  private lastEventTick = -1
  private lastKey = ''

  reset() {
    this.snaps = []
    this.base = null
    this.eventQueue = []
    this.lastEventTick = -1
    this.lastKey = ''
  }

  get hasState(): boolean {
    return this.snaps.length > 0
  }

  get newest(): MatchState | null {
    return this.snaps[this.snaps.length - 1] ?? null
  }

  /** Returns true when the snapshot started a new match (tick went backwards) and the buffers were reset. */
  pushSnapshot(state: MatchState, now: number): boolean {
    let restarted = false
    const newest = this.newest
    if (newest && state.tick < newest.tick) {
      // A rematch (new match) restarts ticks at 0. Older/duplicate packets cannot happen on one
      // ordered socket, but guard anyway: only a large regression counts as a new match.
      if (newest.tick - state.tick > 3 || state.tick <= 1) {
        this.reset()
        restarted = true
      } else return false
    } else if (newest && state.tick === newest.tick) {
      this.snaps[this.snaps.length - 1] = state
      return false
    }
    this.snaps.push(state)
    if (this.snaps.length > MAX_SNAPSHOTS) this.snaps.splice(0, this.snaps.length - MAX_SNAPSHOTS)

    const sample = now - state.tick * TICK_MS
    if (this.base === null || sample < this.base) this.base = sample
    else this.base += (sample - this.base) * BASE_DRIFT
    // A very late clock (long stall) would leave us far behind forever: catch up.
    if (sample - this.base > 1000) this.base = sample
    return restarted
  }

  pushEvents(tick: number, events: SimEvent[]) {
    if (tick <= this.lastEventTick) {
      // Same tick again = duplicate. A far older tick = a new match whose first snapshot hasn't arrived yet.
      if (this.lastEventTick - tick > 3 * STALE_EVENT_TICKS) this.lastEventTick = -1
      else return
    }
    if (this.eventQueue.some((q) => q.tick === tick)) return
    this.eventQueue.push({ tick, events })
  }

  /** Current render tick (fractional), or null before the first snapshot. */
  renderTick(now: number): number | null {
    if (this.base === null) return null
    return (now - this.base) / TICK_MS - INTERP_DELAY_TICKS
  }

  /**
   * Computes the state to show now. Returns null when nothing changed since the previous frame (so the
   * caller can skip publishing and let getFighterView's own sub-tick smoothing run).
   */
  frame(now: number): PlaybackFrame | null {
    const n = this.snaps.length
    if (n === 0) return null
    const rt = this.renderTick(now) ?? 0

    let a = this.snaps[0]!
    let b = a
    let t = 1
    const newest = this.snaps[n - 1]!
    if (rt >= newest.tick) {
      a = b = newest
    } else if (rt <= a.tick) {
      b = a
    } else {
      for (let i = 1; i < n; i++) {
        const s = this.snaps[i]!
        if (s.tick >= rt) {
          a = this.snaps[i - 1]!
          b = s
          t = (rt - a.tick) / Math.max(1, b.tick - a.tick)
          break
        }
      }
    }

    // Drop snapshots that can never be bracketed again (keep `a` and one before it).
    const aIdx = this.snaps.indexOf(a)
    if (aIdx > 1) this.snaps.splice(0, aIdx - 1)

    const events = this.releaseEvents(b.tick, rt)

    // The server stops stepping once the match is over (room status 'finished'), so the last snapshot
    // is frozen at matchOver phaseTick 0. Keep the presentation clock running locally for the results
    // delay and the victory/KO animations. Purely cosmetic: no field that decides anything changes.
    if (b === newest && b.phase === 'matchOver' && rt > b.tick) {
      const extra = Math.min(rt - b.tick, 30 * 60)
      const whole = Math.floor(extra)
      const key = `over:${b.tick}:${Math.round(extra * 16)}`
      if (key === this.lastKey && events.length === 0) return null
      this.lastKey = key
      const f = (i: 0 | 1): FighterState => ({ ...b.fighters[i], actionTick: b.fighters[i].actionTick + extra })
      return { state: { ...b, phaseTick: b.phaseTick + whole, fighters: [f(0), f(1)] }, events }
    }

    const quantT = a === b ? 1 : Math.round(t * 64) / 64
    const key = `${b.tick}:${quantT}`
    if (key === this.lastKey && events.length === 0) return null
    this.lastKey = key

    if (a === b || quantT >= 1) return { state: b, events }
    const snap = a.round !== b.round || a.phase !== b.phase
    const hitstop = a.hitstopTicks > 0 || b.hitstopTicks > 0
    const fighter = (i: 0 | 1): FighterState => {
      const fa = a.fighters[i]
      const fb = b.fighters[i]
      const continuing = !hitstop && fa.action === fb.action && fb.actionTick >= fa.actionTick
      return {
        ...fb,
        x: snap ? fb.x : lerp(fa.x, fb.x, quantT),
        y: snap ? fb.y : lerp(fa.y, fb.y, quantT),
        actionTick: continuing ? lerp(fa.actionTick, fb.actionTick, quantT) : fb.actionTick,
      }
    }
    return { state: { ...b, fighters: [fighter(0), fighter(1)] }, events }
  }

  private releaseEvents(shownTick: number, renderTick: number): SimEvent[] {
    if (this.eventQueue.length === 0) return []
    const out: SimEvent[] = []
    const keep: QueuedEvents[] = []
    for (const q of this.eventQueue) {
      if (q.tick <= shownTick) {
        if (q.tick > this.lastEventTick) this.lastEventTick = q.tick
        if (q.tick >= renderTick - STALE_EVENT_TICKS) out.push(...q.events)
      } else keep.push(q)
    }
    this.eventQueue = keep
    return out
  }
}
