/**
 * Creator option labels, colour palettes and the randomizer.
 * Option lists themselves come from @slap/shared so the UI can never offer something the
 * validator would reject.
 */
import {
  ACCESSORIES,
  BOTTOM_STYLES,
  conflictingAccessories,
  FACE_SHAPES,
  PROPORTION_RANGES,
  sanitizeAccessories,
  TOP_STYLES,
  VOICES,
  type Accessory,
  type BodyProportions,
  type BottomStyle,
  type BrowStyle,
  type CharacterAppearance,
  type FaceShape,
  type HairStyle,
  type TopStyle,
  type Voice,
} from '@slap/shared'

export const FACE_LABELS: Record<FaceShape, string> = { round: 'Round', oval: 'Oval', square: 'Square', heart: 'Heart', long: 'Long' }
export const HAIR_LABELS: Record<HairStyle, string> = {
  spiky: 'Spiky',
  mohawk: 'Mohawk',
  bun: 'Top bun',
  bob: 'Bob',
  bald: 'Bald',
  buzz: 'Buzz cut',
  afro: 'Afro',
  curly: 'Curls',
  ponytail: 'Ponytail',
  long: 'Long',
  quiff: 'Quiff',
}
export const TOP_LABELS: Record<TopStyle, string> = { tank: 'Tank top', tee: 'T-shirt', hoodie: 'Hoodie', jersey: 'Jersey' }
export const BOTTOM_LABELS: Record<BottomStyle, string> = { shorts: 'Shorts', trackPants: 'Track pants', skirt: 'Skirt' }
export const BROW_LABELS: Record<BrowStyle, string> = { classic: 'Classic', thick: 'Bushy', thin: 'Fine' }
export const ACCESSORY_LABELS: Record<Accessory, string> = {
  headband: 'Headband',
  cap: 'Cap',
  bandana: 'Bandana',
  glasses: 'Glasses',
  sunglasses: 'Shades',
  mustache: 'Mustache',
  beard: 'Beard',
  freckles: 'Freckles',
  hoopEarrings: 'Hoop earrings',
  sweatbands: 'Sweatbands',
}
export const PROPORTION_LABELS: Record<keyof BodyProportions, string> = {
  height: 'Height',
  headSize: 'Head size',
  bodyWidth: 'Build',
  armLength: 'Arm reach',
}

/** Inclusive skin palette, deep to light, with warm/neutral/cool undertones. */
export const SKIN_TONES = [
  { hex: '#3b2219', name: 'Deep espresso' },
  { hex: '#4e2d1e', name: 'Deep warm' },
  { hex: '#5c3a24', name: 'Rich brown' },
  { hex: '#6f4630', name: 'Cocoa' },
  { hex: '#8d5a3b', name: 'Chestnut' },
  { hex: '#a0683f', name: 'Caramel' },
  { hex: '#b77a50', name: 'Bronze' },
  { hex: '#c68e5f', name: 'Honey' },
  { hex: '#d99a78', name: 'Warm tan' },
  { hex: '#e0a47a', name: 'Golden' },
  { hex: '#e8a77c', name: 'Peach' },
  { hex: '#e9b98f', name: 'Light olive' },
  { hex: '#f3c9a8', name: 'Light warm' },
  { hex: '#f6d6c2', name: 'Porcelain' },
  { hex: '#fbe3d6', name: 'Fair cool' },
]

export const HAIR_COLORS = [
  { hex: '#1c1210', name: 'Black' },
  { hex: '#3a2418', name: 'Dark brown' },
  { hex: '#6b4226', name: 'Brown' },
  { hex: '#a0672e', name: 'Light brown' },
  { hex: '#e6c35c', name: 'Blonde' },
  { hex: '#e8642c', name: 'Ginger' },
  { hex: '#9a2a1f', name: 'Auburn' },
  { hex: '#c9c4c0', name: 'Silver' },
  { hex: '#f4f1ea', name: 'White' },
  { hex: '#ff5fa8', name: 'Bubblegum' },
  { hex: '#7b2cbf', name: 'Violet' },
  { hex: '#38e1ff', name: 'Electric blue' },
  { hex: '#3bd16f', name: 'Toxic green' },
]

export const EYE_COLORS = [
  { hex: '#3d2614', name: 'Dark brown' },
  { hex: '#5a3a1e', name: 'Brown' },
  { hex: '#8a5a2b', name: 'Hazel' },
  { hex: '#a8842c', name: 'Amber' },
  { hex: '#3f8f4e', name: 'Green' },
  { hex: '#5f7f8f', name: 'Grey' },
  { hex: '#3b7bd9', name: 'Blue' },
  { hex: '#6fa8dc', name: 'Light blue' },
  { hex: '#8e44ad', name: 'Violet' },
]

export const OUTFIT_COLORS = [
  { hex: '#ff4d3d', name: 'Slap red' },
  { hex: '#ff7a3d', name: 'Tangerine' },
  { hex: '#ffd23f', name: 'Sunshine' },
  { hex: '#3bd16f', name: 'Lime' },
  { hex: '#1fb5a3', name: 'Teal' },
  { hex: '#38e1ff', name: 'Cyan' },
  { hex: '#3b5bdb', name: 'Royal blue' },
  { hex: '#24305e', name: 'Navy' },
  { hex: '#5b3fb0', name: 'Grape' },
  { hex: '#ff3d9a', name: 'Hot pink' },
  { hex: '#8c5a2b', name: 'Leather' },
  { hex: '#2f3e46', name: 'Slate' },
  { hex: '#2a2340', name: 'Midnight' },
  { hex: '#f4f1ea', name: 'Chalk' },
  { hex: '#ffffff', name: 'White' },
]

/* ------------------------------ random ------------------------------ */

const pickOne = <T,>(arr: readonly T[]): T => arr[Math.floor(Math.random() * arr.length)]
const randIn = ([lo, hi]: readonly [number, number]) => Math.round((lo + Math.random() * (hi - lo)) * 100) / 100

const NAMES: Record<Voice, { first: readonly string[]; last: readonly string[] }> = {
  male: {
    first: ['Abul', 'Kuddus', 'Mokhles', 'Boltu', 'Gedu', 'Jobbar', 'Rofiq', 'Hablu', 'Shamsu', 'Motaleb', 'Bablu', 'Selim'],
    last: ['Mia', 'Bhai', 'Ali', 'Sheikh', 'Uddin', 'Mama', 'Chacha', 'Ostad', 'Palowan'],
  },
  female: {
    first: ['Jorina', 'Moyna', 'Kulsum', 'Rohima', 'Shefali', 'Bilkis', 'Putul', 'Tuni', 'Chompa', 'Morjina'],
    last: ['Begum', 'Akter', 'Khatun', 'Khala', 'Apa', 'Bibi', 'Sultana', 'Rani'],
  },
}

/** A random Bangladeshi name that goes with the character's voice. */
export function randomName(voice: Voice): string {
  return `${pickOne(NAMES[voice].first)} ${pickOne(NAMES[voice].last)}`.slice(0, 20)
}

/**
 * What Randomize draws from, so a random character reads clearly as a man or a woman and the name fits.
 * Only for Randomize: players can still combine anything by hand.
 */
const RANDOM_LOOKS: Record<Voice, { hair: readonly HairStyle[]; brows: readonly BrowStyle[]; bottoms: readonly BottomStyle[]; never: readonly Accessory[]; bodyWidth: readonly [number, number] }> = {
  male: {
    hair: ['spiky', 'mohawk', 'bald', 'buzz', 'afro', 'curly', 'quiff'],
    brows: ['classic', 'thick'],
    bottoms: ['shorts', 'trackPants'],
    never: ['hoopEarrings'],
    bodyWidth: [1, PROPORTION_RANGES.bodyWidth[1]],
  },
  female: {
    hair: ['bun', 'bob', 'ponytail', 'long'],
    brows: ['classic', 'thin'],
    bottoms: BOTTOM_STYLES,
    never: ['beard', 'mustache'],
    bodyWidth: [PROPORTION_RANGES.bodyWidth[0], 1.05],
  },
}

/** Picks a random, valid character: look, voice and a name to match. Keeps the id. */
export function randomizeAppearance(base: CharacterAppearance): CharacterAppearance {
  const voice = pickOne(VOICES)
  const look = RANDOM_LOOKS[voice]
  const top = pickOne(OUTFIT_COLORS).hex
  let bottom = pickOne(OUTFIT_COLORS).hex
  if (bottom === top) bottom = '#24305e'
  const accent = pickOne(OUTFIT_COLORS.filter((c) => c.hex !== top)).hex
  // 0–3 accessories, respecting the one-per-slot rule.
  const accessories: Accessory[] = []
  const count = Math.floor(Math.random() * 4)
  for (let i = 0; i < count; i++) {
    const acc = pickOne(ACCESSORIES)
    if (look.never.includes(acc)) continue
    if (!accessories.includes(acc) && !conflictingAccessories(acc).some((c) => accessories.includes(c))) accessories.push(acc)
  }
  return {
    ...base,
    displayName: randomName(voice),
    voice,
    faceShape: pickOne(FACE_SHAPES),
    skinTone: pickOne(SKIN_TONES).hex,
    hairStyle: pickOne(look.hair),
    hairColor: Math.random() < 0.75 ? pickOne(HAIR_COLORS.slice(0, 9)).hex : pickOne(HAIR_COLORS).hex,
    browStyle: pickOne(look.brows),
    eyeColor: pickOne(EYE_COLORS).hex,
    topStyle: pickOne(TOP_STYLES),
    topColor: top,
    bottomStyle: pickOne(look.bottoms),
    bottomColor: bottom,
    shoeColor: pickOne(OUTFIT_COLORS).hex,
    accentColor: accent,
    accessories: sanitizeAccessories(accessories),
    proportions: {
      height: randIn(PROPORTION_RANGES.height),
      headSize: randIn(PROPORTION_RANGES.headSize),
      bodyWidth: randIn(look.bodyWidth),
      armLength: randIn(PROPORTION_RANGES.armLength),
    },
    handedness: Math.random() < 0.8 ? 'right' : 'left',
  }
}
