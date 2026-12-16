/**
 * Match overlay: health bars, round pips, timer, countdown/round banners, hit callouts, results,
 * pause menu, plus keyboard input and on-screen touch controls.
 * Mounted by App while phase === 'match' (both practice and online).
 *
 * Reads the match from game/matchView (whoever drives it) and calls the active driver's
 * Rematch / Quit through ui/match/matchActions.
 */
import { useKeyboardInput } from '../../game/input/useKeyboardInput'
import { TouchControls } from '../../game/input/TouchControls'
import { HealthBars } from './HealthBars'
import { CenterBanner, HitCallouts } from './Banners'
import { PauseButton, PauseMenu, ResultsScreen } from './Overlays'
import './matchHud.css'

export function MatchHUD() {
  useKeyboardInput()
  return (
    <div className="mhud">
      <HealthBars />
      <PauseButton />
      <CenterBanner />
      <HitCallouts />
      <TouchControls />
      <PauseMenu />
      <ResultsScreen />
    </div>
  )
}
