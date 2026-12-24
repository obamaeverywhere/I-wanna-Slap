/**
 * Online lobby UI: create room, share invite link, join by code, ready up, connection status.
 * Reads the online session (net/netStore) and calls its actions. The 3D arena stays visible behind:
 * a left panel on landscape screens, a bottom sheet on portrait ones.
 */
import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { ROOM_CODE_LENGTH } from '@slap/shared'
import { useGameStore } from '../../state/gameStore'
import { SERVER_URL } from '../../config'
import {
  cancelPending,
  createRoom,
  dismissError,
  dismissNotice,
  joinRoom,
  leave,
  retry,
  useNet,
} from '../../net/netStore'
import { describeError } from '../../net/errors'
import { normalizeRoomCode } from '../../net/storage'
import { ConnectionPill } from './ConnectionPill'
import { RoomView } from './RoomView'
import './lobby.css'

export function LobbyScreen() {
  const goToMenu = useGameStore((s) => s.goToMenu)
  const room = useNet((s) => s.room)
  const pending = useNet((s) => s.pending)
  const error = useNet((s) => s.error)

  let body
  if (!SERVER_URL) body = <Unavailable onBack={goToMenu} />
  else if (room) body = <RoomView />
  else if (pending) body = <PendingView />
  else if (error) body = <ErrorView />
  else body = <HomeView />

  return (
    <section className="lobby" aria-labelledby="lobby-title">
      <div className="lobby__panel">
        <header className="lobby__head">
          <div>
            <p className="lobby__kicker">Online · 1 vs 1</p>
            <h2 id="lobby-title" className="lobby__title">
              {room ? 'Your room' : 'Play online'}
            </h2>
          </div>
          {SERVER_URL && <ConnectionPill />}
        </header>
        <div className="lobby__body" key={room ? 'room' : pending ? 'pending' : error ? 'error' : 'home'}>
          {body}
        </div>
      </div>
    </section>
  )
}

function Unavailable({ onBack }: { onBack: () => void }) {
  return (
    <>
      <p className="lobby__lead">Online play needs the game server, and this copy of the game isn't connected to one yet.</p>
      <p className="lobby__fine">
        Two-player matches run on an authoritative server so nobody can fake a slap. Until it's hosted for this site you can still
        fight the bot in Practice.
      </p>
      <div className="lobby__actions">
        <button className="btn btn--ghost" onClick={onBack} autoFocus data-pad-back>
          ← Back to menu
        </button>
      </div>
    </>
  )
}

function HomeView() {
  const goToMenu = useGameStore((s) => s.goToMenu)
  const notice = useNet((s) => s.notice)
  const status = useNet((s) => s.status)
  const [code, setCode] = useState('')
  const inputId = useId()
  const complete = code.length === ROOM_CODE_LENGTH

  const onJoin = (e: FormEvent) => {
    e.preventDefault()
    if (complete) joinRoom(code)
  }

  return (
    <>
      {notice && (
        <div className="lobby__notice" role="status">
          <p>{notice}</p>
          <button className="lobby__x" onClick={dismissNotice} aria-label="Dismiss">
            ×
          </button>
        </div>
      )}
      <p className="lobby__lead">Make a private room and send the link to a friend, or type the code they sent you.</p>
      <button className="btn btn--primary lobby__big" onClick={createRoom} autoFocus>
        Create room
      </button>

      <div className="lobby__or" aria-hidden="true">
        <span>or join a friend</span>
      </div>

      <form className="lobby__join" onSubmit={onJoin}>
        <label htmlFor={inputId} className="lobby__label">
          Room code
        </label>
        <div className="lobby__join-row">
          <input
            id={inputId}
            className="lobby__code-input"
            value={code}
            onChange={(e) => setCode(normalizeRoomCode(e.target.value))}
            placeholder={'•'.repeat(ROOM_CODE_LENGTH)}
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="characters"
            spellCheck={false}
            inputMode="text"
            enterKeyHint="go"
            aria-describedby={`${inputId}-hint`}
          />
          <button className="btn btn--secondary lobby__join-btn" type="submit" disabled={!complete}>
            Join
          </button>
        </div>
        <p id={`${inputId}-hint`} className="lobby__fine">
          {code.length}/{ROOM_CODE_LENGTH} characters · pasting the whole invite link works too
        </p>
      </form>

      {status === 'connecting' && <p className="lobby__fine">Connecting to the game server…</p>}

      <div className="lobby__actions">
        <button className="btn btn--ghost" onClick={goToMenu} data-pad-back>
          ← Back to menu
        </button>
      </div>
    </>
  )
}

function PendingView() {
  const pending = useNet((s) => s.pending)
  const status = useNet((s) => s.status)
  const unreachable = useNet((s) => s.error?.code === 'CONNECTION_FAILED')
  const goToMenu = useGameStore((s) => s.goToMenu)
  if (!pending) return null
  const label =
    pending.kind === 'create' ? 'Creating your room' : pending.kind === 'join' ? `Joining room ${pending.code}` : `Rejoining room ${pending.code}`
  return (
    <>
      <div className="lobby__pending" role="status" aria-live="polite">
        <span className="lobby__spinner" aria-hidden="true" />
        <div>
          <p className="lobby__pending-title">{label}…</p>
          <p className="lobby__fine">{status === 'connected' ? 'Talking to the server…' : 'Connecting to the game server…'}</p>
        </div>
      </div>
      {unreachable && status !== 'connected' && (
        <div className="lobby__error" role="alert">
          <p className="lobby__error-title">{describeError('CONNECTION_FAILED').title}</p>
          <p className="lobby__error-body">
            The game server isn't answering yet. We keep trying and will continue automatically as soon as it responds (a sleeping
            server can take up to a minute to wake).
          </p>
        </div>
      )}
      <div className="lobby__actions">
        <button className="btn btn--ghost" onClick={cancelPending}>
          Cancel
        </button>
        <button className="btn btn--ghost" onClick={goToMenu} data-pad-back>
          ← Back to menu
        </button>
      </div>
    </>
  )
}

function ErrorView() {
  const error = useNet((s) => s.error)
  const status = useNet((s) => s.status)
  const goToMenu = useGameStore((s) => s.goToMenu)
  const retryRef = useRef<HTMLButtonElement>(null)
  useEffect(() => retryRef.current?.focus(), [])
  if (!error) return null
  const info = describeError(error.code)
  const canRetry = info.retryable && (error.op !== null || error.code === 'CONNECTION_FAILED')
  return (
    <>
      <div className="lobby__error" role="alert">
        <p className="lobby__error-title">{info.title}</p>
        <p className="lobby__error-body">{info.body}</p>
        {error.code === 'CONNECTION_FAILED' && status === 'connecting' && <p className="lobby__fine">Still trying…</p>}
      </div>
      <div className="lobby__actions">
        {info.reload && (
          <button className="btn btn--primary" onClick={() => window.location.reload()}>
            Reload page
          </button>
        )}
        {canRetry && (
          <button ref={retryRef} className="btn btn--secondary" onClick={retry}>
            Try again
          </button>
        )}
        <button
          className="btn btn--ghost"
          onClick={() => {
            dismissError()
            leave()
          }}
        >
          Create or join another room
        </button>
        <button className="btn btn--ghost" onClick={goToMenu} data-pad-back>
          ← Back to menu
        </button>
      </div>
    </>
  )
}
