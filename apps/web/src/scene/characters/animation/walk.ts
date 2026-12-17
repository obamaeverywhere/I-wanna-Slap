/**
 * Fighting-stance footwork, layered over the idle pose: one foot is planted and slides back under
 * the body at exactly the ground speed while the other lifts and steps, so feet do not skate.
 * Forward steps lean in; backward steps are shorter and lean away.
 */
import { MOVEMENT, TICK_RATE } from '@slap/shared'
import { RIG, type RigBones } from '../rig'
import { plantLegs } from './util'

/** Half of a step, in character-local units (foot travels from +HALF to -HALF under the hip). */
const HALF_STEP_FORWARD = 0.2
const HALF_STEP_BACK = 0.15
const LIFT = 0.11

export interface Walk {
  /** 0 = standing, 1 = full walk. */
  weight: number
  /** Cycle phase in [0, 1): each leg is planted for half of it. */
  phase: number
  /** +1 forward, -1 backward (kept while the weight fades out). */
  dir: 1 | -1
}

export const createWalk = (): Walk => ({ weight: 0, phase: 0, dir: 1 })

/** Foot path: planted for the first half (front to back), then lifted and swung forward again. */
function footZ(p: number): number {
  return p < 0.5 ? 1 - 4 * p : -Math.cos((p - 0.5) * 2 * Math.PI)
}
const footLift = (p: number) => (p < 0.5 ? 0 : Math.sin((p - 0.5) * 2 * Math.PI))

export function poseWalk(b: RigBones, w: Walk, dir: number, rootScale: number, dt: number) {
  const target = dir === 0 ? 0 : 1
  w.weight += (target - w.weight) * Math.min(1, dt * 14)
  if (dir !== 0) w.dir = dir > 0 ? 1 : -1
  if (w.weight < 0.01) {
    w.weight = 0
    if (dir === 0) return
  }
  const half = w.dir > 0 ? HALF_STEP_FORWARD : HALF_STEP_BACK
  const speed = ((w.dir > 0 ? MOVEMENT.forwardSpeed : MOVEMENT.backSpeed) * TICK_RATE) / rootScale
  // A planted foot covers 2 * half in half a cycle.
  w.phase = (w.phase + (speed * dt) / (4 * half)) % 1

  const k = w.weight
  const pL = w.phase
  const pR = (w.phase + 0.5) % 1
  const idleDrop = RIG.hipHeight - b.Hips.position.y
  const bounce = 0.025 * Math.cos(w.phase * 4 * Math.PI)
  const drop = idleDrop + (0.07 + bounce - idleDrop) * k
  plantLegs(b, drop, 0.03 * w.dir * k, 0, footZ(pL) * half * w.dir * k, footZ(pR) * half * w.dir * k)
  liftFoot(b.LeftUpLeg, b.LeftLeg, b.LeftFoot, footLift(pL) * LIFT * k)
  liftFoot(b.RightUpLeg, b.RightLeg, b.RightFoot, footLift(pR) * LIFT * k)

  b.Spine.rotation.x += (w.dir > 0 ? 0.1 : -0.09) * k
  b.Spine.rotation.y += 0.1 * Math.sin(w.phase * 2 * Math.PI) * k
  b.Spine.rotation.z += 0.03 * Math.sin(w.phase * 2 * Math.PI) * k
  b.Neck.rotation.x -= (w.dir > 0 ? 0.07 : -0.06) * k
}

/** Raises a planted foot by folding the knee (sole stays level). */
function liftFoot(up: { rotation: { x: number } }, knee: { rotation: { x: number } }, foot: { rotation: { x: number } }, lift: number) {
  if (lift <= 0) return
  const fold = lift * 4.2
  up.rotation.x -= fold * 0.5
  knee.rotation.x += fold
  foot.rotation.x -= fold * 0.5
}
