/**
 * Pause button, pause menu (resume / controls / difficulty / quit), controls help and the results screen.
 * Buttons call the active driver through matchActions (see matchActions.ts).
 */
import { useEffect, type MouseEvent } from 'react'
import { TICK_RATE } from '@slap/shared'
import { useMatchView } from '../../game/matchView'
import { useGameStore } from '../../state/gameStore'
import { BINDINGS } from '../../game/input/bindings'
import { DIFFICULTIES, DIFFICULTY_LABEL, usePracticeDifficulty } from '../../game/practice/difficulty'
import { RESULTS_DELAY_SECONDS } from './Banners'
import { runQuit, runRematch, setHelpOpen, setPaused, useMatchUi } from './matchActions'

function blurAfter(fn: () => void) {
  return (e: MouseEvent<HTMLButtonElement>) => {
    e.currentTarget.blur()
    fn()
  }
}

export function PauseButton() {
  const paused = useMatchUi((s) => s.paused)
  const matchOver = useMatchView((s) => s.state?.phase === 'matchOver')
  if (paused || matchOver) return null
  return (
    <button className="mhud__pause" aria-label="Pause (Esc)" title="Pause (Esc)" onClick={blurAfter(() => setPaused(true))}>
      <span aria-hidden="true" className="mhud__pause-icon" />
    </button>
  )
}

function DifficultyPicker() {
  const difficulty = usePracticeDifficulty((s) => s.difficulty)
  const setDifficulty = usePracticeDifficulty((s) => s.setDifficulty)
  return (
    <div className="mpanel__row">
      <span className="mpanel__label" id="diff-label">Bot difficulty</span>
      <div className="seg" role="radiogroup" aria-labelledby="diff-label">
        {DIFFICULTIES.map((d) => (
          <button key={d} role="radio" aria-checked={d === difficulty} className={`seg__opt ${d === difficulty ? 'is-on' : ''}`} onClick={() => setDifficulty(d)}>
            {DIFFICULTY_LABEL[d]}
          </button>
        ))}
      </div>
    </div>
  )
}

export function ControlsHelp() {
  return (
    <div className="help">
      <table className="help__table">
        <tbody>
          {BINDINGS.map((b) => (
            <tr key={b.action}>
              <td className="help__keys">
                {b.keys.map((k, i) => (
                  <span key={k}>
                    {i > 0 && <span className="help__or">or</span>}
                    <kbd className="help__kbd">{k}</kbd>
                  </span>
                ))}
              </td>
              <td>
                <strong>{b.label}</strong>
                {b.hold && <span className="help__hold">hold</span>}
                <span className="help__desc">{b.description}</span>
              </td>
            </tr>
          ))}
          <tr>
            <td className="help__keys">
              <kbd className="help__kbd">Esc</kbd>
              <span className="help__or">or</span>
              <kbd className="help__kbd">P</kbd>
            </td>
            <td>
              <strong>Pause</strong>
            </td>
          </tr>
        </tbody>
      </table>
      <p className="help__touch">
        On touch screens: hold the <strong>arrow pad</strong> with your left thumb to walk, slide to turn back, and flick up to jump. With your right thumb tap <strong>SLAP</strong> or
        {' '}<strong>HEAVY</strong>, hold <strong>BLOCK</strong> to guard and tap <strong>DODGE</strong> to lean back. The pause button is under the timer.
      </p>
      <p className="help__tip">The arc on the floor is your slap reach. When it lights up, a slap will connect.</p>
      <p className="help__tip">Tip: dodge or block a slow heavy slap, then slap back while they recover for a COUNTER.</p>
    </div>
  )
}

export function PauseMenu() {
  const paused = useMatchUi((s) => s.paused)
  const helpOpen = useMatchUi((s) => s.helpOpen)
  const canPause = useMatchUi((s) => s.actions?.canPause ?? false)
  const mode = useGameStore((s) => s.matchMode)
  const matchOver = useMatchView((s) => s.state?.phase === 'matchOver')

  // Results screen replaces the pause menu.
  useEffect(() => {
    if (matchOver && paused) setPaused(false)
  }, [matchOver, paused])

  if (!paused) return null
  return (
    <div className="mhud__scrim" onClick={(e) => e.target === e.currentTarget && setPaused(false)}>
      <section className="mpanel" role="dialog" aria-modal="true" aria-labelledby="pause-title">
        <h2 id="pause-title" className="mpanel__title">{helpOpen ? 'Controls' : 'Paused'}</h2>
        {!canPause && !helpOpen && <p className="mpanel__note">Online matches can't be paused: the fight keeps going behind this menu!</p>}
        {helpOpen ? (
          <>
            <ControlsHelp />
            <button className="btn btn--ghost mpanel__btn" onClick={() => setHelpOpen(false)} autoFocus>
              Back
            </button>
          </>
        ) : (
          <>
            <button className="btn btn--primary mpanel__btn" onClick={() => setPaused(false)} autoFocus>
              Resume <kbd>Esc</kbd>
            </button>
            <button className="btn btn--ghost mpanel__btn" onClick={() => setHelpOpen(true)}>
              Controls
            </button>
            {mode === 'practice' && <DifficultyPicker />}
            <button className="btn btn--ghost mpanel__btn mpanel__btn--danger" onClick={runQuit}>
              Quit to menu
            </button>
          </>
        )}
      </section>
    </div>
  )
}

export function ResultsScreen() {
  const show = useMatchView((s) => s.state?.phase === 'matchOver' && s.state.phaseTick >= RESULTS_DELAY_SECONDS * TICK_RATE)
  const winner = useMatchView((s) => s.state?.winner ?? null)
  const score0 = useMatchView((s) => s.state?.fighters[0].roundsWon ?? 0)
  const score1 = useMatchView((s) => s.state?.fighters[1].roundsWon ?? 0)
  const localIndex = useMatchView((s) => s.localIndex)
  const name0 = useGameStore((s) => s.fighters[0].displayName)
  const name1 = useGameStore((s) => s.fighters[1].displayName)
  const canRematch = useMatchUi((s) => !!s.actions?.rematch)
  const rematchLabel = useMatchUi((s) => s.actions?.rematchLabel ?? 'Rematch')

  if (!show) return null
  const youWon = winner === localIndex
  const winnerName = winner === null ? null : winner === 0 ? name0 : name1
  return (
    <div className="mhud__scrim mhud__scrim--results">
      <section className="mpanel mpanel--results" role="dialog" aria-modal="true" aria-labelledby="results-title">
        <p className="results__kicker">{winner === null ? 'Match over' : youWon ? 'Victory' : 'Defeat'}</p>
        <h2 id="results-title" className={`results__title ${youWon ? 'is-win' : 'is-lose'}`}>
          {winner === null ? 'DRAW' : youWon ? 'YOU WIN!' : 'YOU LOSE'}
        </h2>
        {winnerName && <p className="results__winner">{winnerName} is the slap champion</p>}
        <div className="results__score" aria-label={`Final score ${score0} to ${score1}`}>
          <span className={localIndex === 0 ? 'is-you' : ''}>{name0}</span>
          <strong>
            {score0} – {score1}
          </strong>
          <span className={localIndex === 1 ? 'is-you' : ''}>{name1}</span>
        </div>
        <div className="results__actions">
          {canRematch && (
            <button className="btn btn--primary mpanel__btn" onClick={runRematch} autoFocus>
              {rematchLabel}
            </button>
          )}
          <button className="btn btn--ghost mpanel__btn" onClick={runQuit} autoFocus={!canRematch}>
            Main menu
          </button>
        </div>
      </section>
    </div>
  )
}
