/**
 * Defensive poses: block (held guard), blockstun (guard jolted back) and dodge (lean-back sway).
 * Timing: blockstun over BLOCK.blockstun, dodge envelope keyed to DODGE.invulnStart/End/duration.
 */
import type { PoseCtx } from './context'
import { STANCE_GUARD_ARM, STANCE_SLAP_ARM } from './idle'
import { blockstunSec, dodgeInvulnEndSec, dodgeInvulnStartSec, dodgeSec } from './timing'
import { applyArm, armPose, easeOutBack, mixArm, plantLegs, prog, smooth, wobble } from './util'

// Both forearms up in front of the face, palms out, elbows tucked.
const GUARD_NEAR = armPose(-1.0, 0, -0.08, -1.95, 0, 0.12, 0.35, 0, 0.1)
const GUARD_FAR = armPose(-1.15, 0, -0.18, -1.75, 0, 0.15, 0.35, 0, 0.1)
// Dodge: arms flung out and back for balance.
const DODGE_ARM = armPose(0.75, 0, 1.0, -0.5, 0, 0.5, 0.2, 0, 0.3)

const arm = armPose(0, 0, 0, 0, 0, 0, 0, 0, 0)

/** Shared guard pose. `jolt` (signed) pushes the guard and torso back, `t` drives tension tremble. */
function poseGuard(c: PoseCtx, jolt: number) {
  const { b, side, t } = c
  const shiver = 0.012 * Math.sin(t * 23)
  const j = jolt
  b.Spine.rotation.set(0.24 - 0.38 * j, side * 0.08, 0)
  b.Chest.rotation.set(0.12 - 0.12 * j, 0, 0)
  b.Neck.rotation.set(0.12 - 0.15 * j, 0, 0)
  // Chin tucked but eyes peeking over the forearms.
  b.Head.rotation.set(-0.2 - 0.25 * j, 0, 0.05 * j)
  plantLegs(b, 0.12 + 0.04 * Math.max(0, j), -0.03 - 0.06 * Math.max(0, j), 0, 0.04, -0.04)
  // The slap arm guards slightly in front of the other one so the silhouette reads as two arms.
  arm.set(GUARD_NEAR)
  arm[3] -= 0.25 * j
  arm[0] += 0.2 * j + shiver
  applyArm(b, side, arm)
  arm.set(GUARD_FAR)
  arm[3] -= 0.25 * j
  arm[0] += 0.2 * j - shiver
  applyArm(b, (-side) as 1 | -1, arm)
  b.Chest.scale.set(1.02, 0.97, 1.02) // hunched
}

export function poseBlock(c: PoseCtx) {
  poseGuard(c, 0)
  c.face.key = 'wince'
}

export function poseBlockstun(c: PoseCtx) {
  const B = blockstunSec()
  // Starts at the peak (the frame the slap lands), rings out, fully settled by the end.
  // Not scaled by power: the sim does not overwrite slapPower on a block (only on a hit), so the
  // view's slapPower here is the defender's own last slap.
  const j = wobble(c.at, 22, 9) * (1 - smooth(prog(c.at, B * 0.5, B)))
  poseGuard(c, j)
  c.face.key = c.at < B * 0.6 ? 'ow' : 'wince'
  c.springStiff = 2
  c.springRatio = 0.3
}

export function poseDodge(c: PoseCtx) {
  const { b, side, at } = c
  const D = dodgeSec()
  const inStart = Math.max(0.05, dodgeInvulnStartSec())
  const inEnd = dodgeInvulnEndSec()
  // Fully leaned back by the first invulnerable tick, hold through the window, then come back.
  let e: number
  if (at < inStart) e = easeOutBack(at / inStart, 1.4)
  else if (at < inEnd) e = 1 + 0.04 * Math.sin((at - inStart) * 18)
  else e = 1 - smooth(prog(at, inEnd, D))

  b.Spine.rotation.set(0.07 - 0.62 * e, side * 0.12 * e, -side * 0.2 * e)
  b.Chest.rotation.set(-0.25 * e, 0, -side * 0.06 * e)
  // Head counter-tilts so the eyes stay on the slap whizzing past.
  b.Neck.rotation.set(0.15 * e, 0, 0)
  b.Head.rotation.set(0.2 * e, -side * 0.1 * e, side * 0.1 * e)
  // Knees bend and hips go forward (limbo) to balance the lean.
  plantLegs(b, 0.05 + 0.16 * e, 0.08 * e, side * 0.04 * e, -0.06 * e, 0.06 * e)

  mixArm(arm, STANCE_SLAP_ARM, DODGE_ARM, Math.min(1, e))
  applyArm(b, side, arm)
  mixArm(arm, STANCE_GUARD_ARM, DODGE_ARM, Math.min(1, e))
  arm[2] += 0.2 * e
  applyArm(b, (-side) as 1 | -1, arm)
  c.face.key = at < inEnd ? 'whoa' : 'smug'
}
