import type { CharacterAppearance } from './types'

/**
 * Temporary stand-in fighters for the prototype. Original designs.
 * These will be replaced by player-created characters in the creator milestone.
 */
export const FIGHTER_MAX: CharacterAppearance = {
  id: 'preset-max',
  displayName: 'Max Smackowski',
  faceShape: 'square',
  skinTone: '#e8a77c',
  hairStyle: 'spiky',
  hairColor: '#3a2418',
  eyeColor: '#3b7bd9',
  topColor: '#1fb5a3',
  bottomColor: '#24305e',
  shoeColor: '#f4f1ea',
  accentColor: '#ff4d3d',
  accessories: ['headband', 'mustache'],
  proportions: { height: 1.04, headSize: 1.0, bodyWidth: 1.18, armLength: 1.05 },
  handedness: 'right',
}

export const FIGHTER_PATTY: CharacterAppearance = {
  id: 'preset-patty',
  displayName: 'Patty Palms',
  faceShape: 'oval',
  skinTone: '#8d5a3b',
  hairStyle: 'bun',
  hairColor: '#ff5fa8',
  eyeColor: '#5a3a1e',
  topColor: '#ff7a3d',
  bottomColor: '#5b3fb0',
  shoeColor: '#2a2340',
  accentColor: '#ffd23f',
  accessories: ['hoopEarrings'],
  proportions: { height: 0.97, headSize: 1.1, bodyWidth: 0.92, armLength: 1.1 },
  handedness: 'left',
}
