/**
 * Keeps a failing 3D view from blanking the whole page. Three ways it can fail on phones:
 *  - the game's files can't load (bad connection, or an old cached page after an update);
 *  - the browser can't create a WebGL context at all (switched off, blocked or unsupported);
 *  - the GPU drops the context mid-game (usually out of memory), which the scene handles itself.
 */
import { Component, type ReactNode } from 'react'

export type SceneProblem = 'load' | 'webgl'

const RELOADED_KEY = 'koshay.reloadedAfterLoadError'

/** True when the browser can create a WebGL context. */
export function canUseWebGL(): boolean {
  try {
    const c = document.createElement('canvas')
    const gl = c.getContext('webgl2') ?? c.getContext('webgl')
    gl?.getExtension('WEBGL_lose_context')?.loseContext() // give the test context back straight away
    return gl !== null
  } catch {
    return false
  }
}

function isLoadError(err: unknown): boolean {
  const m = err instanceof Error ? `${err.name} ${err.message}` : String(err)
  return /dynamically imported module|Importing a module script failed|Failed to fetch|ChunkLoadError|error loading/i.test(m)
}

export function ProblemScreen({ problem }: { problem: SceneProblem }) {
  const reload = () => location.reload()
  return (
    <div className="scene-problem" role="alert">
      <div className="scene-problem__card">
        <div className="scene-problem__icon" aria-hidden>
          ✋
        </div>
        {problem === 'load' ? (
          <>
            <h2>Couldn't load the game</h2>
            <p>The connection dropped while the game was loading. Check your internet and try again.</p>
          </>
        ) : (
          <>
            <h2>3D graphics couldn't start</h2>
            <p>This browser couldn't turn on WebGL, which the game needs. Things that usually help:</p>
            <ul>
              <li>Update Chrome (or your browser) and try again.</li>
              <li>Turn off battery saver or data saver.</li>
              <li>Close other apps and tabs, then reload.</li>
              <li>Try a different browser, such as Chrome or Firefox.</li>
            </ul>
          </>
        )}
        <button className="btn btn--primary" onClick={reload}>
          Reload
        </button>
      </div>
    </div>
  )
}

export class SceneGuard extends Component<{ children: ReactNode }, { problem: SceneProblem | null }> {
  state: { problem: SceneProblem | null } = { problem: canUseWebGL() ? null : 'webgl' }

  static getDerivedStateFromError(err: unknown) {
    return { problem: isLoadError(err) ? 'load' : 'webgl' }
  }

  componentDidCatch(err: unknown) {
    console.error('3D view failed:', err)
    if (!isLoadError(err)) return
    // Usually an old page asking for files that an update replaced: one automatic reload fixes it.
    try {
      if (!sessionStorage.getItem(RELOADED_KEY)) {
        sessionStorage.setItem(RELOADED_KEY, '1')
        location.reload()
      }
    } catch {
      /* storage blocked: the Reload button is still there */
    }
  }

  render() {
    if (this.state.problem) return <ProblemScreen problem={this.state.problem} />
    return this.props.children
  }
}
