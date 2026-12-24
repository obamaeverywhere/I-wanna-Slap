/**
 * Input bindings + the single path from player input to the match.
 * Keyboard (useKeyboardInput), touch (TouchControls) and game controllers (GamepadInput) all call pressAction / setHold,
 * which forward Intents to the active driver via matchView.sendIntent.
 * The same BINDINGS table drives the Controls help in the HUD, so the help never lies.
 */
import type { Intent, MoveDir } from '@slap/shared'
import type { PadInput } from './padMap'
import { sendIntent } from '../matchView'
import { useMatchUi } from '../../ui/match/matchActions'
import { useGameStore } from '../../state/gameStore'

export type HoldAction = 'left' | 'right' | 'block'
export type PressAction = 'quick' | 'heavy' | 'jump' | 'dodge' | 'taunt'
export type ActionId = HoldAction | PressAction

export interface Binding {
  action: ActionId
  label: string
  description: string
  /** KeyboardEvent.code values; the first is the primary key. */
  codes: string[]
  /** Display names for codes (same order). */
  keys: string[]
  /** Game controller inputs, by button position (see padMap.ts). The stick counts as the D-pad. */
  pad: PadInput[]
  hold?: boolean
}

/** Two full layouts share the keyboard: arrows to move + F/G to slap, or WASD to move + J/K to slap. */
export const BINDINGS: readonly Binding[] = [
  { action: 'left', label: 'Walk left', description: 'Step in or back off to control the range', codes: ['ArrowLeft', 'KeyA'], keys: ['←', 'A'], pad: ['left'], hold: true },
  { action: 'right', label: 'Walk right', description: 'Walking away is slower than walking in', codes: ['ArrowRight', 'KeyD'], keys: ['→', 'D'], pad: ['right'], hold: true },
  { action: 'jump', label: 'Jump', description: 'Hold a direction to flip that way, even over your rival. You can slap once in the air', codes: ['ArrowUp', 'KeyW'], keys: ['↑', 'W'], pad: ['south', 'up'] },
  { action: 'quick', label: 'Quick slap', description: 'Fast, light damage', codes: ['KeyJ', 'KeyF'], keys: ['J', 'F'], pad: ['west', 'r1'] },
  { action: 'heavy', label: 'Heavy slap', description: 'Slow wind-up, big damage', codes: ['KeyK', 'KeyG'], keys: ['K', 'G'], pad: ['north', 'r2'] },
  { action: 'block', label: 'Block', description: 'Hold to guard; still takes a little chip damage', codes: ['ArrowDown', 'KeyS', 'KeyL'], keys: ['↓', 'S', 'L'], pad: ['down', 'l1', 'l2'], hold: true },
  { action: 'dodge', label: 'Dodge', description: 'Lean back to evade; whiffed slaps are open to a COUNTER', codes: ['Space'], keys: ['Space'], pad: ['east'] },
  { action: 'taunt', label: 'Taunt', description: 'Show off (leaves you open)', codes: ['KeyT'], keys: ['T'], pad: ['select'] },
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

export const isHoldAction = (a: ActionId): a is HoldAction => a === 'left' || a === 'right' || a === 'block'

/** One-shot actions. */
export function pressAction(action: PressAction) {
  if (!inputEnabled()) return
  let intent: Intent
  switch (action) {
    case 'quick':
      intent = { type: 'slap', power: 'quick' }
      break
    case 'heavy':
      intent = { type: 'slap', power: 'heavy' }
      break
    case 'jump':
      intent = { type: 'jump' }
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

/*
 * Held actions. Each can be held by several sources at once (each key, each touch pointer).
 * Insertion order matters for walking: the most recently pressed direction wins, and releasing it
 * falls back to the other one if that is still down.
 */
const held = new Map<string, HoldAction>()
let sentBlock = false
let sentMove: MoveDir = 0

function heldMove(): MoveDir {
  let dir: MoveDir = 0
  for (const a of held.values()) {
    if (a === 'left') dir = -1
    else if (a === 'right') dir = 1
  }
  return dir
}

function heldBlock(): boolean {
  for (const a of held.values()) if (a === 'block') return true
  return false
}

/** Sends held state that changed (or all of it when `force`). */
function sendHeld(force = false) {
  const block = heldBlock()
  const move = heldMove()
  if (force || block !== sentBlock) sendIntent({ type: 'block', held: block })
  if (force || move !== sentMove) sendIntent({ type: 'move', dir: move })
  sentBlock = block
  sentMove = move
}

/** `source` identifies the key or finger; pass null to release it. Repeated calls are harmless. */
export function setHold(source: string, action: HoldAction | null) {
  if (action === null) {
    if (!held.delete(source)) return
  } else {
    if (!inputEnabled() || held.get(source) === action) return
    held.delete(source) // re-insert so it counts as the latest press
    held.set(source, action)
  }
  sendHeld()
}

/** Releases every held action (pause, blur, tab hidden, unmount). */
export function releaseAllHolds() {
  held.clear()
  sendHeld()
}

const RESYNC_MS = 500

/**
 * Repeats the held state while a match is on screen. The receiver forgets it on a rematch or a
 * reconnect, and may drop a message when rate-limited; without this a lost "released" would leave a
 * fighter walking forever. Returns a stop function.
 */
export function startHoldResync(): () => void {
  const id = setInterval(() => {
    if (useGameStore.getState().phase === 'match') sendHeld(true)
  }, RESYNC_MS)
  return () => clearInterval(id)
}
