/**
 * Local persistence of the player's character (localStorage, versioned).
 * Contract: never throws (private mode, quota, disabled storage, corrupt JSON) and only ever
 * returns sanitized data. Leaf module: imports nothing from the app (the game store calls
 * loadPlayerAppearance at module-evaluation time).
 */
import { sanitizeAppearance, type CharacterAppearance } from '@slap/shared'

export const PLAYER_STORAGE_KEY = 'iwannaslap.player'
const STORAGE_VERSION = 1
/** Anything bigger than this is not ours; don't even parse it. */
const MAX_STORED_CHARS = 8192

/** Built-in names from before the fighters got Bangladeshi names; saved copies get the new one. */
const RENAMED: Record<string, string> = {
  'Max Smackowski': 'Mokhles Mia',
  'Patty Palms': 'Jorina Begum',
  'Duke Wallop': 'Kuddus Ali',
  'Kiki Kerslap': 'Moyna Akter',
  'Bjorn Backhand': 'Boltu Bhai',
}

interface StoredPlayer {
  v: number
  savedAt: number
  appearance: unknown
}

function storage(): Storage | null {
  try {
    return typeof window !== 'undefined' && window.localStorage ? window.localStorage : null
  } catch {
    return null // accessing localStorage itself can throw (blocked cookies, sandboxed iframes)
  }
}

export function loadPlayerAppearance(): CharacterAppearance | null {
  try {
    const raw = storage()?.getItem(PLAYER_STORAGE_KEY)
    if (!raw || raw.length > MAX_STORED_CHARS) return null
    const parsed: unknown = JSON.parse(raw)
    if (typeof parsed !== 'object' || parsed === null) return null
    const rec = parsed as Partial<StoredPlayer>
    // Version 1 envelope. Future versions migrate here; unknown newer versions are still
    // sanitized field-by-field rather than discarded.
    if (typeof rec.v === 'number' && 'appearance' in rec) {
      const a = sanitizeAppearance(rec.appearance)
      return a && { ...a, displayName: RENAMED[a.displayName] ?? a.displayName }
    }
    return null
  } catch {
    return null
  }
}

/** Returns false when the browser refused to store it (the change still applies for this session). */
export function savePlayerAppearance(a: CharacterAppearance): boolean {
  try {
    const clean = sanitizeAppearance(a)
    const s = storage()
    if (!clean || !s) return false
    const rec: StoredPlayer = { v: STORAGE_VERSION, savedAt: Date.now(), appearance: clean }
    s.setItem(PLAYER_STORAGE_KEY, JSON.stringify(rec))
    return true
  } catch {
    return false
  }
}

/** Removes the saved character (used by "forget my fighter"). */
export function clearPlayerAppearance(): void {
  try {
    storage()?.removeItem(PLAYER_STORAGE_KEY)
  } catch {
    /* ignore */
  }
}
