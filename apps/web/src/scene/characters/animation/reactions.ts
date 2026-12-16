/**
 * Hit reactions: hitstun (head snap + cheek squash + stagger, wobble decays) and KO (snap, topple
 * onto the back, bounce, limbs flop, stays down twitching).
 *
 * t = 0 is the hit tick and is frozen through hitstop, so t = 0 is authored as the PEAK of the
 * snap: that's the frame players stare at.
 * Timing: SLAP[slapPower].hitstun (the defender's slapPower is the received slap's power),
 * KO.fallTicks for the fall.
 */
import type { PoseCtx } from './context'
import { STANCE_GUARD_ARM, STANCE_SLAP_ARM } from './idle'
import { hitstunSec, koFallSec } from './timing'
import { applyArm, armPose, easeIn, mixArm, plantLegs, prog, smooth, wobble } from './util'

const FLAIL = armPose(0.55, 0, 1.3, -0.45, 0, 0.9, 0.3, 0, 0.5)
const arm = armPose(0, 0, 0, 0, 0, 0, 0, 0, 0)

/**
 * Head snap + squash shared by hitstun and the KO impact.
 * @param s     snap amount (1 = peak, can go negative while wobbling back)
 * @param sq    squash amount (1 = peak)
 * @param power 1 quick .. 1.5 heavy
 */
function headSnap(c: PoseCtx, s: number, sq: number, power: number) {
  const { b, hitDir } = c
  // hitDir -1: the face is shoved toward the character's right (-X).
  b.Neck.rotation.set(-0.22 * s * power, hitDir * 0.3 * s * power, -hitDir * 0.1 * s)
  b.Head.rotation.set(-0.3 * s * power, hitDir * 0.8 * s * power, -hitDir * 0.32 * s * power)
  // Cheek squash: the head flattens sideways along the slap and stretches up, then jiggles back.
  const a = 0.2 * power * sq
  b.Head.scale.set(1 - a, 1 + a * 0.7, 1 + a * 0.35)
}

export function poseHitstun(c: PoseCtx) {
  const { b, side, at, t } = c
  const heavy = c.power === 'heavy'
  const H = hitstunSec(c.power)
  const pw = heavy ? 1.4 : 1
  const fade = 1 - smooth(prog(at, H * 0.45, H))
  const snap = wobble(at, heavy ? 13 : 16, heavy ? 4.5 : 7) * fade
  const squash = wobble(at, 34, heavy ? 7 : 10)
  headSnap(c, snap, squash, pw)

  // Body: rocked back and twisted with the blow, knees buckle, a stagger step on heavy hits.
  const B = fade * (0.85 + 0.15 * Math.cos(at * 11))
  b.Spine.rotation.set(0.07 - 0.34 * pw * B, c.hitDir * 0.28 * B, -c.hitDir * 0.12 * pw * B)
  b.Chest.rotation.set(-0.1 * B, c.hitDir * 0.12 * B, 0)
  const step = heavy ? -0.18 * smooth(prog(at, 0.03, 0.2)) * fade : 0
  plantLegs(b, 0.06 + 0.07 * pw * B, -0.09 * pw * B, 0, side === 1 ? step : 0, side === 1 ? 0 : step)

  // Arms flail out and flap, decaying.
  const flap = 0.3 * B * Math.sin(t * 24)
  mixArm(arm, STANCE_SLAP_ARM, FLAIL, B)
  arm[2] += flap
  applyArm(b, side, arm)
  mixArm(arm, STANCE_GUARD_ARM, FLAIL, B)
  arm[2] -= flap
  applyArm(b, (-side) as 1 | -1, arm)

  c.face.key = at < H * 0.75 ? 'ow' : 'angry'
  c.springStiff = 2.2
  c.springRatio = 0.28
}

const KO_FLOP = armPose(0.25, 0, 1.5, -0.2, 0, 0.35, 0.2, 0, 0.3)
const KO_FLING = armPose(-0.4, 0, 2.6, -0.3, 0, 0.6, 0.3, 0, 0.5)

export function poseKo(c: PoseCtx) {
  const { b, side, at } = c
  const F = koFallSec()
  const fallStart = 0.1
  // Impact snap (frozen at t = 0 during hitstop), fading as the body goes over.
  const snap = wobble(at, 13, 4) * (1 - smooth(prog(at, 0.15, F)))
  headSnap(c, snap, wobble(at, 34, 6), 1.5)

  // Gravity fall onto the back, rotating about the feet.
  const f = easeIn(prog(at, fallStart, F))
  const land = at - F
  const bounce = land > 0 ? 0.1 * Math.exp(-land * 7) * Math.abs(Math.sin(land * 15)) : 0
  const lying = smooth(prog(at, F - 0.1, F + 0.25))
  b.Hips.rotation.set(-1.52 * f + 0.1 * bounce, 0, 0)
  const drop = 0.05 + 0.6 * f - bounce * 2.2
  plantLegs(b, Math.min(drop, 0.25), -0.5 * f, 0)
  b.Hips.position.y = Math.max(0.3, 0.87 - drop)

  // Legs: straighten as the body pivots, then flop with the knees slightly up.
  const twitchPhase = land > 1 ? (land - 1) % 2.2 : 9
  const twitch = twitchPhase < 0.25 ? Math.sin((twitchPhase / 0.25) * Math.PI) : 0
  const kneeUp = lying * (0.45 + 0.25 * Math.max(0, Math.sin(land * 12)) * Math.exp(-Math.max(0, land) * 4))
  b.LeftUpLeg.rotation.x = b.LeftUpLeg.rotation.x * (1 - lying) - kneeUp - (side === 1 ? 0.25 * twitch : 0)
  b.LeftLeg.rotation.x = b.LeftLeg.rotation.x * (1 - lying) + kneeUp * 1.6
  b.LeftFoot.rotation.x = b.LeftFoot.rotation.x * (1 - lying) + 0.5 * lying
  b.RightUpLeg.rotation.x = b.RightUpLeg.rotation.x * (1 - lying) - kneeUp * 0.4 - (side === 1 ? 0 : 0.25 * twitch)
  b.RightLeg.rotation.x = b.RightLeg.rotation.x * (1 - lying) + kneeUp * 0.7
  b.RightFoot.rotation.x = b.RightFoot.rotation.x * (1 - lying) + 0.5 * lying

  // Torso and head: spine relaxes, head lolls toward the camera side.
  b.Spine.rotation.set(-0.2 * (1 - lying) * f, 0, 0)
  b.Chest.rotation.set(0, 0, 0)
  if (lying > 0) {
    const loll = -c.facing * 0.75 * lying
    b.Neck.rotation.x = b.Neck.rotation.x * (1 - lying) + 0.35 * lying
    b.Head.rotation.set(b.Head.rotation.x * (1 - lying), b.Head.rotation.y * (1 - lying) + loll, b.Head.rotation.z * (1 - lying))
  }

  // Arms: fling up while falling, flop out flat on landing (a little hand twitch later).
  const fling = smooth(prog(at, 0.02, F * 0.7))
  const flop = lying
  mixArm(arm, STANCE_SLAP_ARM, KO_FLING, fling)
  mixArm(arm, arm, KO_FLOP, flop)
  arm[2] += 0.2 * bounce * 5
  arm[6] += 0.4 * twitch
  applyArm(b, side, arm)
  mixArm(arm, STANCE_GUARD_ARM, KO_FLING, fling)
  mixArm(arm, arm, KO_FLOP, flop)
  arm[2] -= 0.1 * bounce * 5
  applyArm(b, (-side) as 1 | -1, arm)

  c.face.key = at < F * 0.9 ? 'koHit' : 'dizzy'
  c.face.dizzy = at >= F * 0.9
  c.springStiff = 1.4
  c.springRatio = 0.3
}
