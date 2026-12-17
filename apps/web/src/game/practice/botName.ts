/** Custom name for the practice opponent, persisted in localStorage. Empty = the bot's own name. */
import { create } from 'zustand'
import { sanitizeAppearance, type CharacterAppearance } from '@slap/shared'

const STORAGE_KEY = 'slap.practice.botName'

/** Same cleaning and length limit as player names; blank stays blank. */
function clean(name: string): string {
  return name.trim() ? (sanitizeAppearance({ displayName: name })?.displayName ?? '') : ''
}

function load(): string {
  try {
    return clean(localStorage.getItem(STORAGE_KEY) ?? '')
  } catch {
    return ''
  }
}

interface BotNameStore {
  /** Raw text while typing (may have a trailing space). */
  botName: string
  setBotName: (name: string) => void
}

export const useBotName = create<BotNameStore>()((set) => ({
  botName: load(),
  setBotName: (botName) => {
    try {
      localStorage.setItem(STORAGE_KEY, clean(botName))
    } catch {
      /* storage unavailable (private mode): keep in memory only */
    }
    set({ botName })
  },
}))

/** The opponent as it should appear in a practice match. */
export function withBotName(bot: CharacterAppearance): CharacterAppearance {
  const name = clean(useBotName.getState().botName)
  return name ? { ...bot, displayName: name } : bot
}
