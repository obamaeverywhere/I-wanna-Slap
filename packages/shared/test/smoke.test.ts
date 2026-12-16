import { describe, expect, it } from 'vitest'
import { createMatch, sanitizeAppearance } from '../src'

describe('shared package smoke', () => {
  it('creates a match in countdown', () => {
    expect(createMatch({ seed: 1 }).phase).toBe('countdown')
  })
  it('rejects non-object appearances', () => {
    expect(sanitizeAppearance('nope')).toBeNull()
    expect(sanitizeAppearance({ skinTone: 'javascript:alert(1)' })?.skinTone).toBe('#e0a47a')
  })
})
