/**
 * Game controller support (browser Gamepad API). Mounted once by App; renders only the small
 * "controller connected" notice.
 *
 * Each animation frame while a controller is connected:
 *  - in a fight, controller 1 plays like the keyboard: holds go through setHold('pad:…') and
 *    presses through pressAction, using the same BINDINGS table as the keyboard and the help panel;
 *  - in 2-player mode (versus.ts), controller 2 plays fighter 1 through sendIntentP2;
 *  - everywhere else (menus, pause, results, lobby) the D-pad moves focus, A presses, B goes back
 *    (padNav.ts), and Start pauses or resumes.
 * It also rumbles on hits (where the browser supports it) and hides the touch buttons while a
 * controller is in use.
 *
 * Safety rules:
 *  - a controller is only used after it reports a button press (some keyboards and mice show up
 *    as joysticks with stuck axes);
 *  - a press is used once: a press that opens or closes a menu doesn't also slap;
 *  - a newly shown menu ignores presses for a moment, so mashing A at the end of a fight can't hit
 *    Rematch by accident.
 */
import { useEffect, useState } from 'react'
import { create } from 'zustand'
import type { FighterIndex, Intent, SimEvent } from '@slap/shared'
import { useGameStore } from '../../state/gameStore'
import { useMatchUi, setPaused, togglePaused } from '../../ui/match/matchActions'
import { onMatchEvent, sendIntentP2, useMatchView } from '../matchView'
import { isAudible, isMuted } from '../../audio/engine'
import { isVersus } from '../practice/versus'
import { BINDINGS, inputEnabled, pressAction, releaseAllHolds, setHold, type ActionId, type PressAction } from './bindings'
import {
  EMPTY_PAD,
  PAD_KIND_NAME,
  STICK_REST,
  fightFrame,
  heldInputs,
  padKind,
  pressedEdges,
  readPad,
  stickDirs,
  type PadInput,
  type PadKind,
  type StickDirs,
} from './padMap'
import { activate, goBack, navigate, type NavDir } from './padNav'
import './pad.css'

export interface PadInfo {
  /** Gamepad.index: stable while connected. */
  index: number
  id: string
  kind: PadKind
  /** False when the browser doesn't know the layout; buttons may then be mixed up. */
  standard: boolean
  rumble: boolean
  /** Unplugged during a 2-player match: the seat is kept for it until the match ends. */
  lost?: boolean
}

interface PadStore {
  /** Controllers in use, in the order their first button was pressed (player 1 first). */
  pads: PadInfo[]
  /** A controller was the last thing used (hides touch buttons, shows pad focus rings). */
  active: boolean
  notice: { text: string; key: number } | null
}

export const usePad = create<PadStore>()(() => ({ pads: [], active: false, notice: null }))

/* DEV-only hook for automated tests. */
let frames = 0
if (import.meta.env.DEV && typeof window !== 'undefined') (window as unknown as Record<string, unknown>).__slapPad = { store: usePad, frames: () => frames }

/** The layout to show button names for: controller 1's. */
export function usePadKind(): PadKind | null {
  return usePad((s) => s.pads[0]?.kind ?? null)
}

let noticeKey = 0
function notify(text: string) {
  usePad.setState({ notice: { text, key: ++noticeKey } })
}

function setActive(active: boolean) {
  if (usePad.getState().active !== active) usePad.setState({ active })
  document.documentElement.classList.toggle('pad-nav', active)
}

type GamepadWithRumble = Gamepad & {
  vibrationActuator?: { playEffect?: (type: string, params: object) => Promise<unknown>; reset?: () => Promise<unknown> }
}

function connectedPads(): GamepadWithRumble[] {
  const list = navigator.getGamepads?.() ?? []
  return Array.from(list).filter((g): g is GamepadWithRumble => !!g && g.connected)
}

/* ---------------- rumble ---------------- */

function rumble(padIndex: number | undefined, ms: number, strong: number, weak: number) {
  if (padIndex === undefined) return
  const gp = connectedPads().find((g) => g.index === padIndex)
  void gp?.vibrationActuator?.playEffect?.('dual-rumble', { duration: ms, strongMagnitude: strong, weakMagnitude: weak })?.catch(() => {})
}

/** Which controller plays a fighter right now (undefined when none does). */
function padForFighter(f: FighterIndex): number | undefined {
  const { pads } = usePad.getState()
  if (isVersus() && useGameStore.getState().matchMode === 'practice') return pads[f]?.index
  return f === useMatchView.getState().localIndex ? pads[0]?.index : undefined
}

function onEventRumble(e: SimEvent) {
  if (!usePad.getState().active) return
  if (e.type === 'hit') {
    const heavy = e.power === 'heavy' || e.counter
    rumble(padForFighter(e.defender), heavy ? 260 : 150, heavy ? 1 : 0.7, heavy ? 0.8 : 0.5)
    rumble(padForFighter(e.attacker), heavy ? 110 : 60, 0.15, heavy ? 0.55 : 0.35)
  } else if (e.type === 'blocked') {
    rumble(padForFighter(e.defender), 70, 0.25, 0.35)
  } else if (e.type === 'ko') {
    rumble(padForFighter(e.loser), 600, 1, 1)
    rumble(padForFighter(e.winner), 300, 0.4, 0.7)
  }
}

/* ---------------- player 2 (same screen) ---------------- */

/** Fighter 1's held state as last sent, so only changes are sent (plus a regular resend). */
const p2 = { move: 0 as -1 | 0 | 1, block: false, lastSent: 0 }

function p2Send(move: -1 | 0 | 1, block: boolean, now: number) {
  const resend = now - p2.lastSent > 500 // the match forgets held state on a rematch
  if (resend || move !== p2.move) sendIntentP2({ type: 'move', dir: move })
  if (resend || block !== p2.block) sendIntentP2({ type: 'block', held: block })
  if (resend) p2.lastSent = now
  p2.move = move
  p2.block = block
}

const PRESS_INTENT: Record<PressAction, Intent> = {
  quick: { type: 'slap', power: 'quick' },
  heavy: { type: 'slap', power: 'heavy' },
  jump: { type: 'jump' },
  dodge: { type: 'dodge' },
  taunt: { type: 'taunt' },
}

/* ---------------- the frame loop ---------------- */

/** A menu (pause, results) covers the fight, or there is no fight. */
function inMenus(): boolean {
  return !inputEnabled() || !!document.querySelector('.mhud [aria-modal="true"]')
}

const NAV_FIRST_REPEAT = 380
const NAV_REPEAT = 120

function startLoop(): () => void {
  const prevHeld = new Map<number, Set<PadInput>>()
  const prevStick = new Map<number, StickDirs>()
  const prevMove = new Map<number, -1 | 0 | 1>()
  let mode: 'fight' | 'ui' | null = null
  let scope: Element | null = null
  let armedAt = 0
  let navDir: NavDir | null = null
  let navNext = 0
  let raf = 0

  const frame = (now: number) => {
    raf = requestAnimationFrame(frame)
    frames++
    const gps = connectedPads()

    // Adopt controllers on their first button press.
    for (const gp of gps) {
      if (usePad.getState().pads.some((p) => p.index === gp.index && !p.lost)) continue
      if (!readPad(gp).down.size) continue
      const info: PadInfo = {
        index: gp.index,
        id: gp.id,
        kind: padKind(gp.id),
        standard: gp.mapping === 'standard',
        rumble: typeof gp.vibrationActuator?.playEffect === 'function',
      }
      const current = usePad.getState().pads
      // A controller coming back mid-match takes the empty seat, so players don't swap fighters.
      const seat = current.findIndex((p) => p.lost)
      const pads = seat >= 0 ? current.map((p, i) => (i === seat ? info : p)) : [...current, info]
      usePad.setState({ pads })
      const odd = info.standard ? '' : ' (unusual button layout: buttons may be mixed up)'
      notify(
        seat >= 0
          ? `Controller ${seat + 1} is back${odd}`
          : pads.length === 1
            ? `${PAD_KIND_NAME[info.kind]} controller ready${odd}`
            : `Controller ${pads.length} ready: 2 players on one screen is now in the menu${odd}`,
      )
      prevHeld.set(gp.index, new Set(readPad(gp).down)) // the adopting press doesn't also act
    }

    const pads = usePad.getState().pads
    if (!pads.length) return
    const byIndex = new Map(gps.map((g) => [g.index, g]))

    // Read each adopted controller.
    const held: Set<PadInput>[] = []
    const before: Set<PadInput>[] = []
    for (const p of pads) {
      const gp = byIndex.get(p.index)
      const snap = gp ? readPad(gp) : EMPTY_PAD
      const stick = stickDirs(snap, prevStick.get(p.index) ?? STICK_REST)
      prevStick.set(p.index, stick)
      held.push(heldInputs(snap, stick))
      before.push(prevHeld.get(p.index) ?? new Set())
    }
    const anyPress = held.some((h, i) => pressedEdges(h, before[i]!).length > 0)
    // No audio unlock here: a controller press doesn't count as a user gesture in most browsers, and a
    // context created outside one stays suspended, queuing every sound for the first real click. The
    // notice asks for one click or tap instead.
    if (anyPress) setActive(true)

    const versus = isVersus() && useGameStore.getState().matchMode === 'practice' && useGameStore.getState().phase === 'match'
    // In a single-player fight every controller drives the player; in 2-player mode, one each.
    const p1Held = versus ? held[0]! : union(held)
    const p1Before = versus ? before[0]! : union(before)
    const p1Edges = pressedEdges(p1Held, p1Before)

    const nextMode = inMenus() ? 'ui' : 'fight'
    if (nextMode !== mode) {
      if (nextMode === 'ui') {
        setHold('pad:move', null)
        setHold('pad:block', null)
        p2Send(0, false, now)
      }
      mode = nextMode
      navDir = null
    }

    if (mode === 'fight') {
      const matchOver = useMatchView.getState().state?.phase === 'matchOver'
      if (p1Edges.includes('start') && !matchOver) {
        togglePaused()
      } else {
        const f = fightFrame<ActionId>(BINDINGS, p1Held, p1Before, prevMove.get(-1) ?? 0)
        prevMove.set(-1, f.move)
        setHold('pad:move', f.move < 0 ? 'left' : f.move > 0 ? 'right' : null)
        setHold('pad:block', f.block ? 'block' : null)
        for (const a of f.presses) pressAction(a as PressAction)
      }
      if (versus && held[1]) {
        const e2 = pressedEdges(held[1], before[1]!)
        if (e2.includes('start') && !matchOver) togglePaused()
        else {
          const f2 = fightFrame<ActionId>(BINDINGS, held[1], before[1]!, prevMove.get(-2) ?? 0)
          prevMove.set(-2, f2.move)
          p2Send(f2.move, f2.block, now)
          for (const a of f2.presses) sendIntentP2(PRESS_INTENT[a as PressAction])
        }
      }
    } else {
      // Menus: any controller can drive them.
      const all = union(held)
      const edges = pressedEdges(all, union(before))
      const modal = document.querySelector('[aria-modal="true"]')
      if (modal !== scope) {
        scope = modal
        // A freshly opened menu waits a moment; the results screen longer, because players mash.
        armedAt = now + (modal?.classList.contains('mpanel--results') ? 900 : 200)
      }
      if (now >= armedAt) {
        if (edges.includes('south')) activate()
        else if (edges.includes('east')) goBack()
        else if (edges.includes('start')) {
          const g = useGameStore.getState()
          if (g.phase === 'match') {
            if (useMatchUi.getState().paused) setPaused(false)
          } else activate()
        }
        const dir = (['up', 'down', 'left', 'right'] as const).find((d) => all.has(d)) ?? null
        if (dir !== navDir) {
          navDir = dir
          if (dir) {
            navigate(dir)
            navNext = now + NAV_FIRST_REPEAT
          }
        } else if (dir && now >= navNext) {
          navigate(dir)
          navNext = now + NAV_REPEAT
        }
      }
    }

    pads.forEach((p, i) => prevHeld.set(p.index, held[i]!))
  }
  raf = requestAnimationFrame(frame)
  return () => {
    cancelAnimationFrame(raf)
    setHold('pad:move', null)
    setHold('pad:block', null)
  }
}

function union(sets: readonly Set<PadInput>[]): Set<PadInput> {
  const out = new Set<PadInput>()
  for (const s of sets) for (const i of s) out.add(i)
  return out
}

/* ---------------- component ---------------- */

export function GamepadInput() {
  useEffect(() => {
    if (typeof navigator === 'undefined' || !navigator.getGamepads) return
    let stop: (() => void) | null = null
    const ensure = () => {
      if (!stop && connectedPads().length) stop = startLoop()
    }
    const onConnect = () => ensure()
    const onDisconnect = (e: GamepadEvent) => {
      const { pads } = usePad.getState()
      const lost = pads.findIndex((p) => p.index === e.gamepad.index && !p.lost)
      if (lost >= 0) {
        const inVersusMatch = isVersus() && useGameStore.getState().phase === 'match' && useGameStore.getState().matchMode === 'practice'
        // In a 2-player match keep the seat empty for this controller; elsewhere just forget it.
        const left = inVersusMatch ? pads.map((p, i) => (i === lost ? { ...p, index: -1, lost: true } : p)) : pads.filter((_, i) => i !== lost)
        usePad.setState({ pads: left })
        notify(`Controller ${lost + 1} disconnected`)
        const fighting = useGameStore.getState().phase === 'match' && useMatchView.getState().state?.phase !== 'matchOver'
        // Don't leave a player standing still while being slapped.
        if (fighting && (lost === 0 || isVersus())) {
          releaseAllHolds()
          setPaused(true)
        }
        if (!left.some((p) => !p.lost)) setActive(false)
      }
      if (!connectedPads().length && stop) {
        stop()
        stop = null
      }
    }
    // Touching the screen means touch play: bring the touch buttons back. Using the mouse hides the pad focus ring.
    const onPointer = (e: PointerEvent) => {
      if (e.pointerType === 'touch' || e.pointerType === 'mouse') setActive(false)
    }
    const onKey = () => document.documentElement.classList.remove('pad-nav')
    window.addEventListener('gamepadconnected', onConnect)
    window.addEventListener('gamepaddisconnected', onDisconnect)
    window.addEventListener('pointerdown', onPointer, { passive: true })
    window.addEventListener('keydown', onKey, { passive: true })
    const unsubEvents = onMatchEvent(onEventRumble)
    // Leaving a match frees seats kept for unplugged controllers.
    const unsubPhase = useGameStore.subscribe((s, prev) => {
      if (prev.phase === 'match' && s.phase !== 'match') {
        const { pads } = usePad.getState()
        if (pads.some((p) => p.lost)) usePad.setState({ pads: pads.filter((p) => !p.lost) })
      }
    })
    // Stop any rumble when the fight is paused or left.
    const unsubPause = useMatchUi.subscribe((s, prev) => {
      if (s.paused && !prev.paused) for (const g of connectedPads()) void g.vibrationActuator?.reset?.()?.catch(() => {})
    })
    ensure()
    return () => {
      window.removeEventListener('gamepadconnected', onConnect)
      window.removeEventListener('gamepaddisconnected', onDisconnect)
      window.removeEventListener('pointerdown', onPointer)
      window.removeEventListener('keydown', onKey)
      unsubEvents()
      unsubPhase()
      unsubPause()
      stop?.()
    }
  }, [])
  return <PadNotice />
}

/** Short notice at the top (connected / disconnected), plus a sound hint while the pad can't unlock audio. */
function PadNotice() {
  const notice = usePad((s) => s.notice)
  const active = usePad((s) => s.active)
  const [shown, setShown] = useState<number | null>(null)
  const [needsClick, setNeedsClick] = useState(false)

  useEffect(() => {
    if (!notice) return
    setShown(notice.key)
    const t = setTimeout(() => setShown((k) => (k === notice.key ? null : k)), 3200)
    return () => clearTimeout(t)
  }, [notice])

  // Browsers only allow sound after a click, tap or key press; a controller button may not count.
  useEffect(() => {
    if (!active) {
      setNeedsClick(false)
      return
    }
    const check = () => setNeedsClick(!isAudible() && !isMuted())
    const t = setTimeout(check, 600)
    const id = setInterval(check, 1000)
    return () => {
      clearTimeout(t)
      clearInterval(id)
    }
  }, [active])

  const text = shown !== null && notice?.key === shown ? notice.text : null
  return (
    <div className="pad-notices" aria-live="polite">
      {text && (
        <p className="pad-notice" key={shown!}>
          <span aria-hidden="true">🎮</span> {text}
        </p>
      )}
      {needsClick && <p className="pad-notice pad-notice--sound">For sound, click or tap the screen once (browsers need that)</p>}
    </div>
  )
}
