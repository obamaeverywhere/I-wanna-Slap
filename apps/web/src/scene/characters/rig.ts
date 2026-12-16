import { createRef, type RefObject } from 'react'
import type { Group } from 'three'

/**
 * Bone names follow common humanoid rig conventions (Mixamo-style), so the
 * same animation code can later drive a skinned GLB skeleton by name.
 */
export const BONE_NAMES = [
  'Hips',
  'Spine',
  'Chest',
  'Neck',
  'Head',
  'LeftArm',
  'LeftForeArm',
  'LeftHand',
  'RightArm',
  'RightForeArm',
  'RightHand',
  'LeftUpLeg',
  'LeftLeg',
  'LeftFoot',
  'RightUpLeg',
  'RightLeg',
  'RightFoot',
  // Facial "bones" stand in for blend shapes on procedural characters.
  'LeftEye',
  'RightEye',
  'LeftLook',
  'RightLook',
  'LeftBrow',
  'RightBrow',
  'MouthSmile',
  'MouthFrown',
  'MouthOpen',
] as const

export type BoneName = (typeof BONE_NAMES)[number]
export type RigRefs = Record<BoneName, RefObject<Group | null>>
export type RigBones = Record<BoneName, Group>

export function createRigRefs(): RigRefs {
  const refs = {} as RigRefs
  for (const name of BONE_NAMES) refs[name] = createRef<Group>()
  return refs
}

/** Returns every bone once all are mounted, otherwise null. */
export function resolveBones(refs: RigRefs): RigBones | null {
  const bones = {} as RigBones
  for (const name of BONE_NAMES) {
    const g = refs[name].current
    if (!g) return null
    bones[name] = g
  }
  return bones
}

/** Rest-pose dimensions shared by geometry and animation (character-local units). */
export const RIG = {
  hipHeight: 0.92,
  thigh: 0.41,
  shin: 0.41,
  ankleHeight: 0.08,
} as const
