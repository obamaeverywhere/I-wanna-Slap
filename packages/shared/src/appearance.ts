/**
 * Character appearance schema, shared by the creator UI, the renderer and the server
 * (the server must validate appearances that one player sends to the other).
 *
 * Owned by the creator workstream, which may add options/fields. Rules:
 *  - Every option list is a `const` array so UI and validator use the same source.
 *  - sanitizeAppearance must accept ANY unknown input and return a safe, complete
 *    appearance or null. Never trust client data. It never throws.
 *  - Every field added later MUST get a default in sanitizeAppearance so older saved
 *    data and presets keep validating.
 */

export const FACE_SHAPES = ['round', 'oval', 'square', 'heart', 'long'] as const
export const HAIR_STYLES = [
  'spiky',
  'mohawk',
  'bun',
  'bob',
  'bald',
  'buzz',
  'afro',
  'curly',
  'ponytail',
  'long',
  'quiff',
] as const
export const TOP_STYLES = ['tank', 'tee', 'hoodie', 'jersey'] as const
export const BOTTOM_STYLES = ['shorts', 'trackPants', 'skirt'] as const
export const BROW_STYLES = ['classic', 'thick', 'thin'] as const
export const ACCESSORIES = [
  'headband',
  'cap',
  'bandana',
  'glasses',
  'sunglasses',
  'mustache',
  'beard',
  'freckles',
  'hoopEarrings',
  'sweatbands',
] as const
export const HANDEDNESS = ['left', 'right'] as const
/** Which set of voice recordings the fighter shouts with. */
export const VOICES = ['male', 'female'] as const

export type FaceShape = (typeof FACE_SHAPES)[number]
export type HairStyle = (typeof HAIR_STYLES)[number]
export type TopStyle = (typeof TOP_STYLES)[number]
export type BottomStyle = (typeof BOTTOM_STYLES)[number]
export type BrowStyle = (typeof BROW_STYLES)[number]
export type Accessory = (typeof ACCESSORIES)[number]
export type Handedness = (typeof HANDEDNESS)[number]
export type Voice = (typeof VOICES)[number]

/**
 * Accessories in the same slot cannot be worn together (one hat, one pair of glasses).
 * sanitizeAppearance keeps the first one listed in the input; the creator UI swaps them.
 */
export const ACCESSORY_SLOTS: readonly (readonly Accessory[])[] = [
  ['headband', 'cap', 'bandana'],
  ['glasses', 'sunglasses'],
]

/** Returns the accessories that cannot be worn together with `a` (excluding `a` itself). */
export function conflictingAccessories(a: Accessory): Accessory[] {
  const slot = ACCESSORY_SLOTS.find((s) => s.includes(a))
  return slot ? slot.filter((x) => x !== a) : []
}

export interface BodyProportions {
  /** Overall scale, 0.9–1.1. */
  height: number
  /** Head size, 0.9–1.2. */
  headSize: number
  /** Torso/hip width, 0.85–1.25. */
  bodyWidth: number
  /** Arm length, 0.9–1.15. */
  armLength: number
}

export const PROPORTION_RANGES: Record<keyof BodyProportions, readonly [number, number]> = {
  height: [0.9, 1.1],
  headSize: [0.9, 1.2],
  bodyWidth: [0.85, 1.25],
  armLength: [0.9, 1.15],
}

export const DISPLAY_NAME_MAX = 20
export const APPEARANCE_ID_MAX = 64

export interface CharacterAppearance {
  id: string
  displayName: string
  faceShape: FaceShape
  skinTone: string
  hairStyle: HairStyle
  hairColor: string
  browStyle: BrowStyle
  eyeColor: string
  topStyle: TopStyle
  topColor: string
  bottomStyle: BottomStyle
  bottomColor: string
  shoeColor: string
  /** Trim colour: wristbands, soles, belt, headband, cap, jersey number. */
  accentColor: string
  /** Unique, in ACCESSORIES order, at most one per ACCESSORY_SLOTS slot. */
  accessories: Accessory[]
  proportions: BodyProportions
  /** The slapping hand. */
  handedness: Handedness
  voice: Voice
}

/** Defaults used for any missing or invalid field. */
export const APPEARANCE_DEFAULTS: Readonly<Omit<CharacterAppearance, 'accessories' | 'proportions'>> = {
  id: 'custom',
  displayName: 'Palowan',
  faceShape: 'round',
  skinTone: '#e0a47a',
  hairStyle: 'spiky',
  hairColor: '#3a2418',
  browStyle: 'classic',
  eyeColor: '#3b7bd9',
  topStyle: 'tank',
  topColor: '#1fb5a3',
  bottomStyle: 'shorts',
  bottomColor: '#24305e',
  shoeColor: '#f4f1ea',
  accentColor: '#ff4d3d',
  handedness: 'right',
  voice: 'male',
}

const HEX6 = /^#[0-9a-fA-F]{6}$/
const HEX3 = /^#[0-9a-fA-F]{3}$/
const MAX_ACCESSORY_INPUT = 64

const hasOwn = (o: object, k: string) => Object.prototype.hasOwnProperty.call(o, k)
/** Reads an own property only (ignores anything inherited, e.g. a polluted prototype). */
function own(o: object, k: string): unknown {
  return hasOwn(o, k) ? (o as Record<string, unknown>)[k] : undefined
}
function isPlainObject(v: unknown): v is object {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

function pick<T extends string>(v: unknown, allowed: readonly T[], fallback: T): T {
  return typeof v === 'string' && (allowed as readonly string[]).includes(v) ? (v as T) : fallback
}

/** Normalises '#RRGGBB' / '#RGB' to lowercase '#rrggbb'; anything else gets the fallback. */
export function sanitizeColor(v: unknown, fallback: string): string {
  if (typeof v !== 'string' || v.length > 7) return fallback
  if (HEX6.test(v)) return v.toLowerCase()
  if (HEX3.test(v)) return ('#' + v[1] + v[1] + v[2] + v[2] + v[3] + v[3]).toLowerCase()
  return fallback
}

function clampNum(v: unknown, [lo, hi]: readonly [number, number]): number {
  // Round to 3 decimals so values stay compact on the wire and round-trip exactly.
  const n = typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : (lo + hi) / 2
  return Math.round(n * 1000) / 1000
}

// Control characters, angle brackets, bidi overrides/isolates and zero-width characters.
// eslint-disable-next-line no-control-regex
const NAME_STRIP = /[\u0000-\u001f\u007f-\u009f<>\u200b-\u200f\u2028-\u202e\u2060-\u2069\ufeff]/g

/** Removes unsafe characters and trims a display name to DISPLAY_NAME_MAX characters (code points). */
export function sanitizeDisplayName(v: unknown): string {
  if (typeof v !== 'string') return APPEARANCE_DEFAULTS.displayName
  // Bound the work before running any regex over attacker-sized input.
  const clean = v.slice(0, DISPLAY_NAME_MAX * 8).replace(NAME_STRIP, '').replace(/\s+/g, ' ').trim()
  const limited = Array.from(clean).slice(0, DISPLAY_NAME_MAX).join('').trim()
  return limited || APPEARANCE_DEFAULTS.displayName
}

/** Restricts ids to a safe charset; falls back to 'custom'. */
export function sanitizeAppearanceId(v: unknown): string {
  if (typeof v !== 'string') return APPEARANCE_DEFAULTS.id
  const clean = v.slice(0, APPEARANCE_ID_MAX * 4).replace(/[^A-Za-z0-9_-]/g, '').slice(0, APPEARANCE_ID_MAX)
  return clean || APPEARANCE_DEFAULTS.id
}

/** Dedupes, drops unknown values, enforces one accessory per slot and returns them in canonical order. */
export function sanitizeAccessories(v: unknown): Accessory[] {
  if (!Array.isArray(v)) return []
  const seen = new Set<Accessory>()
  const n = Math.min(v.length, MAX_ACCESSORY_INPUT)
  for (let i = 0; i < n; i++) {
    const x: unknown = v[i]
    if (typeof x !== 'string' || !(ACCESSORIES as readonly string[]).includes(x)) continue
    const acc = x as Accessory
    if (conflictingAccessories(acc).some((c) => seen.has(c))) continue
    seen.add(acc)
  }
  return ACCESSORIES.filter((x) => seen.has(x))
}

/**
 * Starting voice for characters saved before voices existed, guessed from the look. Only a default: the
 * player can change it in the creator.
 */
function legacyVoice(a: { hairStyle: HairStyle; bottomStyle: BottomStyle; accessories: Accessory[] }): Voice {
  if (a.accessories.includes('beard') || a.accessories.includes('mustache')) return 'male'
  const styled = a.hairStyle === 'bun' || a.hairStyle === 'bob' || a.hairStyle === 'ponytail'
  return styled || a.bottomStyle === 'skirt' || a.accessories.includes('hoopEarrings') ? 'female' : APPEARANCE_DEFAULTS.voice
}

/**
 * Validates untrusted input into a complete appearance, or returns null if it is not an object.
 * Never throws (hostile getters/proxies yield null) and only reads own properties.
 */
export function sanitizeAppearance(input: unknown): CharacterAppearance | null {
  if (!isPlainObject(input)) return null
  try {
    const a = input
    const D = APPEARANCE_DEFAULTS
    const rawP = own(a, 'proportions')
    const p: object = isPlainObject(rawP) ? rawP : {}
    const clean = {
      id: sanitizeAppearanceId(own(a, 'id')),
      displayName: sanitizeDisplayName(own(a, 'displayName')),
      faceShape: pick(own(a, 'faceShape'), FACE_SHAPES, D.faceShape),
      skinTone: sanitizeColor(own(a, 'skinTone'), D.skinTone),
      hairStyle: pick(own(a, 'hairStyle'), HAIR_STYLES, D.hairStyle),
      hairColor: sanitizeColor(own(a, 'hairColor'), D.hairColor),
      browStyle: pick(own(a, 'browStyle'), BROW_STYLES, D.browStyle),
      eyeColor: sanitizeColor(own(a, 'eyeColor'), D.eyeColor),
      topStyle: pick(own(a, 'topStyle'), TOP_STYLES, D.topStyle),
      topColor: sanitizeColor(own(a, 'topColor'), D.topColor),
      bottomStyle: pick(own(a, 'bottomStyle'), BOTTOM_STYLES, D.bottomStyle),
      bottomColor: sanitizeColor(own(a, 'bottomColor'), D.bottomColor),
      shoeColor: sanitizeColor(own(a, 'shoeColor'), D.shoeColor),
      accentColor: sanitizeColor(own(a, 'accentColor'), D.accentColor),
      accessories: sanitizeAccessories(own(a, 'accessories')),
      proportions: {
        height: clampNum(own(p, 'height'), PROPORTION_RANGES.height),
        headSize: clampNum(own(p, 'headSize'), PROPORTION_RANGES.headSize),
        bodyWidth: clampNum(own(p, 'bodyWidth'), PROPORTION_RANGES.bodyWidth),
        armLength: clampNum(own(p, 'armLength'), PROPORTION_RANGES.armLength),
      },
      handedness: pick(own(a, 'handedness'), HANDEDNESS, D.handedness),
    }
    return { ...clean, voice: pick(own(a, 'voice'), VOICES, legacyVoice(clean)) }
  } catch {
    return null
  }
}
