/**
 * Online session: one Socket.IO connection (module singleton) + a zustand store the UI reads.
 *
 * Connection status
 *   idle ──connect()──► connecting ──'connect'──► connected
 *                          │                          │ transport lost (socket.io auto-retries)
 *                          ▼ connect_error            ▼
 *                       offline (+CONNECTION_FAILED,  reconnecting ──'connect' + room:resume ok──► connected
 *                        still retrying)                         └─ resume refused ──► connected, room=null, SEAT_LOST
 *   any ──disconnectSocket()──► idle
 *
 * Room operations (create / join / resume) are queued as `pending` until the socket is connected, then
 * sent with an ack timeout. Every 'connect' (first connect AND every reconnect) resumes the stored room
 * if we hold a token, so a dropped connection or a page reload transparently takes the seat back.
 *
 * Tokens live in sessionStorage (per tab) as {roomCode, playerToken}. While in a room the address bar
 * carries ?room=CODE (history.replaceState), removed on leave.
 */
import { create } from 'zustand'
import { io, type Socket } from 'socket.io-client'
import {
  PROTOCOL_VERSION,
  type ArenaChoice,
  type ClientToServerEvents,
  type FighterIndex,
  type Intent,
  type JoinResult,
  type RoomState,
  type ServerToClientEvents,
} from '@slap/shared'
import { SERVER_URL } from '../config'
import { useArena } from '../game/arenas'
import { useGameStore } from '../state/gameStore'
import type { NetErrorCode } from './errors'
import { clearSession, getUrlRoomParam, isValidRoomCode, loadSession, normalizeRoomCode, saveSession, setUrlRoom } from './storage'
import { SnapshotPlayback } from './playback'

export type ConnStatus = 'idle' | 'connecting' | 'connected' | 'reconnecting' | 'offline'

export type RoomOp = { kind: 'create' } | { kind: 'join'; code: string } | { kind: 'resume'; code: string; token: string; fallbackJoin: boolean }

export interface NetError {
  code: NetErrorCode
  /** The operation that failed (Retry repeats it). */
  op: RoomOp | null
}

export interface NetState {
  status: ConnStatus
  room: RoomState | null
  myIndex: FighterIndex | null
  /** Operation waiting for the connection or for its ack (drives "Creating…" / "Joining CODE…"). */
  pending: RoomOp | null
  error: NetError | null
  /** One-off information for the lobby (e.g. the opponent left). */
  notice: string | null
  /** Smoothed round-trip time in ms. */
  rttMs: number | null
  /** performance.now() when we first saw the opponent disconnected (null when connected/absent). */
  opponentAwaySince: number | null
  /** True while an automatic room:resume after a reconnect is in flight. */
  resuming: boolean
}

const ACK_TIMEOUT_MS = 10_000
const PING_INTERVAL_MS = 2_000

export const useNet = create<NetState>()(() => ({
  status: 'idle',
  room: null,
  myIndex: null,
  pending: null,
  error: null,
  notice: null,
  rttMs: null,
  opponentAwaySince: null,
  resuming: false,
}))

type GameSocket = Socket<ServerToClientEvents, ClientToServerEvents>

let socket: GameSocket | null = null
let pingTimer: ReturnType<typeof setInterval> | null = null
/** Per connection (protocol): restarts at 1 after every successful create/join/resume; also raised to the server's ackSeq. */
let seq = 0
/** Incremented per room operation so late acks of abandoned operations are ignored. */
let opId = 0

/** Snapshot/event playback for the online match (fed even before the match screen mounts). */
export const playback = new SnapshotPlayback()

/* ---------------- helpers ---------------- */

function set(partial: Partial<NetState>) {
  useNet.setState(partial)
}

function opponentOf(room: RoomState | null, myIndex: FighterIndex | null) {
  if (!room || myIndex === null) return undefined
  return room.players.find((p) => p.index !== myIndex)
}

function applyRoom(room: RoomState) {
  const s = useNet.getState()
  if (s.room && s.room.code !== room.code) return
  const opp = opponentOf(room, s.myIndex)
  const away = opp && !opp.connected
  set({ room, opponentAwaySince: away ? (s.opponentAwaySince ?? performance.now()) : null })
  // The server dropped our intents while the match was paused: re-assert the held block state.
  if (s.opponentAwaySince !== null && !away && room.status === 'playing') resendBlock()
}

/** Last block state the player asked for (block is a HELD input; pauses/resumes can lose its edges). */
let blockHeld = false
function resendBlock() {
  queueMicrotask(() => {
    const st = useNet.getState()
    if (socket?.connected && st.room?.status === 'playing' && !st.resuming) {
      seq += 1
      socket.emit('match:intent', { seq, intent: { type: 'block', held: blockHeld } })
    }
  })
}

function onJoined(res: Extract<JoinResult, { ok: true }>) {
  // seq is per connection: the server resets its last accepted seq on create/join/resume.
  seq = 0
  saveSession({ roomCode: res.roomCode, playerToken: res.playerToken })
  setUrlRoom(res.roomCode)
  set({ myIndex: res.playerIndex, pending: null, error: null, notice: null, resuming: false, status: 'connected' })
  // applyRoom compares codes against the current room; we are (re)entering this room now.
  useNet.setState({ room: null })
  applyRoom(res.room)
  // A resumed seat starts with a reset input buffer on the server: restore a block still being held.
  if (res.room.status === 'playing' && blockHeld) resendBlock()
}

/** Drops all room state locally (token, URL, playback). Does not touch the socket. */
function clearRoomLocal() {
  clearSession()
  setUrlRoom(null)
  playback.reset()
  set({ room: null, myIndex: null, pending: null, opponentAwaySince: null, resuming: false })
}

/** If we are on the online match screen, go back to the lobby (the room is gone). */
function leaveMatchScreenToLobby() {
  const g = useGameStore.getState()
  if (g.phase === 'match' && g.matchMode === 'online') g.openLobby()
}

/* ---------------- socket lifecycle ---------------- */

function startPing(s: GameSocket) {
  stopPing()
  let misses = 0
  const probe = () => {
    if (!s.connected) return
    const t0 = performance.now()
    s.timeout(4000).emit('net:ping', (err) => {
      if (socket !== s) return
      if (err) {
        // A silent network loss (Wi-Fi / mobile handover) is only noticed by the engine's heartbeat after
        // ~18 s. Two missed probes in a row: drop the transport now so reconnect + resume start at once.
        if (++misses >= 2 && !document.hidden && s.connected) {
          misses = 0
          s.io.engine?.close()
        }
        return
      }
      misses = 0
      const sample = performance.now() - t0
      const prev = useNet.getState().rttMs
      set({ rttMs: prev === null ? sample : Math.round(prev * 0.7 + sample * 0.3) })
    })
  }
  // First probe slightly after connect: right after a page load the main thread is busy and the sample lies.
  pingTimer = setInterval(probe, PING_INTERVAL_MS)
  setTimeout(probe, 600)
}

function stopPing() {
  if (pingTimer) clearInterval(pingTimer)
  pingTimer = null
}

function createSocket(url: string): GameSocket {
  const s: GameSocket = io(url, {
    autoConnect: false,
    reconnection: true,
    reconnectionDelay: 500,
    reconnectionDelayMax: 4000,
    timeout: 8000,
  })

  s.on('connect', () => {
    if (socket !== s) return
    const st = useNet.getState()
    startPing(s)
    const stored = loadSession()
    if (st.room && stored && stored.roomCode === st.room.code) {
      // Reconnect: take our seat back.
      set({ status: 'reconnecting', resuming: true, error: null })
      autoResume(s, stored.roomCode, stored.playerToken)
      return
    }
    set({ status: 'connected', error: st.error?.code === 'CONNECTION_FAILED' ? null : st.error })
    if (st.pending) sendOp(st.pending)
  })

  s.on('disconnect', (reason) => {
    if (socket !== s) return
    stopPing()
    set({ rttMs: null })
    if (reason === 'io client disconnect') {
      set({ status: 'idle' })
      return
    }
    if (reason === 'io server disconnect') {
      // The server only kicks a socket when a newer connection resumed the same seat (e.g. a duplicated
      // tab). Fighting back would ping-pong the seat between tabs, so this tab steps aside.
      const hadRoom = !!useNet.getState().room
      opId++
      playback.reset()
      setUrlRoom(null)
      set({ room: null, myIndex: null, pending: null, opponentAwaySince: null, resuming: false, status: 'idle' })
      if (hadRoom) {
        set({ error: { code: 'SEAT_TAKEN', op: null } })
        leaveMatchScreenToLobby()
      }
      return
    }
    set({ status: useNet.getState().room ? 'reconnecting' : 'connecting' })
  })

  s.on('connect_error', () => {
    if (socket !== s) return
    const st = useNet.getState()
    if (st.room) {
      set({ status: 'reconnecting' })
      return
    }
    // Keep retrying in the background (s.active). Only an operation the player started turns this into
    // an error message (shown with the pending operation, which still goes through once connected).
    set({ status: s.active ? 'connecting' : 'offline', error: st.pending || !s.active ? { code: 'CONNECTION_FAILED', op: st.pending } : null })
  })

  s.on('room:state', (room) => {
    if (socket !== s) return
    const prev = useNet.getState().room
    // Only accept room state for a room we are in or are entering right now.
    if (!prev && !useNet.getState().pending && !useNet.getState().resuming) return
    if (prev && prev.code === room.code && prev.status === 'finished' && room.status === 'playing') playback.reset()
    applyRoom(room)
  })

  s.on('match:snapshot', (msg) => {
    if (socket !== s || !useNet.getState().room) return
    if (msg.ackSeq > seq) seq = msg.ackSeq
    playback.pushSnapshot(msg.state, performance.now())
  })

  s.on('match:events', (msg) => {
    if (socket !== s || !useNet.getState().room) return
    playback.pushEvents(msg.tick, msg.events)
  })

  s.on('room:closed', (reason) => {
    if (socket !== s) return
    clearRoomLocal()
    set({
      notice:
        reason === 'OPPONENT_LEFT'
          ? 'Your opponent left the room (or lost connection for too long). Create a new room to keep slapping.'
          : 'The room closed because your opponent didn’t come back in time.',
    })
    leaveMatchScreenToLobby()
  })

  return s
}

function ensureSocket(): GameSocket | null {
  if (!SERVER_URL) return null
  if (!socket) socket = createSocket(SERVER_URL)
  if (!socket.connected && !socket.active) {
    set({ status: useNet.getState().room ? 'reconnecting' : 'connecting' })
    socket.connect()
  }
  return socket
}

/** Closes the connection (no room is left on the server: call leave() first for that). */
export function disconnectSocket() {
  stopPing()
  if (socket) {
    const s = socket
    socket = null
    s.removeAllListeners()
    s.disconnect()
  }
  set({ status: 'idle', rttMs: null })
}

/* ---------------- room operations ---------------- */

function sendOp(op: RoomOp) {
  const s = socket
  if (!s || !s.connected) return
  const id = ++opId
  const appearance = useGameStore.getState().playerAppearance
  const onAck = (err: Error | null, res?: JoinResult) => {
    if (id !== opId || socket !== s) {
      // Abandoned operation: if it succeeded anyway, give the seat back.
      if (!err && res?.ok && socket === s) s.emit('room:leave')
      return
    }
    if (err || !res) {
      set({ pending: null, error: { code: 'TIMEOUT', op } })
      return
    }
    if (res.ok) {
      onJoined(res)
      return
    }
    if (op.kind === 'resume') {
      // Only forget the token when the seat is really gone (a rate limit or version error must not cost the seat).
      if (res.error === 'BAD_TOKEN' || res.error === 'ROOM_NOT_FOUND') clearSession()
      if (op.fallbackJoin && (res.error === 'BAD_TOKEN' || res.error === 'BAD_REQUEST')) {
        runOp({ kind: 'join', code: op.code })
        return
      }
    }
    if (op.kind !== 'create') setUrlRoom(null)
    set({ pending: null, error: { code: res.error, op: res.error === 'ROOM_NOT_FOUND' || res.error === 'ROOM_FULL' ? null : op } })
  }
  const t = s.timeout(ACK_TIMEOUT_MS)
  if (op.kind === 'create') t.emit('room:create', { version: PROTOCOL_VERSION, appearance, arena: useArena.getState().choice }, onAck)
  else if (op.kind === 'join') t.emit('room:join', { version: PROTOCOL_VERSION, roomCode: op.code, appearance }, onAck)
  else t.emit('room:resume', { version: PROTOCOL_VERSION, roomCode: op.code, playerToken: op.token }, onAck)
}

function runOp(op: RoomOp) {
  opId++ // invalidates any in-flight op
  set({ pending: op, error: null, notice: null })
  const s = ensureSocket()
  if (!s) {
    set({ pending: null, error: { code: 'CONNECTION_FAILED', op } })
    return
  }
  if (s.connected) sendOp(op)
  // else: the 'connect' handler sends it.
}

function autoResume(s: GameSocket, code: string, token: string) {
  const id = ++opId
  s.timeout(ACK_TIMEOUT_MS).emit('room:resume', { version: PROTOCOL_VERSION, roomCode: code, playerToken: token }, (err, res) => {
    if (socket !== s || id !== opId) return
    if (err || !res) {
      // No answer: drop the transport and let socket.io reconnect + retry.
      set({ resuming: false })
      s.io.engine?.close()
      return
    }
    if (res.ok) {
      onJoined(res)
      return
    }
    if (res.error === 'RATE_LIMITED') {
      // Too many attempts from this IP: our seat is still held for the grace period, try again shortly.
      setTimeout(() => {
        if (socket === s && s.connected && useNet.getState().resuming) autoResume(s, code, token)
      }, 3000)
      return
    }
    clearRoomLocal()
    set({ status: 'connected', error: { code: res.error === 'VERSION_MISMATCH' ? res.error : 'SEAT_LOST', op: null } })
    leaveMatchScreenToLobby()
  })
}

/* ---------------- public actions ---------------- */

/** Opens the connection early (lobby entry) so status/ping show and the first action is fast. */
export function connect() {
  ensureSocket()
}

export function createRoom() {
  runOp({ kind: 'create' })
}

export function joinRoom(rawCode: string) {
  const code = normalizeRoomCode(rawCode)
  if (!isValidRoomCode(code)) {
    set({ error: { code: 'BAD_LINK', op: null } })
    return
  }
  const stored = loadSession()
  if (stored && stored.roomCode === code) runOp({ kind: 'resume', code, token: stored.playerToken, fallbackJoin: true })
  else runOp({ kind: 'join', code })
}

export function retry() {
  const e = useNet.getState().error
  set({ error: null })
  if (e?.op) runOp(e.op)
  else if (e?.code === 'CONNECTION_FAILED') ensureSocket()
}

export function dismissError() {
  set({ error: null })
}

export function dismissNotice() {
  set({ notice: null })
}

/** Cancels a pending create/join (the ack, if it arrives, is ignored and the seat released). */
export function cancelPending() {
  opId++
  set({ pending: null })
  if (!useNet.getState().room) setUrlRoom(null)
}

export function setReady(ready: boolean) {
  if (socket?.connected && useNet.getState().room) socket.emit('room:ready', { ready })
}

/** Room creator only; the server checks and tells both players. */
export function setRoomArena(arena: ArenaChoice) {
  if (socket?.connected && useNet.getState().room) socket.emit('room:arena', { arena })
}

export function requestRematch() {
  if (socket?.connected && useNet.getState().room) socket.emit('room:rematch')
}

/** Leaves the room for good (tells the server, forgets the token, clears the URL). Keeps the socket. */
export function leave() {
  opId++
  if (useNet.getState().room && socket?.connected) socket.emit('room:leave')
  clearRoomLocal()
  set({ error: null })
}

/** Sends a match intent with a fresh seq. Dropped while disconnected (never replayed later). */
export function sendMatchIntent(intent: Intent) {
  if (intent.type === 'block') blockHeld = intent.held
  const st = useNet.getState()
  if (!socket?.connected || !st.room || st.resuming || st.status !== 'connected') return
  seq += 1
  socket.emit('match:intent', { seq, intent })
}

/**
 * On lobby entry: an invite link (?room=CODE) auto-joins, or resumes when this tab holds a token for
 * that room (page reload). Consumed once per page load.
 */
let urlConsumed = false
export function consumeInviteLink() {
  if (urlConsumed) return
  urlConsumed = true
  const raw = getUrlRoomParam()
  if (raw === null) return
  const st = useNet.getState()
  if (st.room || st.pending) return
  const code = normalizeRoomCode(raw)
  if (!isValidRoomCode(code)) {
    setUrlRoom(null)
    set({ error: { code: 'BAD_LINK', op: null } })
    return
  }
  joinRoom(code)
}

// The OS says the network is gone: don't wait for heartbeats, start reconnecting (and resuming) now.
if (typeof window !== 'undefined') window.addEventListener('offline', () => socket?.io.engine?.close())

/* ---------------- DEV hook for automated two-browser tests ---------------- */
if (import.meta.env.DEV && typeof window !== 'undefined') {
  ;(window as unknown as Record<string, unknown>).__slapNet = {
    store: useNet,
    /** Simulates a network drop: closes the transport; socket.io reconnects and we resume. */
    dropConnection: () => socket?.io.engine?.close(),
    socket: () => socket,
  }
}
