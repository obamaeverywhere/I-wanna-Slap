import { describe, expect, it } from 'vitest'
import { Follow } from '../follow'

describe('Follow', () => {
  it('adds no delay to walking', () => {
    const f = new Follow()
    for (let x = 0; x < 1; x += 0.03) expect(f.to(x, 1 / 60)).toBe(x)
  })
  it('turns a teleport into a short glide that ends exactly on the spot', () => {
    const f = new Follow()
    f.to(2, 1 / 60)
    const first = f.to(-1, 1 / 60)
    expect(first).toBeGreaterThan(1)
    let x = first
    for (let i = 0; i < 60; i++) x = f.to(-1, 1 / 60)
    expect(x).toBeCloseTo(-1, 3)
  })
})
