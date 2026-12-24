/**
 * Top HUD strip: two health bars (left = fighter 0, right = fighter 1), round pips, round timer.
 * Each piece subscribes to the single primitive it shows, so 30 Hz state publishes only re-render what changed.
 */
import { useEffect, useRef, useState } from 'react'
import { MAX_HP, ROUNDS_TO_WIN, TICK_RATE, type FighterIndex } from '@slap/shared'
import { useMatchView } from '../../game/matchView'
import { useGameStore } from '../../state/gameStore'
import { useVersus } from '../../game/practice/versus'

/** Ms the damage trail waits before draining to the new HP. */
const TRAIL_DELAY_MS = 420

function HealthBar({ index }: { index: FighterIndex }) {
  const hp = useMatchView((s) => s.state?.fighters[index].hp ?? MAX_HP)
  const isLocal = useMatchView((s) => s.localIndex === index)
  const name = useGameStore((s) => s.fighters[index]?.displayName ?? `Player ${index + 1}`)
  const mode = useGameStore((s) => s.matchMode)
  const versus = useVersus((s) => s.versus)

  const [trailHp, setTrailHp] = useState(hp)
  const [flash, setFlash] = useState(0)
  const prevHp = useRef(hp)

  useEffect(() => {
    const prev = prevHp.current
    prevHp.current = hp
    if (hp < prev) {
      setFlash((n) => n + 1)
      const t = window.setTimeout(() => setTrailHp(hp), TRAIL_DELAY_MS)
      return () => window.clearTimeout(t)
    }
    setTrailHp(hp) // heal / new round / rematch: snap
    return undefined
  }, [hp])

  const ratio = Math.max(0, Math.min(1, hp / MAX_HP))
  const trailRatio = Math.max(ratio, Math.min(1, trailHp / MAX_HP))
  const low = ratio > 0 && ratio <= 0.25
  // Two controllers on one screen: both fighters are people here.
  const tag = versus && mode === 'practice' ? `P${index + 1}` : isLocal ? 'YOU' : mode === 'practice' ? 'BOT' : 'RIVAL'

  return (
    <div className={`hbar hbar--p${index} ${low ? 'is-low' : ''} ${ratio <= 0 ? 'is-empty' : ''} ${isLocal ? 'is-local' : ''}`}>
      <div className="hbar__head">
        <span className={`hbar__tag ${isLocal ? 'hbar__tag--you' : ''}`}>{tag}</span>
        <span className="hbar__name">{name}</span>
      </div>
      <div className="hbar__frame" role="meter" aria-label={`${name} health`} aria-valuemin={0} aria-valuemax={MAX_HP} aria-valuenow={Math.round(hp)}>
        <div className="hbar__trail" style={{ transform: `scaleX(${trailRatio})` }} />
        <div className="hbar__fill" style={{ transform: `scaleX(${ratio})` }} />
        {flash > 0 && <div key={flash} className="hbar__flash" />}
        <div className="hbar__gloss" />
      </div>
      <RoundPips index={index} />
    </div>
  )
}

function RoundPips({ index }: { index: FighterIndex }) {
  const won = useMatchView((s) => s.state?.fighters[index].roundsWon ?? 0)
  return (
    <div className="pips" aria-label={`Rounds won: ${won} of ${ROUNDS_TO_WIN}`}>
      {Array.from({ length: ROUNDS_TO_WIN }, (_, i) => (
        <span key={i} className={`pip ${i < won ? 'is-won' : ''}`} />
      ))}
    </div>
  )
}

function RoundClock() {
  const seconds = useMatchView((s) => (s.state ? Math.max(0, Math.ceil(s.state.timerTicks / TICK_RATE)) : null))
  const round = useMatchView((s) => s.state?.round ?? 1)
  const fighting = useMatchView((s) => s.state?.phase === 'fighting')
  const urgent = fighting && seconds !== null && seconds <= 10
  return (
    <div className={`clock ${urgent ? 'is-urgent' : ''}`}>
      <span className="clock__time" key={urgent ? seconds : 'steady'}>{seconds ?? '--'}</span>
      <span className="clock__round">Round {round}</span>
    </div>
  )
}

export function HealthBars() {
  const hasMatch = useMatchView((s) => s.state !== null)
  if (!hasMatch) return null
  return (
    <header className="mhud__top">
      <HealthBar index={0} />
      <RoundClock />
      <HealthBar index={1} />
    </header>
  )
}
