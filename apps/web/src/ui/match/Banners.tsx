/**
 * Center banners (countdown, SLAP!, K.O./TIME/DRAW) and hit callouts (COUNTER!, BLOCKED, DODGED!).
 * Persistent banners are DERIVED FROM STATE (robust to dropped events, online snapshots and the stub sim);
 * sim events only refine round-end details and drive the transient callouts.
 */
import { useEffect, useRef, useState } from 'react'
import { COUNTDOWN_SECONDS, ROUNDS_TO_WIN, TICK_RATE, type FighterIndex, type MatchState, type SimEvent } from '@slap/shared'
import { onMatchEvent, useMatchView } from '../../game/matchView'
import { useGameStore } from '../../state/gameStore'

/** Seconds "SLAP!" stays up after the fight starts. */
const GO_SECONDS = 0.9
/** Seconds into matchOver before the results screen appears (the round-end banner already played). */
export const RESULTS_DELAY_SECONDS = 0.4

type RoundEndInfo = Extract<SimEvent, { type: 'roundEnd' }>

/** Returns a compact string key so the component re-renders only when the banner changes. */
function bannerKey(st: MatchState | null): string {
  if (!st) return ''
  switch (st.phase) {
    case 'countdown': {
      const total = COUNTDOWN_SECONDS * TICK_RATE
      const n = Math.max(1, Math.min(COUNTDOWN_SECONDS, Math.ceil((total - st.phaseTick) / TICK_RATE)))
      const final = ROUNDS_TO_WIN > 1 && st.fighters[0].roundsWon === ROUNDS_TO_WIN - 1 && st.fighters[1].roundsWon === ROUNDS_TO_WIN - 1
      return `cd|${st.round}|${n}|${final ? 'final' : ''}`
    }
    case 'fighting':
      return st.phaseTick < GO_SECONDS * TICK_RATE ? `go|${st.round}` : ''
    case 'matchOver':
      return ''
    case 'roundOver': {
      const [a, b] = st.fighters
      const ko = a.hp <= 0 || b.hp <= 0
      const w = a.hp === b.hp ? 'none' : a.hp > b.hp ? '0' : '1'
      return `ro|${st.round}|${ko ? 'ko' : 'time'}|${w}`
    }
  }
}

export function CenterBanner() {
  const key = useMatchView((s) => bannerKey(s.state))
  const names = useGameStore((s) => s.fighters.map((f) => f.displayName).join('\u0000'))
  const localIndex = useMatchView((s) => s.localIndex)
  const [roundEnd, setRoundEnd] = useState<RoundEndInfo | null>(null)

  useEffect(
    () =>
      onMatchEvent((e) => {
        if (e.type === 'roundEnd') setRoundEnd(e)
        else if (e.type === 'roundStart' || (e.type === 'countdown' && e.value === COUNTDOWN_SECONDS)) setRoundEnd(null)
      }),
    [],
  )
  useEffect(() => {
    if (key.startsWith('cd|')) setRoundEnd(null)
  }, [key])

  if (!key) return null
  const parts = key.split('|')
  const [nameA, nameB] = names.split('\u0000')
  const nameOf = (i: FighterIndex) => (i === 0 ? nameA : nameB) ?? `Player ${i + 1}`

  let big: string
  let small: string | null = null
  let tone = ''
  if (parts[0] === 'cd') {
    small = parts[3] === 'final' ? 'Final round' : `Round ${parts[1]}`
    big = parts[2]!
    tone = 'count'
  } else if (parts[0] === 'go') {
    big = 'SLAP!'
    tone = 'go'
  } else {
    // Prefer the sim's authoritative roundEnd details; fall back to what the state shows.
    const reason = roundEnd?.reason ?? (parts[2] as 'ko' | 'time')
    const winner: FighterIndex | null = roundEnd ? roundEnd.winner : parts[3] === 'none' ? null : (Number(parts[3]) as FighterIndex)
    if (winner === null) {
      big = reason === 'ko' ? 'DOUBLE K.O.' : 'DRAW'
      small = reason === 'time' ? 'Time!' : null
      tone = 'draw'
    } else {
      big = reason === 'ko' ? 'K.O.!' : 'TIME!'
      small = winner === localIndex ? 'You take the round' : `${nameOf(winner)} takes the round`
      tone = reason === 'ko' ? 'ko' : 'time'
    }
  }

  return (
    <div className="banner" role="status" aria-live="assertive">
      <div key={key} className={`banner__inner banner--${tone}`}>
        {small && <span className="banner__small">{small}</span>}
        <span className="banner__big">{big}</span>
      </div>
    </div>
  )
}

/* ---------------- hit callouts ---------------- */

interface Callout {
  id: number
  text: string
  side: 'left' | 'right'
  tone: 'counter' | 'blocked' | 'dodged'
}

const CALLOUT_MS = 950

/** Side of the screen a fighter is on right now (jumping over swaps it). */
function onLeft(i: FighterIndex): boolean {
  const f = useMatchView.getState().state?.fighters
  return f ? f[i].x < f[i === 0 ? 1 : 0].x : i === 0
}

export function HitCallouts() {
  const [items, setItems] = useState<Callout[]>([])
  const nextId = useRef(1)

  useEffect(() => {
    const timers = new Set<number>()
    const add = (text: string, fighter: FighterIndex, tone: Callout['tone']) => {
      const id = nextId.current++
      setItems((list) => [...list.slice(-2), { id, text, side: onLeft(fighter) ? 'left' : 'right', tone }])
      const t = window.setTimeout(() => {
        timers.delete(t)
        setItems((list) => list.filter((c) => c.id !== id))
      }, CALLOUT_MS)
      timers.add(t)
    }
    const off = onMatchEvent((e) => {
      if (e.type === 'hit') {
        if (e.counter) add('COUNTER!', e.attacker, 'counter')
      } else if (e.type === 'blocked') add('BLOCKED', e.defender, 'blocked')
      else if (e.type === 'dodged') add('DODGED!', e.defender, 'dodged')
    })
    return () => {
      off()
      for (const t of timers) window.clearTimeout(t)
    }
  }, [])

  return (
    <div className="callouts" aria-hidden="true">
      {items.map((c) => (
        <span key={c.id} className={`callout callout--${c.side} callout--${c.tone}`}>
          {c.text}
        </span>
      ))}
    </div>
  )
}
