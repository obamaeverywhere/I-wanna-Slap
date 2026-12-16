/**
 * Character contract shared by every character implementation.
 *
 * Milestone 1 renders these with procedural geometry (ProceduralCharacter).
 * Later, rigged GLB characters (manual creator or photo pipeline) will accept
 * the same props, so the arena, camera and combat code never need to know
 * which implementation is on screen.
 */

export type FaceShape = 'round' | 'oval' | 'square'
export type HairStyle = 'spiky' | 'mohawk' | 'bun' | 'bob' | 'bald'
export type Accessory = 'headband' | 'mustache' | 'hoopEarrings'
export type Handedness = 'left' | 'right'

/** Facial expression presets. Maps 1:1 to future GLB blend-shape sets. */
export type Expression = 'neutral' | 'smug' | 'angry' | 'shocked'

/** Animation states. Only 'idle' exists in Milestone 1; combat states come later. */
export type CharacterAnimation = 'idle'

export interface BodyProportions {
  /** Overall scale multiplier, roughly 0.9–1.1. */
  height: number
  /** Head size multiplier, roughly 0.9–1.2. */
  headSize: number
  /** Torso/hip width multiplier, roughly 0.85–1.25. */
  bodyWidth: number
  /** Arm length multiplier, roughly 0.9–1.15. */
  armLength: number
}

export interface CharacterAppearance {
  id: string
  displayName: string
  faceShape: FaceShape
  skinTone: string
  hairStyle: HairStyle
  hairColor: string
  eyeColor: string
  topColor: string
  bottomColor: string
  shoeColor: string
  /** Trim colour: wristbands, shoe soles, headband. */
  accentColor: string
  accessories: Accessory[]
  proportions: BodyProportions
  /** The slapping hand. */
  handedness: Handedness
}

export interface CharacterProps {
  appearance: CharacterAppearance
  position: [number, number, number]
  /** Yaw in radians. 0 faces +Z. */
  facing: number
  animation?: CharacterAnimation
  expression?: Expression
  /** Time offset so two characters never animate in lockstep. */
  phaseOffset?: number
}
