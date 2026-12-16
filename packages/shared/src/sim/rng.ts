/**
 * mulberry32: tiny, fast, deterministic 32-bit PRNG. The whole generator state is one uint32,
 * which is what MatchState.rng stores. Pure: returns the value AND the next state.
 */
export function nextRandom(state: number): [value: number, nextState: number] {
  const nextState = (state + 0x6d2b79f5) >>> 0
  let t = nextState
  t = Math.imul(t ^ (t >>> 15), t | 1)
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
  return [((t ^ (t >>> 14)) >>> 0) / 4294967296, nextState]
}
