import { lazy, Suspense } from 'react'
import { MainMenu } from './ui/MainMenu'
import { ArenaHUD } from './ui/ArenaHUD'
import { LoadingScreen } from './ui/LoadingScreen'
import { useKeyboardShortcuts } from './ui/useKeyboardShortcuts'

// three.js + the scene live in a separate chunk, loaded after the shell paints.
const GameCanvas = lazy(() => import('./scene/GameCanvas'))

export function App() {
  useKeyboardShortcuts()
  return (
    <div className="app">
      <Suspense fallback={<LoadingScreen />}>
        <GameCanvas />
      </Suspense>
      <MainMenu />
      <ArenaHUD />
    </div>
  )
}
