/**
 * Keyboard gameplay input. Mounted by the match HUD (practice and online).
 * Ignores key repeat and modifier combos, prevents page scroll / focused-button activation for bound keys,
 * and releases held keys whenever focus is lost or the game pauses.
 */
import { useEffect } from 'react'
import { useMatchView } from '../matchView'
import { useMatchUi, togglePaused } from '../../ui/match/matchActions'
import { PAUSE_CODES, actionForCode, isHoldAction, pressAction, releaseAllHolds, setHold, startHoldResync } from './bindings'

function isTypingTarget(t: EventTarget | null): boolean {
  if (!(t instanceof HTMLElement)) return false
  return t.isContentEditable || t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT'
}

export function useKeyboardInput() {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || isTypingTarget(e.target)) return
      if (PAUSE_CODES.includes(e.code)) {
        e.preventDefault()
        if (e.repeat) return
        if (useMatchView.getState().state?.phase === 'matchOver') return
        togglePaused()
        return
      }
      const action = actionForCode(e.code)
      if (!action) return
      // While paused, let Space operate the focused menu button. Otherwise (including the results
      // screen) bound keys are swallowed on purpose so mashing Space/J can't hit Rematch by accident;
      // Enter / click still work there.
      if (useMatchUi.getState().paused) return
      e.preventDefault()
      // Auto-repeat re-registers a key that was held through a pause; setHold ignores it otherwise.
      if (isHoldAction(action)) setHold(`key:${e.code}`, action)
      else if (!e.repeat) pressAction(action)
    }
    const onKeyUp = (e: KeyboardEvent) => {
      const action = actionForCode(e.code)
      if (!action) return
      if (!useMatchUi.getState().paused) e.preventDefault()
      if (isHoldAction(action)) setHold(`key:${e.code}`, null)
    }
    const onBlur = () => releaseAllHolds()
    const onVisibility = () => {
      if (document.hidden) releaseAllHolds()
    }
    const unsubPause = useMatchUi.subscribe((s, prev) => {
      if (s.paused && !prev.paused) releaseAllHolds()
    })

    const stopResync = startHoldResync()
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    window.addEventListener('blur', onBlur)
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
      window.removeEventListener('blur', onBlur)
      document.removeEventListener('visibilitychange', onVisibility)
      unsubPause()
      stopResync()
      releaseAllHolds()
    }
  }, [])
}
