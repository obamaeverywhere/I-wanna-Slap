/**
 * DEV-only animation debug hook (stripped from production by the import.meta.env.DEV guard).
 *
 * In the browser console:
 *   __slapAnimDebug.force(0, 'windup', 'heavy')                    play one action on fighter 0
 *   __slapAnimDebug.force(1, ['windup', 'recover'], 'quick')       a connected slap, then idle
 *   __slapAnimDebug.force(1, ['windup', 'slap', 'recover'], 'heavy') a whiff
 *   __slapAnimDebug.force(0, 'hitstun', 'heavy', { time: 0 })      freeze at actionTime = 0 s
 *   __slapAnimDebug.force(0, 'ko', 'quick', { speed: 0.2 })        slow motion (whole animator)
 *   __slapAnimDebug.force(0, 'taunt', 'quick', { loop: true })     repeat with a short idle gap
 *   __slapAnimDebug.clear()  /  __slapAnimDebug.clear(0)           back to the real view
 *   __slapAnimDebug.info()                                         what each animator is showing
 *
 * Fighter index: in a match it comes from the sim facing (+1 = fighter 0); without a match the
 * character on the left of the stage (x <= 0) is 0. `time` is seconds from the start of the
 * sequence (frozen); otherwise the sequence plays from the moment it was forced.
 */
import type { FighterAction, FighterIndex, SlapPower } from '@slap/shared'
import { activeSec, blockstunSec, dodgeSec, hitstunSec, overextendSec, recoverSec, tauntSec, windupSec } from './timing'

export interface ForceOptions {
  time?: number
  speed?: number
  loop?: boolean
}

export interface ForceEntry {
  actions: FighterAction[]
  power: SlapPower
  time: number | null
  speed: number
  loop: boolean
  /** Animator clock when the force was first seen (set by the animator). */
  start: number | null
}

export interface AnimInfo {
  action: string
  actionTime: number
  forced: boolean
}

const forced: [ForceEntry | null, ForceEntry | null] = [null, null]
const info: [AnimInfo | null, AnimInfo | null] = [null, null]

export function getForce(index: FighterIndex): ForceEntry | null {
  return import.meta.env.DEV ? forced[index] : null
}

export function reportInfo(index: FighterIndex, action: string, actionTime: number, isForced: boolean) {
  if (!import.meta.env.DEV) return
  const o = (info[index] ??= { action: '', actionTime: 0, forced: false })
  o.action = action
  o.actionTime = actionTime
  o.forced = isForced
}

/** Duration of an action in a forced sequence (open-ended actions last forever). */
function seconds(a: FighterAction, p: SlapPower): number {
  switch (a) {
    case 'windup':
      return windupSec(p)
    case 'slap':
      return activeSec(p) + overextendSec(p)
    case 'recover':
      return recoverSec(p)
    case 'hitstun':
      return hitstunSec(p)
    case 'blockstun':
      return blockstunSec()
    case 'dodge':
      return dodgeSec()
    case 'taunt':
      return tauntSec()
    default:
      return Infinity
  }
}

const LOOP_GAP = 0.7

/**
 * Resolves the forced action at `elapsed` seconds into the sequence.
 * Writes into `out` and returns it (no allocation).
 */
export function resolveForced(e: ForceEntry, elapsed: number, out: { action: FighterAction; time: number }) {
  let total = 0
  for (const a of e.actions) total += seconds(a, e.power)
  let t = elapsed
  if (e.loop && Number.isFinite(total)) t = t % (total + LOOP_GAP)
  for (const a of e.actions) {
    const d = seconds(a, e.power)
    if (t < d) {
      out.action = a
      out.time = t
      return out
    }
    t -= d
  }
  out.action = 'idle'
  out.time = t
  return out
}

if (import.meta.env.DEV && typeof window !== 'undefined') {
  const api = {
    force(index: FighterIndex, action: FighterAction | FighterAction[], power: SlapPower = 'quick', opts: ForceOptions = {}) {
      forced[index] = {
        actions: Array.isArray(action) ? action : [action],
        power,
        time: opts.time ?? null,
        speed: opts.speed ?? 1,
        loop: opts.loop ?? false,
        start: null,
      }
    },
    clear(index?: FighterIndex) {
      if (index === undefined) forced[0] = forced[1] = null
      else forced[index] = null
    },
    info: () => info.map((i) => (i ? { ...i } : null)),
  }
  ;(window as unknown as { __slapAnimDebug: typeof api }).__slapAnimDebug = api
}
