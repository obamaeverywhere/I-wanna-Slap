/**
 * Attack poses: windup -> (slap) -> recover.
 *
 * The whole slap is one parametric swing u:
 *   u = -1  stance (idle)          u = 0  cocked (windup end)
 *   u =  1  contact (hand at the opponent's cheek)
 *   u =  2  follow-through across the body
 *   u =  3  overextended whiff (arm wrapped round, body over-rotated)
 * Arms, torso twist, lean and hips are key tables over u, so every phase is the same arc.
 *
 * Aim: reach in the sim is longer than the arm, so the strike steps in (see lungeFor) by exactly what is
 * missing for the palm to meet the cheek at the current distance, and steps back out on the settle.
 *
 * Timing (see timing.ts):
 *  - windup: u -1 -> 0 over SLAP[p].windup (heavy: bigger coil, aim arm, power tremble)
 *  - recover entered from windup = the slap CONNECTED (hit or block): a 50 ms visual swing-in to
 *    contact (runs during hitstop while actionTime is frozen at 0, so the frozen frame is the
 *    contact pose), then a short follow-through and a settle back to the stance by SLAP[p].recover.
 *  - slap = WHIFF: u 0 -> 2 across the active window, then 2 -> 3 overextended stumble.
 *  - recover entered from an overextended slap: off-balance wobble back to the stance.
 */
import type { PoseCtx } from './context'
import { sampleKeys } from './context'
import { STANCE_GUARD_ARM, STANCE_SLAP_ARM } from './idle'
import { activeSec, overextendSec, recoverSec, windupSec } from './timing'
import {
  applyArm,
  armPose,
  easeOut,
  easeOutBack,
  easeOutCubic,
  mixArm,
  plantLegs,
  prog,
  sampleArmKeys,
  smooth,
  type ArmPose,
} from './util'

/* ---------------- Key tables (left-arm authored; u = -1 .. 3) ---------------- */

// Slap arm: [shoulder xyz, forearm xyz, hand xyz]
const ARM_COCK_QUICK = armPose(0, 0.6, 2.0, 0, 0, 0.9, 0.2, 0, 0.4)
const ARM_COCK_HEAVY = armPose(0, 1.0, 2.6, 0, 0, 0.5, 0.3, 0, 0.6)
const ARM_CONTACT = armPose(-0.75, -1.4, 2.1, 0, 0, 0.1, 0, 0, -0.25)
const ARM_FOLLOW = armPose(0.35, -2.1, 1.45, -0.5, 0, 0.6, 0, 0, -0.45)
const ARM_OVER = armPose(0.6, -2.5, 0.7, -0.8, 0, 1.0, 0, 0, -0.6)
const SLAP_KEYS_QUICK: readonly ArmPose[] = [STANCE_SLAP_ARM, ARM_COCK_QUICK, ARM_CONTACT, ARM_FOLLOW, ARM_OVER]
const SLAP_KEYS_HEAVY: readonly ArmPose[] = [STANCE_SLAP_ARM, ARM_COCK_HEAVY, ARM_CONTACT, ARM_FOLLOW, ARM_OVER]

// Off arm: tucked guard -> (heavy) aims at the target -> pulled back as a counterweight -> flailing.
const OFF_COCK_QUICK = armPose(-0.9, 0, 0.3, -1.1, 0, 0, 0.6, -0.3, 0)
const OFF_COCK_HEAVY = armPose(-1.45, 0, 0.12, -0.15, 0, 0, -0.2, 0, 0.2)
const OFF_CONTACT = armPose(0.35, 0, 0.45, -1.5, 0, 0, 0.6, -0.4, 0)
const OFF_FOLLOW = armPose(0.55, 0, 0.6, -1.3, 0, 0, 0.5, -0.4, 0)
const OFF_OVER = armPose(0.7, 0, 1.6, -0.6, 0, 0.6, 0.3, 0, 0.4)
const OFF_KEYS_QUICK: readonly ArmPose[] = [STANCE_GUARD_ARM, OFF_COCK_QUICK, OFF_CONTACT, OFF_FOLLOW, OFF_OVER]
const OFF_KEYS_HEAVY: readonly ArmPose[] = [STANCE_GUARD_ARM, OFF_COCK_HEAVY, OFF_CONTACT, OFF_FOLLOW, OFF_OVER]

//                        stance  cock   contact follow  over
const TWIST_QUICK = [0, 0.45, -0.4, -0.75, -1.05] // Spine yaw toward the slap side (+ = slap shoulder back)
const TWIST_HEAVY = [0, 1.0, -0.45, -0.8, -1.1]
const LEAN_QUICK = [0.07, -0.06, 0.24, 0.3, 0.42] // Spine pitch (+ forward)
const LEAN_HEAVY = [0.07, -0.26, 0.28, 0.32, 0.45]
const DROP_QUICK = [0.05, 0.07, 0.08, 0.08, 0.1] // hips sink (knees bend)
const DROP_HEAVY = [0.05, 0.15, 0.1, 0.09, 0.12]
const HIPZ_QUICK = [0, -0.05, 0.13, 0.14, 0.17] // weight shift back -> lunge forward
const HIPZ_HEAVY = [0, -0.12, 0.15, 0.15, 0.18]
const BEND_QUICK = [0, 0.1, -0.06, -0.1, -0.12] // Spine side bend (+ away from slap arm)
const BEND_HEAVY = [0, 0.2, -0.08, -0.12, -0.14]

/** Distance (local units) at which the contact pose already puts the palm on the cheek without a step. */
export const CONTACT_DISTANCE = 1.2
/** Longest step-in: the sim's full reach for an average-height character, plus a little for short ones. */
const MAX_LUNGE = 0.6
export const lungeFor = (gap: number) => Math.min(MAX_LUNGE, Math.max(-0.15, gap - CONTACT_DISTANCE))

const arm = armPose(0, 0, 0, 0, 0, 0, 0, 0, 0)
const off = armPose(0, 0, 0, 0, 0, 0, 0, 0, 0)

interface SwingExtras {
  /** 0..1 blend from heavy keys (1) to quick keys (0). */
  heavy: number
  /** 0..1 smear stretch on the slap forearm/hand. */
  smear: number
  /** 0..1 blend of the swing pose toward the stance (recover settle). */
  settle: number
  /** Extra stumble (whiff). */
  stumble: number
  /** Tremble amplitude (heavy windup hold). */
  tremble: number
}

const ex: SwingExtras = { heavy: 0, smear: 0, settle: 0, stumble: 0, tremble: 0 }

function resetExtras(heavy: boolean) {
  ex.heavy = heavy ? 1 : 0
  ex.smear = 0
  ex.settle = 0
  ex.stumble = 0
  ex.tremble = 0
}

const pick = (h: number, q: readonly number[], hv: readonly number[], u: number) => {
  const a = sampleKeys(q, u)
  return h > 0 ? a + (sampleKeys(hv, u) - a) * h : a
}

/** Poses the whole body at swing progress u. */
function poseSwing(c: PoseCtx, u: number) {
  const { b, side, t } = c
  const h = ex.heavy
  const keep = 1 - ex.settle

  // --- Torso: twist into the slap, lean, side bend. Spine.y = side * twist moves the slap shoulder back.
  const twist = pick(h, TWIST_QUICK, TWIST_HEAVY, u) * keep
  const lean = pick(h, LEAN_QUICK, LEAN_HEAVY, u) * keep + 0.07 * ex.settle + 0.12 * ex.stumble
  const bend = pick(h, BEND_QUICK, BEND_HEAVY, u) * keep
  const tr = ex.tremble * Math.sin(t * 71)
  b.Spine.rotation.set(lean, side * twist * 0.65, side * bend + tr * 0.4)
  b.Chest.rotation.set(0, side * twist * 0.35, 0)

  // --- Head: counter-rotate to keep the eyes on the target, but let it be dragged with the swing.
  const follow = u > 1 ? Math.min(1, u - 1) * 0.35 : 0
  b.Neck.rotation.set(-0.06 - lean * 0.4, -side * twist * 0.35, 0)
  b.Head.rotation.set(-0.05 * keep, -side * twist * (0.45 - follow), -side * bend * 0.6)

  // --- Legs: weight shift back on the coil, forward on the strike; the far foot steps on a whiff.
  const drop = pick(h, DROP_QUICK, DROP_HEAVY, u) * keep + 0.05 * ex.settle
  const lunge = lungeFor(c.gap) * smooth(u) * keep
  const hipZ = pick(h, HIPZ_QUICK, HIPZ_HEAVY, u) * keep + 0.06 * ex.stumble + lunge
  // The far foot steps to the target; the near foot is dragged along so the back leg never overstretches.
  const front = 0.22 * ex.stumble + lunge * 1.35
  const back = lunge * 0.45
  plantLegs(b, drop + lunge * 0.12, hipZ, -side * 0.03 * twist, side === 1 ? back : front, side === 1 ? front : back)

  // --- Arms.
  sampleArmKeys(arm, SLAP_KEYS_QUICK, u + 1)
  sampleArmKeys(off, OFF_KEYS_QUICK, u + 1)
  if (h > 0) {
    // Heavy keys differ only in the cock pose; mix by weight.
    const ha = sampleArmKeys(scratchA, SLAP_KEYS_HEAVY, u + 1)
    const ho = sampleArmKeys(scratchB, OFF_KEYS_HEAVY, u + 1)
    mixArm(arm, arm, ha, h)
    mixArm(off, off, ho, h)
  }
  if (ex.settle > 0) {
    mixArm(arm, arm, STANCE_SLAP_ARM, ex.settle)
    mixArm(off, off, STANCE_GUARD_ARM, ex.settle)
  }
  if (ex.tremble > 0) {
    arm[2] += tr * 0.6
    arm[5] += tr * 0.8
    arm[8] += tr
  }
  if (ex.stumble > 0) {
    // Counterweight arm windmills for balance.
    off[0] += -0.9 * ex.stumble * Math.sin(t * 13)
    off[2] += 0.5 * ex.stumble
  }
  applyArm(b, side, arm)
  applyArm(b, (-side) as 1 | -1, off)

  // --- Smear: rubber-hose stretch of the slap forearm and a blurred, stretched palm.
  if (ex.smear > 0.001) {
    const fore = side === 1 ? b.LeftForeArm : b.RightForeArm
    const hand = side === 1 ? b.LeftHand : b.RightHand
    fore.scale.set(1 - 0.12 * ex.smear, 1 + 0.3 * ex.smear, 1 - 0.12 * ex.smear)
    hand.scale.set(1 + 0.12 * ex.smear, 1 + 0.25 * ex.smear, 1 + 2.4 * ex.smear)
  }
  c.swingU = u
}

const scratchA = armPose(0, 0, 0, 0, 0, 0, 0, 0, 0)
const scratchB = armPose(0, 0, 0, 0, 0, 0, 0, 0, 0)

/* ---------------- Actions ---------------- */

export function poseWindup(c: PoseCtx) {
  const heavy = c.power === 'heavy'
  const W = windupSec(c.power)
  const p = prog(c.at, 0, W)
  resetExtras(heavy)
  let u: number
  if (heavy) {
    // Big readable telegraph: pull back to the cock over 65% of the windup with overshoot,
    // then keep coiling slightly and tremble with power until release.
    u = -1 + easeOutBack(p / 0.65, 1.2) + 0.08 * smooth((p - 0.65) / 0.35)
    ex.tremble = 0.025 * smooth((p - 0.55) / 0.3)
  } else {
    // Quick: snappy cock with a tiny overshoot.
    u = -1 + easeOutBack(p / 0.8, 1.6)
  }
  poseSwing(c, u)
  c.face.key = heavy ? 'furious' : 'determined'
}

/** Whiff/dodged: the slap never connected (only state where the sim shows 'slap'). */
export function poseSlap(c: PoseCtx) {
  const A = activeSec(c.power)
  const O = Math.max(0.05, overextendSec(c.power))
  resetExtras(c.power === 'heavy')
  let u: number
  if (c.at < A) {
    // Active window: fast arc through contact into the follow-through.
    const p = c.at / A
    u = c.swingFrom + (2 - c.swingFrom) * easeOutCubic(p)
    ex.smear = Math.sin(Math.PI * Math.min(1, Math.max(0, u) / 2))
  } else {
    // Overextended: keeps spinning past the target and stumbles forward.
    const p = (c.at - A) / O
    u = 2 + easeOut(p)
    ex.stumble = smooth(p * 1.5)
  }
  poseSwing(c, u)
  c.face.key = c.at < A ? 'shout' : 'oops'
}

export function poseRecover(c: PoseCtx) {
  const R = recoverSec(c.power)
  resetExtras(c.power === 'heavy')
  const whiffed = c.prevAction === 'slap' && c.prevAt >= activeSec(c.power) * 0.99
  if (whiffed) {
    // Off-balance: from the overextended stumble back to the stance, wobbling.
    const p = prog(c.at, 0, R)
    const w = smooth(p)
    ex.stumble = 1 - smooth(p * 1.6)
    ex.settle = w
    poseSwing(c, 3)
    const wob = (1 - w) * Math.sin(c.at * 17)
    c.b.Spine.rotation.z += c.side * 0.12 * wob
    c.b.Head.rotation.y += 0.25 * wob
    c.face.key = p < 0.5 ? 'oops' : 'angry'
    return
  }
  // Connected (hit or blocked). Swing-in on visual time (runs through hitstop) to contact.
  const SWING_IN = 0.05
  let u: number
  if (c.ev < SWING_IN && c.swingFrom < 1) {
    const p = c.ev / SWING_IN
    u = c.swingFrom + (1 - c.swingFrom) * p
    ex.smear = Math.sin(Math.PI * Math.min(1, Math.max(0, u) / 1.6))
  } else {
    // Push through the cheek, then settle back to the stance.
    u = 1 + 0.9 * easeOut(c.at / 0.13)
    ex.settle = smooth(prog(c.at, 0.1, R))
  }
  poseSwing(c, u)
  c.face.key = c.at < R * 0.45 ? 'shout' : null
  c.face.mouthPulse = 1 + 0.15 * Math.sin(c.t * 40) * (1 - prog(c.at, 0, R * 0.45))
}
