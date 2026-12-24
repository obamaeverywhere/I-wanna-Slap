/**
 * On-screen controls for touch devices (shown on coarse pointers, or after any touch input).
 * Multi-touch via pointer events with pointer capture. Left thumb walks, right thumb fights:
 *  - MovePad is one wide pad. The thumb can slide between directions (or off the pad) without lifting.
 *    A flick up on the same pad jumps in the direction being held.
 *  - SLAP sits under the resting right thumb, with HEAVY above, BLOCK beside, JUMP diagonal, DODGE on top.
 *  - The slap buttons glow while the rival is in reach.
 */
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { canReach } from '@slap/shared'
import { useMatchView } from '../matchView'
import { useMatchUi } from '../../ui/match/matchActions'
import { isHoldAction, pressAction, releaseAllHolds, setHold, type PressAction } from './bindings'
import { usePad } from './GamepadInput'
import './touch.css'

function useShowTouch(): boolean {
  const [show, setShow] = useState(() => typeof window !== 'undefined' && (window.matchMedia?.('(pointer: coarse)').matches ?? false))
  useEffect(() => {
    const mq = window.matchMedia?.('(pointer: coarse)')
    const onChange = () => mq?.matches && setShow(true)
    mq?.addEventListener('change', onChange)
    const onPointer = (e: PointerEvent) => {
      if (e.pointerType === 'touch') setShow(true)
    }
    window.addEventListener('pointerdown', onPointer, { passive: true })
    return () => {
      mq?.removeEventListener('change', onChange)
      window.removeEventListener('pointerdown', onPointer)
    }
  }, [])
  return show
}

interface PadProps {
  action: PressAction | 'block'
  label: string
  sub?: string
  className: string
}

function Pad({ action, label, sub, className }: PadProps) {
  const [pressed, setPressed] = useState(false)

  const down = (e: ReactPointerEvent<HTMLButtonElement>) => {
    e.preventDefault()
    try {
      e.currentTarget.setPointerCapture(e.pointerId)
    } catch {
      /* synthetic or already-released pointer */
    }
    setPressed(true)
    if (isHoldAction(action)) setHold(`touch:${e.pointerId}`, action)
    else pressAction(action)
    navigator.vibrate?.(action === 'heavy' ? 18 : 10)
  }
  const up = (e: ReactPointerEvent<HTMLButtonElement>) => {
    setPressed(false)
    if (isHoldAction(action)) setHold(`touch:${e.pointerId}`, null)
  }

  return (
    <button
      type="button"
      className={`tpad ${className} ${pressed ? 'is-pressed' : ''}`}
      aria-label={label}
      tabIndex={-1}
      onPointerDown={down}
      onPointerUp={up}
      onPointerCancel={up}
      onLostPointerCapture={up}
      onContextMenu={(e) => e.preventDefault()}
    >
      <span className="tpad__label">{label}</span>
      {sub && <span className="tpad__sub">{sub}</span>}
    </button>
  )
}

/** Thumb must pass the middle by this many px to flip direction (no flicker at the centre). */
const FLIP_PX = 8
/** Upward travel that counts as a jump flick, and how far back down re-arms it. */
const FLICK_PX = 42

function MovePad() {
  const [dir, setDir] = useState<'left' | 'right' | null>(null)
  const restY = useRef(0)
  const flicked = useRef(false)

  const aim = (e: ReactPointerEvent<HTMLDivElement>, first: boolean) => {
    const r = e.currentTarget.getBoundingClientRect()
    const off = e.clientX - (r.left + r.width / 2)
    if (!first && Math.abs(off) < FLIP_PX) return
    const next = off < 0 ? 'left' : 'right'
    if (next !== dir) navigator.vibrate?.(6)
    setDir(next)
    setHold(`touch:${e.pointerId}`, next)
  }
  const down = (e: ReactPointerEvent<HTMLDivElement>) => {
    e.preventDefault()
    try {
      e.currentTarget.setPointerCapture(e.pointerId)
    } catch {
      /* synthetic or already-released pointer */
    }
    restY.current = e.clientY
    flicked.current = false
    aim(e, true)
  }
  const move = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (dir === null) return
    aim(e, false)
    const up = restY.current - e.clientY
    if (!flicked.current && up > FLICK_PX) {
      flicked.current = true
      pressAction('jump')
      navigator.vibrate?.(10)
    } else if (up < FLICK_PX / 2) flicked.current = false
  }
  const up = (e: ReactPointerEvent<HTMLDivElement>) => {
    setDir(null)
    setHold(`touch:${e.pointerId}`, null)
  }

  return (
    <div
      className="movepad"
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
      onLostPointerCapture={up}
      onContextMenu={(e) => e.preventDefault()}
    >
      <span className={`movepad__half movepad__half--left ${dir === 'left' ? 'is-pressed' : ''}`} />
      <span className={`movepad__half movepad__half--right ${dir === 'right' ? 'is-pressed' : ''}`} />
    </div>
  )
}

export function TouchControls() {
  // A controller in use replaces the touch buttons; touching the screen brings them back.
  const padActive = usePad((s) => s.active)
  const show = useShowTouch() && !padActive
  const inRange = useMatchView((s) => {
    if (s.state?.phase !== 'fighting') return false
    const f = s.state.fighters
    return canReach(f[s.localIndex], f[s.localIndex === 0 ? 1 : 0])
  })
  const paused = useMatchUi((s) => s.paused)
  const matchOver = useMatchView((s) => s.state?.phase === 'matchOver')

  useEffect(() => () => releaseAllHolds(), [])
  // Lets fixed corner buttons (mute) make room for the pads, also on laptops with a touch screen.
  useEffect(() => {
    document.documentElement.classList.toggle('touch-ui', show)
    return () => document.documentElement.classList.remove('touch-ui')
  }, [show])
  if (!show) return null

  return (
    <div className={`touch ${inRange ? 'is-in-range' : ''} ${paused || matchOver ? 'is-hidden' : ''}`} aria-hidden="true">
      <div className="touch__move">
        <Pad action="taunt" label="TAUNT" className="tpad--taunt" />
        <MovePad />
      </div>
      <div className="touch__fight">
        <Pad action="dodge" label="DODGE" className="tpad--dodge" />
        <Pad action="jump" label="JUMP" className="tpad--jump" />
        <Pad action="heavy" label="HEAVY" className="tpad--heavy" />
        <Pad action="block" label="BLOCK" sub="hold" className="tpad--block" />
        <Pad action="quick" label="SLAP" className="tpad--quick" />
      </div>
    </div>
  )
}
