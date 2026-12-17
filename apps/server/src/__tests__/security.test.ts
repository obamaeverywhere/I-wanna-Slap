import { afterEach, describe, expect, it } from 'vitest'
import { io as ioc } from 'socket.io-client'
import type { Socket } from 'socket.io-client'
import { PROTOCOL_VERSION } from '@slap/shared'
import { clientIp, ipKey } from '../clientIp'
import { loadConfig } from '../config'
import { createSlapServer } from '../server'
import type { SlapServer, SlapServerOptions } from '../server'

const servers: SlapServer[] = []
const clients: Socket[] = []
const raws: WebSocket[] = []
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

afterEach(async () => {
  for (const c of clients.splice(0)) c.disconnect()
  for (const w of raws.splice(0)) w.close()
  await Promise.all(servers.splice(0).map((s) => s.close()))
})

async function start(opts: SlapServerOptions = {}) {
  const s = await createSlapServer({ port: 0, tickIntervalMs: 5, log: () => {}, ...opts })
  servers.push(s)
  return s
}
function connect(port: number, headers: Record<string, string> = {}): Promise<Socket | null> {
  const c = ioc(`http://127.0.0.1:${port}`, { transports: ['websocket'], forceNew: true, reconnection: false, extraHeaders: headers })
  clients.push(c)
  return new Promise((r) => {
    c.once('connect', () => r(c))
    c.once('connect_error', () => r(null))
  })
}
/** Engine.IO handshake only: never sends the Socket.IO namespace connect. */
function rawConnect(port: number): Promise<WebSocket | null> {
  const w = new WebSocket(`ws://127.0.0.1:${port}/socket.io/?EIO=4&transport=websocket`)
  raws.push(w)
  return new Promise((r) => {
    w.onmessage = () => r(w)
    w.onerror = () => r(null)
    w.onclose = () => r(null)
  })
}
const req = { version: PROTOCOL_VERSION, appearance: {} }
const create = async (c: Socket | null) => (await c!.emitWithAck('room:create', req)) as { ok: boolean; error?: string; roomCode: string }

describe('client address', () => {
  const r = (headers: Record<string, string>) => ({ headers, socket: { remoteAddress: '10.0.0.1' } }) as never
  it('prefers the edge header and ignores a forged X-Forwarded-For', () => {
    const o = { header: 'cf-connecting-ip', trustProxy: 1 }
    expect(clientIp(r({ 'cf-connecting-ip': '198.51.100.7', 'x-forwarded-for': '1.1.1.1, 2.2.2.2' }), o)).toEqual({ key: '198.51.100.7', source: 'header' })
    expect(clientIp(r({ 'cf-connecting-ip': 'junk', 'x-forwarded-for': '1.1.1.1, 2.2.2.2' }), o)).toEqual({ key: '2.2.2.2', source: 'forwarded' })
  })
  it('ignores proxy headers that are not trusted', () => {
    const h = { 'cf-connecting-ip': '198.51.100.7', 'x-forwarded-for': '1.1.1.1' }
    expect(clientIp(r(h), { header: null, trustProxy: 0 })).toEqual({ key: '10.0.0.1', source: 'socket' })
  })
  it('groups IPv6 by /64 and unwraps mapped IPv4', () => {
    expect(ipKey('2001:db8:0:1::1')).toBe(ipKey('2001:0db8:0000:0001:ffff:1:2:3'))
    expect(ipKey('2001:db8:0:1::1')).not.toBe(ipKey('2001:db8:0:2::1'))
    expect(ipKey('2001:db8::1')).toBe('2001:db8:0:0::/64')
    expect(ipKey('::ffff:203.0.113.5')).toBe('203.0.113.5')
  })
  it('uses the Cloudflare header on Render only', () => {
    expect(loadConfig({ RENDER: 'true' }).clientIpHeader).toBe('cf-connecting-ip')
    expect(loadConfig({}).clientIpHeader).toBeNull()
  })
  it('one player using up their room attempts does not block another', async () => {
    const s = await start({ clientIpHeader: 'cf-connecting-ip', trustProxy: 1, roomAttemptsPerMinute: 1 })
    const a = await connect(s.port, { 'cf-connecting-ip': '198.51.100.1' })
    const b = await connect(s.port, { 'cf-connecting-ip': '198.51.100.2' })
    expect((await create(a)).ok).toBe(true)
    a!.emit('room:leave')
    expect((await create(a)).error).toBe('RATE_LIMITED')
    expect((await create(b)).ok).toBe(true)
  })
})

describe('connection limits', () => {
  it('caps connections per address, counting ones that never join, and frees the slot on close', async () => {
    const s = await start({ maxConnectionsPerIp: 3 })
    const open = [await rawConnect(s.port), await rawConnect(s.port), await rawConnect(s.port)]
    expect(open.every(Boolean)).toBe(true)
    expect(await rawConnect(s.port)).toBeNull()
    expect(await connect(s.port)).toBeNull()
    open[0]!.close()
    await sleep(100)
    expect(await connect(s.port)).not.toBeNull()
  })
  it('caps connections in total', async () => {
    const s = await start({ maxConnections: 2, clientIpHeader: 'cf-connecting-ip' })
    expect(await connect(s.port, { 'cf-connecting-ip': '198.51.100.1' })).not.toBeNull()
    expect(await connect(s.port, { 'cf-connecting-ip': '198.51.100.2' })).not.toBeNull()
    expect(await connect(s.port, { 'cf-connecting-ip': '198.51.100.3' })).toBeNull()
  })
})

describe('flooding', () => {
  it('cuts off a flooding client but not a fast player', async () => {
    const s = await start()
    const player = await connect(s.port)
    const flooder = await connect(s.port)
    for (let i = 0; i < 2000; i++) flooder!.emit('match:intent', { seq: 1 })
    // 50 events/s is far faster than anyone can play.
    for (let i = 0; i < 50; i++) {
      player!.emit('match:intent', { seq: i + 1, intent: { type: 'jump' } })
      await sleep(20)
    }
    expect(flooder!.connected).toBe(false)
    expect(player!.connected).toBe(true)
  })
  it('cuts off a raw flooder that never joined', async () => {
    const s = await start()
    const w = (await rawConnect(s.port))!
    const closed = new Promise<boolean>((r) => {
      w.onclose = () => r(true)
      setTimeout(() => r(false), 2000)
    })
    for (let i = 0; i < 2000; i++) w.send('3')
    expect(await closed).toBe(true)
  })
})

describe('snapshots', () => {
  it('never reveal the random state', async () => {
    const s = await start()
    const a = await connect(s.port)
    const b = await connect(s.port)
    const { roomCode } = await create(a)
    await b!.emitWithAck('room:join', { ...req, roomCode })
    const snap = new Promise<{ state: { rng: number } }>((r) => a!.once('match:snapshot', r))
    a!.emit('room:ready', { ready: true })
    b!.emit('room:ready', { ready: true })
    expect((await snap).state.rng).toBe(0)
    expect([...s.rooms.rooms.values()][0]!.match!.rng).not.toBe(0)
  })
})
