import type { CSSProperties } from 'react'
import { useGameStore, type CameraShot } from '../state/gameStore'
import { FIGHTER_MAX, FIGHTER_PATTY } from '../scene/characters/presets'

const SHOTS: { id: CameraShot; label: string; key: string }[] = [
  { id: 'wide', label: 'Wide', key: '1' },
  { id: 'p1', label: FIGHTER_MAX.displayName.split(' ')[0], key: '2' },
  { id: 'p2', label: FIGHTER_PATTY.displayName.split(' ')[0], key: '3' },
]

/** Arena overlay: fighter nameplates, a back button and camera-shot controls. */
export function ArenaHUD() {
  const phase = useGameStore((s) => s.phase)
  const shot = useGameStore((s) => s.cameraShot)
  const setShot = useGameStore((s) => s.setCameraShot)
  const back = useGameStore((s) => s.returnToMenu)
  const visible = phase === 'arena'

  return (
    <section className={`hud ${visible ? 'is-visible' : ''}`} aria-hidden={!visible} inert={!visible}>
      <header className="hud__top">
        <div className="plate plate--p1" style={{ '--accent': FIGHTER_MAX.accentColor } as CSSProperties}>
          <span className="plate__tag">P1</span>
          <span className="plate__name">{FIGHTER_MAX.displayName}</span>
        </div>
        <div className="vs">VS</div>
        <div className="plate plate--p2" style={{ '--accent': FIGHTER_PATTY.accentColor } as CSSProperties}>
          <span className="plate__name">{FIGHTER_PATTY.displayName}</span>
          <span className="plate__tag">P2</span>
        </div>
      </header>

      <button className="btn btn--ghost hud__back" onClick={back}>
        ← Menu <kbd>Esc</kbd>
      </button>

      <nav className="hud__shots" aria-label="Camera">
        {SHOTS.map((s) => (
          <button key={s.id} className={`chip ${shot === s.id ? 'is-active' : ''}`} onClick={() => setShot(s.id)} aria-pressed={shot === s.id}>
            <kbd>{s.key}</kbd> {s.label}
          </button>
        ))}
      </nav>
    </section>
  )
}
