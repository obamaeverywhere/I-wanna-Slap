import { afterEach, describe, expect, it } from 'vitest'
import { io as ioc } from 'socket.io-client'
import type { Socket } from 'socket.io-client'
import { PROTOCOL_VERSION, REACH, TICK_RATE } from '@slap/shared'
import type { ClientToServerEvents, EventsMessage, JoinResult, RoomState, ServerToClientEvents, SnapshotMessage } from '@slap/shared'
import { createSlapServer } from '../server'
import type { SlapServer, SlapServerOptions } from '../server'

type Client = Socket<ServerToClientEvents, ClientToServerEvents>
const V = PROTOCOL_VERSION
const APP = { displayName: 'P', topColor: '#ff0000' }

const servers: SlapServer[] = []
const clients: Client[] = []

afterEach(async () => {
  for (const c of clients.splice(0)) c.disconnect()
  await Promise.all(servers.splice(0).map((s) => s.close()))
})

async function start(opts: SlapServerOptions = {}) {
  const s = await createSlapServer({ port: 0, tickIntervalMs: 2, sweepIntervalMs: 20, roomAttemptsPerMinute: 1000, log: () => {}, ...opts })
  servers.push(s)
  return s
}

function connect(port: number, extra: Record<string, unknown> = {}): Promise<Client> {
  const c: Client = ioc(`http://127.0.0.1:${port}`, { transports: ['websocket'], forceNew: true, reconnection: false, ...extra })
  clients.push(c)
  return new Promise((resolve, reject) => {
    c.once('connect', () => resolve(c))
    c.once('connect_error', reject)
  })
}

function waitFor<T>(c: Client, ev: keyof ServerToClientEvents, pred: (arg: T) => boolean = () => true, ms = 3000): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      c.off(ev, handler as never)
      reject(new Error(`timeout waiting for ${ev}`))
    }, ms)
    const handler = (arg: T) => {
      if (!pred(arg)) return
      clearTimeout(timer)
      c.off(ev, handler as never)
      resolve(arg)
    }
    c.on(ev, handler as never)
  })
}

type Health = { ok: boolean; rooms: number; uptime: number }
const health = async (port: number) => (await (await fetch(`http://127.0.0.1:${port}/health`)).json()) as Health

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

function okRes(r: JoinResult) {
  if (!r.ok) throw new Error(`expected ok, got ${r.error}`)
  return r
}

async function pair(port: number) {
  const a = await connect(port)
  const b = await connect(port)
  const ra = okRes(await a.emitWithAck('room:create', { version: V, appearance: APP }))
  const rb = okRes(await b.emitWithAck('room:join', { version: V, roomCode: ra.roomCode, appearance: APP }))
  return { a, b, ra, rb }
}

async function playing(port: number) {
  const p = await pair(port)
  const pa = waitFor<RoomState>(p.a, 'room:state', (s) => s.status === 'playing')
  const pb = waitFor<RoomState>(p.b, 'room:state', (s) => s.status === 'playing')
  p.a.emit('room:ready', { ready: true })
  p.b.emit('room:ready', { ready: true })
  await Promise.all([pa, pb])
  return p
}

const fighting = (c: Client) => waitFor<SnapshotMessage>(c, 'match:snapshot', (m) => m.state.phase === 'fighting')

describe('http', () => {
  it('GET /health', async () => {
    const s = await start()
    const res = await fetch(`http://127.0.0.1:${s.port}/health`)
    expect(res.status).toBe(200)
    const body = (await res.json()) as Health
    expect(body).toMatchObject({ ok: true, rooms: 0 })
    expect(typeof body.uptime).toBe('number')
    expect((await fetch(`http://127.0.0.1:${s.port}/nope`)).status).toBe(404)
  })
})

describe('rooms over sockets', () => {
  it('create + join; both receive room:state readying', async () => {
    const s = await start()
    const a = await connect(s.port)
    const b = await connect(s.port)
    const ra = okRes(await a.emitWithAck('room:create', { version: V, appearance: APP }))
    expect(ra.playerIndex).toBe(0)
    const stA = waitFor<RoomState>(a, 'room:state', (r) => r.status === 'readying')
    const rb = okRes(await b.emitWithAck('room:join', { version: V, roomCode: ra.roomCode, appearance: APP }))
    expect(rb.playerIndex).toBe(1)
    expect((await stA).players).toHaveLength(2)
    expect((await health(s.port)).rooms).toBe(1)
  })

  it('errors: ROOM_NOT_FOUND, ROOM_FULL, VERSION_MISMATCH, malformed payloads', async () => {
    const s = await start()
    const { ra } = await pair(s.port)
    const c = await connect(s.port)
    expect(await c.emitWithAck('room:join', { version: V, roomCode: '22222222', appearance: APP })).toEqual({ ok: false, error: 'ROOM_NOT_FOUND' })
    expect(await c.emitWithAck('room:join', { version: V, roomCode: ra.roomCode, appearance: APP })).toEqual({ ok: false, error: 'ROOM_FULL' })
    expect(await c.emitWithAck('room:create', { version: 999, appearance: APP })).toEqual({ ok: false, error: 'VERSION_MISMATCH' })
    expect(await c.emitWithAck('room:create', { version: V, appearance: null })).toEqual({ ok: false, error: 'BAD_REQUEST' })
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const raw = c as any
    expect(await raw.emitWithAck('room:create', null)).toEqual({ ok: false, error: 'BAD_REQUEST' })
    expect(await raw.emitWithAck('room:resume', 'garbage')).toEqual({ ok: false, error: 'BAD_REQUEST' })
    raw.emit('room:create', { version: V, appearance: APP }) // no ack: ignored
    raw.emit('match:intent', { seq: 'x', intent: { type: 'slap', power: 'mega' } })
    raw.emit('room:ready', null)
    raw.emit('net:ping', 'not-a-function')
    // Server is still alive and the socket still works.
    await c.timeout(1000).emitWithAck('net:ping')
    const r = okRes(await c.emitWithAck('room:create', { version: V, appearance: APP }))
    expect(r.playerIndex).toBe(0)
  })

  it('oversized payloads are refused (connection dropped) without hurting the server', async () => {
    const s = await start()
    const c = await connect(s.port)
    const dropped = new Promise((r) => c.once('disconnect', r))
    c.emit('room:create', { version: V, appearance: { displayName: 'x'.repeat(64 * 1024) } }, () => {})
    await dropped
    const d = await connect(s.port)
    okRes(await d.emitWithAck('room:create', { version: V, appearance: APP }))
  })

  it('rate-limits create/join/resume attempts per IP', async () => {
    const s = await start({ roomAttemptsPerMinute: 3 })
    const c = await connect(s.port)
    for (let i = 0; i < 3; i++) {
      expect(await c.emitWithAck('room:join', { version: V, roomCode: '22222222', appearance: APP })).toEqual({ ok: false, error: 'ROOM_NOT_FOUND' })
    }
    const other = await connect(s.port) // same IP, other socket
    expect(await other.emitWithAck('room:create', { version: V, appearance: APP })).toEqual({ ok: false, error: 'RATE_LIMITED' })
  })
})

describe('match over sockets', () => {
  it('ready -> playing -> snapshots on both; a slap changes HP on both clients', async () => {
    const s = await start()
    const { a, b } = await playing(s.port)
    const [sa, sb] = await Promise.all([fighting(a), fighting(b)])
    expect(sa.state.fighters[1].hp).toBe(100)
    expect(sb.state.phase).toBe('fighting')
    const hitA = waitFor<SnapshotMessage>(a, 'match:snapshot', (m) => m.state.fighters[1].hp < 100)
    const hitB = waitFor<SnapshotMessage>(b, 'match:snapshot', (m) => m.state.fighters[1].hp < 100)
    const ev = waitFor<EventsMessage>(b, 'match:events', (m) => m.events.some((e) => e.type === 'hit'))
    const near = waitFor<SnapshotMessage>(a, 'match:snapshot', (m) => m.state.fighters[1].x - m.state.fighters[0].x <= REACH)
    a.emit('match:intent', { seq: 1, intent: { type: 'move', dir: 1 } })
    await near
    a.emit('match:intent', { seq: 2, intent: { type: 'slap', power: 'quick' } })
    const [ha, hb] = await Promise.all([hitA, hitB])
    expect(ha.ackSeq).toBe(2)
    expect(hb.ackSeq).toBe(0) // ackSeq is per receiving player
    expect(hb.state.fighters[1].hp).toBeLessThan(100)
    await ev
  })

  it('default tick interval delivers ~TICK_RATE snapshots per second', async () => {
    const s = await start({ tickIntervalMs: undefined })
    const { a } = await playing(s.port)
    await waitFor<SnapshotMessage>(a, 'match:snapshot')
    let n = 0
    a.on('match:snapshot', () => n++)
    await sleep(1000)
    expect(n).toBeGreaterThanOrEqual(TICK_RATE - 5)
    expect(n).toBeLessThanOrEqual(TICK_RATE + 5)
  })

  it('a duplicated/replayed seq is ignored', async () => {
    const s = await start()
    const { a } = await playing(s.port)
    await fighting(a)
    const slapStarts = () => waitFor<EventsMessage>(a, 'match:events', (m) => m.events.some((e) => e.type === 'slapStart' && e.fighter === 0), 400)
    let p = slapStarts()
    a.emit('match:intent', { seq: 7, intent: { type: 'slap', power: 'quick' } })
    await p
    // Wait until fighter 0 is idle again so a new press would certainly start a slap.
    await waitFor<SnapshotMessage>(a, 'match:snapshot', (m) => m.state.fighters[0].action === 'idle' && m.state.phase === 'fighting')
    p = slapStarts()
    a.emit('match:intent', { seq: 7, intent: { type: 'slap', power: 'quick' } })
    a.emit('match:intent', { seq: 3, intent: { type: 'slap', power: 'quick' } })
    await expect(p).rejects.toThrow(/timeout/)
    p = slapStarts()
    a.emit('match:intent', { seq: 8, intent: { type: 'slap', power: 'quick' } })
    await p
    const snap = await waitFor<SnapshotMessage>(a, 'match:snapshot')
    expect(snap.ackSeq).toBe(8)
  })

  it('disconnect pauses the match; grace expiry closes the room for the opponent', async () => {
    const s = await start({ graceSeconds: 0.3 })
    const { a, b } = await playing(s.port)
    await fighting(a)
    const offline = waitFor<RoomState>(a, 'room:state', (r) => r.players.some((p) => !p.connected))
    b.disconnect()
    await offline
    let snaps = 0
    a.on('match:snapshot', () => snaps++)
    const closed = waitFor<string>(a, 'room:closed')
    await sleep(150)
    expect(snaps).toBe(0) // paused: no ticks
    expect(await closed).toBe('OPPONENT_LEFT')
    expect((await health(s.port)).rooms).toBe(0)
  })

  it('resume with token restores the seat (state + snapshot), bad token rejected, old socket kicked', async () => {
    const s = await start({ graceSeconds: 5 })
    const { a, b, rb } = await playing(s.port)
    await fighting(a)
    b.disconnect()
    await waitFor<RoomState>(a, 'room:state', (r) => r.players.some((p) => !p.connected))
    const c = await connect(s.port)
    expect(await c.emitWithAck('room:resume', { version: V, roomCode: rb.roomCode, playerToken: 'A'.repeat(22) })).toEqual({ ok: false, error: 'BAD_TOKEN' })
    const snap = waitFor<SnapshotMessage>(c, 'match:snapshot')
    const back = waitFor<RoomState>(a, 'room:state', (r) => r.players.every((p) => p.connected))
    const res = okRes(await c.emitWithAck('room:resume', { version: V, roomCode: rb.roomCode.toLowerCase(), playerToken: rb.playerToken }))
    expect(res.playerIndex).toBe(1)
    expect(res.room.status).toBe('playing')
    expect((await snap).state.phase).toBe('fighting')
    await back
    // Ticking resumed: A sees the tick advance.
    const t0 = (await waitFor<SnapshotMessage>(a, 'match:snapshot')).state.tick
    await waitFor<SnapshotMessage>(a, 'match:snapshot', (m) => m.state.tick > t0 + 5)
    // A second resume with the same token takes over and kicks the previous socket.
    const d = await connect(s.port)
    const kicked = new Promise((r) => c.once('disconnect', r))
    okRes(await d.emitWithAck('room:resume', { version: V, roomCode: rb.roomCode, playerToken: rb.playerToken }))
    await kicked
    await sleep(30)
    expect(s.rooms.rooms.get(rb.roomCode)!.seats[1]!.connected).toBe(true)
  })

  it('rematch flow: finished -> both rematch -> playing', async () => {
    const s = await start()
    const { a, b, ra } = await playing(s.port)
    await fighting(a)
    // Shortcut to the end of a match (a full match is covered by the rooms unit test).
    const room = s.rooms.rooms.get(ra.roomCode)!
    room.match = { ...room.match!, phase: 'matchOver', winner: 0 }
    await Promise.all([
      waitFor<RoomState>(a, 'room:state', (r) => r.status === 'finished'),
      waitFor<RoomState>(b, 'room:state', (r) => r.status === 'finished'),
    ])
    const voted = waitFor<RoomState>(b, 'room:state', (r) => r.players[0].wantsRematch)
    a.emit('room:rematch')
    await voted
    const again = waitFor<RoomState>(a, 'room:state', (r) => r.status === 'playing')
    const fresh = waitFor<SnapshotMessage>(b, 'match:snapshot', (m) => m.state.phase === 'countdown' && m.state.tick < 10)
    b.emit('room:rematch')
    await again
    await fresh
  })

  it('leave sends OPPONENT_LEFT to the other player', async () => {
    const s = await start()
    const { a, b } = await pair(s.port)
    const closed = waitFor<string>(b, 'room:closed')
    a.emit('room:leave')
    expect(await closed).toBe('OPPONENT_LEFT')
  })
})

describe('origin allowlist', () => {
  it('rejects a foreign Origin and accepts an allowed one', async () => {
    const s = await start({ origins: ['https://good.example'] })
    await expect(connect(s.port, { extraHeaders: { Origin: 'https://evil.example' } })).rejects.toBeTruthy()
    const ok = await connect(s.port, { extraHeaders: { Origin: 'https://good.example' } })
    expect(ok.connected).toBe(true)
  })
})
