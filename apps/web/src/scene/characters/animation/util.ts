/**
 * Small allocation-free helpers shared by every pose module: easing, envelopes, a damped spring,
 * mirrored arm posing and a 2-bone leg solver that keeps the feet planted.
 *
 * Arm convention (same as the original idle): every arm pose is authored for the character's
 * LEFT arm (side = +1, the +X side). Mirroring to the right arm (side = -1) keeps X rotations and
 * negates Y and Z rotations. For a left arm:
 *   shoulder z > 0  raises the arm sideways (out to +X)
 *   shoulder y < 0  swings a raised arm forward (toward the opponent, +Z), y > 0 swings it back
 *   shoulder x < 0  raises a hanging arm forward
 *   forearm  z > 0  bends the elbow in the arm's raise plane, x < 0 bends it forward
 * Euler order is XYZ (three.js default): the Z rotation applies first, then Y, then X.
 */
import { MathUtils } from 'three'
import { RIG, type RigBones } from '../rig'

export const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x)
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t
/** Normalised progress of x through [a, b], clamped. */
export const prog = (x: number, a: number, b: number) => clamp01((x - a) / (b - a))
export const smooth = (x: number) => {
  const t = clamp01(x)
  return t * t * (3 - 2 * t)
}
export const easeOut = (x: number) => {
  const t = 1 - clamp01(x)
  return 1 - t * t
}
export const easeOutCubic = (x: number) => {
  const t = 1 - clamp01(x)
  return 1 - t * t * t
}
export const easeIn = (x: number) => {
  const t = clamp01(x)
  return t * t
}
/** Overshooting ease-out (back easing): passes 1 and settles. */
export const easeOutBack = (x: number, s = 1.9) => {
  const t = clamp01(x) - 1
  return 1 + t * t * ((s + 1) * t + s)
}
/** Impulse envelope: 0 at t=0, rises fast, peaks around 1/k and decays. Peak value is 1. */
export const impulse = (t: number, k: number) => (t <= 0 ? 0 : k * t * Math.exp(1 - k * t))
/** Decaying oscillation starting at 1 (for wobble after an impact). */
export const wobble = (t: number, freq: number, decay: number) => (t <= 0 ? 1 : Math.exp(-t * decay) * Math.cos(t * freq))

/** Damped 1D spring (semi-implicit Euler, sub-stepped so it stays stable when dt spikes to 0.1 s). */
export interface Spring {
  x: number
  v: number
}
export const createSpring = (): Spring => ({ x: 0, v: 0 })

const SPRING_STEP = 1 / 120

export function stepSpring(s: Spring, target: number, stiffness: number, damping: number, dt: number) {
  const n = Math.min(12, Math.max(1, Math.ceil(dt / SPRING_STEP)))
  const h = dt / n
  for (let i = 0; i < n; i++) {
    s.v += (stiffness * (target - s.x) - damping * s.v) * h
    s.x += s.v * h
  }
  // A target that jumped by more than a half turn (Euler wrap) would make the spring spin: snap.
  if (Math.abs(target - s.x) > Math.PI) {
    s.x = target
    s.v = 0
  }
  return s.x
}

/** Damping value that gives the requested damping ratio (0.3 wobbly .. 1 critical). */
export const dampingFor = (stiffness: number, ratio: number) => 2 * Math.sqrt(stiffness) * ratio

/* ------------------------------------------------------------------------------------------ */
/* Arms                                                                                         */
/* ------------------------------------------------------------------------------------------ */

/** Arm channel layout: shoulder xyz, forearm xyz, hand xyz (authored for the left arm). */
export const ARM_CHANNELS = 9
export type ArmPose = Float32Array

export const armPose = (...v: number[]): ArmPose => Float32Array.from(v)

/** out = lerp(a, b, t) per channel. */
export function mixArm(out: ArmPose, a: ArmPose, b: ArmPose, t: number) {
  for (let i = 0; i < ARM_CHANNELS; i++) out[i] = a[i]! + (b[i]! - a[i]!) * t
  return out
}

/** Samples a key-framed arm path at u (keys at u = 0, 1, 2 ...), linear between keys. */
export function sampleArmKeys(out: ArmPose, keys: readonly ArmPose[], u: number) {
  const last = keys.length - 1
  const c = u <= 0 ? 0 : u >= last ? last : u
  const i = Math.min(last - 1, Math.floor(c))
  return mixArm(out, keys[i]!, keys[i + 1]!, c - i)
}

/** Writes an authored (left-arm) pose to the arm on `side`, mirroring Y/Z for the right arm. */
export function applyArm(b: RigBones, side: 1 | -1, p: ArmPose) {
  const L = side === 1
  const shoulder = L ? b.LeftArm : b.RightArm
  const fore = L ? b.LeftForeArm : b.RightForeArm
  const hand = L ? b.LeftHand : b.RightHand
  shoulder.rotation.set(p[0]!, side * p[1]!, side * p[2]!)
  fore.rotation.set(p[3]!, side * p[4]!, side * p[5]!)
  hand.rotation.set(p[6]!, side * p[7]!, side * p[8]!)
}

/* ------------------------------------------------------------------------------------------ */
/* Legs and hips                                                                                */
/* ------------------------------------------------------------------------------------------ */

const LEG_LEN = RIG.thigh + RIG.shin
/**
 * Places the hips and solves both legs so each foot stays at its (z) mark on the floor.
 * @param drop   how far the hips sink below standing height (knees bend)
 * @param hipZ   hips forward (+) / back (-) offset
 * @param hipX   hips sideways offset (weight shift)
 * @param footZL / footZR  floor marks for the feet along Z (0 = under the hip)
 */
export function plantLegs(b: RigBones, drop: number, hipZ = 0, hipX = 0, footZL = 0, footZR = 0) {
  b.Hips.position.set(hipX, RIG.hipHeight - drop, hipZ)
  solveLeg(b, 1, drop, hipZ, footZL)
  solveLeg(b, -1, drop, hipZ, footZR)
}

function solveLeg(b: RigBones, side: 1 | -1, drop: number, hipZ: number, footZ: number) {
  const up = side === 1 ? b.LeftUpLeg : b.RightUpLeg
  const knee = side === 1 ? b.LeftLeg : b.RightLeg
  const foot = side === 1 ? b.LeftFoot : b.RightFoot
  // Hip joint -> ankle target, in the hips' (unrotated) frame: dy down is positive.
  const dz = footZ - hipZ
  const dy = LEG_LEN - drop
  const d = Math.min(LEG_LEN - 1e-4, Math.hypot(dz, dy))
  const toAnkle = Math.atan2(dz, dy) // angle forward from straight down
  const half = Math.acos(MathUtils.clamp(d / LEG_LEN, -1, 1)) // knee bends forward
  const thigh = toAnkle + half
  up.rotation.set(-thigh, 0, side * 0.05)
  knee.rotation.set(2 * half, 0, 0)
  // Keep the sole flat on the floor.
  foot.rotation.set(thigh - 2 * half, 0, -side * 0.05)
}
