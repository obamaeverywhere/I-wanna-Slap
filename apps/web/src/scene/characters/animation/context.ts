/** Per-frame inputs shared by every pose module (one preallocated object per animator). */
import type { FighterAction, SlapPower } from '@slap/shared'
import type { RigBones } from '../rig'
import { createFaceRequest, type FaceRequest } from './face'

export type AnimAction = FighterAction | 'showcase'

export interface PoseCtx {
  b: RigBones
  /** Animator visual clock (seconds): loops, noise, breathing. */
  t: number
  /** Seconds since the action began, from the sim (frozen during hitstop). */
  at: number
  /** Visual seconds since the action began (keeps running during hitstop). */
  ev: number
  dt: number
  /** Slap side: +1 = character's left (+X), -1 = right (-X). */
  side: 1 | -1
  /** Sim facing (+1 = fighter 0 on the left). Used to turn faces toward the camera. */
  facing: 1 | -1
  power: SlapPower
  /** Distance to the opponent in character-local units (held from the moment a slap connects). */
  gap: number
  /** Feet height (world units) and velocity (units per tick). */
  y: number
  vx: number
  vy: number
  /** Action active before the current one, and how far into it we were. */
  prevAction: AnimAction
  prevAt: number
  /** Swing progress (see attack.ts) when the current action began. */
  swingFrom: number
  /** Swing progress written by attack poses (read when the next action starts). */
  swingU: number
  /** Which way the head snaps on the current hit (alternates for variety). */
  hitDir: 1 | -1
  /** Face request filled by the pose (null key = base expression). */
  face: FaceRequest
  /** Head/hand spring stiffness multiplier for this action (hit reactions want a stiff, wobbly spring). */
  springStiff: number
  springRatio: number
}

export function createPoseCtx(b: RigBones): PoseCtx {
  return {
    b,
    t: 0,
    at: 0,
    ev: 0,
    dt: 0,
    side: -1,
    facing: 1,
    power: 'quick',
    gap: 0,
    y: 0,
    vx: 0,
    vy: 0,
    prevAction: 'showcase',
    prevAt: 0,
    swingFrom: -1,
    swingU: -1,
    hitDir: -1,
    face: createFaceRequest(),
    springStiff: 1,
    springRatio: 0.55,
  }
}

/**
 * Piecewise-linear lookup in a key table sampled at u = -1, 0, 1, 2 ... (linear so a fast swing
 * keeps its speed through the keys; easing is applied to u itself).
 */
export function sampleKeys(keys: readonly number[], u: number) {
  const x = u + 1
  const last = keys.length - 1
  const c = x <= 0 ? 0 : x >= last ? last : x
  const i = Math.min(last - 1, Math.floor(c))
  return keys[i]! + (keys[i + 1]! - keys[i]!) * (c - i)
}
