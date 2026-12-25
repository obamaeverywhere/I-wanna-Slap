/**
 * Socket.IO protocol between client and authoritative server.
 * Used as the generic parameters of Server<...> and Socket<...> on both sides.
 *
 * Principles:
 *  - Clients send INTENTS with a per-connection increasing `seq`. The server ignores any
 *    seq <= the last one it accepted (duplicate/replayed attack protection) and rate-limits.
 *  - The server owns MatchState and broadcasts snapshots + presentation events.
 *  - Rooms: private, max 2 players, joined by an unguessable code shared as `?room=CODE`.
 *  - Reconnect: on create/join the server returns a secret `playerToken`. The client keeps it in
 *    sessionStorage (per tab) and calls room:resume after a disconnect, within RECONNECT_GRACE_SECONDS.
 */
import type { CharacterAppearance } from './appearance'
import type { ArenaChoice, ArenaId } from './arenas'
import type { FighterIndex, MatchState, MoveDir, SimEvent, SlapPower } from './sim/types'

export const PROTOCOL_VERSION = 2
/** Room codes use an unambiguous alphabet (no 0/O/1/I/L). */
export const ROOM_CODE_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ'
export const ROOM_CODE_LENGTH = 8
export const RECONNECT_GRACE_SECONDS = 30
/** Max intents a client may send per second before being throttled. */
export const MAX_INTENTS_PER_SECOND = 20

export type Intent =
  | { type: 'slap'; power: SlapPower }
  | { type: 'dodge' }
  /** Jumps in the currently held move direction. */
  | { type: 'jump' }
  | { type: 'block'; held: boolean }
  | { type: 'taunt' }
  /** Held walk direction in world space; send on change (0 = released). */
  | { type: 'move'; dir: MoveDir }

export interface IntentMessage {
  seq: number
  intent: Intent
}

export type RoomStatus = 'waiting' | 'readying' | 'playing' | 'finished'

export interface RoomPlayerInfo {
  index: FighterIndex
  appearance: CharacterAppearance
  ready: boolean
  connected: boolean
  wantsRematch: boolean
}

export interface RoomState {
  code: string
  status: RoomStatus
  players: RoomPlayerInfo[]
  /** The arena both players see, and what the creator picked. Missing from servers older than this feature. */
  arena?: ArenaId
  arenaChoice?: ArenaChoice
}

export type JoinResult =
  | { ok: true; roomCode: string; playerIndex: FighterIndex; playerToken: string; room: RoomState }
  | { ok: false; error: RoomError }

export type RoomError =
  | 'ROOM_NOT_FOUND'
  | 'ROOM_FULL'
  | 'BAD_REQUEST'
  | 'BAD_TOKEN'
  | 'RATE_LIMITED'
  | 'VERSION_MISMATCH'

export interface SnapshotMessage {
  state: MatchState
  /** Highest intent seq the server has applied for the receiving player. */
  ackSeq: number
}

export interface EventsMessage {
  tick: number
  events: SimEvent[]
}

export interface ClientToServerEvents {
  'room:create': (req: { version: number; appearance: unknown; arena?: ArenaChoice }, ack: (res: JoinResult) => void) => void
  'room:join': (req: { version: number; roomCode: string; appearance: unknown }, ack: (res: JoinResult) => void) => void
  'room:resume': (req: { version: number; roomCode: string; playerToken: string }, ack: (res: JoinResult) => void) => void
  'room:ready': (req: { ready: boolean }) => void
  'room:rematch': () => void
  /** Room creator only, between matches. */
  'room:arena': (req: { arena: ArenaChoice }) => void
  'room:leave': () => void
  'match:intent': (msg: IntentMessage) => void
  /** Latency probe: server calls ack immediately. */
  'net:ping': (ack: () => void) => void
}

export interface ServerToClientEvents {
  'room:state': (room: RoomState) => void
  'match:snapshot': (msg: SnapshotMessage) => void
  'match:events': (msg: EventsMessage) => void
  /** Opponent left for good (grace period expired or explicit leave). */
  'room:closed': (reason: 'OPPONENT_LEFT' | 'EXPIRED') => void
}
