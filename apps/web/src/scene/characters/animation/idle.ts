/**
 * Procedural idle stance (body only; the face layer runs separately in face.ts):
 * a loose "ready to slap" stance with knee bounce, breathing, a twitchy raised slap hand and a
 * loose guard hand. Used for the menu/creator showcase and for 'idle' in a match.
 *
 * Arm conventions: see util.ts (poses authored for the left arm, mirrored for the right).
 */
import { MathUtils } from 'three'
import { RIG, type RigBones } from '../rig'
import { applyArm, armPose } from './util'

const BOB_SPEED = 4.2 // rad/s: a swaggering ~0.67 Hz bounce
const LEG_LENGTH = RIG.thigh + RIG.shin

/** Static stance keys other actions blend toward (match the idle at bob = 0). */
export const STANCE_SLAP_ARM = armPose(0.1, 0, 1.15, -0.25, 0, 2.05, 0, 0, 0)
export const STANCE_GUARD_ARM = armPose(-0.55, 0, 0.32, -1.25, 0, 0, 1.1, -0.5, 0)

const scratch = armPose(0, 0, 0, 0, 0, 0, 0, 0, 0)

/**
 * @param t     visual time in seconds (phase-offset)
 * @param side  slap side: +1 = character's left (+X), -1 = right
 */
export function poseIdle(b: RigBones, t: number, side: 1 | -1) {
  const bob = Math.sin(t * BOB_SPEED)
  const crouch = 0.5 + 0.5 * bob

  // --- Legs: solve the knee angle so the feet stay planted while the hips bob.
  const drop = 0.035 + 0.035 * crouch
  const a = Math.acos(MathUtils.clamp((LEG_LENGTH - drop) / LEG_LENGTH, -1, 1))
  b.Hips.position.y = RIG.hipHeight - drop
  b.LeftUpLeg.rotation.set(-a, 0, 0.05)
  b.LeftLeg.rotation.set(2 * a, 0, 0)
  b.LeftFoot.rotation.set(-a, 0, -0.05)
  b.RightUpLeg.rotation.set(-a, 0, -0.05)
  b.RightLeg.rotation.set(2 * a, 0, 0)
  b.RightFoot.rotation.set(-a, 0, 0.05)

  // --- Torso: forward lean, weight-shift sway, breathing.
  b.Spine.rotation.set(0.07 + 0.02 * bob, 0.06 * Math.sin(t * 0.9), 0.035 * Math.sin(t * BOB_SPEED * 0.5))
  const breath = 1 + 0.018 * Math.sin(t * 1.7)
  b.Chest.scale.set(breath, 1 + 0.008 * Math.sin(t * 1.7), breath)

  // --- Head: counter the bob so the eyes stay steady, plus a lazy tilt.
  b.Neck.rotation.set(-0.06 - 0.025 * bob, 0, 0)
  b.Head.rotation.set(0.02 * Math.sin(t * 0.8 + 1), 0.1 * Math.sin(t * 0.55), 0.06 * Math.sin(t * 0.43))

  // --- Slap arm: raised and wound up, with an impatient wrist waggle.
  const s = scratch
  s.set(STANCE_SLAP_ARM)
  s[0] += 0.05 * bob
  s[2] += 0.05 * Math.sin(t * 2.1)
  s[5] += 0.08 * Math.sin(t * 2.1 + 0.6)
  s[6] = 0.15 * Math.sin(t * 6.5)
  s[8] = 0.25 * Math.sin(t * 3.3)
  applyArm(b, side, s)

  // --- Guard arm: held loosely in front.
  s.set(STANCE_GUARD_ARM)
  s[0] += 0.04 * bob
  s[3] += 0.06 * Math.sin(t * 1.3)
  applyArm(b, (-side) as 1 | -1, s)
}
