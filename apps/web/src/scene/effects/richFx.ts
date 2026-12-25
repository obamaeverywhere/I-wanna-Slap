/**
 * The costly extras on top of High: ambient shading in corners and creases, and mirror-like floors.
 * Only on computers with a separate graphics card: built-in graphics share one small power budget with the
 * processor, so there the extras would cost smooth movement. They are switched off for the rest of the visit
 * the first time the frame rate drops. Low never uses them.
 */
import { create } from 'zustand'
import { useGameStore } from '../../state/gameStore'

const isTouchDevice = () => window.matchMedia?.('(pointer: coarse)').matches === true
/** DEV only, for speed tests: `?plain` starts without the extras. */
const plain = () => import.meta.env.DEV && new URLSearchParams(window.location.search).has('plain')

/** Browsers may blur the name ("GeForce GTX 980, or similar"), which is still enough to tell. */
export const isStrongGpu = (name: string) => /nvidia|geforce|quadro|radeon (rx|pro)|apple m\d/i.test(name)

function gpuName(): string {
  try {
    const gl = document.createElement('canvas').getContext('webgl2')
    if (!gl) return ''
    const info = gl.getExtension('WEBGL_debug_renderer_info')
    const name = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER))
    gl.getExtension('WEBGL_lose_context')?.loseContext()
    return name
  } catch {
    return ''
  }
}

const useRichStore = create<{ allowed: boolean }>()(() => ({ allowed: !isTouchDevice() && !plain() && isStrongGpu(gpuName()) }))

export const useRichFx = (): boolean => {
  const high = useGameStore((s) => s.quality === 'high')
  const allowed = useRichStore((s) => s.allowed)
  return high && allowed
}

/** Turns the extras off. Returns false if they were off already, so the caller can try something else. */
export function dropRichFx(): boolean {
  if (!useRichStore.getState().allowed || useGameStore.getState().quality !== 'high') return false
  useRichStore.setState({ allowed: false })
  return true
}
