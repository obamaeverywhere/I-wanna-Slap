import { useGameStore } from '../state/gameStore'

/**
 * Title screen. Only real, working actions are shown; lobby, creator and
 * online play will be added here as each system is built.
 */
export function MainMenu() {
  const phase = useGameStore((s) => s.phase)
  const quality = useGameStore((s) => s.quality)
  const enterArena = useGameStore((s) => s.enterArena)
  const toggleQuality = useGameStore((s) => s.toggleQuality)
  const visible = phase === 'menu'

  return (
    <section className={`menu ${visible ? 'is-visible' : ''}`} aria-hidden={!visible} inert={!visible}>
      <h1 className="logo">
        <span className="logo__small">I WANNA</span>
        <span className="logo__big">SLAP!</span>
      </h1>
      <p className="menu__tagline">The championship of the open palm.</p>

      <nav className="menu__actions">
        <button className="btn btn--primary" onClick={enterArena} autoFocus>
          Enter the Arena
          <kbd>Enter</kbd>
        </button>
        <button className="btn btn--ghost" onClick={toggleQuality} aria-pressed={quality === 'high'}>
          Graphics: <strong>{quality === 'high' ? 'High' : 'Low'}</strong>
        </button>
      </nav>

      <p className="menu__build">Prototype build · Milestone 1</p>
    </section>
  )
}
