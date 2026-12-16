import { create } from 'zustand'

/** Top-level screen the player is on. More phases (lobby, creator, match) arrive in later milestones. */
export type GamePhase = 'menu' | 'arena'

/** Named camera framings available in the arena. */
export type CameraShot = 'wide' | 'p1' | 'p2'

/** Render quality tier. 'low' trims post-processing, shadows and crowd density. */
export type QualityLevel = 'high' | 'low'

interface GameState {
  phase: GamePhase
  cameraShot: CameraShot
  quality: QualityLevel
  enterArena: () => void
  returnToMenu: () => void
  setCameraShot: (shot: CameraShot) => void
  toggleQuality: () => void
}

/** Phones and small touch screens start on the low tier; desktops start on high. */
function detectInitialQuality(): QualityLevel {
  if (typeof window === 'undefined') return 'high'
  const coarsePointer = window.matchMedia?.('(pointer: coarse)').matches ?? false
  const smallScreen = Math.min(window.innerWidth, window.innerHeight) < 600
  return coarsePointer && smallScreen ? 'low' : 'high'
}

export const useGameStore = create<GameState>()((set) => ({
  phase: 'menu',
  cameraShot: 'wide',
  quality: detectInitialQuality(),
  enterArena: () => set({ phase: 'arena', cameraShot: 'wide' }),
  returnToMenu: () => set({ phase: 'menu', cameraShot: 'wide' }),
  setCameraShot: (cameraShot) => set({ cameraShot }),
  toggleQuality: () => set((s) => ({ quality: s.quality === 'high' ? 'low' : 'high' })),
}))
