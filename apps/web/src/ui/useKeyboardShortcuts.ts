import { useEffect } from 'react'
import { useGameStore, type CameraShot } from '../state/gameStore'

const SHOT_KEYS: Record<string, CameraShot> = { '1': 'wide', '2': 'p1', '3': 'p2' }

/** Enter: start · Esc: back to menu · 1/2/3: camera shots (arena only). */
export function useKeyboardShortcuts() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return
      const s = useGameStore.getState()
      if (s.phase === 'menu' && e.key === 'Enter' && !(e.target instanceof HTMLButtonElement)) {
        s.enterArena()
      } else if (s.phase === 'arena') {
        if (e.key === 'Escape') s.returnToMenu()
        const shot = SHOT_KEYS[e.key]
        if (shot) s.setCameraShot(shot)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
}
