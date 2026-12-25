/** Inside a room: code, invite link (copy / share), both players, ready toggle, status, leave. */
import { GAME_NAME } from '../../game/brand'
import { useEffect, useRef, useState } from 'react'
import { RECONNECT_GRACE_SECONDS, type FighterIndex, type ArenaChoice, type RoomPlayerInfo } from '@slap/shared'
import { useGameStore } from '../../state/gameStore'
import { arenaLabel, nextArenaChoice } from '../../game/arenas'
import { leave, requestRematch, setReady, setRoomArena, useNet } from '../../net/netStore'
import { inviteLink } from '../../net/storage'

export function RoomView() {
  const room = useNet((s) => s.room)
  const myIndex = useNet((s) => s.myIndex)
  const connected = useNet((s) => s.status === 'connected' && !s.resuming)
  const goToMenu = useGameStore((s) => s.goToMenu)
  if (!room || myIndex === null) return null

  const me = room.players.find((p) => p.index === myIndex)
  const opp = room.players.find((p) => p.index !== myIndex)
  const order: FighterIndex[] = [0, 1]

  let statusText: string
  if (room.status === 'playing') statusText = 'Match starting…'
  else if (room.status === 'finished') statusText = me?.wantsRematch ? 'Waiting for your opponent to accept the rematch…' : 'The last match is over. Up for a rematch?'
  else if (!opp) statusText = 'Send the invite to a friend. The match starts when you are both ready.'
  else if (!opp.connected) statusText = `${opp.appearance.displayName} lost connection. Waiting for them to come back…`
  else if (me?.ready && opp.ready) statusText = 'Both ready. Get your palms out!'
  else if (me?.ready) statusText = `Waiting for ${opp.appearance.displayName} to ready up…`
  else if (opp.ready) statusText = `${opp.appearance.displayName} is ready. Your move!`
  else statusText = 'Both players are here. Ready up to start the match!'

  return (
    <>
      <InviteBox code={room.code} />

      <ul className="lobby-players" aria-label="Players">
        {order.map((i) => {
          const p = room.players.find((x) => x.index === i)
          return p ? <PlayerCard key={i} player={p} isMe={i === myIndex} /> : <EmptySlot key={i} />
        })}
      </ul>

      {room.arenaChoice && <ArenaRow choice={room.arenaChoice} canChange={myIndex === 0 && connected && room.status !== 'playing'} />}

      <p className="lobby__status" role="status" aria-live="polite">
        {statusText}
      </p>

      <div className="lobby__actions">
        {room.status === 'finished' ? (
          <button className="btn btn--primary lobby__big" onClick={requestRematch} disabled={!connected || !!me?.wantsRematch}>
            {me?.wantsRematch ? 'Rematch requested' : 'Rematch'}
          </button>
        ) : (
          <button
            className={`btn lobby__big ${me?.ready ? 'btn--ghost lobby__ready--on' : 'btn--primary'}`}
            onClick={() => setReady(!me?.ready)}
            disabled={!connected || room.status === 'playing'}
            aria-pressed={!!me?.ready}
          >
            {me?.ready ? (
              <>
                Ready! <span className="btn__hint">tap to cancel</span>
              </>
            ) : (
              "I'm ready"
            )}
          </button>
        )}
        <div className="lobby__row">
          <button className="btn btn--ghost" onClick={leave}>
            Leave room
          </button>
          <button className="btn btn--ghost" onClick={goToMenu}>
            Main menu
          </button>
        </div>
      </div>
    </>
  )
}

/** The room's arena: the creator changes it, the guest sees what was picked. */
function ArenaRow({ choice, canChange }: { choice: ArenaChoice; canChange: boolean }) {
  const { name, bangla } = arenaLabel(choice)
  const text = (
    <>
      <span>
        Arena: <strong>{name}</strong>
      </span>
      <span className="btn__hint">{canChange ? 'Change' : <span lang="bn">{bangla}</span>}</span>
    </>
  )
  if (!canChange) return <p className="lobby-arena">{text}</p>
  return (
    <button className="btn btn--ghost lobby-arena" onClick={() => setRoomArena(nextArenaChoice(choice))} aria-label={`Arena: ${name}. Press to change.`}>
      {text}
    </button>
  )
}

function InviteBox({ code }: { code: string }) {
  const link = inviteLink(code)
  const [copied, setCopied] = useState<'idle' | 'ok' | 'fail'>('idle')
  const linkRef = useRef<HTMLInputElement>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  useEffect(() => () => clearTimeout(timer.current), [])
  const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function'

  const flash = (v: 'ok' | 'fail') => {
    setCopied(v)
    clearTimeout(timer.current)
    timer.current = setTimeout(() => setCopied('idle'), 2200)
  }

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link)
      flash('ok')
    } catch {
      // Clipboard blocked (insecure context / permissions): select the text so the player can copy it.
      linkRef.current?.select()
      flash('fail')
    }
  }

  const share = async () => {
    try {
      await navigator.share({ title: GAME_NAME, text: `Come get slapped! Room ${code}`, url: link })
    } catch {
      /* cancelled by the user */
    }
  }

  return (
    <div className="lobby-invite">
      <p className="lobby__label">Room code</p>
      <p className="lobby-invite__code" aria-label={`Room code ${code.split('').join(' ')}`}>
        <span>{code.slice(0, code.length / 2)}</span>
        <span>{code.slice(code.length / 2)}</span>
      </p>
      <div className="lobby-invite__row">
        <input
          ref={linkRef}
          className="lobby-invite__link"
          value={link}
          readOnly
          aria-label="Invite link"
          onFocus={(e) => e.currentTarget.select()}
        />
        <button className="btn btn--secondary lobby-invite__btn" onClick={copy}>
          {copied === 'ok' ? 'Copied!' : 'Copy'}
        </button>
        {canShare && (
          <button className="btn btn--ghost lobby-invite__btn" onClick={share}>
            Share
          </button>
        )}
      </div>
      <p className="lobby__fine" role="status" aria-live="polite">
        {copied === 'fail' ? 'Copying was blocked: the link is selected, copy it with Ctrl+C / long-press.' : 'Anyone with this link can take the second seat.'}
      </p>
    </div>
  )
}

function useAwaySeconds(player: RoomPlayerInfo, isMe: boolean) {
  const since = useNet((s) => (isMe ? null : s.opponentAwaySince))
  const [now, setNow] = useState(() => performance.now())
  useEffect(() => {
    if (since === null) return
    const id = setInterval(() => setNow(performance.now()), 500)
    return () => clearInterval(id)
  }, [since])
  if (player.connected || since === null) return null
  return Math.max(0, Math.ceil(RECONNECT_GRACE_SECONDS - (now - since) / 1000))
}

function PlayerCard({ player, isMe }: { player: RoomPlayerInfo; isMe: boolean }) {
  const a = player.appearance
  const away = useAwaySeconds(player, isMe)
  const swatches = [a.skinTone, a.hairColor, a.topColor, a.bottomColor, a.accentColor]
  return (
    <li className={`lobby-card ${isMe ? 'is-me' : ''} ${player.ready ? 'is-ready' : ''} ${player.connected ? '' : 'is-away'}`}>
      <span className="lobby-card__avatar" style={{ background: a.skinTone }} aria-hidden="true">
        <span className="lobby-card__hair" style={{ background: a.hairColor }} />
        <span className="lobby-card__shirt" style={{ background: a.topColor }} />
      </span>
      <span className="lobby-card__main">
        <span className="lobby-card__name">
          <span className="lobby-card__name-text">{a.displayName}</span>
          {isMe && <span className="lobby-card__you">You</span>}
        </span>
        <span className="lobby-card__swatches" aria-hidden="true">
          {swatches.map((c, i) => (
            <span key={i} style={{ background: c }} />
          ))}
        </span>
        <span className="lobby-card__side">{player.index === 0 ? 'Left corner' : 'Right corner'}</span>
      </span>
      <span className="lobby-card__state">
        {!player.connected ? (
          <span className="lobby-tag lobby-tag--away">{away !== null ? `Reconnecting… ${away}s` : 'Disconnected'}</span>
        ) : player.ready ? (
          <span className="lobby-tag lobby-tag--ready">Ready</span>
        ) : (
          <span className="lobby-tag">Not ready</span>
        )}
      </span>
    </li>
  )
}

function EmptySlot() {
  return (
    <li className="lobby-card lobby-card--empty">
      <span className="lobby-card__avatar lobby-card__avatar--empty" aria-hidden="true">
        ?
      </span>
      <span className="lobby-card__main">
        <span className="lobby-card__name">
          <span className="lobby-card__name-text">Waiting for a friend…</span>
        </span>
        <span className="lobby-card__side">Share the link or code above</span>
      </span>
    </li>
  )
}
