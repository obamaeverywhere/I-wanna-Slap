/**
 * Lighting, background and fog for each arena. The stadium values are the original stage lighting.
 * Rim lights stay on both sides so fighters always keep a bright cartoon outline.
 */
import type { ArenaId } from '../../game/arenas'

type V3 = [number, number, number]

export interface ArenaLook {
  background: string
  fog: { color: string; near: number; far: number }
  hemi: { sky: string; ground: string; intensity: number }
  key: { color: string; intensity: number; position: V3 }
  rimLeft: { color: string; intensity: number }
  rimRight: { color: string; intensity: number }
  front: { color: string; intensity: number }
  /** Colours of the soft light panels that make the reflections. */
  env: { key: string; left: string; right: string; top: string }
}

export const ARENA_LOOKS: Record<ArenaId, ArenaLook> = {
  stadium: {
    background: '#0d0718',
    fog: { color: '#0d0718', near: 14, far: 34 },
    hemi: { sky: '#8a8cff', ground: '#3a1630', intensity: 0.7 },
    key: { color: '#fff1dc', intensity: 420, position: [2.5, 9, 6] },
    rimLeft: { color: '#ff4fa8', intensity: 260 },
    rimRight: { color: '#38d6ff', intensity: 260 },
    front: { color: '#ffd9b8', intensity: 0.55 },
    env: { key: '#fff1dc', left: '#ff4fa8', right: '#38d6ff', top: '#ffd23f' },
  },
  // Dusk: low orange sun behind on the left, violet sky.
  rooftop: {
    background: '#3a2346',
    fog: { color: '#d98a6e', near: 20, far: 85 },
    hemi: { sky: '#ffbe96', ground: '#4a3048', intensity: 0.95 },
    key: { color: '#ffe0bd', intensity: 360, position: [3, 9, 6] },
    rimLeft: { color: '#ff8a3d', intensity: 340 },
    rimRight: { color: '#a98cff', intensity: 210 },
    front: { color: '#ffd9c0', intensity: 0.6 },
    env: { key: '#ffe0bd', left: '#ff8a3d', right: '#a98cff', top: '#ffc46b' },
  },
  // Night street: orange sodium lamp, warm bulbs from the stall, cold blue sky light.
  teaStall: {
    background: '#060a15',
    fog: { color: '#0a0f1e', near: 13, far: 38 },
    hemi: { sky: '#5868a8', ground: '#1e1410', intensity: 0.55 },
    key: { color: '#ffbf72', intensity: 470, position: [2.5, 9, 5.5] },
    rimLeft: { color: '#ffb347', intensity: 280 },
    rimRight: { color: '#5aa8ff', intensity: 240 },
    front: { color: '#ffd2a0', intensity: 0.5 },
    env: { key: '#ffc078', left: '#ffb347', right: '#5aa8ff', top: '#ffd9a0' },
  },
  // Wedding tent: golden, with pink and marigold accents.
  wedding: {
    background: '#170a10',
    fog: { color: '#22101a', near: 15, far: 38 },
    hemi: { sky: '#ffcfa8', ground: '#45182c', intensity: 0.85 },
    key: { color: '#fff0d4', intensity: 430, position: [2.5, 9, 6] },
    rimLeft: { color: '#ff5fa0', intensity: 260 },
    rimRight: { color: '#ffc23f', intensity: 260 },
    front: { color: '#ffe0c0', intensity: 0.55 },
    env: { key: '#fff0d4', left: '#ff5fa0', right: '#ffc23f', top: '#ffd9a0' },
  },
}
