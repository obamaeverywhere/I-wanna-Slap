/**
 * Runs the match step right before the 3D scene is drawn, so what you see is never a frame old.
 * The scene calls stepMatchClock() first thing in its frame. The driver also asks for its own animation
 * frames, so the match keeps going if the 3D view is loading or being rebuilt; a second call in the same
 * frame has the same time and changes nothing.
 */
let step: ((now: number) => void) | null = null

/** Time of the current animation frame: the same value requestAnimationFrame passes. */
const frameTime = () => (typeof document.timeline?.currentTime === 'number' ? document.timeline.currentTime : performance.now())

export function stepMatchClock(): void {
  step?.(frameTime())
}

/** Starts calling `fn` once per frame. Returns the stop function. */
export function runMatchClock(fn: (now: number) => void): () => void {
  let raf = 0
  let last = -Infinity
  const once = (now: number) => {
    if (now <= last) return
    last = now
    fn(now)
  }
  const loop = (now: number) => {
    raf = requestAnimationFrame(loop)
    once(now)
  }
  raf = requestAnimationFrame(loop)
  step = once
  return () => {
    cancelAnimationFrame(raf)
    if (step === once) step = null
  }
}
