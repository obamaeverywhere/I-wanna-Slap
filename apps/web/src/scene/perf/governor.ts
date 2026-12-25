/**
 * Decides how sharp the picture may be so that a fight stays at 60 frames a second.
 *
 * Laptops start fast and slow down after some seconds, when they reach their power limit, so this keeps
 * watching the whole time. It steps down within about a second. It only steps back up outside fights, and
 * waits longer each time that turns out to be too much. Pure logic: Resolution.tsx feeds it frame times.
 */

/** Picture scale per level. Level 0 is full sharpness. */
export const LEVELS = [1, 0.86, 0.74, 0.64, 0.56] as const
export const LAST_LEVEL = LEVELS.length - 1

const WINDOW_MS = 500
/** A frame longer than this is a hidden tab or a one-off load, not the drawing speed. */
const HICCUP_MS = 250
const GOAL_FPS = 55
const GOOD_WINDOWS_TO_RAISE = 12
const MAX_RAISE_WAIT = 240

export class Governor {
  level: number
  private frames = 0
  private elapsed = 0
  private shortest = Infinity
  private longest = 0
  private bad = 0
  private good = 0
  private settle = 1
  private raiseWait = GOOD_WINDOWS_TO_RAISE
  private raised = false
  private goal = GOAL_FPS
  /** Speed and level before the current run of step-downs. */
  private from: { fps: number; level: number } | null = null
  /** Checking whether the lowest level was any use, by going back once. */
  private probe: { fps: number } | null = null
  private probed = false

  constructor(level = 0) {
    this.level = Math.min(LAST_LEVEL, Math.max(0, Math.round(level) || 0))
  }

  /** Feed one frame. Returns true when `level` changed. */
  frame(ms: number, mayRaise: boolean): boolean {
    if (ms <= 0) return false
    if (ms > HICCUP_MS) {
      this.restart()
      return false
    }
    this.frames++
    this.shortest = Math.min(this.shortest, ms)
    this.longest = Math.max(this.longest, ms)
    this.elapsed += ms
    if (this.elapsed < WINDOW_MS) return false
    const fps = (this.frames * 1000) / this.elapsed
    // Every frame the same length means a clock sets the pace; a struggling device is uneven.
    // Outside fights a wrong guess costs nothing, so there it accepts the wobble of a capped browser.
    const steady = this.longest < this.shortest * (mayRaise ? 1.7 : 1.25)
    this.restart()
    if (this.settle > 0) {
      this.settle-- // the window right after a change measures the change itself
      return false
    }
    return this.judge(fps, steady, mayRaise)
  }

  private restart() {
    this.frames = this.elapsed = this.longest = 0
    this.shortest = Infinity
  }

  private judge(fps: number, steady: boolean, mayRaise: boolean): boolean {
    if (this.probe) {
      const low = this.probe.fps
      this.probe = null
      if (fps < low * 0.92) return this.go(LAST_LEVEL) // the lower level did help
      // Something else sets the pace (a 30 or 50 Hz screen, the browser): keep the sharp picture.
      this.goal = Math.min(GOAL_FPS, fps * 0.8)
      return false
    }
    if (this.goal < GOAL_FPS && fps > this.goal * 1.7) this.goal = GOAL_FPS

    if (fps < this.goal) {
      this.good = 0
      if (++this.bad < 2) return false
      this.bad = 0
      if (this.raised) {
        this.raiseWait = Math.min(MAX_RAISE_WAIT, this.raiseWait * 2)
        this.raised = false
      }
      this.from ??= { fps, level: this.level }
      if (this.level < LAST_LEVEL) return this.go(this.level + (fps < this.goal * 0.75 ? 2 : 1))
      if (steady && !this.probed && this.from.level < LAST_LEVEL && fps < this.from.fps * 1.08) {
        this.probed = true
        this.probe = { fps }
        return this.go(this.from.level)
      }
      return false
    }
    this.bad = 0
    this.from = null
    if (this.level === 0 || !mayRaise) {
      this.good = 0
      return false
    }
    if (++this.good < this.raiseWait) return false
    this.raised = true
    return this.go(this.level - 1)
  }

  private go(level: number): boolean {
    this.good = 0
    this.settle = 1
    const next = Math.min(LAST_LEVEL, Math.max(0, level))
    if (next === this.level) return false
    this.level = next
    return true
  }
}
