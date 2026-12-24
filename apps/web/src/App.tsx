import { lazy, Suspense } from 'react'
import { useGameStore } from './state/gameStore'
import { MainMenu } from './ui/MainMenu'
import { LoadingScreen } from './ui/LoadingScreen'
import { CreatorScreen } from './creator/CreatorScreen'
import { LobbyScreen } from './ui/lobby/LobbyScreen'
import { NetSession } from './net/NetSession'
import { PracticeDriver } from './game/practice/PracticeDriver'
import { MatchHUD } from './ui/match/MatchHUD'
import { AudioDirector } from './audio/AudioDirector'
import { SceneGuard } from './ui/SceneGuard'
import { GamepadInput } from './game/input/GamepadInput'

// three.js + the scene live in a separate chunk, loaded after the shell paints.
const GameCanvas = lazy(() => import('./scene/GameCanvas'))

/** Shell (owned by integration): mounts the canvas and whichever screen the current phase needs. */
export function App() {
  const phase = useGameStore((s) => s.phase)
  const mode = useGameStore((s) => s.matchMode)
  return (
    <div className="app">
      <SceneGuard>
        <Suspense fallback={<LoadingScreen />}>
          <GameCanvas />
        </Suspense>
      </SceneGuard>
      <MainMenu />
      {phase === 'creator' && <CreatorScreen />}
      {phase === 'lobby' && <LobbyScreen />}
      {phase === 'match' && mode === 'practice' && <PracticeDriver />}
      {phase === 'match' && <MatchHUD />}
      <NetSession />
      <AudioDirector />
      <GamepadInput />
    </div>
  )
}
