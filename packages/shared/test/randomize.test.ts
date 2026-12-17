import { describe, expect, it } from 'vitest'
import { sanitizeAppearance } from '../src'
import { randomizeAppearance } from '../../../apps/web/src/creator/options'
import { PRESET_ROSTER } from '../../../apps/web/src/scene/characters/presets'

describe('randomizeAppearance', () => {
  it('gives a new name and a voice that fit the look, and stays valid', () => {
    const base = PRESET_ROSTER[0]!
    const rolls = Array.from({ length: 400 }, () => randomizeAppearance(base))
    expect(new Set(rolls.map((r) => r.displayName)).size).toBeGreaterThan(50)
    expect(new Set(rolls.map((r) => r.voice))).toEqual(new Set(['male', 'female']))
    for (const r of rolls) {
      expect(sanitizeAppearance(r)).toEqual(r)
      expect(r.id).toBe(base.id)
      if (r.voice === 'female') expect(r.accessories.some((a) => a === 'beard' || a === 'mustache')).toBe(false)
      const hair = r.voice === 'female' ? ['bun', 'bob', 'ponytail', 'long'] : ['spiky', 'mohawk', 'bald', 'buzz', 'afro', 'curly', 'quiff']
      expect(hair).toContain(r.hairStyle)
      if (r.voice === 'male') {
        expect(r.bottomStyle).not.toBe('skirt')
        expect(r.accessories).not.toContain('hoopEarrings')
      }
      const female = /(Begum|Akter|Khatun|Khala|Apa|Bibi|Sultana|Rani)$/.test(r.displayName)
      expect(female).toBe(r.voice === 'female')
    }
  })
})
