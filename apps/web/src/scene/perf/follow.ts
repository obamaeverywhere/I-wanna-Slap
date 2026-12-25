import { MathUtils } from 'three'

/** A jump longer than this in one frame is a new round or a new opponent, not walking. */
const TELEPORT = 0.6
const GLIDE = 14

/**
 * Follows a position exactly, and turns teleports into a short glide. Positions from the match are already
 * smooth between ticks, so filtering them again would only make the controls feel late.
 */
export class Follow {
  private last: number | null = null
  private offset = 0

  to(target: number, dt: number): number {
    if (this.last !== null && Math.abs(target - this.last) > TELEPORT) this.offset += this.last - target
    this.last = target
    this.offset = Math.abs(this.offset) < 1e-4 ? 0 : MathUtils.damp(this.offset, 0, GLIDE, dt)
    return target + this.offset
  }
}
