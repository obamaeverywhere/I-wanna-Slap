/**
 * The Bangla one-liners shouted during a match: one list for both the pop-up lettering and the voice
 * clips, so what you read is what you hear. Informal Bangladeshi speech on purpose (tui, "mama").
 *
 * Adding a line needs a voice clip too: see docs/systems/03-bangla-lines.md.
 */
import type { FighterIndex, SimEvent } from '@slap/shared'

export const LINES = {
  // Quick slap
  thash: 'ঠাস!',
  chotash: 'চটাস!',
  khaThappor: 'খা থাপ্পড়!',
  kemonLage: 'কেমন লাগে?',
  abarMar: 'আবার মার!',
  arektaNe: 'আরেকটা নে!',
  // Heavy slap
  joreMar: 'জোরে মার, আবার মার!',
  bapReBap: 'বাপরে বাপ!',
  oreMaRe: 'ওরে মা রে!',
  datGelo: 'দাঁত গেল রে!',
  kanGorom: 'কান গরম!',
  seiMair: 'সেই মাইর দিছি!',
  // Counter
  dhoraKhaichos: 'ধরা খাইছস!',
  mojaBujh: 'এইবার মজা বুঝ!',
  // Blocked
  hoiloNa: 'হইলো না মামা!',
  lageNai: 'লাগে নাই!',
  etoSojaNa: 'এত সোজা না!',
  // Dodged
  missMama: 'মিস মামা, মিস!',
  koiMaros: 'কই মারস?',
  dhortePareNa: 'ধরতে পারে না!',
  // Slapped thin air
  moshaMaros: 'মশা মারস?',
  batase: 'বাতাসে মারে!',
  // Taunt
  kacheAy: 'কাছে আয়!',
  ayAy: 'আয় আয়, কাছে আয়!',
  sahosThakle: 'সাহস থাকলে মার!',
  bhoyPaichos: 'কী রে, ভয় পাইছস?',
  ashoMama: 'আসো মামা, আসো!',
  // Knockout
  khelaShesh: 'খেলা শেষ!',
  ghumaEibar: 'ঘুমা এইবার!',
  kait: 'এক্কেবারে কাইত!',
} as const

export type LineId = keyof typeof LINES

/** Lines the slapped fighter shouts; every other hit line belongs to the attacker. */
const VICTIM_LINES: ReadonlySet<LineId> = new Set<LineId>(['bapReBap', 'oreMaRe', 'datGelo'])

const POOLS = {
  quick: ['thash', 'chotash', 'khaThappor', 'kemonLage', 'abarMar', 'arektaNe'],
  heavy: ['joreMar', 'bapReBap', 'oreMaRe', 'datGelo', 'kanGorom', 'seiMair'],
  counter: ['dhoraKhaichos', 'mojaBujh'],
  blocked: ['hoiloNa', 'lageNai', 'etoSojaNa'],
  dodged: ['missMama', 'koiMaros', 'dhortePareNa'],
  whiff: ['moshaMaros', 'batase'],
  taunt: ['kacheAy', 'ayAy', 'sahosThakle', 'bhoyPaichos', 'ashoMama'],
  ko: ['khelaShesh', 'ghumaEibar', 'kait'],
} as const satisfies Record<string, readonly LineId[]>
export type LineKind = keyof typeof POOLS

export interface SpokenLine {
  id: LineId
  text: string
  kind: LineKind
  /** Who says it (each fighter has their own voice). */
  speaker: FighterIndex
}

const other = (i: FighterIndex): FighterIndex => (i === 0 ? 1 : 0)
const last = new Map<LineKind, LineId>()

/** Random line of a kind, never the same one twice in a row. */
function pick(kind: LineKind): LineId {
  const options = (POOLS[kind] as readonly LineId[]).filter((id) => id !== last.get(kind))
  const id = options[Math.floor(Math.random() * options.length)]!
  last.set(kind, id)
  return id
}

function choose(e: SimEvent): SpokenLine | null {
  const line = (kind: LineKind, speaker: FighterIndex, id = pick(kind)): SpokenLine => ({ id, text: LINES[id], kind, speaker })
  switch (e.type) {
    case 'hit': {
      const kind = e.counter ? 'counter' : e.power
      const id = pick(kind)
      return line(kind, VICTIM_LINES.has(id) ? e.defender : e.attacker, id)
    }
    case 'blocked':
      return line('blocked', e.defender)
    case 'dodged':
      return line('dodged', e.defender)
    case 'whiff':
      return line('whiff', other(e.attacker))
    case 'taunt':
      return line('taunt', e.fighter)
    case 'ko':
      return line('ko', e.winner)
    default:
      return null
  }
}

const chosen = new WeakMap<SimEvent, SpokenLine | null>()

/**
 * The line for an event (null = nothing to say). Effects, sound and HUD each ask separately and get the
 * same answer, because every listener receives the same event object.
 */
export function lineFor(e: SimEvent): SpokenLine | null {
  let l = chosen.get(e)
  if (l === undefined) {
    l = choose(e)
    chosen.set(e, l)
  }
  return l
}

/** Canvas/CSS font for Bangla lettering (bundled, see styles/global.css). */
export const BANGLA_FONT = "'Baloo Da 2', 'Noto Sans Bengali', 'Nirmala UI', 'Kohinoor Bangla', 'Bangla MN', sans-serif"
