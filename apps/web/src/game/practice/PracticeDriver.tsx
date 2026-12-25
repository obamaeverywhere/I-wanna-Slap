/**
 * Runs a practice match locally: shared sim + bot, fixed timestep, publishes to the match view.
 * Mounted by App while phase === 'match' && matchMode === 'practice'. Renders nothing.
 *
 * Wiring (see game/matchView.ts):
 *  - setLocalIndex(0): the local player is fighter 0 (left); the bot is fighter 1.
 *  - setIntentSink(buffer.push): keyboard/touch intents (sendIntent) land in a shared InputBuffer.
 *  - Every tick: stepMatch(state, [buffer.take(), bot.decide(state, 1)]) -> publishMatchState + emitMatchEvents.
 *  - In 2-player mode (versus.ts) a second controller plays fighter 1 through setIntentSinkP2 instead of the bot.
 *  - registerMatchActions({ rematch, quit, canPause: true }) so the HUD buttons drive this match.
 * The loop halts while the pause overlay is open or the tab is hidden (hiding the tab also opens pause).
 */
import { useEffect } from 'react'
import {
  TICK_SECONDS,
  createBot,
  createInputBuffer,
  createMatch,
  stepMatch,
  type Bot,
  type MatchState,
} from '@slap/shared'
import { emitMatchEvents, publishMatchState, resetMatchView, setMotion, setIntentSink, setIntentSinkP2, setLocalIndex } from '../matchView'
import { runMatchClock } from '../matchClock'
import { registerMatchActions, setPaused, useMatchUi } from '../../ui/match/matchActions'
import { useGameStore } from '../../state/gameStore'
import { usePracticeDifficulty } from './difficulty'
import { isVersus } from './versus'

/** Max sim ticks run in one animation frame; beyond that the backlog is dropped (no spiral of death). */
const MAX_STEPS_PER_FRAME = 5

function randomSeed(): number {
  const a = new Uint32Array(1)
  crypto.getRandomValues(a)
  return a[0]! >>> 0
}

export function PracticeDriver() {
  useEffect(() => {
    const buffer = createInputBuffer()
    // Fixed for the life of this match: the menu picks the mode before the match starts.
    const versus = isVersus()
    const buffer2 = createInputBuffer()
    let seed = randomSeed()
    let state: MatchState = createMatch({ seed })
    let prev = state
    let bot: Bot = createBot(usePracticeDifficulty.getState().difficulty, seed ^ 0x9e3779b9)
    let acc = 0
    let last: number | null = null

    setLocalIndex(0)
    setIntentSink((intent) => buffer.push(intent))
    setIntentSinkP2(versus ? (intent) => buffer2.push(intent) : null)
    setPaused(false)
    publishMatchState(state)
    setMotion(prev, 0)

    const frame = (now: number) => {
      if (useMatchUi.getState().paused || document.hidden) {
        last = null
        return
      }
      if (last === null) {
        last = now
        return
      }
      acc += Math.min(0.5, (now - last) / 1000)
      last = now
      let steps = 0
      while (acc >= TICK_SECONDS && steps < MAX_STEPS_PER_FRAME) {
        const inputs = [buffer.take(), versus ? buffer2.take() : bot.decide(state, 1)] as const
        const result = stepMatch(state, inputs)
        prev = state
        state = result.state
        acc -= TICK_SECONDS
        steps++
        publishMatchState(state)
        setMotion(prev, Math.min(1, acc / TICK_SECONDS))
        if (result.events.length) emitMatchEvents(result.events)
      }
      if (steps === MAX_STEPS_PER_FRAME) acc = 0
      setMotion(prev, acc / TICK_SECONDS)
    }
    const stopClock = runMatchClock(frame)

    const onVisibility = () => {
      // Hiding the tab mid-fight opens the pause menu so the player isn't slapped while away.
      if (document.hidden && state.phase !== 'matchOver') setPaused(true)
    }
    document.addEventListener('visibilitychange', onVisibility)

    // Difficulty can change from the pause menu: swap the bot, keep the match.
    const unsubDifficulty = usePracticeDifficulty.subscribe((s, prev) => {
      if (s.difficulty !== prev.difficulty) bot = createBot(s.difficulty, seed ^ 0x9e3779b9)
    })

    const unregister = registerMatchActions({
      canPause: true,
      rematch: () => {
        seed = randomSeed()
        prev = state = createMatch({ seed })
        bot = createBot(usePracticeDifficulty.getState().difficulty, seed ^ 0x9e3779b9)
        buffer.reset()
        buffer2.reset()
        acc = 0
        last = null
        setPaused(false)
        publishMatchState(state)
        setMotion(prev, 0)
      },
      quit: () => useGameStore.getState().goToMenu(),
    })

    return () => {
      stopClock()
      document.removeEventListener('visibilitychange', onVisibility)
      unsubDifficulty()
      unregister()
      setIntentSink(null)
      setIntentSinkP2(null)
      resetMatchView()
      setPaused(false)
    }
  }, [])

  return null
}
