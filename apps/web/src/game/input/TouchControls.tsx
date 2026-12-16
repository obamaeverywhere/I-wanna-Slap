/**
 * On-screen controls for touch devices (shown on coarse pointers, or after any touch input).
 * Multi-touch via pointer events with pointer capture; block is hold-to-block.
 * Slap buttons sit under the local fighter's slapping hand side (mirrored for left-handers).
 */
import { useEffect, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { useGameStore } from '../../state/gameStore'
import { useMatchView } from '../matchView'
import { useMatchUi } from '../../ui/match/matchActions'
import { pressAction, releaseAllBlocks, setBlockSource, type ActionId } from './bindings'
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
  action: ActionId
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
    if (action === 'block') setBlockSource(`touch:${e.pointerId}`, true)
    else pressAction(action)
    navigator.vibrate?.(action === 'heavy' ? 18 : 10)
  }
  const up = (e: ReactPointerEvent<HTMLButtonElement>) => {
    setPressed(false)
    if (action === 'block') setBlockSource(`touch:${e.pointerId}`, false)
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

export function TouchControls() {
  const show = useShowTouch()
  const localIndex = useMatchView((s) => s.localIndex)
  const handedness = useGameStore((s) => s.fighters[localIndex]?.handedness ?? 'right')
  const paused = useMatchUi((s) => s.paused)
  const matchOver = useMatchView((s) => s.state?.phase === 'matchOver')

  useEffect(() => () => releaseAllBlocks(), [])
  if (!show) return null

  return (
    <div className={`touch ${handedness === 'left' ? 'touch--mirror' : ''} ${paused || matchOver ? 'is-hidden' : ''}`} aria-hidden="true">
      <div className="touch__cluster touch__cluster--guard">
        <Pad action="dodge" label="DODGE" className="tpad--dodge" />
        <Pad action="block" label="BLOCK" sub="hold" className="tpad--block" />
      </div>
      <Pad action="taunt" label="TAUNT" className="tpad--taunt" />
      <div className="touch__cluster touch__cluster--slap">
        <Pad action="heavy" label="HEAVY" className="tpad--heavy" />
        <Pad action="quick" label="SLAP" sub="quick" className="tpad--quick" />
      </div>
    </div>
  )
}
