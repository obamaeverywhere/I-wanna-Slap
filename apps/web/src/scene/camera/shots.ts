import { START_X } from '@slap/shared'

export interface ShotSpec {
  position: [number, number, number]
  target: [number, number, number]
  fov: number
}

/** Fighters stand on the X axis facing each other (from the shared sim constants). */
export const FIGHTER_X = START_X

/** Menu / lobby: a slow low-angle orbit. */
export const MENU_ORBIT = {
  radius: 7.8,
  height: 1.7,
  target: [0, 1.25, 0] as [number, number, number],
  fov: 34,
  /** Radians either side of straight-on. */
  sweep: 0.55,
  /** Sweep speed factor. */
  speed: 0.06,
}

/** Creator: the preview character stands at the origin facing +Z. */
export const CREATOR_SHOT: ShotSpec = { position: [0, 1.45, 4.7], target: [0, 1.12, 0], fov: 33 }

/** Match: the camera tracks the fighters' midpoint and pulls back as they separate. */
export const MATCH_FRAMING = {
  height: 1.95,
  baseDistance: 4.5,
  distancePerSeparation: 0.65,
  targetY: 1.1,
  fov: 36,
  /** World units kept visible beyond each fighter, so nobody walks out of frame on narrow screens. */
  sideMargin: 0.75,
}

/** Close-up of one fighter, from the front-side (used by focusFighter, e.g. on KO). */
export const FOCUS_FRAMING = { side: 1.9, height: 1.75, depth: 1.6, targetY: 1.45, fov: 34 }
