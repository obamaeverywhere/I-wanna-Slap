/**
 * Pose bookkeeping for the body bones: rest reset, transition snapshots and cross-fades.
 *
 * Every frame the animator:
 *  1. resets every body bone to its rest transform (so no action can leak a channel into the next),
 *  2. lets the active action write its pose,
 *  3. cross-fades from the snapshot taken at the last action switch (slerp rotations, lerp
 *     positions/scales) while the transition timer runs,
 *  4. stores the result as the "pre-spring" pose, then secondary springs add overlap on top.
 * Snapshots are taken from the stored pre-spring pose, so springs never get double-counted.
 * Everything is preallocated; nothing allocates per frame.
 */
import { Quaternion, Vector3, type Group } from 'three'
import type { BoneName, RigBones } from '../rig'

export const BODY_BONES = [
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
] as const satisfies readonly BoneName[]

interface BoneSample {
  p: Vector3
  q: Quaternion
  s: Vector3
}

const N = BODY_BONES.length
const sample = (): BoneSample => ({ p: new Vector3(), q: new Quaternion(), s: new Vector3(1, 1, 1) })

export class PoseBuffer {
  readonly bones: BoneSample[] = Array.from({ length: N }, sample)

  /** Copies the current transforms of the body bones into this buffer. */
  capture(b: RigBones) {
    for (let i = 0; i < N; i++) {
      const g: Group = b[BODY_BONES[i]!]
      const o = this.bones[i]!
      o.p.copy(g.position)
      o.q.copy(g.quaternion)
      o.s.copy(g.scale)
    }
  }

  copyFrom(other: PoseBuffer) {
    for (let i = 0; i < N; i++) {
      const a = this.bones[i]!
      const o = other.bones[i]!
      a.p.copy(o.p)
      a.q.copy(o.q)
      a.s.copy(o.s)
    }
  }

  /**
   * Resets the bones to this (rest) buffer: rotations and scales for every bone, but positions only
   * for Hips (the one bone whose position is animated). Other bone positions are authored by the
   * character builder (proportions can change live in the creator), so they are left untouched.
   */
  applyRest(b: RigBones) {
    for (let i = 0; i < N; i++) {
      const g = b[BODY_BONES[i]!]
      const o = this.bones[i]!
      if (i === 0) g.position.copy(o.p)
      g.quaternion.copy(o.q)
      g.scale.copy(o.s)
    }
  }
}

const tmpQ = new Quaternion()

/** Cross-fades the bones (already holding the new pose) from `from` by weight w (0 = from, 1 = bones). */
export function blendFrom(b: RigBones, from: PoseBuffer, w: number) {
  if (w >= 1) return
  for (let i = 0; i < N; i++) {
    const g = b[BODY_BONES[i]!]
    const o = from.bones[i]!
    tmpQ.copy(g.quaternion)
    g.quaternion.slerpQuaternions(o.q, tmpQ, w)
    g.position.set(
      o.p.x + (g.position.x - o.p.x) * w,
      o.p.y + (g.position.y - o.p.y) * w,
      o.p.z + (g.position.z - o.p.z) * w,
    )
    g.scale.set(o.s.x + (g.scale.x - o.s.x) * w, o.s.y + (g.scale.y - o.s.y) * w, o.s.z + (g.scale.z - o.s.z) * w)
  }
}
