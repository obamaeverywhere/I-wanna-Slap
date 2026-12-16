/**
 * Creator draft: the appearance being edited, separate from the saved player appearance
 * until "Save". A zustand store (not React context) because the 3D preview lives inside
 * the R3F canvas, which is a separate React root.
 */
import { create } from 'zustand'
import {
  conflictingAccessories,
  sanitizeAppearance,
  type Accessory,
  type BodyProportions,
  type CharacterAppearance,
} from '@slap/shared'
import type { Expression } from '../scene/characters/types'

interface CreatorDraftState {
  /** null when the creator is closed. */
  draft: CharacterAppearance | null
  /** Snapshot taken when the creator opened (for Reset). */
  original: CharacterAppearance | null
  expression: Expression
  /** Turntable yaw target in radians (the preview damps toward it). */
  yaw: number

  /** Starts editing `a`. Idempotent: a second call while open keeps the current draft (StrictMode). */
  begin: (a: CharacterAppearance) => void
  end: () => void
  update: (patch: Partial<Omit<CharacterAppearance, 'proportions' | 'accessories'>>) => void
  setProportion: (k: keyof BodyProportions, v: number) => void
  setAccessory: (acc: Accessory, on: boolean) => void
  /** Clears every accessory in `slot` (e.g. "no hat"). */
  clearAccessories: (slot: readonly Accessory[]) => void
  /** Replaces the whole look (randomize, presets); keeps the draft's name unless `keepName` is false. */
  replace: (a: CharacterAppearance, keepName?: boolean) => void
  reset: () => void
  setExpression: (e: Expression) => void
  setYaw: (yaw: number) => void
}

export const useCreatorDraft = create<CreatorDraftState>()((set, get) => ({
  draft: null,
  original: null,
  expression: 'smug',
  yaw: 0,

  begin: (a) => {
    if (get().draft) return
    set({ draft: a, original: a, expression: 'smug', yaw: 0 })
  },
  end: () => set({ draft: null, original: null }),
  update: (patch) => set((s) => (s.draft ? { draft: { ...s.draft, ...patch } } : s)),
  setProportion: (k, v) => set((s) => (s.draft ? { draft: { ...s.draft, proportions: { ...s.draft.proportions, [k]: v } } } : s)),
  setAccessory: (acc, on) =>
    set((s) => {
      if (!s.draft) return s
      const without = s.draft.accessories.filter((x) => x !== acc && (!on || !conflictingAccessories(acc).includes(x)))
      const next = on ? [...without, acc] : without
      return { draft: { ...s.draft, accessories: sanitizeAppearance({ accessories: next })!.accessories } }
    }),
  clearAccessories: (slot) =>
    set((s) => (s.draft ? { draft: { ...s.draft, accessories: s.draft.accessories.filter((x) => !slot.includes(x)) } } : s)),
  replace: (a, keepName = true) =>
    set((s) => (s.draft ? { draft: { ...a, id: s.draft.id, displayName: keepName ? s.draft.displayName : a.displayName } } : s)),
  reset: () => set((s) => ({ draft: s.original })),
  setExpression: (expression) => set({ expression }),
  setYaw: (yaw) => set({ yaw }),
}))
