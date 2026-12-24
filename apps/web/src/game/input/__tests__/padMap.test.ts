import { describe, expect, it } from 'vitest'
import { BINDINGS, type ActionId } from '../bindings'
import { STICK_REST, fightFrame, heldInputs, padKind, readPad, stickDirs, type PadInput } from '../padMap'

/** A fake Gamepad: the listed button indices pressed, plus optional stick and trigger values. */
function gp(pressed: number[] = [], axes: number[] = [0, 0], values: Record<number, number> = {}) {
  return {
    buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: pressed.includes(i), value: values[i] ?? (pressed.includes(i) ? 1 : 0) })),
    axes,
  }
}
const set = (...i: PadInput[]) => new Set<PadInput>(i)
const frame = (now: Set<PadInput>, before = set(), prevMove: -1 | 0 | 1 = 0) => fightFrame<ActionId>(BINDINGS, now, before, prevMove)

describe('controller layout detection', () => {
  it('recognises common controllers from their id', () => {
    expect(padKind('054c-0ce6-DualSense Wireless Controller')).toBe('playstation')
    expect(padKind('Xbox 360 Controller (XInput STANDARD GAMEPAD)')).toBe('xbox')
    expect(padKind('Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e)')).toBe('xbox')
    expect(padKind('Wireless Controller (STANDARD GAMEPAD Vendor: 054c)')).toBe('playstation')
    expect(padKind('057e-2009-Pro Controller')).toBe('nintendo')
    expect(padKind('8BitDo something')).toBe('generic')
  })
})

describe('reading a controller', () => {
  it('maps button positions', () => {
    expect([...readPad(gp([0, 2, 13])).down].sort()).toEqual(['down', 'south', 'west'])
  })
  it('needs half a trigger pull', () => {
    expect(readPad(gp([7], [0, 0], { 7: 0.2 })).down.has('r2')).toBe(false)
    expect(readPad(gp([7], [0, 0], { 7: 0.8 })).down.has('r2')).toBe(true)
  })
  it('ignores broken axis values', () => {
    expect(readPad(gp([], [NaN, 0])).lx).toBe(0)
  })
})

describe('stick', () => {
  it('does not flicker around the threshold', () => {
    let s = stickDirs(readPad(gp([], [0.55, 0])), STICK_REST)
    expect(s.x).toBe(1)
    s = stickDirs(readPad(gp([], [0.4, 0])), s) // between off and on: keeps walking
    expect(s.x).toBe(1)
    s = stickDirs(readPad(gp([], [0.2, 0])), s)
    expect(s.x).toBe(0)
  })
  it('walking diagonally does not jump or block', () => {
    const s = stickDirs(readPad(gp([], [0.9, -0.6])), STICK_REST)
    expect(s).toEqual({ x: 1, y: 0 })
  })
  it('a firm push up counts as up', () => {
    const p = readPad(gp([], [0.1, -0.9]))
    expect(heldInputs(p, stickDirs(p, STICK_REST)).has('up')).toBe(true)
  })
})

describe('fight mapping (from the shared bindings table)', () => {
  it('walks and blocks while held', () => {
    expect(frame(set('left'))).toMatchObject({ move: -1, block: false, presses: [] })
    expect(frame(set('l1'))).toMatchObject({ move: 0, block: true })
    expect(frame(set('down'))).toMatchObject({ block: true })
  })
  it('fires a press once, not every frame it is held', () => {
    expect(frame(set('west')).presses).toEqual(['quick'])
    expect(frame(set('west'), set('west')).presses).toEqual([])
  })
  it('maps every face button and trigger', () => {
    expect(frame(set('south')).presses).toEqual(['jump'])
    expect(frame(set('up')).presses).toEqual(['jump'])
    expect(frame(set('north')).presses).toEqual(['heavy'])
    expect(frame(set('r2')).presses).toEqual(['heavy'])
    expect(frame(set('r1')).presses).toEqual(['quick'])
    expect(frame(set('east')).presses).toEqual(['dodge'])
    expect(frame(set('select')).presses).toEqual(['taunt'])
  })
  it('two buttons for the same action fire it once', () => {
    expect(frame(set('south', 'up')).presses).toEqual(['jump'])
  })
  it('with both directions held, the newer one wins', () => {
    expect(frame(set('left', 'right'), set('left'), -1).move).toBe(1)
    expect(frame(set('left', 'right'), set('left', 'right'), 1).move).toBe(1)
  })
  it('every binding has at least one controller input', () => {
    for (const b of BINDINGS) expect(b.pad.length).toBeGreaterThan(0)
  })
})
