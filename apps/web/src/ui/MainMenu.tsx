import { useGameStore, pickOpponent } from '../state/gameStore'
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
        <button className="btn btn--primary" onClick={() => startMatch('practice', [player, pickOpponent(player)])} autoFocus>
          Practice vs Bot
        </button>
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
