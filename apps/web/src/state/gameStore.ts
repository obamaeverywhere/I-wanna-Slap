import { create } from 'zustand'
import type { CharacterAppearance } from '@slap/shared'
import { FIGHTER_MAX, FIGHTER_PATTY, PRESET_ROSTER } from '../scene/characters/presets'
import { loadPlayerAppearance } from '../creator/storage'

/**
 * App-level state (owned by integration).
 *  menu    title screen (arena showcase behind it)
 *  creator character creator
 *  lobby   online room: create / join / ready
 *  match   a match is running (practice vs bot, or online)
 */
export type GamePhase = 'menu' | 'creator' | 'lobby' | 'match'
export type MatchMode = 'practice' | 'online'
export type QualityLevel = 'high' | 'low'

interface GameState {
  phase: GamePhase
  matchMode: MatchMode | null
  quality: QualityLevel
  /** The local player's character (from the creator, persisted locally). */
  playerAppearance: CharacterAppearance
  /** Who is on stage: index 0 stands on the left (-X), index 1 on the right (+X). */
  fighters: [CharacterAppearance, CharacterAppearance]

  goToMenu: () => void
  openCreator: () => void
  openLobby: () => void
  /** Enter the match phase with the given fighters. Drivers (practice/online) publish match state separately. */
  startMatch: (mode: MatchMode, fighters: [CharacterAppearance, CharacterAppearance]) => void
  setPlayerAppearance: (a: CharacterAppearance) => void
  /** Who stands on stage outside a match (e.g. the online lobby shows the real room players). */
  setStageFighters: (fighters: [CharacterAppearance, CharacterAppearance]) => void
  toggleQuality: () => void
  /** Drops to Low and remembers it (the device could not cope with High). */
  forceLowQuality: () => void
}

/** An invite link (?room=CODE) opens straight into the lobby. */
const QUALITY_KEY = 'koshay.quality'

/** High unless this browser chose Low (or had to drop to it). */
function savedQuality(): QualityLevel {
  try {
    return localStorage.getItem(QUALITY_KEY) === 'low' ? 'low' : 'high'
  } catch {
    return 'high'
  }
}

function saveQuality(q: QualityLevel): QualityLevel {
  try {
    localStorage.setItem(QUALITY_KEY, q)
  } catch {
    /* storage blocked: the choice lasts until the page is closed */
  }
  return q
}

function initialPhase(): GamePhase {
  if (typeof window === 'undefined') return 'menu'
  return new URLSearchParams(window.location.search).get('room') ? 'lobby' : 'menu'
}

/** Picks a showcase/practice opponent that differs from the player. */
export function pickOpponent(player: CharacterAppearance): CharacterAppearance {
  const others = PRESET_ROSTER.filter((p) => p.id !== player.id)
  return others[Math.floor(Math.random() * others.length)] ?? FIGHTER_PATTY
}

const savedPlayer = loadPlayerAppearance() ?? FIGHTER_MAX

export const useGameStore = create<GameState>()((set, get) => ({
  phase: initialPhase(),
  matchMode: null,
  // Everyone starts on High; the menu button switches to Low (remembered), and the resolution adapts by itself.
  quality: savedQuality(),
  playerAppearance: savedPlayer,
  fighters: [savedPlayer, pickOpponent(savedPlayer)],

  goToMenu: () => {
    const p = get().playerAppearance
    set({ phase: 'menu', matchMode: null, fighters: [p, pickOpponent(p)] })
  },
  openCreator: () => set({ phase: 'creator', matchMode: null }),
  openLobby: () => {
    const p = get().playerAppearance
    set({ phase: 'lobby', matchMode: null, fighters: [p, pickOpponent(p)] })
  },
  startMatch: (mode, fighters) => set({ phase: 'match', matchMode: mode, fighters }),
  setPlayerAppearance: (a) =>
    set((s) => ({ playerAppearance: a, fighters: s.phase === 'match' ? s.fighters : [a, s.fighters[1].id === a.id ? pickOpponent(a) : s.fighters[1]] })),
  setStageFighters: (fighters) => set({ fighters }),
  toggleQuality: () => set((s) => ({ quality: saveQuality(s.quality === 'high' ? 'low' : 'high') })),
  forceLowQuality: () => set({ quality: saveQuality('low') }),
}))
