import type { CameraShot } from '../../state/gameStore'

export interface ShotSpec {
  position: [number, number, number]
  target: [number, number, number]
  fov: number
}

/** Fighters stand on the X axis facing each other. Exported so the scene and camera agree. */
export const FIGHTER_X = 1.25

/** Arena framings. The menu shot is computed separately because it orbits. */
export const ARENA_SHOTS: Record<CameraShot, ShotSpec> = {
  wide: { position: [0, 2.1, 6.6], target: [0, 1.1, 0], fov: 36 },
  // Three-quarter close-ups from the front-side, so faces read clearly.
  p1: { position: [0.7, 1.8, 1.5], target: [-FIGHTER_X, 1.55, 0], fov: 34 },
  p2: { position: [-0.7, 1.8, 1.5], target: [FIGHTER_X, 1.55, 0], fov: 34 },
}

export const MENU_ORBIT = {
  radius: 7.8,
  height: 1.7,
  target: [0, 1.25, 0] as [number, number, number],
  fov: 34,
  /** Radians either side of straight-on. */
  sweep: 0.55,
  /** Radians per second of the slow sweep. */
  speed: 0.06,
}
