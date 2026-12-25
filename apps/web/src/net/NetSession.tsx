/**
 * Persistent online session (socket lifecycle, snapshots -> match view, reconnect).
 * Always mounted by App so the connection survives phase changes between lobby and match.
 *
 *  - Connects only while it is needed: phase 'lobby', or an online match.
 *  - Leaving those phases (menu, creator, practice) leaves the room and closes the socket.
 *  - Room status 'playing' while in the lobby starts the online match (startMatch('online', ...)).
 *  - While the online match screen is up, OnlineMatchDriver is the single matchView writer.
 *  - Renders the in-match connection overlays (own reconnect, opponent reconnect countdown).
 */
import { useEffect, useState } from 'react'
import { RECONNECT_GRACE_SECONDS, type CharacterAppearance } from '@slap/shared'
import { useGameStore } from '../state/gameStore'
import { emitMatchEvents, onMatchEvent, publishMatchState, resetMatchView, setIntentSink, setLocalIndex, useMatchView } from '../game/matchView'
import { registerMatchActions } from '../ui/match/matchActions'
import {
  cancelPending,
  connect,
  consumeInviteLink,
  disconnectSocket,
  leave,
  playback,
  requestRematch,
  sendMatchIntent,
  useNet,
} from './netStore'
import './net.css'

export function NetSession() {
  const phase = useGameStore((s) => s.phase)
  const mode = useGameStore((s) => s.matchMode)
  const inOnlineMatch = phase === 'match' && mode === 'online'
  const needed = phase === 'lobby' || inOnlineMatch

  // Connection lifetime follows the phase.
  useEffect(() => {
    if (phase === 'lobby') {
      connect()
      consumeInviteLink()
    }
  }, [phase])

  useEffect(() => {
    if (needed) return
    const st = useNet.getState()
    if (st.room) leave()
    if (st.pending) cancelPending()
    disconnectSocket()
    useNet.setState({ error: null, notice: null })
  }, [needed])

  // Room status drives lobby <-> match.
  const roomStatus = useNet((s) => s.room?.status ?? null)
  const myIndex = useNet((s) => s.myIndex)
  useEffect(() => {
    if (roomStatus === null || myIndex === null) return
    const game = useGameStore.getState()
    // 'finished' too: a page reload during the results screen resumes straight into it.
    if ((roomStatus === 'playing' || roomStatus === 'finished') && game.phase === 'lobby') {
      const room = useNet.getState().room
      const p0 = room?.players.find((p) => p.index === 0)
      const p1 = room?.players.find((p) => p.index === 1)
      if (!p0 || !p1) return
      setLocalIndex(myIndex)
      game.startMatch('online', [p0.appearance, p1.appearance] as [CharacterAppearance, CharacterAppearance])
    } else if ((roomStatus === 'waiting' || roomStatus === 'readying') && game.phase === 'match' && game.matchMode === 'online') {
      // The server sent us back to the room (e.g. the opponent's seat was freed).
      game.openLobby()
    }
  }, [roomStatus, myIndex])

  // In the lobby, put the real room occupants on stage (my seat + opponent once they join).
  const roomPlayers = useNet((s) => s.room?.players ?? null)
  const phase0 = useGameStore((s) => s.phase)
  useEffect(() => {
    if (phase0 !== 'lobby' || !roomPlayers) return
    const game = useGameStore.getState()
    const current = game.fighters
    const p0 = roomPlayers.find((p) => p.index === 0)?.appearance ?? current[0]
    const p1 = roomPlayers.find((p) => p.index === 1)?.appearance ?? current[1]
    if (p0 !== current[0] || p1 !== current[1]) game.setStageFighters([p0, p1])
  }, [roomPlayers, phase0])

  return (
    <>
      {inOnlineMatch && <OnlineMatchDriver />}
      {inOnlineMatch && <MatchConnectionOverlay />}
    </>
  )
}

/** Single matchView writer during an online match: playback loop, intent sink, HUD actions. */
function OnlineMatchDriver() {
  useEffect(() => {
    const idx = useNet.getState().myIndex ?? 0
    setLocalIndex(idx)
    setIntentSink(sendMatchIntent)
    let raf = 0
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame)
      const f = playback.frame(now)
      if (!f) return
      publishMatchState(f.state)
      if (f.events.length) emitMatchEvents(f.events)
    }
    raf = requestAnimationFrame(frame)
    return () => {
      cancelAnimationFrame(raf)
      setIntentSink(null)
      resetMatchView()
    }
  }, [])

  // Rematch label follows both players' wantsRematch flags (re-register, never unregister first).
  const myWants = useNet((s) => s.room?.players.find((p) => p.index === s.myIndex)?.wantsRematch ?? false)
  const oppWants = useNet((s) => s.room?.players.find((p) => p.index !== s.myIndex)?.wantsRematch ?? false)
  const oppPresent = useNet((s) => !!s.room?.players.find((p) => p.index !== s.myIndex))
  useEffect(() => {
    return registerMatchActions({
      canPause: false,
      rematch: oppPresent
        ? () => {
            if (!useNet.getState().room?.players.find((p) => p.index === useNet.getState().myIndex)?.wantsRematch) requestRematch()
          }
        : undefined,
      rematchLabel: myWants ? 'Waiting for opponent…' : oppWants ? 'Accept rematch!' : 'Request rematch',
      quit: () => {
        leave()
        useGameStore.getState().goToMenu()
      },
    })
  }, [myWants, oppWants, oppPresent])

  return null
}

function useSecondsTicker(active: boolean) {
  const [, setN] = useState(0)
  useEffect(() => {
    if (!active) return
    const id = setInterval(() => setN((n) => n + 1), 250)
    return () => clearInterval(id)
  }, [active])
}

function MatchConnectionOverlay() {
  const status = useNet((s) => s.status)
  const resuming = useNet((s) => s.resuming)
  const awaySince = useNet((s) => s.opponentAwaySince)
  const hasState = useMatchView((s) => s.state !== null)
  const selfDown = status === 'reconnecting' || resuming
  useSecondsTicker(awaySince !== null && !selfDown)

  if (selfDown) {
    return (
      <div className="net-ov" role="status" aria-live="polite">
        <div className="net-ov__card">
          <span className="net-ov__spinner" aria-hidden="true" />
          <div>
            <p className="net-ov__title">Reconnecting{'…'}</p>
            <p className="net-ov__body">Connection lost. The match is paused while we get your seat back.</p>
          </div>
        </div>
      </div>
    )
  }
  if (awaySince !== null) {
    const left = Math.max(0, Math.ceil(RECONNECT_GRACE_SECONDS - (performance.now() - awaySince) / 1000))
    return (
      <div className="net-ov" role="status" aria-live="polite">
        <div className="net-ov__card">
          <span className="net-ov__count" aria-hidden="true">{left}</span>
          <div>
            <p className="net-ov__title">Opponent reconnecting{'…'} {left}s</p>
            <p className="net-ov__body">Match paused: their connection dropped. If they don{'’'}t return in time, the room closes.</p>
          </div>
        </div>
      </div>
    )
  }
  if (!hasState) {
    return (
      <div className="net-ov net-ov--soft" role="status" aria-live="polite">
        <div className="net-ov__card">
          <span className="net-ov__spinner" aria-hidden="true" />
          <p className="net-ov__title">Syncing with the arena{'…'}</p>
        </div>
      </div>
    )
  }
  return null
}

/* DEV-only hook for automated two-browser tests (see netStore.ts for the socket side). */
if (import.meta.env.DEV && typeof window !== 'undefined') {
  const counts: Record<string, number> = {}
  onMatchEvent((e) => {
    counts[e.type] = (counts[e.type] ?? 0) + 1
  })
  ;(window as unknown as Record<string, unknown>).__slapMatch = { view: useMatchView, game: useGameStore, eventCounts: counts }
}
