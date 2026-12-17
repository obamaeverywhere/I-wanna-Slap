import { DISPLAY_NAME_MAX } from '@slap/shared'
import { useGameStore } from '../state/gameStore'
import { useBotName, withBotName } from '../game/practice/botName'
import { SERVER_URL } from '../config'

/** Title screen (owned by integration). Every button is a real action. */
export function MainMenu() {
  const phase = useGameStore((s) => s.phase)
  const quality = useGameStore((s) => s.quality)
  const player = useGameStore((s) => s.playerAppearance)
  const startMatch = useGameStore((s) => s.startMatch)
  const openLobby = useGameStore((s) => s.openLobby)
  const openCreator = useGameStore((s) => s.openCreator)
  const toggleQuality = useGameStore((s) => s.toggleQuality)
  // The rival already on stage is the one you fight, so nothing has to be built when the match starts.
  const rival = useGameStore((s) => s.fighters[1])
  const botName = useBotName((s) => s.botName)
  const setBotName = useBotName((s) => s.setBotName)
  const startPractice = () => startMatch('practice', [player, withBotName(rival)])
  const visible = phase === 'menu'
  const onlineAvailable = SERVER_URL !== null

  return (
    <section className={`menu ${visible ? 'is-visible' : ''}`} aria-hidden={!visible} inert={!visible}>
      <h1 className="logo">
        <span className="logo__small">I WANNA</span>
        <span className="logo__big">SLAP!</span>
      </h1>
      <p className="menu__tagline">The championship of the open palm.</p>

      <nav className="menu__actions">
        <button className="btn btn--primary" onClick={startPractice} autoFocus>
          Practice vs Bot
        </button>
        <label className="menu__field">
          <span>Bot name</span>
          <input
            value={botName}
            placeholder={rival.displayName}
            maxLength={DISPLAY_NAME_MAX}
            autoComplete="off"
            spellCheck={false}
            enterKeyHint="go"
            onChange={(e) => setBotName(e.currentTarget.value)}
            onKeyDown={(e) => e.key === 'Enter' && startPractice()}
          />
        </label>
        <button className="btn btn--secondary" onClick={openLobby} disabled={!onlineAvailable} aria-describedby={onlineAvailable ? undefined : 'online-note'}>
          Play Online
        </button>
        {!onlineAvailable && (
          <p id="online-note" className="menu__note">
            Online play needs the game server, which isn't hosted for this site yet.
          </p>
        )}
        <button className="btn btn--ghost" onClick={openCreator}>
          Character: <strong>{player.displayName}</strong>
          <span className="btn__hint">Edit</span>
        </button>
        <button className="btn btn--ghost" onClick={toggleQuality} aria-pressed={quality === 'high'}>
          Graphics: <strong>{quality === 'high' ? 'High' : 'Low'}</strong>
        </button>
      </nav>
    </section>
  )
}
