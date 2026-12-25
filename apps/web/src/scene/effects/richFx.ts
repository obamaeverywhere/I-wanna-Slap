/**
 * The costly extras on top of High: ambient shading in corners and creases, and mirror-like floors.
 * On for computers, off for phones and tablets, and switched off for the rest of the visit the first
 * time the frame rate drops (before the game lowers its resolution). Low never uses them.
 */
import { create } from 'zustand'
import { useGameStore } from '../../state/gameStore'

const isTouchDevice = () => window.matchMedia?.('(pointer: coarse)').matches === true
/** DEV only, for speed tests: `?plain` starts without the extras. */
const plain = () => import.meta.env.DEV && new URLSearchParams(window.location.search).has('plain')

const useRichStore = create<{ allowed: boolean }>()(() => ({ allowed: !isTouchDevice() && !plain() }))

export const useRichFx = (): boolean => {
  const high = useGameStore((s) => s.quality === 'high')
  const allowed = useRichStore((s) => s.allowed)
  return high && allowed
}

/** Turns the extras off. Returns false if they were off already, so the caller can try something else. */
export function dropRichFx(): boolean {
  if (!useRichStore.getState().allowed || useGameStore.getState().quality !== 'high') return false
  useRichStore.setState({ allowed: false })
  return true
}
