/**
 * Game controller mapping: pure functions, no browser APIs (tested in padMap.test.ts).
 *
 * Buttons are named by POSITION (south = the bottom face button), following the W3C "standard"
 * gamepad layout, so one table works for Xbox, PlayStation and Nintendo pads. Only the printed
 * labels differ, see PAD_LABELS.
 */

export type PadInput =
  | 'south' | 'east' | 'west' | 'north'
  | 'l1' | 'r1' | 'l2' | 'r2'
  | 'select' | 'start'
  | 'up' | 'down' | 'left' | 'right'

/** Button index for each input in the standard mapping. */
export const PAD_BUTTON: Record<PadInput, number> = {
  south: 0, east: 1, west: 2, north: 3,
  l1: 4, r1: 5, l2: 6, r2: 7,
  select: 8, start: 9,
  up: 12, down: 13, left: 14, right: 15,
}

export type PadKind = 'xbox' | 'playstation' | 'nintendo' | 'generic'

export function padKind(id: string): PadKind {
  const s = id.toLowerCase()
  // Xbox first: "Xbox Wireless Controller" would otherwise match PlayStation's "Wireless Controller".
  if (/045e|xbox|xinput|x-box/.test(s)) return 'xbox'
  if (/054c|dualsense|dualshock|playstation|ps[345]\b|wireless controller/.test(s)) return 'playstation'
  if (/057e|nintendo|pro controller|joy-con/.test(s)) return 'nintendo'
  return 'generic'
}

const DIRS = { up: 'D-pad ↑', down: 'D-pad ↓', left: 'D-pad ←', right: 'D-pad →' } as const

export const PAD_LABELS: Record<PadKind, Record<PadInput, string>> = {
  xbox: { south: 'A', east: 'B', west: 'X', north: 'Y', l1: 'LB', r1: 'RB', l2: 'LT', r2: 'RT', select: 'View', start: 'Menu', ...DIRS },
  playstation: { south: '✕', east: '○', west: '□', north: '△', l1: 'L1', r1: 'R1', l2: 'L2', r2: 'R2', select: 'Create', start: 'Options', ...DIRS },
  nintendo: { south: 'B', east: 'A', west: 'Y', north: 'X', l1: 'L', r1: 'R', l2: 'ZL', r2: 'ZR', select: '−', start: '+', ...DIRS },
  generic: { south: 'A', east: 'B', west: 'X', north: 'Y', l1: 'LB', r1: 'RB', l2: 'LT', r2: 'RT', select: 'Select', start: 'Start', ...DIRS },
}

export const PAD_KIND_NAME: Record<PadKind, string> = {
  xbox: 'Xbox',
  playstation: 'PlayStation',
  nintendo: 'Nintendo',
  generic: 'Controller',
}

/** One frame of a controller: which inputs are down and where the left stick points. */
export interface PadSnapshot {
  down: ReadonlySet<PadInput>
  /** Left stick, -1..1 (y is positive DOWN, as browsers report it). */
  lx: number
  ly: number
}

const TRIGGER_ON = 0.5

/** Reads a browser Gamepad-like object (buttons[i].pressed/value, axes[]) into a snapshot. */
export function readPad(gp: { buttons: readonly { pressed: boolean; value: number }[]; axes: readonly number[] }): PadSnapshot {
  const down = new Set<PadInput>()
  for (const [name, i] of Object.entries(PAD_BUTTON) as [PadInput, number][]) {
    const b = gp.buttons[i]
    if (!b) continue
    // Analogue triggers report pressed at a hair's touch on some pads; require half travel.
    if (name === 'l2' || name === 'r2' ? b.value >= TRIGGER_ON || (b.pressed && b.value === 0) : b.pressed) down.add(name)
  }
  const lx = gp.axes[0] ?? 0
  const ly = gp.axes[1] ?? 0
  return { down, lx: Number.isFinite(lx) ? lx : 0, ly: Number.isFinite(ly) ? ly : 0 }
}

export const EMPTY_PAD: PadSnapshot = { down: new Set(), lx: 0, ly: 0 }

/* ---------------- stick with hysteresis ---------------- */

/** On above ON, off below OFF: a stick resting near the threshold must not flicker. */
const STICK_ON = 0.5
const STICK_OFF = 0.35
/** Up/down need a firmer, mostly vertical push so walking diagonally doesn't jump or block. */
const STICK_V_ON = 0.7
const STICK_V_OFF = 0.45

export interface StickDirs {
  x: -1 | 0 | 1
  y: -1 | 0 | 1 // -1 up, 1 down
}

export const STICK_REST: StickDirs = { x: 0, y: 0 }

export function stickDirs(p: PadSnapshot, prev: StickDirs): StickDirs {
  let x = prev.x
  if (Math.abs(p.lx) >= STICK_ON) x = p.lx > 0 ? 1 : -1
  else if (Math.abs(p.lx) < STICK_OFF) x = 0
  let y = prev.y
  const vertical = Math.abs(p.ly) > Math.abs(p.lx) * 0.8
  if (Math.abs(p.ly) >= STICK_V_ON && vertical) y = p.ly > 0 ? 1 : -1
  else if (Math.abs(p.ly) < STICK_V_OFF) y = 0
  return { x, y }
}

/** Whether a direction is held, by D-pad or stick. */
export function dirHeld(dir: 'up' | 'down' | 'left' | 'right', p: PadSnapshot, s: StickDirs): boolean {
  if (p.down.has(dir)) return true
  if (dir === 'left') return s.x === -1
  if (dir === 'right') return s.x === 1
  if (dir === 'up') return s.y === -1
  return s.y === 1
}

/** Inputs that are down this frame (stick directions folded into the D-pad names). */
export function heldInputs(p: PadSnapshot, s: StickDirs): Set<PadInput> {
  const out = new Set(p.down)
  for (const d of ['up', 'down', 'left', 'right'] as const) if (dirHeld(d, p, s)) out.add(d)
  return out
}

/** Inputs that went down this frame. */
export function pressedEdges(now: ReadonlySet<PadInput>, before: ReadonlySet<PadInput>): PadInput[] {
  const out: PadInput[] = []
  for (const i of now) if (!before.has(i)) out.push(i)
  return out
}

/* ---------------- fight mapping ---------------- */

export interface PadBindingLike<A extends string> {
  action: A
  pad: readonly PadInput[]
  hold?: boolean
}

export interface FightFrame<A extends string> {
  /** -1 walking left, 1 right, 0 standing. The most recent direction wins if both are held. */
  move: -1 | 0 | 1
  block: boolean
  presses: A[]
}

/**
 * Turns this frame's held inputs (and last frame's) into fight actions using the bindings table.
 * Hold actions 'left' / 'right' / 'block' come out as move/block; everything else fires once per press.
 */
export function fightFrame<A extends string>(
  bindings: readonly PadBindingLike<A>[],
  now: ReadonlySet<PadInput>,
  before: ReadonlySet<PadInput>,
  prevMove: -1 | 0 | 1,
): FightFrame<A> {
  const isDown = (a: string) => bindings.some((b) => b.action === a && b.pad.some((i) => now.has(i)))
  const wasDown = (a: string) => bindings.some((b) => b.action === a && b.pad.some((i) => before.has(i)))
  const l = isDown('left')
  const r = isDown('right')
  let move: -1 | 0 | 1 = 0
  if (l && r) {
    // Both held (stick one way, D-pad the other): the newly pressed one wins, otherwise keep going.
    move = !wasDown('left') ? -1 : !wasDown('right') ? 1 : prevMove
  } else move = l ? -1 : r ? 1 : 0
  const edges = new Set(pressedEdges(now, before))
  const presses: A[] = []
  for (const b of bindings) {
    if (b.hold) continue
    if (b.pad.some((i) => edges.has(i)) && !presses.includes(b.action)) presses.push(b.action)
  }
  return { move, block: isDown('block'), presses }
}
