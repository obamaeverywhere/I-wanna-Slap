/**
 * Converts discrete intents (from keyboard/touch/network) into one FighterInput per tick.
 * Used by the practice driver AND the server, so both feel identical.
 *
 * API (contract):
 *   push(intent) - record an intent as it arrives
 *   take()       - produce the input for the next tick (one-shot presses buffered, block held)
 *   reset()      - clear everything (round start, disconnect)
 *
 * Buffering rules:
 *  - block is a held state: the latest block intent wins and is reported every tick.
 *  - slap/dodge/taunt are presses. A press is reported by take() for INPUT.pressBufferTicks
 *    consecutive ticks (input leniency): the sim ignores presses while the fighter is busy, so a
 *    slap pressed during the last frames of a recover still comes out as soon as the fighter is
 *    free. Every action a press can start lasts longer than the window, so one press can never
 *    start two actions.
 *  - Only one press is pending at a time: a newer press replaces an older one (the player's latest
 *    intent wins).
 */
import type { Intent } from '../protocol'
import { INPUT } from './tuning'
import type { FighterInput } from './types'

export interface InputBuffer {
  push(intent: Intent): void
  take(): FighterInput
  reset(): void
}

type Press = Exclude<Intent, { type: 'block' }>

export function createInputBuffer(): InputBuffer {
  let blockHeld = false
  let pending: Press | null = null
  let ticksLeft = 0
  return {
    push(intent) {
      if (intent.type === 'block') {
        blockHeld = intent.held
      } else if (intent.type !== 'slap' || intent.power === 'quick' || intent.power === 'heavy') {
        // (unknown slap powers from an untrusted client are dropped)
        pending = intent
        ticksLeft = INPUT.pressBufferTicks
      }
    },
    take() {
      const p = ticksLeft > 0 ? pending : null
      if (ticksLeft > 0) ticksLeft--
      if (ticksLeft === 0) pending = null
      return {
        slap: p?.type === 'slap' ? p.power : null,
        dodge: p?.type === 'dodge',
        taunt: p?.type === 'taunt',
        block: blockHeld,
      }
    },
    reset() {
      blockHeld = false
      pending = null
      ticksLeft = 0
    },
  }
}
