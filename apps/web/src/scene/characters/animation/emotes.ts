/**
 * Emotes: taunt (beckon "come on", then a cheeky pat of the own cheek: "right here!") and the
 * victory celebration loop (hopping double fist-pump).
 * Timing: taunt phases are fractions of TAUNT.duration; victory loops forever.
 */
import type { PoseCtx } from './context'
import { STANCE_GUARD_ARM, STANCE_SLAP_ARM } from './idle'
import { tauntSec } from './timing'
import { applyArm, armPose, mixArm, plantLegs, prog, smooth } from './util'

// Slap arm reaching toward the opponent, palm up.
const BECKON = armPose(-1.2, 0, 0.3, -0.55, 0, 0, -0.2, 0, 0)
// Slap hand patting its own cheek.
const PAT = armPose(-1.15, 0, 0.1, -2.1, 0, 0, 0, 1.3, 0.2)
// Off hand on the hip, elbow out.
const AKIMBO = armPose(0.3, 0, 0.75, 0, 0, -1.9, 0, 0, -0.6)
// Victory: both arms up in a V.
const V_ARM = armPose(-0.25, 0, 2.5, -0.15, 0, 0.3, 0, 0, 0.2)

const arm = armPose(0, 0, 0, 0, 0, 0, 0, 0, 0)

export function poseTaunt(c: PoseCtx) {
  const { b, side, at } = c
  const T = tauntSec()
  const p = at / T
  const inW = smooth(prog(p, 0, 0.14))
  const outW = 1 - smooth(prog(p, 0.88, 1))
  const w = inW * outW
  const toPat = smooth(prog(p, 0.45, 0.58))

  // Swagger: chest out, hip pop, head tilted to offer the cheek in the second half.
  const sway = Math.sin(at * 9)
  b.Spine.rotation.set((0.07 - 0.16 * w) * 1, side * 0.15 * w, 0.05 * sway * w)
  b.Neck.rotation.set(-0.1 * w, 0, 0)
  b.Head.rotation.set(-0.18 * w, 0, (-side * 0.22 * toPat + 0.08 * sway) * w)
  plantLegs(b, 0.05 + 0.02 * sway * w, 0, -side * 0.06 * w, 0.03, -0.03)

  // Slap arm: beckon twice (fingers curl up toward the body), then pat the cheek twice.
  mixArm(arm, BECKON, PAT, toPat)
  const beckonCurl = Math.max(0, Math.sin(prog(p, 0.12, 0.45) * Math.PI * 4))
  arm[6] -= 1.1 * beckonCurl * (1 - toPat)
  arm[3] -= 0.25 * beckonCurl * (1 - toPat)
  const patTap = Math.max(0, Math.sin(prog(p, 0.58, 0.9) * Math.PI * 4))
  arm[5] += 0.25 * patTap * toPat
  arm[3] += 0.12 * patTap * toPat
  mixArm(arm, STANCE_SLAP_ARM, arm, w)
  applyArm(b, side, arm)

  mixArm(arm, STANCE_GUARD_ARM, AKIMBO, w)
  applyArm(b, (-side) as 1 | -1, arm)
  c.face.key = 'cheeky'
}

export function poseVictory(c: PoseCtx) {
  const { b, side, at } = c
  // Short intro (arms shoot up), then a hopping double fist-pump loop.
  const intro = smooth(prog(at, 0, 0.3))
  const w = 2 * Math.PI * 1.35 // ~1.35 hops per second
  const ph = Math.max(0, at - 0.3) * w
  const hop = Math.max(0, Math.sin(ph)) * intro
  const crouch = Math.max(0, -Math.sin(ph)) * intro

  // Negative drop lifts the hips past full leg length: feet leave the floor (a hop).
  plantLegs(b, 0.06 + 0.1 * crouch - 0.16 * hop, 0, 0)
  b.Spine.rotation.set(-0.12 * intro + 0.08 * crouch, 0, 0.06 * Math.sin(ph * 0.5) * intro)
  b.Chest.scale.set(1.04, 1.02, 1.04)
  b.Neck.rotation.set(-0.1 * intro, 0, 0)
  b.Head.rotation.set(-0.28 * intro + 0.12 * crouch, 0.15 * Math.sin(ph * 0.5) * intro, 0.1 * Math.sin(ph * 0.5 + 1) * intro)

  // Fists pump: elbows bend on the crouch, punch up on the hop.
  mixArm(arm, STANCE_SLAP_ARM, V_ARM, intro)
  arm[5] += 0.9 * crouch
  arm[2] -= 0.25 * crouch
  applyArm(b, side, arm)
  mixArm(arm, STANCE_GUARD_ARM, V_ARM, intro)
  arm[5] += 0.9 * crouch
  arm[2] -= 0.25 * crouch
  applyArm(b, (-side) as 1 | -1, arm)

  c.face.key = 'cheer'
  c.face.mouthPulse = 1 + 0.2 * Math.sin(at * 18)
}
