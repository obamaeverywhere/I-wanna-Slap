/**
 * Character contract. Appearance types live in @slap/shared (the server validates them too);
 * this file adds renderer-only props.
 */
import type { CharacterAppearance, FighterIndex } from '@slap/shared'

export type {
  Accessory,
  BodyProportions,
  CharacterAppearance,
  FaceShape,
  HairStyle,
  Handedness,
} from '@slap/shared'

/** Facial expression presets. Maps 1:1 to future GLB blend-shape sets. */
export type Expression = 'neutral' | 'smug' | 'angry' | 'shocked' | 'hurt' | 'happy'

export interface CharacterProps {
  appearance: CharacterAppearance
  /** Rest position (used when no match is running, e.g. menu showcase or creator preview). */
  position: [number, number, number]
  /** Rest yaw in radians. 0 faces +Z. */
  facing: number
  /** Resting expression; the animator may override it (e.g. hurt on hit). */
  expression?: Expression
  /** Time offset so two characters never animate in lockstep. */
  phaseOffset?: number
  /** When set and a match is running, position/action come from the match view for this fighter. */
  fighterIndex?: FighterIndex
}
