import { MathUtils } from 'three'
import type { Expression, Handedness } from './types'
import { RIG, type RigBones } from './rig'

/** Per-character mutable animation state (kept outside React to avoid re-renders). */
export interface IdleState {
  nextBlinkAt: number
  blinkStart: number
  nextSaccadeAt: number
  lookX: number
  lookY: number
  targetLookX: number
  targetLookY: number
}

export function createIdleState(): IdleState {
  return {
    nextBlinkAt: 1 + Math.random() * 2,
    blinkStart: -10,
    nextSaccadeAt: 0.5,
    lookX: 0,
    lookY: 0,
    targetLookX: 0,
    targetLookY: 0,
  }
}

interface FacePose {
  browY: [number, number]
  browRot: [number, number]
  mouth: 'smile' | 'frown' | 'open'
  mouthTilt: number
}

/** Expression → face pose. Rotation signs are for the character's left/right brow. */
const FACE_POSES: Record<Expression, FacePose> = {
  neutral: { browY: [0, 0], browRot: [0, 0], mouth: 'smile', mouthTilt: 0 },
  smug: { browY: [0.035, -0.01], browRot: [0.15, 0.2], mouth: 'smile', mouthTilt: 0.28 },
  angry: { browY: [-0.015, -0.015], browRot: [0.38, -0.38], mouth: 'frown', mouthTilt: 0 },
  shocked: { browY: [0.05, 0.05], browRot: [-0.1, 0.1], mouth: 'open', mouthTilt: 0 },
}

const BLINK_DURATION = 0.14
const BOB_SPEED = 4.2 // rad/s: a swaggering ~0.67 Hz bounce
const LEG_LENGTH = RIG.thigh + RIG.shin

/**
 * Procedural idle: a loose "ready to slap" stance with knee bounce,
 * breathing, a twitchy raised slap hand, blinking and eye darts.
 *
 * @param t   elapsed time in seconds (already phase-offset)
 * @param dt  frame delta in seconds
 */
export function updateIdle(
  b: RigBones,
  s: IdleState,
  t: number,
  dt: number,
  handedness: Handedness,
  expression: Expression,
) {
  const bob = Math.sin(t * BOB_SPEED)
  const crouch = 0.5 + 0.5 * bob

  // --- Legs: solve the knee angle so the feet stay planted while the hips bob.
  const drop = 0.035 + 0.035 * crouch
  const a = Math.acos(MathUtils.clamp((LEG_LENGTH - drop) / LEG_LENGTH, -1, 1))
  b.Hips.position.y = RIG.hipHeight - drop
  for (const [up, knee, foot, side] of [
    [b.LeftUpLeg, b.LeftLeg, b.LeftFoot, 1],
    [b.RightUpLeg, b.RightLeg, b.RightFoot, -1],
  ] as const) {
    up.rotation.set(-a, 0, side * 0.05)
    knee.rotation.set(2 * a, 0, 0)
    foot.rotation.set(-a, 0, -side * 0.05)
  }

  // --- Torso: forward lean, weight-shift sway, breathing.
  b.Spine.rotation.set(0.07 + 0.02 * bob, 0.06 * Math.sin(t * 0.9), 0.035 * Math.sin(t * BOB_SPEED * 0.5))
  const breath = 1 + 0.018 * Math.sin(t * 1.7)
  b.Chest.scale.set(breath, 1 + 0.008 * Math.sin(t * 1.7), breath)

  // --- Head: counter the bob so the eyes stay steady, plus a lazy tilt.
  b.Neck.rotation.set(-0.06 - 0.025 * bob, 0, 0)
  b.Head.rotation.set(0.02 * Math.sin(t * 0.8 + 1), 0.1 * Math.sin(t * 0.55), 0.06 * Math.sin(t * 0.43))

  // --- Arms. side: +1 = character's left (+X), -1 = character's right (-X).
  const slapSide = handedness === 'left' ? 1 : -1
  const arms = [
    [b.LeftArm, b.LeftForeArm, b.LeftHand, 1],
    [b.RightArm, b.RightForeArm, b.RightHand, -1],
  ] as const
  for (const [shoulder, fore, hand, side] of arms) {
    if (side === slapSide) {
      // Raised, wound-up slapping hand with an impatient wrist waggle.
      shoulder.rotation.set(0.1 + 0.05 * bob, 0, side * (1.15 + 0.05 * Math.sin(t * 2.1)))
      fore.rotation.set(-0.25, 0, side * (2.05 + 0.08 * Math.sin(t * 2.1 + 0.6)))
      hand.rotation.set(0.15 * Math.sin(t * 6.5), 0, side * 0.25 * Math.sin(t * 3.3))
    } else {
      // Guard hand held loosely in front.
      shoulder.rotation.set(-0.55 + 0.04 * bob, 0, side * 0.32)
      fore.rotation.set(-1.25 + 0.06 * Math.sin(t * 1.3), 0, 0)
      hand.rotation.set(1.1, -side * 0.5, 0)
    }
  }

  // --- Blink.
  if (t >= s.nextBlinkAt) {
    s.blinkStart = t
    // Occasional double-blink for life.
    s.nextBlinkAt = t + (Math.random() < 0.2 ? 0.28 : 2 + Math.random() * 3.5)
  }
  const bp = (t - s.blinkStart) / BLINK_DURATION
  const lid = bp >= 0 && bp <= 1 ? 1 - Math.sin(bp * Math.PI) * 0.92 : 1
  b.LeftEye.scale.y = lid
  b.RightEye.scale.y = lid

  // --- Eye darts (saccades) with fast easing toward a new target.
  if (t >= s.nextSaccadeAt) {
    s.targetLookX = (Math.random() - 0.5) * 0.024
    s.targetLookY = (Math.random() - 0.5) * 0.016
    s.nextSaccadeAt = t + 0.6 + Math.random() * 2.2
  }
  s.lookX = MathUtils.damp(s.lookX, s.targetLookX, 25, dt)
  s.lookY = MathUtils.damp(s.lookY, s.targetLookY, 25, dt)
  b.LeftLook.position.set(s.lookX, s.lookY, 0)
  b.RightLook.position.set(s.lookX, s.lookY, 0)

  // --- Face expression, eased so future expression changes blend smoothly.
  const pose = FACE_POSES[expression]
  const k = 10
  b.LeftBrow.position.y = MathUtils.damp(b.LeftBrow.position.y, 0.165 + pose.browY[0], k, dt)
  b.RightBrow.position.y = MathUtils.damp(b.RightBrow.position.y, 0.165 + pose.browY[1], k, dt)
  b.LeftBrow.rotation.z = MathUtils.damp(b.LeftBrow.rotation.z, pose.browRot[0], k, dt)
  b.RightBrow.rotation.z = MathUtils.damp(b.RightBrow.rotation.z, pose.browRot[1], k, dt)
  b.MouthSmile.visible = pose.mouth === 'smile'
  b.MouthFrown.visible = pose.mouth === 'frown'
  b.MouthOpen.visible = pose.mouth === 'open'
  b.MouthSmile.rotation.z = Math.PI + pose.mouthTilt
  b.MouthSmile.position.x = pose.mouthTilt * 0.1
}
