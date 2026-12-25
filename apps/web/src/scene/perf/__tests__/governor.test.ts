import { describe, expect, it } from 'vitest'
import { Governor, LAST_LEVEL } from '../governor'

/** Plays `seconds` at the speed `fpsAt(level)` gives. */
function play(g: Governor, seconds: number, fpsAt: (level: number) => number, mayRaise = false) {
  const seen: number[] = [g.level]
  for (let ms = 0; ms < seconds * 1000; ) {
    const dt = 1000 / fpsAt(g.level)
    ms += dt
    if (g.frame(dt, mayRaise)) seen.push(g.level)
  }
  return seen
}

describe('Governor', () => {
  it('leaves a fast device alone', () => {
    expect(play(new Governor(), 60, () => 60)).toEqual([0])
  })

  it('steps down within two seconds when the laptop slows down, and stops once it is smooth', () => {
    const g = new Governor()
    play(g, 10, () => 60)
    play(g, 2, (l) => 45 + l * 8)
    expect(g.level).toBeGreaterThan(0)
    play(g, 20, (l) => Math.min(60, 45 + l * 8))
    expect(g.level).toBe(2)
  })

  it('never raises sharpness during a fight', () => {
    const g = new Governor(3)
    expect(play(g, 60, () => 60, false)).toEqual([3])
  })

  it('raises it outside fights, and waits longer after a raise that was too much', () => {
    const g = new Governor(2)
    const changes = play(g, 60, (l) => (l >= 2 ? 60 : 45), true)
    expect(changes.length).toBeGreaterThan(1)
    expect(changes.length).toBeLessThan(9) // without the longer waits it would flip every 7 seconds
  })

  it('keeps full sharpness on a 30 Hz or 50 Hz screen, where lowering it cannot help', () => {
    for (const hz of [30, 50]) {
      const g = new Governor()
      play(g, 20, () => hz)
      expect(g.level).toBe(0)
      expect(play(g, 60, () => hz)).toEqual([0])
    }
  })

  it('gets back to full sharpness in the menu of a browser that wobbles around 30, and stays there', () => {
    const g = new Governor()
    let n = 0
    const wobble = [33, 27, 41, 30, 36, 26, 38, 32, 34, 28, 29, 33, 40, 31]
    const run = (frames: number, fight: boolean) => {
      for (let i = 0; i < frames; i++) g.frame(wobble[n++ % wobble.length]!, !fight)
    }
    run(600, false)
    expect(g.level).toBe(0)
    run(1500, true)
    expect(g.level).toBe(0)
  })

  it('stays low when full sharpness really is slower', () => {
    const g = new Governor()
    let hot = false
    // The device slows down while it is being lowered, so the lowest level looks useless at first.
    play(g, 3, () => 45)
    hot = true
    play(g, 20, (l) => (hot ? 25 + l * 5 : 45))
    expect(g.level).toBe(LAST_LEVEL)
  })

  it('never goes back to full sharpness mid-fight on a hot laptop with uneven frames', () => {
    const g = new Governor()
    const seen: number[] = []
    for (let i = 0; i < 1500; i++) if (g.frame(i % 3 ? 22 : 40, false)) seen.push(g.level)
    expect(seen.at(-1)).toBe(LAST_LEVEL)
    expect(seen).toEqual([...seen].sort())
  })

  it('ignores one-off hiccups and bad saved values', () => {
    const g = new Governor(Number.NaN)
    expect(g.level).toBe(0)
    for (let i = 0; i < 50; i++) expect(g.frame(900, true)).toBe(false)
  })
})
