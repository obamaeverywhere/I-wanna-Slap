/**
 * Socket.IO transport + HTTP endpoints (/health, /players) + the global fixed-rate match loop.
 * All game/room rules live in rooms.ts; this file only maps sockets to RoomManager calls.
 */
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { Server } from 'socket.io'
import type { Socket } from 'socket.io'
import { RECONNECT_GRACE_SECONDS, TICK_RATE } from '@slap/shared'
import type { ClientToServerEvents, JoinResult, ServerToClientEvents } from '@slap/shared'
import { KeyedRateLimiter, TokenBucket } from './rateLimit'
import { RoomManager } from './rooms'
import type { Room } from './rooms'
import { DEFAULT_ORIGINS } from './config'
import { clientIp } from './clientIp'
import type { PlayerCount } from './playerCount'

export interface SlapServerOptions {
  /** 0 = random free port (tests). */
  port?: number
  host?: string
  origins?: string[]
  graceSeconds?: number
  idleTtlSeconds?: number
  roomAttemptsPerMinute?: number
  trustProxy?: number
  clientIpHeader?: string | null
  maxRooms?: number
  maxConnections?: number
  maxConnectionsPerIp?: number
  /** Total number of players for the menu (null = switched off). */
  playerCount?: PlayerCount | null
  /** Simulation tick interval; defaults to 1000 / TICK_RATE. Tests use a much shorter interval. */
  tickIntervalMs?: number
  /** How often grace periods and idle TTLs are checked. */
  sweepIntervalMs?: number
  log?: (msg: string) => void
}

export interface SlapServer {
  port: number
  rooms: RoomManager
  close(): Promise<void>
}

type SlapSocket = Socket<ClientToServerEvents, ServerToClientEvents>

/** Max catch-up steps per loop iteration before the backlog is dropped (e.g. after a GC pause). */
const MAX_CATCHUP_TICKS = 5
/** Generic per-socket event flood guard (well above legitimate use: 20 intents/s + pings). */
const SOCKET_EVENTS_PER_SECOND = 60
/**
 * Above this sustained packet rate the connection is closed. Deliberately far beyond real play (the
 * intent limit is 20/s), so only a broken or hostile client ever reaches it.
 */
const FLOOD_PACKETS_PER_SECOND = 120
const FLOOD_BURST_PACKETS = 600
/** New connections per IP per minute (reconnect loops included). */
const HANDSHAKES_PER_MINUTE = 120
/** New players counted per IP per day. Generous, because a whole mobile network can share one address. */
const NEW_PLAYERS_PER_DAY = 40
const MAX_HTTP_BUFFER_BYTES = 16 * 1024

type EngineConnection = Parameters<Parameters<Server['engine']['on']>[1]>[0]

/** Closes a connection at once; a polite WebSocket close would keep reading a hostile peer for 30 s. */
function dropConnection(conn: EngineConnection): void {
  const ws = (conn.transport as { socket?: { terminate?: () => void } }).socket
  conn.close(true)
  ws?.terminate?.()
}

export async function createSlapServer(opts: SlapServerOptions = {}): Promise<SlapServer> {
  const log = opts.log ?? ((m: string) => console.log(`[slap-server] ${m}`))
  const origins = new Set(opts.origins ?? DEFAULT_ORIGINS)
  const tickIntervalMs = opts.tickIntervalMs ?? 1000 / TICK_RATE
  const sweepIntervalMs = opts.sweepIntervalMs ?? 1000
  const perMinute = opts.roomAttemptsPerMinute ?? 10
  const maxConnections = opts.maxConnections ?? 600
  const maxPerIp = opts.maxConnectionsPerIp ?? 30
  const ipOptions = { header: opts.clientIpHeader ?? null, trustProxy: opts.trustProxy ?? 0 }
  const ipOf = (req: Parameters<typeof clientIp>[0]) => clientIp(req, ipOptions)
  const now = () => performance.now()
  const startedAt = now()

  const httpServer = createServer((req, res) => {
    const path = (req.url ?? '/').split('?')[0]
    if (req.method === 'GET' && path === '/health') {
      const origin = req.headers.origin
      if (origin && origins.has(origin)) res.setHeader('Access-Control-Allow-Origin', origin)
      res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' })
      // ipSource shows whether per-player limits work on this host ('socket' behind a proxy = shared by everyone).
      const ipSource = ipOf(req).source
      res.end(JSON.stringify({ ok: true, rooms: rooms.rooms.size, uptime: Math.round((now() - startedAt) / 1000), ipSource }))
      return
    }
    if (path === '/players' && (req.method === 'GET' || req.method === 'POST')) {
      const origin = req.headers.origin
      const allowed = origin !== undefined && origins.has(origin)
      const reply = (status: number, players: number | null) => {
        if (allowed) res.setHeader('Access-Control-Allow-Origin', origin)
        res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', Vary: 'Origin' })
        res.end(JSON.stringify({ players }))
      }
      const count = opts.playerCount
      if (req.method === 'GET') void (count?.get() ?? Promise.resolve(null)).then((n) => reply(200, n))
      else if (!allowed) reply(403, null)
      else if (!count) reply(503, null)
      else if (!newPlayerLimiter.take(ipOf(req).key)) reply(429, null)
      else void count.add().then((n) => reply(n === null ? 503 : 200, n))
      return
    }
    res.writeHead(404, { 'Content-Type': 'text/plain' }).end('not found')
  })

  const newPlayerLimiter = new KeyedRateLimiter(NEW_PLAYERS_PER_DAY, NEW_PLAYERS_PER_DAY / 86_400, now)
  const handshakeLimiter = new KeyedRateLimiter(HANDSHAKES_PER_MINUTE, HANDSHAKES_PER_MINUTE / 60, now)
  /** Open connections per client IP. */
  const openPerIp = new Map<string, number>()

  const io = new Server<ClientToServerEvents, ServerToClientEvents>(httpServer, {
    cors: { origin: [...origins], methods: ['GET', 'POST'] },
    // CORS headers alone do not stop a WebSocket handshake: enforce the Origin allowlist here.
    // Requests without an Origin (non-browser clients) are allowed; Origin is a browser guard, not auth.
    allowRequest: (req, cb) => {
      const origin = req.headers.origin
      if (origin !== undefined && !origins.has(origin)) return cb(null, false)
      const { key } = ipOf(req)
      const room = io.engine.clientsCount < maxConnections && (openPerIp.get(key) ?? 0) < maxPerIp
      cb(null, room && handshakeLimiter.take(key))
    },
    maxHttpBufferSize: MAX_HTTP_BUFFER_BYTES,
    // Detect silently dropped connections within ~10 s so the match pauses quickly.
    pingInterval: 5_000,
    pingTimeout: 5_000,
    serveClient: false,
  })

  const sendTo = <E extends keyof ServerToClientEvents>(socketId: string | null, ev: E, ...args: Parameters<ServerToClientEvents[E]>) => {
    if (socketId === null) return
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    ;(io.to(socketId).emit as any)(ev, ...args)
  }
  const sendSnapshot = (room: Room, socketId: string | null) => {
    if (!room.match || socketId === null) return
    const seat = room.seats.find((s) => s?.socketId === socketId)
    // The random state would let a modified client predict damage rolls, so it never leaves the server.
    if (seat) sendTo(socketId, 'match:snapshot', { state: { ...room.match, rng: 0 }, ackSeq: seat.lastSeq })
  }

  const rooms: RoomManager = new RoomManager({
    graceSeconds: opts.graceSeconds ?? RECONNECT_GRACE_SECONDS,
    idleTtlSeconds: opts.idleTtlSeconds ?? 30 * 60,
    maxRooms: opts.maxRooms,
    now,
    log,
    hooks: {
      state(room) {
        const state = rooms.toRoomState(room)
        for (const s of room.seats) if (s?.connected) sendTo(s.socketId, 'room:state', state)
      },
      tick(room, events) {
        for (const s of room.seats) if (s) sendSnapshot(room, s.socketId)
        if (events.length > 0) {
          const msg = { tick: room.match!.tick, events }
          for (const s of room.seats) if (s) sendTo(s.socketId, 'match:events', msg)
        }
      },
      closed(socketId, reason) {
        sendTo(socketId, 'room:closed', reason)
      },
      kick(socketId) {
        io.sockets.sockets.get(socketId)?.disconnect(true)
      },
    },
  })

  const ipLimiter = new KeyedRateLimiter(perMinute, perMinute / 60, now)

  // Connection limits work on the raw Engine.IO connection, so they also cover clients that connect and
  // then never join the Socket.IO namespace.
  io.engine.on('connection', (conn: EngineConnection) => {
    const { key } = ipOf(conn.request)
    const open = (openPerIp.get(key) ?? 0) + 1
    openPerIp.set(key, open)
    conn.once('close', () => {
      const left = (openPerIp.get(key) ?? 1) - 1
      if (left > 0) openPerIp.set(key, left)
      else openPerIp.delete(key)
    })
    // Handshakes that raced past the allowRequest check.
    if (open > maxPerIp || io.engine.clientsCount > maxConnections) {
      dropConnection(conn)
      return
    }
    // Dropping events still costs parsing, so a connection that keeps flooding is cut off.
    const packets = new TokenBucket(FLOOD_BURST_PACKETS, FLOOD_PACKETS_PER_SECOND, now)
    let dropped = false
    conn.on('packet', () => {
      if (dropped || packets.take()) return
      dropped = true
      log('connection dropped: flooding')
      dropConnection(conn)
    })
  })

  io.on('connection', (socket: SlapSocket) => {
    const ip = ipOf(socket.request).key
    const flood = new TokenBucket(SOCKET_EVENTS_PER_SECOND, SOCKET_EVENTS_PER_SECOND, now)
    // Packets beyond the flood budget are dropped (next() is not called).
    socket.use((_packet, next) => {
      if (flood.take()) next()
    })

    /** Runs a handler without ever letting a malformed payload throw into the process. */
    const safe = <A extends unknown[]>(name: string, fn: (...args: A) => void) =>
      (...args: A) => {
        try {
          fn(...args)
        } catch (err) {
          log(`handler ${name} error: ${err instanceof Error ? err.message : 'unknown'}`)
        }
      }

    const roomAttempt = (name: 'room:create' | 'room:join' | 'room:resume', run: (req: unknown) => JoinResult) =>
      safe(name, (req: unknown, ack: unknown) => {
        if (typeof ack !== 'function') return
        const reply = ack as (r: JoinResult) => void
        if (!ipLimiter.take(ip)) {
          reply({ ok: false, error: 'RATE_LIMITED' })
          return
        }
        const res = run(req)
        reply(res)
        if (res.ok && name === 'room:resume') {
          const b = rooms.bindingOf(socket.id)
          if (b) sendSnapshot(b.room, socket.id)
        }
      })

    socket.on('room:create', roomAttempt('room:create', (req) => rooms.create(socket.id, req)))
    socket.on('room:join', roomAttempt('room:join', (req) => rooms.join(socket.id, req)))
    socket.on('room:resume', roomAttempt('room:resume', (req) => rooms.resume(socket.id, req)))
    socket.on('room:ready', safe('room:ready', (req: unknown) => rooms.setReady(socket.id, req)))
    socket.on('room:rematch', safe('room:rematch', () => rooms.rematch(socket.id)))
    socket.on('room:arena', safe('room:arena', (req: unknown) => rooms.setArena(socket.id, req)))
    socket.on('room:leave', safe('room:leave', () => rooms.leave(socket.id)))
    socket.on('match:intent', safe('match:intent', (msg: unknown) => void rooms.intent(socket.id, msg)))
    socket.on(
      'net:ping',
      safe('net:ping', (ack: unknown) => {
        if (typeof ack === 'function') (ack as () => void)()
      }),
    )
    socket.on('disconnect', () => {
      try {
        rooms.disconnect(socket.id)
      } catch (err) {
        log(`disconnect error: ${err instanceof Error ? err.message : 'unknown'}`)
      }
    })
  })

  // Global fixed-rate loop, drift-corrected against an absolute schedule.
  let nextTickAt = now() + tickIntervalMs
  let tickTimer: NodeJS.Timeout | null = null
  const loop = () => {
    let steps = 0
    while (now() >= nextTickAt && steps < MAX_CATCHUP_TICKS) {
      try {
        rooms.tick()
      } catch (err) {
        log(`tick error: ${err instanceof Error ? err.message : 'unknown'}`)
      }
      nextTickAt += tickIntervalMs
      steps++
    }
    // Too far behind (event-loop stall): drop the backlog instead of fast-forwarding matches.
    if (now() - nextTickAt > tickIntervalMs) nextTickAt = now() + tickIntervalMs
    tickTimer = setTimeout(loop, Math.max(0, nextTickAt - now()))
  }
  tickTimer = setTimeout(loop, tickIntervalMs)

  const sweepTimer = setInterval(() => {
    try {
      rooms.sweep()
      ipLimiter.prune()
      handshakeLimiter.prune()
      newPlayerLimiter.prune()
    } catch (err) {
      log(`sweep error: ${err instanceof Error ? err.message : 'unknown'}`)
    }
  }, sweepIntervalMs)

  await new Promise<void>((resolve, reject) => {
    httpServer.once('error', reject)
    httpServer.listen(opts.port ?? 0, opts.host, () => {
      httpServer.off('error', reject)
      resolve()
    })
  })
  const port = (httpServer.address() as AddressInfo).port
  log(`listening on :${port} (origins: ${[...origins].join(', ')})`)

  let closed = false
  return {
    port,
    rooms,
    async close() {
      if (closed) return
      closed = true
      if (tickTimer) clearTimeout(tickTimer)
      clearInterval(sweepTimer)
      rooms.closeAll()
      await new Promise<void>((resolve) => {
        io.close(() => resolve())
      })
    },
  }
}
