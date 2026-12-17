import { describe, expect, it } from 'vitest'
import {
  ACCESSORIES,
  APPEARANCE_DEFAULTS,
  BOTTOM_STYLES,
  BROW_STYLES,
  DISPLAY_NAME_MAX,
  FACE_SHAPES,
  HAIR_STYLES,
  PROPORTION_RANGES,
  TOP_STYLES,
  conflictingAccessories,
  sanitizeAccessories,
  sanitizeAppearance,
  sanitizeColor,
  sanitizeDisplayName,
  type CharacterAppearance,
} from '../src'
import { PRESET_ROSTER } from '../../../apps/web/src/scene/characters/presets'

const full = (): CharacterAppearance => ({
  id: 'abc-123',
  displayName: 'Tester',
  faceShape: 'heart',
  skinTone: '#aabbcc',
  hairStyle: 'afro',
  hairColor: '#112233',
  browStyle: 'thin',
  eyeColor: '#445566',
  topStyle: 'hoodie',
  topColor: '#778899',
  bottomStyle: 'trackPants',
  bottomColor: '#000000',
  shoeColor: '#ffffff',
  accentColor: '#123456',
  accessories: ['cap', 'glasses', 'beard'],
  proportions: { height: 1, headSize: 1.1, bodyWidth: 1, armLength: 1 },
  handedness: 'left',
  voice: 'female',
})

describe('sanitizeAppearance: shape', () => {
  it('returns null for non-objects', () => {
    for (const v of [null, undefined, 0, NaN, 'x', true, [], [full()], () => 1, Symbol('s')]) {
      expect(sanitizeAppearance(v)).toBeNull()
    }
  })

  it('fills every field with defaults from an empty object', () => {
    const a = sanitizeAppearance({})!
    expect(a).toMatchObject(APPEARANCE_DEFAULTS)
    expect(a.accessories).toEqual([])
    for (const k of Object.keys(PROPORTION_RANGES) as (keyof typeof PROPORTION_RANGES)[]) {
      const [lo, hi] = PROPORTION_RANGES[k]
      expect(a.proportions[k]).toBeCloseTo((lo + hi) / 2, 3)
    }
  })

  it('accepts legacy (pre-outfit) saved data and defaults the new fields', () => {
    const legacy = { ...full() } as Partial<CharacterAppearance>
    delete legacy.topStyle
    delete legacy.bottomStyle
    delete legacy.browStyle
    const a = sanitizeAppearance(legacy)!
    expect(a.topStyle).toBe('tank')
    expect(a.bottomStyle).toBe('shorts')
    expect(a.browStyle).toBe('classic')
    expect(a.hairStyle).toBe('afro')
  })

  it('gives characters saved before voices existed a sensible voice, and keeps an explicit choice', () => {
    for (const p of PRESET_ROSTER) {
      const legacy = { ...p } as Partial<CharacterAppearance>
      delete legacy.voice
      expect(sanitizeAppearance(legacy)!.voice).toBe(p.voice)
    }
    expect(sanitizeAppearance({ ...full(), accessories: ['beard'], voice: 'female' })!.voice).toBe('female')
    expect(sanitizeAppearance({ voice: 'robot' })!.voice).toBe('male')
  })

  it('round-trips a valid appearance unchanged', () => {
    const a = full()
    expect(sanitizeAppearance(a)).toEqual(a)
    expect(sanitizeAppearance(JSON.parse(JSON.stringify(a)))).toEqual(a)
  })

  it('round-trips every preset unchanged', () => {
    expect(PRESET_ROSTER.length).toBeGreaterThanOrEqual(2)
    for (const p of PRESET_ROSTER) {
      expect(sanitizeAppearance(p)).toEqual(p)
      expect(sanitizeAppearance(JSON.parse(JSON.stringify(p)))).toEqual(p)
    }
    expect(new Set(PRESET_ROSTER.map((p) => p.id)).size).toBe(PRESET_ROSTER.length)
  })

  it('accepts every option of every enum', () => {
    const cases: [keyof CharacterAppearance, readonly string[]][] = [
      ['faceShape', FACE_SHAPES],
      ['hairStyle', HAIR_STYLES],
      ['topStyle', TOP_STYLES],
      ['bottomStyle', BOTTOM_STYLES],
      ['browStyle', BROW_STYLES],
    ]
    for (const [field, opts] of cases) for (const o of opts) expect(sanitizeAppearance({ [field]: o })![field]).toBe(o)
    for (const acc of ACCESSORIES) expect(sanitizeAppearance({ accessories: [acc] })!.accessories).toEqual([acc])
  })
})

describe('sanitizeAppearance: hostile input', () => {
  it('rejects wrong types and unknown enum values', () => {
    const a = sanitizeAppearance({
      id: 42,
      displayName: { toString: () => 'x' },
      faceShape: 'triangle',
      hairStyle: ['afro'],
      topStyle: 'chainmail',
      bottomStyle: null,
      browStyle: 1,
      handedness: 'both',
      skinTone: 0xffffff,
      hairColor: 'red',
      eyeColor: '#12345',
      topColor: '#1234567',
      bottomColor: 'javascript:alert(1)',
      shoeColor: '#ggg',
      accentColor: '  #ffffff',
      accessories: 'cap',
      proportions: 'tall',
    })!
    expect(a).toMatchObject(APPEARANCE_DEFAULTS)
    expect(a.accessories).toEqual([])
  })

  it('clamps NaN / Infinity / out-of-range proportions', () => {
    const a = sanitizeAppearance({ proportions: { height: NaN, headSize: Infinity, bodyWidth: -1e9, armLength: '1' } })!
    expect(a.proportions.height).toBeCloseTo(1, 3)
    expect(a.proportions.headSize).toBeCloseTo(1.05, 3) // non-finite -> midpoint
    expect(a.proportions.bodyWidth).toBe(PROPORTION_RANGES.bodyWidth[0])
    expect(a.proportions.armLength).toBeCloseTo(1.025, 3)
    for (const v of Object.values(a.proportions)) expect(Number.isFinite(v)).toBe(true)
  })

  it('ignores prototype-pollution keys and inherited properties', () => {
    const evil = JSON.parse(
      '{"__proto__":{"hairStyle":"afro","polluted":true},"constructor":{"prototype":{"polluted":true}},' +
        '"proportions":{"__proto__":{"height":1.1}},"accessories":["__proto__","constructor","cap"]}',
    )
    const a = sanitizeAppearance(evil)!
    expect(a.hairStyle).toBe('spiky')
    expect(a.proportions.height).toBeCloseTo(1, 3)
    expect(a.accessories).toEqual(['cap'])
    expect(Object.keys(a)).not.toContain('polluted')
    expect(({} as Record<string, unknown>).polluted).toBeUndefined()

    const inherited = Object.create({ hairStyle: 'afro', skinTone: '#000000' })
    expect(sanitizeAppearance(inherited)!.hairStyle).toBe('spiky')
  })

  it('never throws on hostile getters or proxies', () => {
    const getter = Object.defineProperty({}, 'hairStyle', {
      enumerable: true,
      get() {
        throw new Error('boom')
      },
    })
    expect(() => sanitizeAppearance(getter)).not.toThrow()
    const proxy = new Proxy(
      {},
      {
        get() {
          throw new Error('boom')
        },
        getOwnPropertyDescriptor() {
          throw new Error('boom')
        },
      },
    )
    expect(() => sanitizeAppearance(proxy)).not.toThrow()
    const badArray = new Proxy([], {
      get() {
        throw new Error('boom')
      },
    })
    expect(() => sanitizeAppearance({ accessories: badArray })).not.toThrow()
  })

  it('handles huge strings and arrays cheaply', () => {
    const huge = 'A'.repeat(5_000_000)
    const a = sanitizeAppearance({
      id: huge,
      displayName: huge,
      skinTone: huge,
      accessories: new Array(1_000_000).fill('cap'),
    })!
    expect(a.id.length).toBeLessThanOrEqual(64)
    expect(a.displayName.length).toBe(DISPLAY_NAME_MAX)
    expect(a.skinTone).toBe(APPEARANCE_DEFAULTS.skinTone)
    expect(a.accessories).toEqual(['cap'])
  })

  it('dedupes accessories, enforces one per slot and returns canonical order', () => {
    expect(sanitizeAccessories(['beard', 'cap', 'beard', 'headband', 'bandana', 'sunglasses', 'glasses', 'nope', 7])).toEqual([
      'cap',
      'sunglasses',
      'beard',
    ])
    expect(conflictingAccessories('glasses')).toEqual(['sunglasses'])
    expect(conflictingAccessories('beard')).toEqual([])
  })

  it('restricts the id charset', () => {
    expect(sanitizeAppearance({ id: '<script>alert(1)</script>' })!.id).toBe('scriptalert1script')
    expect(sanitizeAppearance({ id: '../../' })!.id).toBe('custom')
  })
})

describe('field sanitizers', () => {
  it('normalises colours', () => {
    expect(sanitizeColor('#ABCDEF', '#000000')).toBe('#abcdef')
    expect(sanitizeColor('#AbC', '#000000')).toBe('#aabbcc')
    expect(sanitizeColor('rgb(1,2,3)', '#000000')).toBe('#000000')
    expect(sanitizeColor(undefined, '#010101')).toBe('#010101')
  })

  it('cleans display names', () => {
    expect(sanitizeDisplayName('  Max\u0000\u202e  <b>Power</b>\n ')).toBe('Max bPower/b')
    expect(sanitizeDisplayName('\u200b\u200b')).toBe('Palowan')
    expect(sanitizeDisplayName(123)).toBe('Palowan')
    // Never splits a surrogate pair.
    const emoji = sanitizeDisplayName('\u{1F44B}'.repeat(40))
    expect(Array.from(emoji).length).toBe(DISPLAY_NAME_MAX)
    expect(emoji).toBe('\u{1F44B}'.repeat(DISPLAY_NAME_MAX))
  })
})
