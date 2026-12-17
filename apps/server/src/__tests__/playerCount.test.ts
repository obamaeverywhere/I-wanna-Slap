import { afterEach, describe, expect, it } from 'vitest'
import { loadConfig } from '../config'
import { createPlayerCount } from '../playerCount'
import { createSlapServer } from '../server'
import type { SlapServer } from '../server'

const ORIGIN = 'https://obamaeverywhere.github.io'
const servers: SlapServer[] = []
afterEach(async () => void (await Promise.all(servers.splice(0).map((s) => s.close()))))

/** Behaves like the Upstash REST API: a JSON command in, {result} out. */
function fakeStore(initial: string | null) {
  const s = { value: initial, calls: 0, down: false, auth: '' }
  const fetcher = (async (_url: string, init: RequestInit) => {
    s.calls++
    if (s.down) throw new Error('offline')
    s.auth = (init.headers as Record<string, string>).Authorization!
    const [cmd] = JSON.parse(init.body as string) as string[]
    if (cmd === 'GET') return Response.json({ result: s.value })
    s.value = String(Number(s.value ?? 0) + 1)
    return Response.json({ result: Number(s.value) })
  }) as unknown as typeof fetch
  return { s, count: createPlayerCount({ url: 'https://store.test', token: 'abc' }, () => {}, fetcher) }
}
async function start(count: ReturnType<typeof createPlayerCount> | null) {
  const server = await createSlapServer({ port: 0, log: () => {}, playerCount: count })
  servers.push(server)
  return async (method = 'GET', origin: string | null = ORIGIN) => {
    const res = await fetch(`http://127.0.0.1:${server.port}/players`, { method, headers: origin ? { Origin: origin } : {} })
    return { status: res.status, cors: res.headers.get('access-control-allow-origin'), players: ((await res.json()) as { players: number | null }).players }
  }
}

describe('player count', () => {
  it('reads the stored total once and adds players', async () => {
    const { s, count } = fakeStore('41')
    const call = await start(count)
    expect(await call()).toEqual({ status: 200, cors: ORIGIN, players: 41 })
    expect((await call()).players).toBe(41)
    expect(s.calls).toBe(1)
    expect(s.auth).toBe('Bearer abc')
    expect((await call('POST')).players).toBe(42)
    expect((await call()).players).toBe(42)
    expect(s.value).toBe('42')
  })
  it('starts at zero in an empty store', async () => {
    const call = await start(fakeStore(null).count)
    expect((await call()).players).toBe(0)
  })
  it('only counts players coming from the game site', async () => {
    const { s, count } = fakeStore('5')
    const call = await start(count)
    expect((await call('POST', 'https://evil.example')).status).toBe(403)
    expect((await call('POST', null)).status).toBe(403)
    expect((await call('GET', 'https://evil.example')).cors).toBe(null)
    expect(s.value).toBe('5')
  })
  it('limits how many players one address can add', async () => {
    const { s, count } = fakeStore('0')
    const call = await start(count)
    const codes = []
    for (let i = 0; i < 45; i++) codes.push((await call('POST')).status)
    expect(codes.filter((c) => c === 200)).toHaveLength(40)
    expect(codes.at(-1)).toBe(429)
    expect(s.value).toBe('40')
  })
  it('reports no number, and never a made-up one, when the store is down or not set up', async () => {
    const { s, count } = fakeStore('7')
    s.down = true
    const call = await start(count)
    expect(await call()).toMatchObject({ status: 200, players: null })
    expect((await call('POST')).status).toBe(503)
    const off = await start(null)
    expect((await off()).players).toBe(null)
    expect((await off('POST')).status).toBe(503)
  })
  it('needs both settings', () => {
    expect(loadConfig({}).playerCountStore).toBe(null)
    expect(loadConfig({ UPSTASH_REDIS_REST_URL: 'https://a.upstash.io' }).playerCountStore).toBe(null)
    expect(loadConfig({ UPSTASH_REDIS_REST_URL: 'https://a.upstash.io', UPSTASH_REDIS_REST_TOKEN: 't' }).playerCountStore).toEqual({ url: 'https://a.upstash.io', token: 't' })
  })
})
