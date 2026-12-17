/** Global gameplay constants shared by client and server. Frame-data tuning lives in sim/tuning.ts. */

/** Simulation ticks per second. The server and the practice driver both step at this rate. */
export const TICK_RATE = 30
export const TICK_SECONDS = 1 / TICK_RATE

/** Fighters start at ±START_X on the world X axis, facing each other. Player 0 is on the left (-X). */
export const START_X = 0.85
/** Fighters can never be pushed beyond ±ARENA_HALF_WIDTH (the stage edge). */
export const ARENA_HALF_WIDTH = 3.4

export const MAX_HP = 100
export const ROUNDS_TO_WIN = 2
export const ROUND_TIME_SECONDS = 60
export const COUNTDOWN_SECONDS = 3
export const ROUND_OVER_SECONDS = 3
