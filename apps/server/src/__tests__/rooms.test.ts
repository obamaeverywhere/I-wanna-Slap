import { describe, expect, it } from 'vitest'
import { ARENA_IDS, MAX_INTENTS_PER_SECOND, PROTOCOL_VERSION, REACH, ROOM_CODE_ALPHABET, ROOM_CODE_LENGTH } from '@slap/shared'
import type { JoinResult, SimEvent } from '@slap/shared'
import { RoomManager, normaliseCode, parseIntentMessage, tokensEqual } from '../rooms'
import type { CloseReason, Room } from '../rooms'

const V = PROTOCOL_VERSION
const APP = { displayName: 'Tester', hairStyle: 'afro' }

function setup(opts: { graceSeconds?: number; idleTtlSeconds?: number } = {}) {
  let t = 1000
  let seed = 1
  const calls = {
    state: [] as Room[],
    ticks: [] as { room: Room; events: SimEvent[] }[],
    closed: [] as { id: string; reason: CloseReason }[],
    kicked: [] as string[],
  }
  const rooms = new RoomManager({
    graceSeconds: opts.graceSeconds ?? 30,
    idleTtlSeconds: opts.idleTtlSeconds ?? 600,
    now: () => t,
    randomSeed: () => seed++,
    hooks: {
      state: (r) => calls.state.push(r),
      tick: (room, events) => calls.ticks.push({ room, events }),
      closed: (id, reason) => calls.closed.push({ id, reason }),
      kick: (id) => calls.kicked.push(id),
    },
  })
  return { rooms, calls, advance: (ms: number) => (t += ms) }
}

function ok(res: JoinResult) {
  if (!res.ok) throw new Error(`expected ok, got ${res.error}`)
  return res
}

function pair(rooms: RoomManager) {
  const a = ok(rooms.create('A', { version: V, appearance: APP }))
  const b = ok(rooms.join('B', { version: V, roomCode: a.roomCode, appearance: {} }))
  return { a, b, room: rooms.rooms.get(a.roomCode)! }
}

function startMatch(rooms: RoomManager) {
  const p = pair(rooms)
  rooms.setReady('A', { ready: true })
  rooms.setReady('B', { ready: true })
  return p
}

describe('room lifecycle', () => {
  it('creates a room with a valid code and secret token, creator is player 0', () => {
    const { rooms } = setup()
    const a = ok(rooms.create('A', { version: V, appearance: APP }))
    expect(a.playerIndex).toBe(0)
    expect(a.roomCode).toHaveLength(ROOM_CODE_LENGTH)
    for (const ch of a.roomCode) expect(ROOM_CODE_ALPHABET).toContain(ch)
    expect(a.playerToken).toMatch(/^[A-Za-z0-9_-]{22}$/)
    expect(a.room.status).toBe('waiting')
    expect(a.room.players[0].appearance.displayName).toBe('Tester')
    expect(JSON.stringify(a.room)).not.toContain(a.playerToken)
  })

  it('join fills seat 1 and moves to readying; errors for unknown/full/bad version/bad payload', () => {
    const { rooms } = setup()
    const { a, b } = pair(rooms)
    expect(b.playerIndex).toBe(1)
    expect(b.room.status).toBe('readying')
    expect(b.playerToken).not.toBe(a.playerToken)
    expect(rooms.join('C', { version: V, roomCode: a.roomCode, appearance: {} })).toEqual({ ok: false, error: 'ROOM_FULL' })
    expect(rooms.join('C', { version: V, roomCode: '22222222', appearance: {} })).toEqual({ ok: false, error: 'ROOM_NOT_FOUND' })
    expect(rooms.join('C', { version: V + 1, roomCode: a.roomCode, appearance: {} })).toEqual({ ok: false, error: 'VERSION_MISMATCH' })
    expect(rooms.join('C', { version: V, roomCode: a.roomCode, appearance: null })).toEqual({ ok: false, error: 'BAD_REQUEST' })
    expect(rooms.join('C', { version: V, roomCode: 'nope', appearance: {} })).toEqual({ ok: false, error: 'BAD_REQUEST' })
    expect(rooms.join('C', null)).toEqual({ ok: false, error: 'BAD_REQUEST' })
    expect(rooms.create('C', { version: V, appearance: 'x' })).toEqual({ ok: false, error: 'BAD_REQUEST' })
    expect(rooms.create('C', { version: '1', appearance: APP })).toEqual({ ok: false, error: 'VERSION_MISMATCH' })
  })

  it('accepts lowercase codes and allows one seat per socket', () => {
    const { rooms } = setup()
    const a = ok(rooms.create('A', { version: V, appearance: APP }))
    expect(rooms.create('A', { version: V, appearance: APP })).toEqual({ ok: false, error: 'BAD_REQUEST' })
    expect(rooms.join('A', { version: V, roomCode: a.roomCode, appearance: APP })).toEqual({ ok: false, error: 'BAD_REQUEST' })
    expect(ok(rooms.join('B', { version: V, roomCode: a.roomCode.toLowerCase(), appearance: APP })).playerIndex).toBe(1)
  })

  it('ready -> playing when both ready; ready flags reset; ticks step the match', () => {
    const { rooms, calls } = setup()
    const { room } = pair(rooms)
    rooms.setReady('A', { ready: true })
    expect(room.status).toBe('readying')
    rooms.setReady('B', { ready: 'yes' }) // malformed, ignored
    expect(room.status).toBe('readying')
    rooms.setReady('B', { ready: true })
    expect(room.status).toBe('playing')
    expect(room.seats.every((s) => s && !s.ready)).toBe(true)
    rooms.tick()
    rooms.tick()
    expect(room.match!.tick).toBe(2)
    expect(calls.ticks).toHaveLength(2)
    expect(calls.ticks[0].events.some((e) => e.type === 'roundStart')).toBe(true)
  })

  it('leave closes the room and tells the opponent', () => {
    const { rooms, calls } = setup()
    const { room } = pair(rooms)
    rooms.leave('B')
    expect(calls.closed).toEqual([{ id: 'A', reason: 'OPPONENT_LEFT' }])
    expect(rooms.rooms.has(room.code)).toBe(false)
    expect(rooms.bindingOf('A')).toBeUndefined()
    // freed socket can create a new room
    ok(rooms.create('A', { version: V, appearance: APP }))
  })

  it('idle rooms expire with EXPIRED', () => {
    const { rooms, calls, advance } = setup({ idleTtlSeconds: 60 })
    const a = ok(rooms.create('A', { version: V, appearance: APP }))
    advance(59_000)
    rooms.sweep()
    expect(rooms.rooms.has(a.roomCode)).toBe(true)
    advance(2_000)
    rooms.sweep()
    expect(rooms.rooms.has(a.roomCode)).toBe(false)
    expect(calls.closed).toEqual([{ id: 'A', reason: 'EXPIRED' }])
  })
})

describe('intents', () => {
  it('parseIntentMessage is strict and rebuilds the object', () => {
    expect(parseIntentMessage({ seq: 1, intent: { type: 'slap', power: 'quick', hp: 0 } })).toEqual({ seq: 1, intent: { type: 'slap', power: 'quick' } })
    expect(parseIntentMessage({ seq: 2, intent: { type: 'block', held: true } })).toEqual({ seq: 2, intent: { type: 'block', held: true } })
    expect(parseIntentMessage({ seq: 3, intent: { type: 'move', dir: -1, x: 99 } })).toEqual({ seq: 3, intent: { type: 'move', dir: -1 } })
    expect(parseIntentMessage({ seq: 4, intent: { type: 'jump', vy: 9 } })).toEqual({ seq: 4, intent: { type: 'jump' } })
    for (const bad of [
      null,
      42,
      [],
      { seq: 0, intent: { type: 'dodge' } },
      { seq: -1, intent: { type: 'dodge' } },
      { seq: 1.5, intent: { type: 'dodge' } },
      { seq: '1', intent: { type: 'dodge' } },
      { seq: Number.MAX_SAFE_INTEGER + 2, intent: { type: 'dodge' } },
      { seq: 1, intent: { type: 'slap', power: 'mega' } },
      { seq: 1, intent: { type: 'block' } },
      { seq: 1, intent: { type: 'teleport' } },
      { seq: 1, intent: { type: 'move' } },
      { seq: 1, intent: { type: 'move', dir: 5 } },
      { seq: 1, intent: { type: 'move', dir: '1' } },
      { seq: 1, intent: { type: 'move', dir: NaN } },
      { seq: 1, intent: 'slap' },
      { seq: 1 },
    ]) {
      expect(parseIntentMessage(bad)).toBeNull()
    }
  })

  it('accepts only while playing, from a bound socket, with increasing seq', () => {
    const { rooms } = setup()
    const { room } = pair(rooms)
    expect(rooms.intent('A', { seq: 1, intent: { type: 'dodge' } })).toBe(false) // not playing
    rooms.setReady('A', { ready: true })
    rooms.setReady('B', { ready: true })
    expect(rooms.intent('X', { seq: 1, intent: { type: 'dodge' } })).toBe(false) // unbound
    expect(rooms.intent('A', { seq: 5, intent: { type: 'dodge' } })).toBe(true)
    expect(rooms.intent('A', { seq: 5, intent: { type: 'dodge' } })).toBe(false) // duplicate
    expect(rooms.intent('A', { seq: 3, intent: { type: 'dodge' } })).toBe(false) // replay
    expect(rooms.intent('A', { seq: 6, intent: { type: 'dodge' } })).toBe(true)
    // B has its own independent sequence
    expect(rooms.intent('B', { seq: 1, intent: { type: 'taunt' } })).toBe(true)
    expect(room.seats[0]!.lastSeq).toBe(6)
    expect(room.seats[1]!.lastSeq).toBe(1)
  })

  it('rate-limits intents with a token bucket', () => {
    const { rooms, advance } = setup()
    startMatch(rooms)
    let accepted = 0
    for (let i = 1; i <= MAX_INTENTS_PER_SECOND + 10; i++) if (rooms.intent('A', { seq: i, intent: { type: 'block', held: i % 2 === 0 } })) accepted++
    expect(accepted).toBe(MAX_INTENTS_PER_SECOND)
    advance(1000)
    expect(rooms.intent('A', { seq: 1000, intent: { type: 'dodge' } })).toBe(true)
  })
})

describe('disconnect / reconnect', () => {
  it('pauses the match while a player is offline and resumes on room:resume', () => {
    const { rooms } = setup()
    const { b, room } = startMatch(rooms)
    rooms.tick()
    rooms.intent('B', { seq: 9, intent: { type: 'dodge' } })
    rooms.disconnect('B')
    expect(room.seats[1]!.connected).toBe(false)
    rooms.tick()
    rooms.tick()
    expect(room.match!.tick).toBe(1)
    expect(rooms.intent('A', { seq: 1, intent: { type: 'dodge' } })).toBe(false) // paused
    const r = ok(rooms.resume('B2', { version: V, roomCode: b.roomCode, playerToken: b.playerToken }))
    expect(r.playerIndex).toBe(1)
    expect(r.room.status).toBe('playing')
    rooms.tick()
    expect(room.match!.tick).toBe(2)
    // seq is per connection: the new socket starts over
    expect(rooms.intent('B2', { seq: 1, intent: { type: 'dodge' } })).toBe(true)
  })

  it('rejects bad tokens and unknown rooms', () => {
    const { rooms } = setup()
    const { a } = pair(rooms)
    expect(rooms.resume('Z', { version: V, roomCode: a.roomCode, playerToken: 'x'.repeat(22) })).toEqual({ ok: false, error: 'BAD_TOKEN' })
    expect(rooms.resume('Z', { version: V, roomCode: '33333333', playerToken: a.playerToken })).toEqual({ ok: false, error: 'ROOM_NOT_FOUND' })
    expect(rooms.resume('Z', { version: V, roomCode: a.roomCode, playerToken: 5 })).toEqual({ ok: false, error: 'BAD_REQUEST' })
    expect(rooms.resume('Z', { version: 0, roomCode: a.roomCode, playerToken: a.playerToken })).toEqual({ ok: false, error: 'VERSION_MISMATCH' })
  })

  it('a second resume kicks the old socket; its late disconnect is ignored', () => {
    const { rooms, calls } = setup()
    const { a, room } = pair(rooms)
    ok(rooms.resume('A2', { version: V, roomCode: a.roomCode, playerToken: a.playerToken }))
    expect(calls.kicked).toEqual(['A'])
    rooms.disconnect('A') // stale
    expect(room.seats[0]!.connected).toBe(true)
    expect(room.seats[0]!.socketId).toBe('A2')
  })

  it('grace expiry closes the room and notifies the remaining player', () => {
    const { rooms, calls, advance } = setup({ graceSeconds: 5 })
    const { room } = startMatch(rooms)
    rooms.disconnect('A')
    advance(4_000)
    rooms.sweep()
    expect(rooms.rooms.has(room.code)).toBe(true)
    advance(1_000)
    rooms.sweep()
    expect(rooms.rooms.has(room.code)).toBe(false)
    expect(calls.closed).toEqual([{ id: 'B', reason: 'OPPONENT_LEFT' }])
  })

  it('resume works while waiting (and a reconnected player can still be joined)', () => {
    const { rooms } = setup()
    const a = ok(rooms.create('A', { version: V, appearance: APP }))
    rooms.disconnect('A')
    ok(rooms.resume('A2', { version: V, roomCode: a.roomCode, playerToken: a.playerToken }))
    ok(rooms.join('B', { version: V, roomCode: a.roomCode, appearance: APP }))
  })
})

describe('full match + rematch', () => {
  it('plays to matchOver, finishes, and both rematch votes start a new match', () => {
    const { rooms, advance, calls } = setup()
    const { room } = startMatch(rooms)
    let seq = 0
    for (let i = 0; i < 20_000 && room.status === 'playing'; i++) {
      advance(1000 / 30)
      const m = room.match!
      if (m.phase === 'fighting' && m.fighters[0].action === 'idle') {
        // Walk in, then slap. (Held input survives the round change but the positions reset.)
        const near = m.fighters[1].x - m.fighters[0].x <= REACH
        rooms.intent('A', { seq: ++seq, intent: near ? { type: 'slap', power: 'heavy' } : { type: 'move', dir: 1 } })
      }
      rooms.tick()
    }
    expect(room.status).toBe('finished')
    expect(room.match!.phase).toBe('matchOver')
    expect(room.match!.winner).toBe(0)
    const hits = calls.ticks.flatMap((t) => t.events).filter((e) => e.type === 'hit')
    expect(hits.length).toBeGreaterThan(0)
    const tickAtEnd = room.match!.tick
    rooms.tick()
    expect(room.match!.tick).toBe(tickAtEnd) // no ticking while finished
    rooms.rematch('A')
    expect(room.status).toBe('finished')
    expect(room.seats[0]!.wantsRematch).toBe(true)
    rooms.rematch('B')
    expect(room.status).toBe('playing')
    expect(room.match!.tick).toBe(0)
    expect(room.seats.every((s) => s && !s.wantsRematch)).toBe(true)
  })
})

describe('helpers', () => {
  it('normaliseCode and tokensEqual', () => {
    expect(normaliseCode('abcdefgh')).toBe('ABCDEFGH')
    expect(normaliseCode('ABCDEFG0')).toBeNull()
    expect(normaliseCode('ABC')).toBeNull()
    expect(normaliseCode(12345678)).toBeNull()
    expect(tokensEqual('abc', 'abc')).toBe(true)
    expect(tokensEqual('abc', 'abcd')).toBe(false)
  })
})

describe('arena', () => {
  it('uses the creator\'s pick for both players, with a safe default', () => {
    const { rooms } = setup()
    const a = ok(rooms.create('A', { version: V, appearance: APP, arena: 'wedding' }))
    const b = ok(rooms.join('B', { version: V, roomCode: a.roomCode, appearance: {}, arena: 'rooftop' }))
    expect(b.room.arena).toBe('wedding')
    expect(ok(rooms.create('C', { version: V, appearance: APP })).room.arena).toBe('stadium')
    expect(ok(rooms.create('D', { version: V, appearance: APP, arena: '__proto__' })).room.arena).toBe('stadium')
  })

  it('only the creator can change it, only to a known arena, and not during a match', () => {
    const { rooms, calls } = setup()
    const { room } = pair(rooms)
    rooms.setArena('B', { arena: 'rooftop' })
    rooms.setArena('A', { arena: 'moon' })
    rooms.setArena('A', null)
    expect(room.arena).toBe('stadium')
    const before = calls.state.length
    rooms.setArena('A', { arena: 'rooftop' })
    expect(room.arena).toBe('rooftop')
    expect(calls.state.length).toBe(before + 1)
    rooms.setReady('A', { ready: true })
    rooms.setReady('B', { ready: true })
    rooms.setArena('A', { arena: 'wedding' })
    expect(room.arena).toBe('rooftop')
  })

  it('random rolls a different arena when a match starts', () => {
    const { rooms } = setup()
    const { room } = pair(rooms)
    rooms.setArena('A', { arena: 'random' })
    const lobby = room.arena
    rooms.setReady('A', { ready: true })
    rooms.setReady('B', { ready: true })
    expect(ARENA_IDS).toContain(room.arena)
    expect(room.arena).not.toBe(lobby)
    expect(rooms.toRoomState(room).arenaChoice).toBe('random')
  })

  it('limits how fast it can be changed', () => {
    const { rooms, calls, advance } = setup()
    pair(rooms)
    const before = calls.state.length
    for (let i = 0; i < 50; i++) rooms.setArena('A', { arena: i % 2 ? 'rooftop' : 'wedding' })
    expect(calls.state.length - before).toBe(6)
    advance(1000)
    rooms.setArena('A', { arena: 'teaStall' })
    expect(calls.state.length - before).toBe(7)
  })
})
