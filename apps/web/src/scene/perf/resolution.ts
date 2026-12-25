/** The sharpness level in use (see governor.ts), remembered per device so a slow laptop starts where it ended up. */
import { create } from 'zustand'
import { Governor } from './governor'

const KEY = 'koshay.sharpness'

function saved(): number {
  try {
    return Number(localStorage.getItem(KEY)) || 0
  } catch {
    return 0
  }
}

let governor = new Governor(saved())
export const useSharpness = create<{ level: number }>()(() => ({ level: governor.level }))

export function feedFrame(ms: number, mayRaise: boolean): void {
  if (!governor.frame(ms, mayRaise)) return
  useSharpness.setState({ level: governor.level })
  try {
    localStorage.setItem(KEY, String(governor.level))
  } catch {
    /* storage blocked: it just isn't remembered */
  }
}

/** A different Graphics setting is a different load: measure again from full sharpness. */
export function restartGovernor(): void {
  governor = new Governor(0)
  useSharpness.setState({ level: 0 })
}
