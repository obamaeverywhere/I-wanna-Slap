/**
 * Character animation entry point (owned by the animation workstream).
 *
 * ProceduralCharacter calls animator.update(bones, input) once per frame.
 * - input.fighter === null  -> showcase idle (menu, lobby, creator preview)
 * - input.fighter !== null  -> pose from the match action, timed by input.fighter.actionTime
 *   against the shared frame data (timing.ts), plus facial reactions.
 *
 * Per-frame pipeline (all preallocated, no per-frame allocation):
 *   1. detect action switches (new action, or the same action restarted: actionTime went back)
 *      and snapshot the previous pre-spring pose
 *   2. reset body bones to rest, run the action's pose function (idle/attack/defense/reactions/emotes)
 *   3. cross-fade from the snapshot over a per-transition time (snappy into strikes and hits,
 *      softer into idle; see blendTime)
 *   4. secondary motion: damped springs on head and hand rotations (overlap / follow-through)
 *   5. face layer (expression from the action or baseExpression, blinking, eye darts)
 */
import { REACH, TICK_SECONDS, type FighterAction, type FighterIndex, type SlapPower } from '@slap/shared'
import { RIG, type RigBones } from '../rig'
import type { Expression, Handedness } from '../types'
import type { FighterView } from '../../../game/matchView'
import { useGameStore } from '../../../state/gameStore'
import { poseRecover, poseSlap, poseWindup } from './attack'
import { blendFrom, PoseBuffer } from './blend'
import { createPoseCtx, type AnimAction, type PoseCtx } from './context'
import { getForce, reportInfo, resolveForced } from './debug'
import { poseBlock, poseBlockstun, poseDodge } from './defense'
import { poseTaunt, poseVictory } from './emotes'
import { createFaceState, updateFace } from './face'
import { poseIdle } from './idle'
import { poseAirborneLayer, poseJump, poseLanding } from './air'
import { createWalk, poseWalk } from './walk'
import { poseHitstun, poseKo } from './reactions'
import { createSpring, dampingFor, stepSpring, type Spring } from './util'

export interface AnimationInput {
  /** Visual time in seconds (already phase-offset and time-scaled). */
  t: number
  /** Visual frame delta in seconds (time-scaled, clamped). */
  dt: number
  handedness: Handedness
  /** Which fighter this is (null in the menu / creator). Not derivable from facing: jumps swap sides. */
  index: FighterIndex | null
  /** World units per character-local unit (so walking feet match the ground speed). */
  rootScale: number
  baseExpression: Expression
  fighter: FighterView | null
}

export interface Animator {
  update(bones: RigBones, input: AnimationInput): void
}

const LANDING_SECONDS = 0.16

const ATTACK_ACTIONS: ReadonlySet<AnimAction> = new Set<AnimAction>(['windup', 'slap', 'recover'])

/** Cross-fade length for a transition (seconds). Strikes and impacts are near-instant. */
function blendTime(from: AnimAction, to: AnimAction): number {
  switch (to) {
    case 'recover':
      return from === 'windup' || from === 'slap' ? 0.03 : 0.08
    case 'slap':
    case 'hitstun':
    case 'ko':
      return 0.03
    case 'blockstun':
      return 0.04
    case 'dodge':
    case 'jump':
      return 0.05
    case 'windup':
      return 0.07
    case 'block':
      return 0.08
    case 'taunt':
      return 0.12
    case 'victory':
      return 0.25
    case 'idle':
    case 'showcase':
      return from === 'ko' ? 0.45 : from === 'victory' ? 0.3 : 0.14
  }
}

/** Which way a received slap snaps the head: a right-handed attacker shoves the face to the defender's right (-1). */
function hitDirFor(self: FighterIndex): 1 | -1 {
  const attacker = useGameStore.getState().fighters[self === 0 ? 1 : 0]
  return attacker?.handedness === 'left' ? 1 : -1
}

export function createAnimator(): Animator {
  const face = createFaceState()
  const rest = new PoseBuffer()
  const snapshot = new PoseBuffer()
  const preSpring = new PoseBuffer()
  const springs: Spring[] = Array.from({ length: 9 }, createSpring)
  const forcedOut = { action: 'idle' as FighterAction, time: 0 }
  // Stand-in view for the debug hook (reused; never escapes).
  const fakeView: FighterView = {
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    move: 0,
    gap: REACH,
    facing: 1,
    action: 'idle',
    actionTime: 0,
    slapPower: 'quick',
    hp: 100,
    maxHp: 100,
    phase: 'fighting',
    isLocal: false,
  }

  const walk = createWalk()
  let ctx: PoseCtx | null = null
  let clock = 0
  let current: AnimAction = 'showcase'
  let currentAt = 0
  let actionStart = 0
  let blendStart = 0
  let blendDur = 0
  let hasPrev = false
  let landing = 0

  function initialise(b: RigBones, t: number) {
    // Rest = identity rotations, unit scale, authored positions (Hips at standing height).
    rest.capture(b)
    for (const s of rest.bones) {
      s.q.identity()
      s.s.set(1, 1, 1)
    }
    rest.bones[0]!.p.set(0, RIG.hipHeight, 0)
    clock = t
    ctx = createPoseCtx(b)
  }

  return {
    update(b, input) {
      // resolveBones() returns a new record every frame: identify the rig by a bone, not the record.
      if (!ctx || ctx.b.Hips !== b.Hips) initialise(b, input.t)
      const c = ctx!
      c.b = b

      // --- Resolve the view (debug override first).
      const root = b.Hips.parent
      const index: FighterIndex = input.index ?? (root && root.position.x > 0 ? 1 : 0)
      const force = getForce(index)
      const dt = input.dt * (force ? force.speed : 1)
      clock += dt
      let view = input.fighter
      if (force) {
        if (force.start === null) force.start = clock
        resolveForced(force, force.time ?? clock - force.start, forcedOut)
        fakeView.action = forcedOut.action
        fakeView.actionTime = forcedOut.time
        fakeView.slapPower = force.power
        fakeView.gap = input.fighter?.gap ?? REACH
        fakeView.facing = input.fighter?.facing ?? (index === 0 ? 1 : -1)
        fakeView.y = input.fighter?.y ?? 0
        fakeView.vx = input.fighter?.vx ?? 0
        fakeView.vy = input.fighter?.vy ?? 0
        view = fakeView
      }
      const action: AnimAction = view ? view.action : 'showcase'
      const at = view ? view.actionTime : clock
      const side: 1 | -1 = input.handedness === 'left' ? 1 : -1

      // --- 1. Transition detection: a new action, or the same one restarted (re-hit, re-dodge).
      // Hitstop can pull actionTime back by up to one tick; a restart pulls it back further.
      const restarted = action === current && view !== null && at < currentAt - 1.5 * TICK_SECONDS
      if (action !== current || restarted) {
        if (hasPrev) snapshot.copyFrom(preSpring)
        else snapshot.capture(b)
        c.prevAction = current
        c.prevAt = currentAt
        c.swingFrom = ATTACK_ACTIONS.has(current) ? c.swingU : -1
        blendDur = hasPrev ? blendTime(current, action) : 0
        blendStart = clock
        actionStart = clock
        if (action === 'hitstun' || action === 'ko') c.hitDir = hitDirFor(index)
        current = action
      }
      currentAt = at

      // --- 2. Pose.
      c.t = clock
      c.at = at
      c.ev = clock - actionStart
      c.dt = dt
      c.side = side
      c.facing = view ? view.facing : index === 0 ? 1 : -1
      c.y = view?.y ?? 0
      c.vx = view?.vx ?? 0
      c.vy = view?.vy ?? 0
      if (c.y > 0.02) landing = 1
      else landing = Math.max(0, landing - dt / LANDING_SECONDS)
      c.power = (view?.slapPower ?? 'quick') as SlapPower
      // Knockback starts with the hit; keep aiming where the cheek was.
      if (action !== 'recover') c.gap = (view ? view.gap : 0) / input.rootScale
      c.face.key = null
      c.face.dizzy = false
      c.face.mouthPulse = 1
      c.springStiff = 1
      c.springRatio = 0.55
      if (!ATTACK_ACTIONS.has(action)) c.swingU = -1
      rest.applyRest(b)
      if (action !== 'idle') walk.weight = 0
      switch (action) {
        case 'showcase':
        case 'idle':
          poseIdle(b, clock, side)
          poseWalk(b, walk, view ? view.move * view.facing : 0, input.rootScale, dt)
          break
        case 'windup':
          poseWindup(c)
          break
        case 'slap':
          poseSlap(c)
          break
        case 'recover':
          poseRecover(c)
          break
        case 'block':
          poseBlock(c)
          break
        case 'blockstun':
          poseBlockstun(c)
          break
        case 'jump':
          poseJump(c)
          break
        case 'dodge':
          poseDodge(c)
          break
        case 'hitstun':
          poseHitstun(c)
          break
        case 'taunt':
          poseTaunt(c)
          break
        case 'ko':
          poseKo(c)
          break
        case 'victory':
          poseVictory(c)
          break
      }

      if (c.y > 0.02) {
        if (ATTACK_ACTIONS.has(action) || action === 'hitstun') poseAirborneLayer(c, action !== 'hitstun')
      } else if (landing > 0 && action === 'idle') poseLanding(c, landing)

      // --- 3. Cross-fade from the pose we were showing.
      if (blendDur > 0) {
        const x = (clock - blendStart) / blendDur
        if (x < 1) {
          const k = 1 - x
          blendFrom(b, snapshot, 1 - k * k)
        } else blendDur = 0
      }
      preSpring.capture(b)

      // --- 4. Secondary motion: head and hands trail their targets with a little overshoot.
      const first = !hasPrev
      hasPrev = true
      const headK = 170 * c.springStiff
      const headD = dampingFor(headK, c.springRatio)
      const handK = 240 * c.springStiff
      const handD = dampingFor(handK, 0.42)
      followRotation(b.Head.rotation, springs, 0, headK, headD, dt, first)
      followRotation(b.LeftHand.rotation, springs, 3, handK, handD, dt, first)
      followRotation(b.RightHand.rotation, springs, 6, handK, handD, dt, first)

      // --- 5. Face.
      updateFace(b, face, c.face, input.baseExpression, clock, dt)
      reportInfo(index, action, at, force !== null)
    },
  }
}

/** Runs three springs (x, y, z) after a rotation's targets and writes the result back. */
function followRotation(
  r: { x: number; y: number; z: number; set(x: number, y: number, z: number): unknown },
  springs: Spring[],
  i: number,
  k: number,
  d: number,
  dt: number,
  snap: boolean,
) {
  const sx = springs[i]!
  const sy = springs[i + 1]!
  const sz = springs[i + 2]!
  if (snap) {
    sx.x = r.x
    sy.x = r.y
    sz.x = r.z
    sx.v = sy.v = sz.v = 0
    return
  }
  r.set(stepSpring(sx, r.x, k, d, dt), stepSpring(sy, r.y, k, d, dt), stepSpring(sz, r.z, k, d, dt))
}
