/** Practice bot difficulty, persisted in localStorage (default 'normal'). */
import { create } from 'zustand'
import type { BotDifficulty } from '@slap/shared'

const STORAGE_KEY = 'slap.practice.difficulty'
export const DIFFICULTIES: readonly BotDifficulty[] = ['easy', 'normal', 'hard']
export const DIFFICULTY_LABEL: Record<BotDifficulty, string> = { easy: 'Easy', normal: 'Normal', hard: 'Hard' }

function load(): BotDifficulty {
  try {
    const v = localStorage.getItem(STORAGE_KEY)
    return (DIFFICULTIES as readonly string[]).includes(v ?? '') ? (v as BotDifficulty) : 'normal'
  } catch {
    return 'normal'
  }
}

interface DifficultyStore {
  difficulty: BotDifficulty
  setDifficulty: (d: BotDifficulty) => void
}

export const usePracticeDifficulty = create<DifficultyStore>()((set) => ({
  difficulty: load(),
  setDifficulty: (difficulty) => {
    try {
      localStorage.setItem(STORAGE_KEY, difficulty)
    } catch {
      /* storage unavailable (private mode): keep in memory only */
    }
    set({ difficulty })
  },
}))
