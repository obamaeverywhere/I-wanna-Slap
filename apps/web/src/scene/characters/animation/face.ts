/**
 * Facial layer. Runs once per frame, last, on top of whatever body pose was chosen.
 *
 * Actions pick a FaceKey (or null = use the character's baseExpression). Blinking and eye darts
 * always continue; the final eyelid opening is min(blink, expression lid cap), so a squeezed or
 * sleepy face never "pops open" to blink.
 *
 * Face "bones" (see ProceduralCharacter): LeftEye/RightEye scale = eyelid, LeftLook/RightLook
 * position = pupil offset, LeftBrow/RightBrow position.y + rotation.z, Mouth* visibility.
 */
import { MathUtils } from 'three'
import type { RigBones } from '../rig'
import type { Expression } from '../types'

type Mouth = 'smile' | 'frown' | 'open'

interface FacePose {
  /** Brow height offsets (left, right). */
  browY: readonly [number, number]
  /** Brow rotations (left, right); positive left / negative right = angry slant. */
  browRot: readonly [number, number]
  mouth: Mouth
  /** Smile tilt (smirk). */
  mouthTilt: number
  /** Mouth scale (open-mouth shout size). */
  mouthSize: number
  /** Eyelid cap: 1 open, 0.1 squeezed shut, >1 wide. */
  lid: number
  /** Extra pupil offset. */
  lookX: number
  lookY: number
}

const pose = (
  browY: [number, number],
  browRot: [number, number],
  mouth: Mouth,
  o: Partial<Pick<FacePose, 'mouthTilt' | 'mouthSize' | 'lid' | 'lookX' | 'lookY'>> = {},
): FacePose => ({ browY, browRot, mouth, mouthTilt: 0, mouthSize: 1, lid: 1, lookX: 0, lookY: 0, ...o })

/** Base expressions (the public Expression enum) plus combat-only faces. */
const FACES = {
  neutral: pose([0, 0], [0, 0], 'smile'),
  smug: pose([0.035, -0.01], [0.15, 0.2], 'smile', { mouthTilt: 0.28, lid: 0.72 }),
  angry: pose([-0.015, -0.015], [0.38, -0.38], 'frown'),
  shocked: pose([0.05, 0.05], [-0.1, 0.1], 'open', { lid: 1.15 }),
  hurt: pose([0.02, 0.02], [-0.3, 0.3], 'open'),
  happy: pose([0.03, 0.03], [0, 0], 'smile', { lid: 0.85 }),
  // --- combat faces ---
  /** Windup: furrowed, narrowed eyes, gritted frown. */
  determined: pose([-0.025, -0.025], [0.45, -0.45], 'frown', { lid: 0.62 }),
  /** Heavy windup: even harder squint and a big gritted mouth. */
  furious: pose([-0.035, -0.035], [0.55, -0.55], 'frown', { lid: 0.5, mouthSize: 1.25 }),
  /** Slap: open-mouth battle shout. */
  shout: pose([-0.02, -0.02], [0.45, -0.45], 'open', { mouthSize: 1.55, lid: 0.8 }),
  /** Hitstun: eyes squeezed shut, brows up, mouth open in an "OW". */
  ow: pose([0.035, 0.035], [-0.4, 0.4], 'open', { lid: 0.08, mouthSize: 1.35 }),
  /** Block / blockstun: wince behind the guard. */
  wince: pose([0.0, 0.0], [0.3, -0.3], 'frown', { lid: 0.45 }),
  /** Dodge: wide "whoa" eyes, small o-mouth. */
  whoa: pose([0.06, 0.06], [-0.15, 0.15], 'open', { lid: 1.2, mouthSize: 0.8 }),
  /** Whiff: embarrassed "oops". */
  oops: pose([0.05, 0.03], [-0.25, 0.2], 'open', { lid: 1.1, mouthSize: 0.7 }),
  /** Taunt: one brow cocked, half-lidded smirk. */
  cheeky: pose([0.055, -0.015], [0.05, 0.3], 'smile', { mouthTilt: 0.35, lid: 0.65 }),
  /** KO: knocked silly. Pupils roll (see `dizzy`). */
  dizzy: pose([0.04, 0.0], [-0.35, 0.1], 'open', { lid: 0.6, mouthSize: 0.9 }),
  /** KO impact frame: squeezed shut. */
  koHit: pose([0.04, 0.04], [-0.45, 0.45], 'open', { lid: 0.05, mouthSize: 1.5 }),
  /** Victory: big cheering grin, happy squint. */
  cheer: pose([0.05, 0.05], [-0.05, 0.05], 'open', { lid: 0.5, mouthSize: 1.45 }),
} satisfies Record<string, FacePose>

export type FaceKey = keyof typeof FACES

/** Per-frame face request written by the pose modules. */
export interface FaceRequest {
  key: FaceKey | null
  /** Pupils roll in circles (KO). */
  dizzy: boolean
  /** Multiplies mouth size (lets shouts pulse). */
  mouthPulse: number
}

export const createFaceRequest = (): FaceRequest => ({ key: null, dizzy: false, mouthPulse: 1 })

export interface FaceState {
  nextBlinkAt: number
  blinkStart: number
  nextSaccadeAt: number
  lookX: number
  lookY: number
  targetLookX: number
  targetLookY: number
  lid: number
  mouthSize: number
}

export function createFaceState(): FaceState {
  return {
    nextBlinkAt: 1 + Math.random() * 2,
    blinkStart: -10,
    nextSaccadeAt: 0.5,
    lookX: 0,
    lookY: 0,
    targetLookX: 0,
    targetLookY: 0,
    lid: 1,
    mouthSize: 1,
  }
}

const BLINK_DURATION = 0.14
const BROW_REST_Y = 0.165

/** Applies the face. `t` is the animator's visual clock, `dt` its frame delta. */
export function updateFace(b: RigBones, s: FaceState, req: FaceRequest, base: Expression, t: number, dt: number) {
  const p: FacePose = FACES[req.key ?? base]

  // --- Blink (keeps running under every expression).
  if (t >= s.nextBlinkAt) {
    s.blinkStart = t
    // Occasional double-blink for life.
    s.nextBlinkAt = t + (Math.random() < 0.2 ? 0.28 : 2 + Math.random() * 3.5)
  }
  if (t < s.blinkStart) s.blinkStart = -10 // clock was reset (debug)
  const bp = (t - s.blinkStart) / BLINK_DURATION
  const blink = bp >= 0 && bp <= 1 ? 1 - Math.sin(bp * Math.PI) * 0.92 : 1

  // Eyelid: fast ease toward the expression's cap, then take the smaller of blink / cap.
  s.lid = MathUtils.damp(s.lid, p.lid, 30, dt)
  const lid = Math.min(blink, s.lid)
  b.LeftEye.scale.y = lid
  b.RightEye.scale.y = lid

  // --- Eye darts (saccades) with fast easing toward a new target.
  if (t >= s.nextSaccadeAt || t < s.nextSaccadeAt - 5) {
    s.targetLookX = (Math.random() - 0.5) * 0.024
    s.targetLookY = (Math.random() - 0.5) * 0.016
    s.nextSaccadeAt = t + 0.6 + Math.random() * 2.2
  }
  s.lookX = MathUtils.damp(s.lookX, s.targetLookX, 25, dt)
  s.lookY = MathUtils.damp(s.lookY, s.targetLookY, 25, dt)
  if (req.dizzy) {
    // Pupils roll in opposite circles: classic cartoon daze.
    const a = t * 7
    const r = 0.018
    b.LeftLook.position.set(Math.cos(a) * r, Math.sin(a) * r, 0)
    b.RightLook.position.set(Math.cos(-a + 1) * r, Math.sin(-a + 1) * r, 0)
  } else {
    b.LeftLook.position.set(s.lookX + p.lookX, s.lookY + p.lookY, 0)
    b.RightLook.position.set(s.lookX + p.lookX, s.lookY + p.lookY, 0)
  }

  // --- Brows and mouth, eased fast enough that a shout or wince reads on the same beat.
  const k = 22
  b.LeftBrow.position.y = MathUtils.damp(b.LeftBrow.position.y, BROW_REST_Y + p.browY[0], k, dt)
  b.RightBrow.position.y = MathUtils.damp(b.RightBrow.position.y, BROW_REST_Y + p.browY[1], k, dt)
  b.LeftBrow.rotation.z = MathUtils.damp(b.LeftBrow.rotation.z, p.browRot[0], k, dt)
  b.RightBrow.rotation.z = MathUtils.damp(b.RightBrow.rotation.z, p.browRot[1], k, dt)
  b.MouthSmile.visible = p.mouth === 'smile'
  b.MouthFrown.visible = p.mouth === 'frown'
  b.MouthOpen.visible = p.mouth === 'open'
  b.MouthSmile.rotation.z = Math.PI + p.mouthTilt
  b.MouthSmile.position.x = p.mouthTilt * 0.1
  s.mouthSize = MathUtils.damp(s.mouthSize, p.mouthSize * req.mouthPulse, 30, dt)
  b.MouthOpen.scale.setScalar(s.mouthSize)
  b.MouthFrown.scale.set(Math.min(1.3, s.mouthSize), 1, 1)
}
