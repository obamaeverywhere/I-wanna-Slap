import type { CharacterAppearance } from '@slap/shared'

/**
 * Built-in fighters (original designs). Used as practice opponents, menu showcase
 * and the default player character. Every preset must round-trip through
 * sanitizeAppearance unchanged (lowercase hex, canonical accessory order) — tested in
 * packages/shared/test/appearance.test.ts.
 */
export const FIGHTER_MAX: CharacterAppearance = {
  id: 'preset-max',
  displayName: 'Mokhles Mia',
  faceShape: 'square',
  skinTone: '#e8a77c',
  hairStyle: 'spiky',
  hairColor: '#3a2418',
  browStyle: 'thick',
  eyeColor: '#3b7bd9',
  topStyle: 'tank',
  topColor: '#1fb5a3',
  bottomStyle: 'shorts',
  bottomColor: '#24305e',
  shoeColor: '#f4f1ea',
  accentColor: '#ff4d3d',
  accessories: ['headband', 'mustache'],
  proportions: { height: 1.04, headSize: 1.0, bodyWidth: 1.18, armLength: 1.05 },
  handedness: 'right',
  voice: 'male',
}

export const FIGHTER_PATTY: CharacterAppearance = {
  id: 'preset-patty',
  displayName: 'Jorina Begum',
  faceShape: 'oval',
  skinTone: '#8d5a3b',
  hairStyle: 'bun',
  hairColor: '#ff5fa8',
  browStyle: 'classic',
  eyeColor: '#5a3a1e',
  topStyle: 'tank',
  topColor: '#ff7a3d',
  bottomStyle: 'shorts',
  bottomColor: '#5b3fb0',
  shoeColor: '#2a2340',
  accentColor: '#ffd23f',
  accessories: ['hoopEarrings'],
  proportions: { height: 0.97, headSize: 1.1, bodyWidth: 0.92, armLength: 1.1 },
  handedness: 'left',
  voice: 'female',
}

export const FIGHTER_DUKE: CharacterAppearance = {
  id: 'preset-duke',
  displayName: 'Kuddus Ali',
  faceShape: 'long',
  skinTone: '#5c3a24',
  hairStyle: 'afro',
  hairColor: '#1c1210',
  browStyle: 'thick',
  eyeColor: '#3d2614',
  topStyle: 'jersey',
  topColor: '#ffd23f',
  bottomStyle: 'trackPants',
  bottomColor: '#7b2cbf',
  shoeColor: '#ffffff',
  accentColor: '#7b2cbf',
  accessories: ['sunglasses', 'beard', 'sweatbands'],
  proportions: { height: 1.08, headSize: 0.95, bodyWidth: 1.12, armLength: 1.12 },
  handedness: 'right',
  voice: 'male',
}

export const FIGHTER_KIKI: CharacterAppearance = {
  id: 'preset-kiki',
  displayName: 'Moyna Akter',
  faceShape: 'heart',
  skinTone: '#f3c9a8',
  hairStyle: 'ponytail',
  hairColor: '#e8642c',
  browStyle: 'thin',
  eyeColor: '#3f8f4e',
  topStyle: 'hoodie',
  topColor: '#38e1ff',
  bottomStyle: 'skirt',
  bottomColor: '#ff3d9a',
  shoeColor: '#2b2b3a',
  accentColor: '#fff3e0',
  accessories: ['glasses', 'freckles'],
  proportions: { height: 0.93, headSize: 1.15, bodyWidth: 0.9, armLength: 1.0 },
  handedness: 'left',
  voice: 'female',
}

export const FIGHTER_BJORN: CharacterAppearance = {
  id: 'preset-bjorn',
  displayName: 'Boltu Bhai',
  faceShape: 'round',
  skinTone: '#d99a78',
  hairStyle: 'long',
  hairColor: '#e6c35c',
  browStyle: 'thick',
  eyeColor: '#6fa8dc',
  topStyle: 'tee',
  topColor: '#2f3e46',
  bottomStyle: 'shorts',
  bottomColor: '#8c5a2b',
  shoeColor: '#6b4a2f',
  accentColor: '#c0392b',
  accessories: ['bandana', 'beard'],
  proportions: { height: 1.1, headSize: 0.92, bodyWidth: 1.25, armLength: 0.95 },
  handedness: 'right',
  voice: 'male',
}

/** Built-in fighters used as practice opponents and defaults. */
export const PRESET_ROSTER: CharacterAppearance[] = [FIGHTER_MAX, FIGHTER_PATTY, FIGHTER_DUKE, FIGHTER_KIKI, FIGHTER_BJORN]
