/**
 * Room + match logic for the authoritative server. No sockets, no timers: the transport calls in
 * with a socket id, and this module answers through return values and RoomHooks. The clock and
 * randomness are injectable so everything here is unit-testable and deterministic in tests.
 */
import { createHash, randomBytes, randomInt, timingSafeEqual } from 'node:crypto'
import {
  ARENA_IDS,
  MAX_INTENTS_PER_SECOND,
  PROTOCOL_VERSION,
  ROOM_CODE_ALPHABET,
  ROOM_CODE_LENGTH,
  createInputBuffer,
  createMatch,
  isArenaChoice,
  sanitizeAppearance,
  stepMatch,
} from '@slap/shared'
import type {
  ArenaChoice,
  ArenaId,
  CharacterAppearance,
  FighterIndex,
  InputBuffer,
  Intent,
  JoinResult,
  MatchState,
  RoomError,
  RoomState,
  RoomStatus,
  SimEvent,
} from '@slap/shared'
import { TokenBucket } from './rateLimit'
import type { Clock } from './rateLimit'

export type CloseReason = 'OPPONENT_LEFT' | 'EXPIRED'

export interface Seat {
  index: FighterIndex
  appearance: CharacterAppearance
  /** Secret reconnect token (base64url, 128 bit). Never logged, never broadcast. */
  token: string
  /** Bound socket, or null while disconnected. */
  socketId: string | null
  connected: boolean
  ready: boolean
  wantsRematch: boolean
  input: InputBuffer
  /** Highest accepted intent seq on the current connection (reset when the seat rebinds). */
  lastSeq: number
  intentBucket: TokenBucket
  /** Clock time of the disconnect, while disconnected. */
  disconnectedAt: number | null
}

export interface Room {
  code: string
  status: RoomStatus
  seats: [Seat | null, Seat | null]
  match: MatchState | null
  /** What the creator picked, and the arena it currently stands for ('random' rolls per match). */
  arenaChoice: ArenaChoice
  arena: ArenaId
  /** Limits arena changes: each one makes the other player's device rebuild the scene. */
  arenaBucket: TokenBucket
  /** Clock time of the last meaningful activity (used by the idle TTL). */
  lastActivity: number
}

export interface RoomHooks {
  /** Broadcast `room:state` to the room's connected sockets. */
  state(room: Room): void
  /** The match advanced one tick: send snapshots (+ events if any). */
  tick(room: Room, events: SimEvent[]): void
  /** The socket's room is gone; its binding has already been cleared. */
  closed(socketId: string, reason: CloseReason): void
  /** A newer resume took over this socket's seat: disconnect it. */
  kick(socketId: string): void
}

export interface RoomManagerOptions {
  hooks: RoomHooks
  graceSeconds: number
  idleTtlSeconds: number
  maxRooms?: number
  now?: Clock
  /** Uniform integer in [0, max). */
  randomInt?: (max: number) => number
  /** Fresh 32-bit match seed. */
  randomSeed?: () => number
  /** New secret player token. */
  newToken?: () => string
  log?: (msg: string) => void
}

type Binding = { room: Room; index: FighterIndex }

const isPlainObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)

/** Reads an own property only. */
function own(o: Record<string, unknown>, k: string): unknown {
  return Object.prototype.hasOwnProperty.call(o, k) ? o[k] : undefined
}

const fail = (error: RoomError): JoinResult => ({ ok: false, error })

/** Masks a room code for logs (codes are join credentials). */
export const maskCode = (code: string) => code.slice(0, 3) + '*'.repeat(Math.max(0, code.length - 3))

const sha256 = (s: string) => createHash('sha256').update(s, 'utf8').digest()
/** Constant-time string comparison (hashing first equalises lengths). */
export function tokensEqual(a: string, b: string): boolean {
  return timingSafeEqual(sha256(a), sha256(b))
}

/** Strict intent validation. Returns a freshly built Intent (never the client's object) or null. */
export function parseIntentMessage(msg: unknown): { seq: number; intent: Intent } | null {
  if (!isPlainObject(msg)) return null
  const seq = own(msg, 'seq')
  const raw = own(msg, 'intent')
  if (typeof seq !== 'number' || !Number.isSafeInteger(seq) || seq <= 0) return null
  if (!isPlainObject(raw)) return null
  const type = own(raw, 'type')
  switch (type) {
    case 'slap': {
      const power = own(raw, 'power')
      if (power !== 'quick' && power !== 'heavy') return null
      return { seq, intent: { type: 'slap', power } }
    }
    case 'dodge':
      return { seq, intent: { type: 'dodge' } }
    case 'jump':
      return { seq, intent: { type: 'jump' } }
    case 'taunt':
      return { seq, intent: { type: 'taunt' } }
    case 'block': {
      const held = own(raw, 'held')
      if (typeof held !== 'boolean') return null
      return { seq, intent: { type: 'block', held } }
    }
    case 'move': {
      const dir = own(raw, 'dir')
      if (dir !== -1 && dir !== 0 && dir !== 1) return null
      return { seq, intent: { type: 'move', dir } }
    }
    default:
      return null
  }
}

export class RoomManager {
  readonly rooms = new Map<string, Room>()
  private readonly bindings = new Map<string, Binding>()
  private readonly hooks: RoomHooks
  private readonly graceMs: number
  private readonly idleTtlMs: number
  private readonly maxRooms: number
  private readonly now: Clock
  private readonly randomInt: (max: number) => number
  private readonly randomSeed: () => number
  private readonly newToken: () => string
  private readonly log: (msg: string) => void

  constructor(opts: RoomManagerOptions) {
    this.hooks = opts.hooks
    this.graceMs = opts.graceSeconds * 1000
    this.idleTtlMs = opts.idleTtlSeconds * 1000
    this.maxRooms = opts.maxRooms ?? 300
    this.now = opts.now ?? (() => performance.now())
    this.randomInt = opts.randomInt ?? ((max) => randomInt(max))
    this.randomSeed = opts.randomSeed ?? (() => randomBytes(4).readUInt32LE(0))
    this.newToken = opts.newToken ?? (() => randomBytes(16).toString('base64url'))
    this.log = opts.log ?? (() => {})
  }

  // ------------------------------------------------------------------------------------------
  // Queries
  // ------------------------------------------------------------------------------------------

  bindingOf(socketId: string): Binding | undefined {
    return this.bindings.get(socketId)
  }

  toRoomState(room: Room): RoomState {
    const players = []
    for (const s of room.seats) {
      if (!s) continue
      players.push({
        index: s.index,
        appearance: s.appearance,
        ready: s.ready,
        connected: s.connected,
        wantsRematch: s.wantsRematch,
      })
    }
    return { code: room.code, status: room.status, players, arena: room.arena, arenaChoice: room.arenaChoice }
  }

  /** The match only advances while playing with both players connected. */
  isTicking(room: Room): boolean {
    return room.status === 'playing' && room.match !== null && room.seats.every((s) => s !== null && s.connected)
  }

  // ------------------------------------------------------------------------------------------
  // Lobby
  // ------------------------------------------------------------------------------------------

  create(socketId: string, req: unknown): JoinResult {
    if (!isPlainObject(req)) return fail('BAD_REQUEST')
    if (own(req, 'version') !== PROTOCOL_VERSION) return fail('VERSION_MISMATCH')
    if (this.bindings.has(socketId)) return fail('BAD_REQUEST')
    const appearance = sanitizeAppearance(own(req, 'appearance'))
    if (!appearance) return fail('BAD_REQUEST')
    if (this.rooms.size >= this.maxRooms) return fail('RATE_LIMITED')

    const code = this.newCode()
    const wanted = own(req, 'arena')
    const arenaChoice: ArenaChoice = isArenaChoice(wanted) ? wanted : 'stadium'
    const room: Room = {
      code,
      status: 'waiting',
      seats: [null, null],
      match: null,
      arenaChoice,
      arena: arenaChoice === 'random' ? this.rollArena() : arenaChoice,
      arenaBucket: new TokenBucket(6, 2, this.now),
      lastActivity: this.now(),
    }
    const seat = this.newSeat(0, appearance, socketId)
    room.seats[0] = seat
    this.rooms.set(code, room)
    this.bindings.set(socketId, { room, index: 0 })
    this.log(`room ${maskCode(code)} created (rooms=${this.rooms.size})`)
    this.hooks.state(room)
    return { ok: true, roomCode: code, playerIndex: 0, playerToken: seat.token, room: this.toRoomState(room) }
  }

  join(socketId: string, req: unknown): JoinResult {
    if (!isPlainObject(req)) return fail('BAD_REQUEST')
    if (own(req, 'version') !== PROTOCOL_VERSION) return fail('VERSION_MISMATCH')
    if (this.bindings.has(socketId)) return fail('BAD_REQUEST')
    const code = normaliseCode(own(req, 'roomCode'))
    if (!code) return fail('BAD_REQUEST')
    const appearance = sanitizeAppearance(own(req, 'appearance'))
    if (!appearance) return fail('BAD_REQUEST')
    const room = this.rooms.get(code)
    if (!room) return fail('ROOM_NOT_FOUND')
    const free = room.seats[0] === null ? 0 : room.seats[1] === null ? 1 : null
    if (free === null) return fail('ROOM_FULL')

    const seat = this.newSeat(free, appearance, socketId)
    room.seats[free] = seat
    room.status = 'readying'
    room.lastActivity = this.now()
    this.bindings.set(socketId, { room, index: free })
    this.log(`room ${maskCode(code)} joined (seat ${free})`)
    this.hooks.state(room)
    return { ok: true, roomCode: code, playerIndex: free, playerToken: seat.token, room: this.toRoomState(room) }
  }

  resume(socketId: string, req: unknown): JoinResult {
    if (!isPlainObject(req)) return fail('BAD_REQUEST')
    if (own(req, 'version') !== PROTOCOL_VERSION) return fail('VERSION_MISMATCH')
    const code = normaliseCode(own(req, 'roomCode'))
    const token = own(req, 'playerToken')
    if (!code || typeof token !== 'string' || token.length === 0 || token.length > 64) return fail('BAD_REQUEST')
    const room = this.rooms.get(code)
    if (!room) return fail('ROOM_NOT_FOUND')
    // Compare against every seat (constant time each) so timing reveals nothing about which matched.
    let seat: Seat | null = null
    for (const s of room.seats) if (s && tokensEqual(s.token, token)) seat = s
    if (!seat) return fail('BAD_TOKEN')

    const existing = this.bindings.get(socketId)
    if (existing && (existing.room !== room || existing.index !== seat.index)) return fail('BAD_REQUEST')

    const old = seat.socketId
    if (old !== null && old !== socketId) {
      // A newer connection takes over the seat; unbind first so the old socket's disconnect is a no-op.
      this.bindings.delete(old)
      this.hooks.kick(old)
    }
    seat.socketId = socketId
    seat.connected = true
    seat.disconnectedAt = null
    // seq is per connection (protocol header): a new socket starts a fresh sequence.
    seat.lastSeq = 0
    seat.input.reset()
    room.lastActivity = this.now()
    this.bindings.set(socketId, { room, index: seat.index })
    this.log(`room ${maskCode(code)} seat ${seat.index} resumed`)
    if (!this.maybeStart(room)) this.hooks.state(room)
    return { ok: true, roomCode: code, playerIndex: seat.index, playerToken: seat.token, room: this.toRoomState(room) }
  }

  setReady(socketId: string, req: unknown): void {
    const b = this.bindings.get(socketId)
    if (!b || !isPlainObject(req)) return
    const ready = own(req, 'ready')
    if (typeof ready !== 'boolean') return
    const { room } = b
    if (room.status !== 'waiting' && room.status !== 'readying') return
    const seat = room.seats[b.index]!
    if (seat.ready === ready) return
    seat.ready = ready
    room.lastActivity = this.now()
    if (!this.maybeStart(room)) this.hooks.state(room)
  }

  /** Only the room's creator (seat 0) picks the arena, and never during a match. */
  setArena(socketId: string, req: unknown): void {
    const b = this.bindings.get(socketId)
    if (!b || b.index !== 0 || !isPlainObject(req)) return
    const choice = own(req, 'arena')
    const { room } = b
    if (!isArenaChoice(choice) || choice === room.arenaChoice || room.status === 'playing') return
    if (!room.arenaBucket.take()) return
    room.arenaChoice = choice
    room.arena = choice === 'random' ? this.rollArena(room.arena) : choice
    room.lastActivity = this.now()
    this.hooks.state(room)
  }

  rematch(socketId: string): void {
    const b = this.bindings.get(socketId)
    if (!b) return
    const { room } = b
    if (room.status !== 'finished') return
    const seat = room.seats[b.index]!
    if (seat.wantsRematch) return
    seat.wantsRematch = true
    room.lastActivity = this.now()
    if (!this.maybeStart(room)) this.hooks.state(room)
  }

  /** Explicit leave: the seat is gone for good; the opponent (if any) gets OPPONENT_LEFT. */
  leave(socketId: string): void {
    const b = this.bindings.get(socketId)
    if (!b) return
    this.bindings.delete(socketId)
    this.log(`room ${maskCode(b.room.code)} seat ${b.index} left`)
    this.closeRoom(b.room, 'OPPONENT_LEFT')
  }

  disconnect(socketId: string): void {
    const b = this.bindings.get(socketId)
    if (!b) return
    this.bindings.delete(socketId)
    const seat = b.room.seats[b.index]
    if (!seat || seat.socketId !== socketId) return
    seat.socketId = null
    seat.connected = false
    seat.disconnectedAt = this.now()
    seat.input.reset()
    this.log(`room ${maskCode(b.room.code)} seat ${b.index} disconnected${b.room.status === 'playing' ? ' (match paused)' : ''}`)
    this.hooks.state(b.room)
  }

  // ------------------------------------------------------------------------------------------
  // Match
  // ------------------------------------------------------------------------------------------

  /** Returns true if the intent was accepted into the sender's own input buffer. */
  intent(socketId: string, msg: unknown): boolean {
    const b = this.bindings.get(socketId)
    if (!b) return false
    const parsed = parseIntentMessage(msg)
    if (!parsed) return false
    const { room } = b
    if (!this.isTicking(room)) return false
    const seat = room.seats[b.index]!
    if (parsed.seq <= seat.lastSeq) return false
    if (!seat.intentBucket.take()) return false
    seat.lastSeq = parsed.seq
    seat.input.push(parsed.intent)
    room.lastActivity = this.now()
    return true
  }

  /** Advances every running match by one tick. */
  tick(): void {
    for (const room of this.rooms.values()) {
      if (!this.isTicking(room)) continue
      const [s0, s1] = room.seats as [Seat, Seat]
      const { state, events } = stepMatch(room.match!, [s0.input.take(), s1.input.take()])
      room.match = state
      this.hooks.tick(room, events)
      if (state.phase === 'matchOver') {
        room.status = 'finished'
        room.lastActivity = this.now()
        for (const s of room.seats) if (s) s.wantsRematch = false
        this.log(`room ${maskCode(room.code)} match over`)
        this.hooks.state(room)
      }
    }
  }

  /** Grace-period expiry and idle-room TTL. Call periodically. */
  sweep(): void {
    const t = this.now()
    for (const room of [...this.rooms.values()]) {
      const expired = room.seats.some((s) => s && !s.connected && s.disconnectedAt !== null && t - s.disconnectedAt >= this.graceMs)
      if (expired) {
        this.log(`room ${maskCode(room.code)} reconnect grace expired`)
        this.closeRoom(room, 'OPPONENT_LEFT')
      } else if (t - room.lastActivity >= this.idleTtlMs && !this.isTicking(room)) {
        this.log(`room ${maskCode(room.code)} idle, expired`)
        this.closeRoom(room, 'EXPIRED')
      }
    }
  }

  /** Removes every room (shutdown). */
  closeAll(): void {
    for (const room of [...this.rooms.values()]) this.closeRoom(room, 'EXPIRED')
  }

  // ------------------------------------------------------------------------------------------
  // Internals
  // ------------------------------------------------------------------------------------------

  /** Starts a match when both connected players are ready (readying) or want a rematch (finished). */
  private maybeStart(room: Room): boolean {
    const [a, c] = room.seats
    if (!a || !c || !a.connected || !c.connected) return false
    const go = room.status === 'readying' ? a.ready && c.ready : room.status === 'finished' ? a.wantsRematch && c.wantsRematch : false
    if (go) this.startMatch(room)
    return go
  }

  private startMatch(room: Room): void {
    room.status = 'playing'
    if (room.arenaChoice === 'random') room.arena = this.rollArena(room.arena)
    room.match = createMatch({ seed: this.randomSeed() >>> 0 })
    room.lastActivity = this.now()
    for (const s of room.seats) {
      if (!s) continue
      s.ready = false
      s.wantsRematch = false
      s.input.reset()
    }
    this.log(`room ${maskCode(room.code)} match started`)
    this.hooks.state(room)
  }

  /** Removes the room; still-bound sockets are unbound and told why. */
  private closeRoom(room: Room, reason: CloseReason): void {
    this.rooms.delete(room.code)
    for (const s of room.seats) {
      if (!s || s.socketId === null) continue
      const id = s.socketId
      s.socketId = null
      if (this.bindings.get(id)?.room === room) {
        this.bindings.delete(id)
        this.hooks.closed(id, reason)
      }
    }
    this.log(`room ${maskCode(room.code)} removed (rooms=${this.rooms.size})`)
  }

  private newSeat(index: FighterIndex, appearance: CharacterAppearance, socketId: string): Seat {
    return {
      index,
      appearance,
      token: this.newToken(),
      socketId,
      connected: true,
      ready: false,
      wantsRematch: false,
      input: createInputBuffer(),
      lastSeq: 0,
      intentBucket: new TokenBucket(MAX_INTENTS_PER_SECOND, MAX_INTENTS_PER_SECOND, this.now),
      disconnectedAt: null,
    }
  }

  private rollArena(not?: ArenaId): ArenaId {
    const pool = ARENA_IDS.filter((a) => a !== not)
    return pool[this.randomInt(pool.length)]!
  }

  private newCode(): string {
    for (;;) {
      let code = ''
      for (let i = 0; i < ROOM_CODE_LENGTH; i++) code += ROOM_CODE_ALPHABET[this.randomInt(ROOM_CODE_ALPHABET.length)]
      if (!this.rooms.has(code)) return code
    }
  }
}

/** Uppercases and validates a client-supplied room code; null if malformed. */
export function normaliseCode(v: unknown): string | null {
  if (typeof v !== 'string' || v.length !== ROOM_CODE_LENGTH) return null
  const code = v.toUpperCase()
  for (const ch of code) if (!ROOM_CODE_ALPHABET.includes(ch)) return null
  return code
}
