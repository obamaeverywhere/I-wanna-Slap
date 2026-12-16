/**
 * Input bindings + the single path from player input to the match.
 * Keyboard (useKeyboardInput) and touch (TouchControls) both call pressAction / setBlockSource,
 * which forward Intents to the active driver via matchView.sendIntent.
 * The same BINDINGS table drives the Controls help in the HUD, so the help never lies.
 */
import type { Intent } from '@slap/shared'
import { sendIntent } from '../matchView'
import { useMatchUi } from '../../ui/match/matchActions'
import { useGameStore } from '../../state/gameStore'

export type ActionId = 'quick' | 'heavy' | 'block' | 'dodge' | 'taunt'

export interface Binding {
  action: ActionId
  label: string
  description: string
  /** KeyboardEvent.code values; the first is the primary key. */
  codes: string[]
  /** Display names for codes (same order). */
  keys: string[]
  hold?: boolean
}

export const BINDINGS: readonly Binding[] = [
  { action: 'quick', label: 'Quick slap', description: 'Fast, light damage', codes: ['KeyJ', 'ArrowLeft'], keys: ['J', '←'] },
  { action: 'heavy', label: 'Heavy slap', description: 'Slow wind-up, big damage', codes: ['KeyK', 'ArrowRight'], keys: ['K', '→'] },
  { action: 'block', label: 'Block', description: 'Hold to guard; still takes a little chip damage', codes: ['KeyL', 'ArrowDown'], keys: ['L', '↓'], hold: true },
  { action: 'dodge', label: 'Dodge', description: 'Lean back to evade; whiffed slaps are open to a COUNTER', codes: ['Space', 'ArrowUp'], keys: ['Space', '↑'] },
  { action: 'taunt', label: 'Taunt', description: 'Show off (leaves you open)', codes: ['KeyT'], keys: ['T'] },
]

export const PAUSE_CODES = ['Escape', 'KeyP']

const codeToAction = new Map<string, ActionId>()
for (const b of BINDINGS) for (const c of b.codes) codeToAction.set(c, b.action)

export function actionForCode(code: string): ActionId | undefined {
  return codeToAction.get(code)
}

/** True when gameplay input should reach the match. */
export function inputEnabled(): boolean {
  return useGameStore.getState().phase === 'match' && !useMatchUi.getState().paused
}

/** One-shot actions (everything except block). */
export function pressAction(action: Exclude<ActionId, 'block'>) {
  if (!inputEnabled()) return
  let intent: Intent
  switch (action) {
    case 'quick':
      intent = { type: 'slap', power: 'quick' }
      break
    case 'heavy':
      intent = { type: 'slap', power: 'heavy' }
      break
    case 'dodge':
      intent = { type: 'dodge' }
      break
    case 'taunt':
      intent = { type: 'taunt' }
      break
  }
  sendIntent(intent)
}

/* Block is held by any number of sources (each key, each touch pointer). It is "held" while any source holds it. */
const blockSources = new Set<string>()

export function setBlockSource(source: string, held: boolean) {
  const before = blockSources.size > 0
  if (held) {
    if (!inputEnabled()) return
    blockSources.add(source)
  } else {
    blockSources.delete(source)
  }
  const after = blockSources.size > 0
  if (before !== after) sendIntent({ type: 'block', held: after })
}

/** Releases block from every source (pause, blur, tab hidden, unmount). */
export function releaseAllBlocks() {
  const wasHeld = blockSources.size > 0
  blockSources.clear()
  if (wasHeld) sendIntent({ type: 'block', held: false })
}

export function isBlockHeld(): boolean {
  return blockSources.size > 0
}
