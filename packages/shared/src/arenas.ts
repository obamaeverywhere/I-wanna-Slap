/** Arena ids shared by the client (scenery) and the server (which arena a room plays in). Visual only. */
export const ARENA_IDS = ['stadium', 'rooftop', 'teaStall', 'wedding'] as const
export type ArenaId = (typeof ARENA_IDS)[number]
export type ArenaChoice = ArenaId | 'random'

export const isArenaId = (v: unknown): v is ArenaId => (ARENA_IDS as readonly unknown[]).includes(v)
export const isArenaChoice = (v: unknown): v is ArenaChoice => v === 'random' || isArenaId(v)
