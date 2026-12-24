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
import { usePad, usePadKind } from '../../game/input/GamepadInput'
import { PAD_KIND_NAME, PAD_LABELS, type PadInput } from '../../game/input/padMap'
import { useVersus } from '../../game/practice/versus'

/** Controller button names for the connected layout, e.g. "X or RB". */
function padText(inputs: readonly PadInput[], kind: keyof typeof PAD_LABELS): string[] {
  return inputs.map((i) => PAD_LABELS[kind][i])
}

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
  const kind = usePadKind()
  const pad = usePad((s) => s.pads[0])
  return (
    <div className="help">
      <table className={`help__table ${kind ? 'has-pad' : ''}`}>
        {kind && (
          <thead>
            <tr>
              <th>Keyboard</th>
              <th>{PAD_KIND_NAME[kind]} controller</th>
              <th />
            </tr>
          </thead>
        )}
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
              {kind && (
                <td className="help__keys">
                  {padText(b.pad, kind).map((k, i) => (
                    <span key={k}>
                      {i > 0 && <span className="help__or">or</span>}
                      <kbd className="help__kbd">{k}</kbd>
                    </span>
                  ))}
                </td>
              )}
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
            {kind && (
              <td className="help__keys">
                <kbd className="help__kbd">{PAD_LABELS[kind].start}</kbd>
              </td>
            )}
            <td>
              <strong>Pause</strong>
            </td>
          </tr>
        </tbody>
      </table>
      {kind && (
        <p className="help__pad">
          The left stick works like the D-pad. In menus: D-pad or stick to move, <kbd>{PAD_LABELS[kind].south}</kbd> to choose, <kbd>{PAD_LABELS[kind].east}</kbd> to go back.
          {pad && !pad.standard && ' This controller reports an unusual button layout to the browser, so some buttons may be mixed up. Try it in Chrome or Edge, or connect it by cable.'}
        </p>
      )}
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
  const versus = useVersus((s) => s.versus)
  const kind = usePadKind()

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
            <button className="btn btn--ghost mpanel__btn" onClick={() => setHelpOpen(false)} autoFocus data-pad-back>
              Back
            </button>
          </>
        ) : (
          <>
            <button className="btn btn--primary mpanel__btn" onClick={() => setPaused(false)} autoFocus>
              Resume <kbd>{kind ? PAD_LABELS[kind].start : 'Esc'}</kbd>
            </button>
            <button className="btn btn--ghost mpanel__btn" onClick={() => setHelpOpen(true)}>
              Controls
            </button>
            {mode === 'practice' && !versus && <DifficultyPicker />}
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
  const mode = useGameStore((s) => s.matchMode)
  const versus = useVersus((s) => s.versus) && mode === 'practice'

  if (!show) return null
  // In 2-player mode there is no "you": both players are on this screen.
  const youWon = versus ? true : winner === localIndex
  const winnerName = winner === null ? null : winner === 0 ? name0 : name1
  return (
    <div className="mhud__scrim mhud__scrim--results">
      <section className="mpanel mpanel--results" role="dialog" aria-modal="true" aria-labelledby="results-title">
        <p className="results__kicker">{winner === null ? 'Match over' : versus ? `Player ${winner + 1} wins` : youWon ? 'Victory' : 'Defeat'}</p>
        <h2 id="results-title" className={`results__title ${youWon ? 'is-win' : 'is-lose'}`}>
          {winner === null ? 'DRAW' : versus ? `${winnerName} WINS!` : youWon ? 'YOU WIN!' : 'YOU LOSE'}
        </h2>
        {winnerName && <p className="results__winner">{winnerName} is the slap champion</p>}
        <div className="results__score" aria-label={`Final score ${score0} to ${score1}`}>
          <span className={!versus && localIndex === 0 ? 'is-you' : ''}>{name0}</span>
          <strong>
            {score0} – {score1}
          </strong>
          <span className={!versus && localIndex === 1 ? 'is-you' : ''}>{name1}</span>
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
