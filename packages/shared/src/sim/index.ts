/**
 * Combat simulation entry point. The exported signatures (createMatch, stepMatch, createInputBuffer
 * and the types) are the contract used by the web practice driver and the server.
 */
export * from './types'
export * from './tuning'
export * from './inputBuffer'
export { actionDuration, canReach, isAirborne, isCounterable, isFree, isInvulnerable, isSlapActive, overextendTicks } from './rules'
export { createMatch, stepMatch } from './match'
