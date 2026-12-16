/**
 * Match actions registry + match UI state (pause).
 *
 * The match HUD (ui/match) is mounted in BOTH practice and online modes, but what "Rematch" and
 * "Quit" mean depends on who runs the match. The active driver registers its handlers here and the
 * HUD calls them at click time:
 *
 *   // in a driver (practice driver, online session)
 *   useEffect(() => registerMatchActions({
 *     rematch: () => { ...start a new match with the same fighters... },
 *     quit:    () => { ...cleanup...; useGameStore.getState().goToMenu() },
 *     canPause: true,          // false online: the overlay still opens but the match keeps running
 *     rematchLabel: 'Rematch', // optional, e.g. 'Request rematch' online
 *   }), [])
 *
 * registerMatchActions returns an unregister function that only clears the registry if the
 * handlers it registered are still the current ones (safe with StrictMode double-mounts and
 * overlapping drivers).
 *
 * With nothing registered, the HUD hides Rematch and Quit falls back to goToMenu().
 *
 * Pause: `useMatchUi` holds `paused` (and `helpOpen`). The practice driver halts its loop while
 * paused; input code ignores keys while paused. When canPause is false, the pause overlay is only
 * an overlay: the match continues underneath.
 */
import { create } from 'zustand'
import { useGameStore } from '../../state/gameStore'

export interface MatchActions {
  /** Start a new match with the same fighters. Omit if rematch isn't possible. */
  rematch?: () => void
  /** Leave the match and return to the main menu (the handler is responsible for cleanup). */
  quit: () => void
  /** Whether the simulation can actually be paused (true in practice, false online). */
  canPause: boolean
  /** Optional label override for the rematch button. */
  rematchLabel?: string
}

interface MatchUiStore {
  actions: MatchActions | null
  /** Pause overlay open. In practice mode the sim is halted too. */
  paused: boolean
  /** Controls-help panel open (inside the pause overlay). */
  helpOpen: boolean
}

export const useMatchUi = create<MatchUiStore>()(() => ({ actions: null, paused: false, helpOpen: false }))

export function registerMatchActions(actions: MatchActions): () => void {
  useMatchUi.setState({ actions })
  return () => {
    if (useMatchUi.getState().actions === actions) useMatchUi.setState({ actions: null, paused: false, helpOpen: false })
  }
}

export function getMatchActions(): MatchActions | null {
  return useMatchUi.getState().actions
}

export function setPaused(paused: boolean) {
  useMatchUi.setState(paused ? { paused } : { paused, helpOpen: false })
}

export function togglePaused() {
  setPaused(!useMatchUi.getState().paused)
}

export function setHelpOpen(helpOpen: boolean) {
  useMatchUi.setState({ helpOpen })
}

/** HUD helpers: call the active driver, with safe fallbacks. */
export function runQuit() {
  const actions = getMatchActions()
  setPaused(false)
  if (actions) actions.quit()
  else useGameStore.getState().goToMenu()
}

export function runRematch() {
  const actions = getMatchActions()
  if (!actions?.rematch) return
  setPaused(false)
  actions.rematch()
}
