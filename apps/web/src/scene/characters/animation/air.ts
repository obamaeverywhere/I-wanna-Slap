/**
 * Airborne poses. A straight jump tucks at the peak; a diagonal jump adds a full somersault in the
 * direction of travel. Air slaps reuse the normal swing (attack.ts) with these legs and a downward lean.
 */
import { JUMP } from '@slap/shared'
import { RIG } from '../rig'
import type { PoseCtx } from './context'
import { STANCE_GUARD_ARM, STANCE_SLAP_ARM } from './idle'
import { applyArm, armPose, clamp01, mixArm, plantLegs, prog, smooth } from './util'

const AIR_ARM = armPose(0.2, 0, 1.75, -0.3, 0, 0.5, 0.2, 0, 0.3)
const TUCK_ARM = armPose(-0.8, 0, 0.45, -1.5, 0, 0, 0.3, 0, 0)
const arm = armPose(0, 0, 0, 0, 0, 0, 0, 0, 0)
const FLIP_START = 0.1
const FLIP_END = 0.66

/** 0 at takeoff and landing speed, 1 at the peak. */
const tuckAmount = (vy: number) => clamp01(1 - (vy / JUMP.takeoffSpeed) ** 2)

/** Replaces the planted legs with hanging / tucked ones. */
export function airLegs(c: PoseCtx, tuck: number) {
  const { b, side } = c
  const lead = side === 1 ? 'Right' : 'Left' // the leg opposite the slap arm leads
  const trail = side === 1 ? 'Left' : 'Right'
  b[`${lead}UpLeg`].rotation.set(-0.5 - 1.2 * tuck, 0, 0)
  b[`${lead}Leg`].rotation.set(0.7 + 1.1 * tuck, 0, 0)
  b[`${lead}Foot`].rotation.set(0.35, 0, 0)
  b[`${trail}UpLeg`].rotation.set(0.1 - 1.1 * tuck, 0, 0)
  b[`${trail}Leg`].rotation.set(0.6 + 1.3 * tuck, 0, 0)
  b[`${trail}Foot`].rotation.set(0.5, 0, 0)
}

export function poseJump(c: PoseCtx) {
  const { b, side } = c
  const tuck = tuckAmount(c.vy)
  const drift = c.vx * c.facing // + forward, - backward
  const flipping = Math.abs(drift) > 0.01
  const spin = flipping ? smooth(prog(c.at, FLIP_START, FLIP_END)) : 0

  b.Hips.position.set(0, RIG.hipHeight, 0)
  b.Hips.rotation.set(spin * Math.PI * 2 * Math.sign(drift), 0, 0)
  b.Spine.rotation.set(flipping ? 0.15 + 0.5 * tuck : 0.1 + 0.12 * tuck, 0, 0)
  b.Neck.rotation.set(flipping ? 0.25 * tuck : -0.1, 0, 0)
  airLegs(c, flipping ? tuck : tuck * 0.6)

  const high = flipping ? TUCK_ARM : AIR_ARM
  const k = smooth(c.at / 0.14)
  applyArm(b, side, mixArm(arm, STANCE_SLAP_ARM, high, k))
  applyArm(b, (-side) as 1 | -1, mixArm(arm, STANCE_GUARD_ARM, high, k))
  c.face.key = c.vy > 0 ? 'whoa' : 'determined'
}

/** Layered over an attack or hit pose while off the ground. */
export function poseAirborneLayer(c: PoseCtx, attacking: boolean) {
  airLegs(c, 0.45 * tuckAmount(c.vy) + 0.15)
  // Lean down into a target that is below.
  if (attacking) c.b.Spine.rotation.x += Math.min(0.5, c.y * 0.45) * clamp01(c.swingU + 1)
}

/** Knees soak up the landing: `k` is 1 at touchdown, 0 when recovered. */
export function poseLanding(c: PoseCtx, k: number) {
  const drop = RIG.hipHeight - c.b.Hips.position.y
  plantLegs(c.b, drop + 0.2 * k, c.b.Hips.position.z, c.b.Hips.position.x)
  c.b.Spine.rotation.x += 0.25 * k
}
