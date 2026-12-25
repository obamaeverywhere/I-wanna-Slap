/**
 * Arenas: where the fight happens. Purely visual: every arena has the same fighting floor, so the
 * choice never changes the fight. The choice is saved on this device; "random" picks a new one for
 * every match. Online, the room creator's arena is shown to both players (see `online`).
 *
 * Scenes live in scene/arena/ (one component per arena), looks (lights, sky, fog) in scene/arena/looks.ts.
 */
import { create } from 'zustand'
import { ARENA_IDS, type ArenaChoice, type ArenaId } from '@slap/shared'

export const ARENA_INFO: Record<ArenaId, { name: string; bangla: string }> = {
  stadium: { name: 'Slap Stadium', bangla: 'থাপ্পড় স্টেডিয়াম' },
  rooftop: { name: 'Rooftop', bangla: 'ছাদ' },
  teaStall: { name: 'Tea Stall', bangla: 'চায়ের দোকান' },
  wedding: { name: 'Wedding Hall', bangla: 'বিয়ে বাড়ি' },
}

const KEY = 'koshay.arena'
const CHOICES: readonly ArenaChoice[] = [...ARENA_IDS, 'random']

function loadChoice(): ArenaChoice {
  try {
    const v = localStorage.getItem(KEY)
    if (v && (CHOICES as readonly string[]).includes(v)) return v as ArenaChoice
  } catch {
    /* storage blocked: use the default */
  }
  return 'stadium'
}

function randomArena(not?: ArenaId): ArenaId {
  const pool = ARENA_IDS.filter((a) => a !== not)
  return pool[Math.floor(Math.random() * pool.length)]!
}

interface ArenaStore {
  choice: ArenaChoice
  /** This device's arena (what 'random' stands for right now). */
  current: ArenaId
  /** The online room's arena while in the lobby or an online match; it wins over `current`. */
  online: ArenaId | null
}

const initial = loadChoice()
export const useArena = create<ArenaStore>()(() => ({ choice: initial, current: initial === 'random' ? randomArena() : initial, online: null }))

/** The arena on screen. */
export const useShownArena = (): ArenaId => useArena((s) => s.online ?? s.current)

export function setOnlineArena(online: ArenaId | null) {
  if (useArena.getState().online !== online) useArena.setState({ online })
}

export function setArenaChoice(choice: ArenaChoice) {
  try {
    localStorage.setItem(KEY, choice)
  } catch {
    /* not saved; still applies now */
  }
  const { current } = useArena.getState()
  useArena.setState({ choice, current: choice === 'random' ? randomArena(current) : choice })
}

/** Next option in the cycle (…, Wedding Hall, Random, Slap Stadium, …). */
export const nextArenaChoice = (choice: ArenaChoice): ArenaChoice => CHOICES[(CHOICES.indexOf(choice) + 1) % CHOICES.length]!

export function cycleArena() {
  setArenaChoice(nextArenaChoice(useArena.getState().choice))
}

export const arenaLabel = (choice: ArenaChoice) => (choice === 'random' ? { name: 'Random', bangla: 'প্রতি ম্যাচে নতুন' } : ARENA_INFO[choice])

/** Called when a match starts: "random" moves to a different arena each time. */
export function rollArenaForMatch() {
  const { choice, current } = useArena.getState()
  if (choice === 'random') useArena.setState({ current: randomArena(current) })
}

/* DEV-only hook for automated tests. */
if (import.meta.env.DEV && typeof window !== 'undefined') (window as unknown as Record<string, unknown>).__slapArena = useArena
