/**
 * Arenas: where the fight happens. Purely visual: every arena has the same fighting floor, so the
 * choice never changes the fight. The choice is saved on this device; "random" picks a new one for
 * every match.
 *
 * Scenes live in scene/arena/ (one component per arena), looks (lights, sky, fog) in scene/arena/looks.ts.
 */
import { create } from 'zustand'

export const ARENA_IDS = ['stadium', 'rooftop', 'teaStall', 'wedding'] as const
export type ArenaId = (typeof ARENA_IDS)[number]
export type ArenaChoice = ArenaId | 'random'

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
  /** The arena on screen right now. */
  current: ArenaId
}

const initial = loadChoice()
export const useArena = create<ArenaStore>()(() => ({ choice: initial, current: initial === 'random' ? randomArena() : initial }))

export function setArenaChoice(choice: ArenaChoice) {
  try {
    localStorage.setItem(KEY, choice)
  } catch {
    /* not saved; still applies now */
  }
  const { current } = useArena.getState()
  useArena.setState({ choice, current: choice === 'random' ? randomArena(current) : choice })
}

/** Next option in the menu's cycle (…, Wedding Hall, Random, Slap Stadium, …). */
export function cycleArena() {
  const { choice } = useArena.getState()
  setArenaChoice(CHOICES[(CHOICES.indexOf(choice) + 1) % CHOICES.length]!)
}

/** Called when a match starts: "random" moves to a different arena each time. */
export function rollArenaForMatch() {
  const { choice, current } = useArena.getState()
  if (choice === 'random') useArena.setState({ current: randomArena(current) })
}

/* DEV-only hook for automated tests. */
if (import.meta.env.DEV && typeof window !== 'undefined') (window as unknown as Record<string, unknown>).__slapArena = useArena
