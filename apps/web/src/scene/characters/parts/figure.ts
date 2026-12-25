/**
 * Assembles a fighter: sculpted pieces (cached, shared by every character that uses them) are
 * skinned to the rig's bone groups and concatenated into one geometry per outfit, so a fighter's
 * body, clothes, hair and hat are a single draw call.
 *
 * Proportions never rebuild geometry: they live in the bone inverses (see `updateInverses`).
 */
import { BufferAttribute, BufferGeometry, Euler, Matrix4, Object3D, Quaternion, Skeleton, SkinnedMesh, SphereGeometry, TorusGeometry, TubeGeometry, CatmullRomCurve3, Vector2, Vector3, type Bone, type Material } from 'three'
import type { Accessory, BottomStyle, BrowStyle, CharacterAppearance, FaceShape, HairStyle, TopStyle } from '@slap/shared'
import { RIG, type BoneName, type RigBones } from '../rig'
import {
  arm,
  ARM_BIND,
  armU,
  body,
  bottomGarment,
  hand,
  JOINT,
  leg,
  legSkin,
  shoe,
  shoeTrim,
  sock,
  sole,
  sweatband,
  sweatbandStripe,
  topGarment,
  upperBody,
  torso,
  upperSkin,
  waistband,
  wristband,
} from './bodyFields'
import {
  bandanaCloth,
  bandanaTrim,
  beardField,
  browField,
  capBrim,
  capCrown,
  capTrim,
  FACE_SHAPES_3D,
  hairField,
  HEAD_LIFT,
  HEAD_SCALE,
  headband,
  headbandStripe,
  headBlush,
  headField,
  isOnBandana,
  mustache,
  skull,
  type Hat,
} from './headFields'
import { inkView, SLOT } from './materials'
import { MOUTHS, type MouthShape } from './textures'
import { project, sculpt, sstep, type Field, type Piece, type SculptOptions, type V3 } from './sculpt'

/* ------------------------------ bones ------------------------------ */

/** Skinning bones. The *Mid joints are half-way helpers that keep volume at bent joints. */
const BONES = [
  'Hips',
  'Spine',
  'Chest',
  'Neck',
  'Head',
  'LeftArm',
  'LeftForeArm',
  'LeftHand',
  'LeftUpLeg',
  'LeftLeg',
  'LeftFoot',
  'LeftShoulderMid',
  'LeftElbowMid',
  'LeftHipMid',
  'LeftKneeMid',
  'RightArm',
  'RightForeArm',
  'RightHand',
  'RightUpLeg',
  'RightLeg',
  'RightFoot',
  'RightShoulderMid',
  'RightElbowMid',
  'RightHipMid',
  'RightKneeMid',
] as const
type SkinBone = (typeof BONES)[number]
const B = Object.fromEntries(BONES.map((n, i) => [n, i])) as Record<SkinBone, number>
const SIDE_COUNT = B.RightArm - B.LeftArm
const mirrorBone = (b: number) => (b < B.LeftArm ? b : b + SIDE_COUNT)

type Influence = [bone: number, weight: number]

/** Splits weight w along a limb: parent -> mid joint -> child around coordinate t in [a, b, c]. */
function joint(out: Influence[], parent: number, mid: number, child: number, t: number, a: number, b: number, c: number, w: number) {
  const s1 = sstep(a, b, t)
  const s2 = sstep(b, c, t)
  out.push([parent, w * (1 - s1)], [mid, w * s1 * (1 - s2)])
  return [child, w * s2] as Influence
}

/** Weights for a bind-space point with x >= 0 (left side). */
function bodyWeights(x: number, y: number, z: number): Influence[] {
  const out: Influence[] = []
  const u = armU(x, y)
  const a = sstep(-0.055, 0.075, torso(x, y, z) - arm(x, y, z)) * sstep(-0.1, 0.02, u)
  if (a > 0) {
    const upperArm = sstep(0.0, 0.13, u)
    out.push([B.LeftShoulderMid, a * (1 - upperArm)])
    const beyond = joint(out, B.LeftArm, B.LeftElbowMid, B.LeftForeArm, u, 0.225, 0.3, 0.375, a * upperArm)
    out.push(beyond)
  }
  const core = 1 - a
  if (core <= 0) return out
  // Legs: the share of each leg fades across the crotch so trousers stretch instead of tearing.
  const legShare = sstep(0.97, 0.76, y)
  if (legShare > 0) {
    const left = 0.5 + 0.5 * sstep(0, 0.06, x)
    const mid = sstep(0.0, 0.5, legShare) * (1 - sstep(0.5, 1, legShare))
    const down = sstep(0.5, 1, legShare)
    out.push([B.Hips, core * (1 - sstep(0, 0.5, legShare))])
    out.push([B.LeftHipMid, core * mid * left], [B.RightHipMid, core * mid * (1 - left)])
    if (down > 0) {
      const w = core * down * left
      const [, shin] = joint(out, B.LeftUpLeg, B.LeftKneeMid, B.LeftLeg, -y, -JOINT.knee - 0.085, -JOINT.knee, -JOINT.knee + 0.085, w)
      const foot = sstep(0.13, 0.08, y)
      out.push([B.LeftLeg, shin * (1 - foot)], [B.LeftFoot, shin * foot], [B.RightUpLeg, core * down * (1 - left)])
    }
    return out
  }
  const toSpine = sstep(0.97, 1.07, y)
  const toChest = sstep(1.08, 1.26, y)
  const toNeck = sstep(1.56, 1.67, y) * sstep(0.2, 0.13, Math.hypot(x, z))
  out.push([B.Hips, core * (1 - toSpine)], [B.Spine, core * toSpine * (1 - toChest)], [B.Chest, core * toSpine * toChest * (1 - toNeck)], [B.Neck, core * toNeck])
  return out
}

/** A hanging skirt: the hem is only nudged by the thighs. */
function skirtWeights(x: number, y: number): Influence[] {
  const w = sstep(0.97, 0.64, y) * 0.62
  const side = 0.5 + 0.5 * sstep(0, 0.16, x)
  return [
    [B.Hips, 1 - w],
    [B.LeftHipMid, w * side * 0.4],
    [B.LeftUpLeg, w * side * 0.6],
    [B.RightUpLeg, w * (1 - side)],
  ]
}
const rigid = (b: number) => (): Influence[] => [[b, 1]]

function rig(p: Piece, weights: (x: number, y: number, z: number) => Influence[]): Piece {
  const n = p.pos.length / 3
  const bones = new Uint8Array(n * 4)
  const w = new Float32Array(n * 4)
  const acc = new Float32Array(BONES.length)
  for (let i = 0; i < n; i++) {
    const x = p.pos[i * 3]!
    const list = weights(Math.abs(x), p.pos[i * 3 + 1]!, p.pos[i * 3 + 2]!)
    acc.fill(0)
    for (const [b, v] of list) {
      let bone = b
      if (x < 0) bone = b >= B.RightArm ? b - SIDE_COUNT : mirrorBone(b)
      acc[bone]! += v
    }
    let total = 0
    for (let c = 0; c < 4; c++) {
      let best = 0
      for (let b = 1; b < acc.length; b++) if (acc[b]! > acc[best]!) best = b
      bones[i * 4 + c] = best
      w[i * 4 + c] = acc[best]!
      total += acc[best]!
      acc[best] = 0
    }
    for (let c = 0; c < 4; c++) w[i * 4 + c]! /= total || 1
  }
  p.bones = bones
  p.weights = w
  return p
}

/* ------------------------------ pieces ------------------------------ */

const pieces = new Map<string, Piece>()
/** Grid scale of the pieces being built: 1 on High, coarser on Low (about 40% fewer triangles). */
let coarse = 1
const LOW_GRID = 1.3
const carve = (f: Field, o: SculptOptions) => sculpt(f, { ...o, h: o.h * coarse })
function piece(name: string, build: () => Piece): Piece {
  const key = `${name}@${coarse}`
  let p = pieces.get(key)
  if (!p) pieces.set(key, (p = build()))
  return p
}

/** Wraps a three primitive (already in place) as a piece. */
function fromGeometry(slot: number, ...geos: BufferGeometry[]): Piece {
  return merge(
    geos.map((g) => {
      const n = g.attributes.position!.count
      const surf = new Float32Array(n * 4)
      for (let i = 0; i < n; i++) surf.set([slot, 1, 0, -1], i * 4)
      const out: Piece = {
        pos: Float32Array.from(g.attributes.position!.array),
        nrm: Float32Array.from(g.attributes.normal!.array),
        surf,
        index: Uint32Array.from(g.index!.array),
      }
      g.dispose()
      return out
    }),
  )
}

function merge(list: Piece[]): Piece {
  const n = list.reduce((s, p) => s + p.pos.length / 3, 0)
  const out: Piece = {
    pos: new Float32Array(n * 3),
    nrm: new Float32Array(n * 3),
    surf: new Float32Array(n * 4),
    index: new Uint32Array(list.reduce((s, p) => s + p.index.length, 0)),
  }
  const skinned = list.every((p) => p.bones)
  if (skinned) {
    out.bones = new Uint8Array(n * 4)
    out.weights = new Float32Array(n * 4)
  }
  let v = 0
  let t = 0
  for (const p of list) {
    out.pos.set(p.pos, v * 3)
    out.nrm.set(p.nrm, v * 3)
    out.surf.set(p.surf, v * 4)
    if (skinned) {
      out.bones!.set(p.bones!, v * 4)
      out.weights!.set(p.weights!, v * 4)
    }
    for (let i = 0; i < p.index.length; i++) out.index[t + i] = p.index[i]! + v
    t += p.index.length
    v += p.pos.length / 3
  }
  return out
}

/** Little flat discs lying on a surface (freckles, bandana dots). */
function discs(points: { p: V3; r: number }[], f: Field, slot: number, lift: number): Piece {
  const pos: number[] = []
  const nrm: number[] = []
  const surf: number[] = []
  const index: number[] = []
  const N = new Vector3()
  const U = new Vector3()
  const V = new Vector3()
  const e = 0.004
  for (const { p, r } of points) {
    const [x, y, z] = p
    N.set(f(x + e, y, z) - f(x - e, y, z), f(x, y + e, z) - f(x, y - e, z), f(x, y, z + e) - f(x, y, z - e)).normalize()
    U.set(0, 1, 0).cross(N).normalize()
    V.crossVectors(N, U)
    const base = pos.length / 3
    for (let i = -1; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2
      const c = i < 0 ? 0 : Math.cos(a) * r
      const s = i < 0 ? 0 : Math.sin(a) * r
      const q: [number, number, number] = [x + U.x * c + V.x * s, y + U.y * c + V.y * s, z + U.z * c + V.z * s]
      const d = f(...q) - lift
      pos.push(q[0] - N.x * d, q[1] - N.y * d, q[2] - N.z * d)
      nrm.push(N.x, N.y, N.z)
      surf.push(slot, 1, 0, -1)
      if (i >= 0) index.push(base, base + 1 + i, base + 1 + ((i + 1) % 8))
    }
  }
  return { pos: Float32Array.from(pos), nrm: Float32Array.from(nrm), surf: Float32Array.from(surf), index: Uint32Array.from(index) }
}

const HEAD_MIN: V3 = [-0.62, -0.62, -0.68]
const HEAD_MAX: V3 = [0.62, 0.72, 0.62]
const headPiece = (key: string, f: Field, slot: number, h: number, o: { mirror?: boolean; ao?: number; blush?: Field; min?: V3; max?: V3; aoField?: Field; cull?: Field; trim?: Field; trimStyle?: SculptOptions['trimStyle'] } = {}) =>
  piece(key, () => rig(carve(f, { min: HEAD_MIN, max: HEAD_MAX, mirror: true, slot, h, ...o }), rigid(B.Head)))

const bodyPiece = (key: string, f: Field, slot: number, h: number, yMin: number, yMax: number, o: { x?: number; z?: number; ao?: number; aoField?: Field; cull?: Field; trim?: Field; trimStyle?: SculptOptions['trimStyle']; weights?: typeof bodyWeights } = {}) =>
  piece(key, () =>
    rig(carve(f, { trim: o.trim, trimStyle: o.trimStyle, min: [0, yMin, -(o.z ?? 0.36)], max: [o.x ?? 0.95, yMax, o.z ?? 0.36], mirror: true, slot, h, ao: o.ao ?? 0.09, aoField: o.aoField, cull: o.cull }), o.weights ?? bodyWeights),
  )

function topPieces(s: TopStyle): Piece[] {
  const g = topGarment(s)
  const wide = s === 'hoodie' ? 0.86 : s === 'tee' ? 0.66 : 0.42
  const out = [
    bodyPiece(`skin-${s}`, upperSkin(s), SLOT.skin, 0.0265, 1.0, 1.84, { x: 0.95, aoField: (x, y, z) => Math.min(body(x, y, z), g.cloth(x, y, z)) }),
    bodyPiece(`top-${s}`, g.cloth, SLOT.top, 0.025, 0.82, 1.78, { x: wide, cull: upperBody, trim: g.trim, trimStyle: s === 'tee' || s === 'hoodie' ? 'shade' : 'accent' }),
  ]
  if (g.extra) out.push(bodyPiece(`extra-${s}`, g.extra, SLOT.topShade, 0.0165, 0.82, 1.72, { x: wide, cull: g.cloth }))
  if (s === 'hoodie')
    out.push(
      piece('drawstrings', () => {
        const cords = ([1, -1] as const).flatMap((side) => {
          const pts = [1.5, 1.45, 1.39, 1.33].map((y, i) => {
            const [px, py, pz] = project(g.cloth, side * (0.055 + i * 0.004), y, 0.5, 0.009)
            return new Vector3(px, py, pz)
          })
          const tip = new SphereGeometry(0.016, 8, 6)
          tip.scale(1, 1.7, 1)
          tip.translate(pts[3]!.x, pts[3]!.y - 0.015, pts[3]!.z)
          return [new TubeGeometry(new CatmullRomCurve3(pts), 10, 0.0095, 6), tip]
        })
        return rig(fromGeometry(SLOT.white, ...cords), bodyWeights)
      }),
    )
  return out
}

function bottomPieces(s: BottomStyle, top: TopStyle): Piece[] {
  const g = bottomGarment(s)
  const weights = s === 'skirt' ? skirtWeights : bodyWeights
  const out = [
    bodyPiece(`bottom-${s}`, g.cloth, SLOT.bottom, s === 'skirt' ? 0.022 : 0.025, 0.08, 1.06, { x: 0.46, z: 0.46, weights, cull: torso, trim: g.trim }),
  ]
  if (s !== 'trackPants') {
    out.push(bodyPiece(`legs-${s}`, legSkin(s), SLOT.skin, 0.0265, 0.04, 0.95, { x: 0.36, aoField: (x, y, z) => Math.min(leg(x, y, z), g.cloth(x, y, z)) }))
    out.push(bodyPiece('sock', sock, SLOT.white, 0.019, 0.04, 0.25, { x: 0.3, cull: leg }))
  }
  if (s === 'skirt') out.push(bodyPiece('bloomers', (x, y, z) => Math.max(Math.min(torso(x, y, z) - 0.008, leg(x, y, z) - 0.012), y - 0.95, 0.74 - y), SLOT.bottomShade, 0.03, 0.7, 1.0, { x: 0.36 }))
  if (top === 'tank') out.push(bodyPiece('belt', waistband, SLOT.accent, 0.018, 0.95, 1.06, { x: 0.4, cull: torso }))
  return out
}

const shoePieces = () => {
  const o = { min: [0.02, -0.01, -0.16] as V3, max: [0.3, 0.26, 0.31] as V3, pair: true, ao: 0.05 }
  const foot = rigid(B.LeftFoot)
  return [
    piece('shoe', () => rig(carve(shoe, { ...o, h: 0.018, slot: SLOT.shoe }), foot)),
    piece('sole', () => rig(carve(sole, { ...o, h: 0.0175, slot: SLOT.accent, cull: shoe }), foot)),
    piece('shoeTrim', () => rig(carve(shoeTrim, { ...o, h: 0.0125, slot: SLOT.white, cull: shoe, cullDepth: 0.012 }), foot)),
  ]
}

const handPieces = () => [
  piece('hand', () => {
    const p = carve(hand, { min: [-0.26, -0.48, -0.1], max: [0.18, 0.12, 0.12], h: 0.0165, slot: SLOT.skin, ao: 0.045 })
    // Left hand as sculpted; the right hand is its mirror image on the mirrored bone.
    const l = rig(p, rigid(B.LeftHand))
    l.bones!.fill(B.LeftHand)
    for (let i = 0; i < l.bones!.length; i++) if (l.weights![i] === 0) l.bones![i] = 0
    const r: Piece = { pos: p.pos.slice(), nrm: p.nrm.slice(), surf: p.surf, index: p.index.slice(), bones: l.bones!.map((b) => (b === B.LeftHand ? B.RightHand : b)), weights: l.weights }
    for (let i = 0; i < r.pos.length; i += 3) {
      r.pos[i]! *= -1
      r.nrm[i]! *= -1
    }
    for (let i = 0; i < r.index.length; i += 3) [r.index[i + 1], r.index[i + 2]] = [r.index[i + 2]!, r.index[i + 1]!]
    return merge([l, r])
  }),
]

function wristPieces(a: readonly Accessory[]): Piece[] {
  if (!a.includes('sweatbands')) return [bodyPiece('wrist', wristband, SLOT.accent, 0.016, 1.0, 1.4, { x: 0.95, cull: arm })]
  return [bodyPiece('sweat', sweatband, SLOT.accent, 0.018, 1.0, 1.4, { x: 0.95, cull: arm, trim: sweatbandStripe, trimStyle: 'white' })]
}

export const hatOf = (a: readonly Accessory[]): Hat => (a.includes('cap') ? 'cap' : a.includes('bandana') ? 'bandana' : a.includes('headband') ? 'headband' : null)

const ASYMMETRIC: ReadonlySet<HairStyle> = new Set(['spiky', 'mohawk', 'quiff', 'bun', 'ponytail', 'bob', 'long', 'curly', 'afro'])

const torusAt = (r: number, tube: number, p: V3, rot: V3, scale: V3 = [1, 1, 1], radial = 8, segs = 28) => {
  const g = new TorusGeometry(r, tube, radial, segs)
  g.applyMatrix4(new Matrix4().compose(new Vector3(...p), new Quaternion().setFromEuler(new Euler(...rot)), new Vector3(...scale)))
  return g
}
const tubeThrough = (pts: V3[], r: number, segs = 12) => new TubeGeometry(new CatmullRomCurve3(pts.map((p) => new Vector3(...p))), segs, r, 7)

/** Where each eye sits in head space. */
export const EYE = { x: 0.122, y: 0.045, z: 0.262, yaw: 0.2, r: [0.092, 0.112, 0.088] as const }

function headPieces(a: CharacterAppearance): Piece[] {
  const hat = hatOf(a.accessories)
  const has = (x: Accessory) => a.accessories.includes(x)
  const shape = a.faceShape
  const face = headField(shape)
  const out = [headPiece(`head-${shape}`, face, SLOT.skin, 0.0235, { blush: headBlush, ao: 0.06 })]

  if (a.hairStyle !== 'bald')
    out.push(
      piece(`hair-${a.hairStyle}-${hat}`, () =>
        rig(carve(hairField(a.hairStyle, hat)!, { min: HEAD_MIN, max: HEAD_MAX, mirror: !ASYMMETRIC.has(a.hairStyle), slot: SLOT.hair, h: a.hairStyle === 'afro' ? 0.029 : a.hairStyle === 'curly' ? 0.021 : 0.0245, ao: 0.065, cull: skull }), rigid(B.Head)),
      ),
    )
  if (a.hairStyle === 'ponytail') out.push(piece('ponyTie', () => rig(fromGeometry(SLOT.accent, torusAt(0.058, 0.026, [0, 0.228, -0.385], [0.25, 0, 0])), rigid(B.Head))))
  if (a.hairStyle === 'bun' && hat !== 'cap' && hat !== 'bandana')
    out.push(piece('bunTie', () => rig(fromGeometry(SLOT.accent, torusAt(0.1, 0.026, [0, 0.35, -0.15], [Math.PI / 2 + 0.15, 0, 0])), rigid(B.Head))))

  if (hat === 'headband') out.push(headPiece('headband', headband, SLOT.accent, 0.019, { cull: skull, trim: headbandStripe, trimStyle: 'white' }))
  if (hat === 'cap') out.push(headPiece('capCrown', capCrown, SLOT.accent, 0.024, { cull: skull }), headPiece('capTrim', capTrim, SLOT.accentShade, 0.0165, { cull: capCrown, min: [0, -0.1, -0.5], max: [0.5, 0.52, 0.5] }), headPiece('capBrim', capBrim, SLOT.accent, 0.018, { cull: skull, min: [0, 0, 0.1], max: [0.4, 0.3, 0.66] }))
  if (hat === 'bandana')
    out.push(
      headPiece('bandana', bandanaCloth, SLOT.accent, 0.024, { cull: skull }),
      headPiece('bandanaTrim', bandanaTrim, SLOT.accent, 0.0165, { cull: bandanaCloth, min: [0, -0.3, -0.58], max: [0.5, 0.35, 0.5] }),
      piece('bandanaDots', () => {
        const pts: { p: V3; r: number }[] = []
        const g = Math.PI * (3 - Math.sqrt(5))
        for (let i = 0; i < 110; i++) {
          const y = 1 - (i / 109) * 2
          const q = Math.sqrt(1 - y * y)
          let p: V3 = [Math.cos(g * i) * q * 0.5, 0.045 + y * 0.5, Math.sin(g * i) * q * 0.5]
          for (let s = 0; s < 30; s++) {
            const d = Math.max(0, Math.hypot(p[0], p[1] - 0.045, p[2] + 0.02) - 0.39)
            p = [p[0] * (1 - d), 0.045 + (p[1] - 0.045) * (1 - d), -0.02 + (p[2] + 0.02) * (1 - d)]
          }
          if (isOnBandana(...p)) pts.push({ p, r: 0.017 })
        }
        return rig(discs(pts, bandanaCloth, SLOT.white, 0.0025), rigid(B.Head))
      }),
    )

  if (has('beard')) out.push(headPiece(`beard-${shape}`, beardField(face), SLOT.hair, 0.0215, { cull: face, min: [0, -0.5, -0.12], max: [0.42, 0.12, 0.42] }))
  if (has('mustache')) out.push(headPiece(`mustache-${shape}`, mustache, SLOT.hair, 0.0145, { cull: face, min: [0, -0.2, 0.2], max: [0.24, -0.03, 0.44], ao: 0.04 }))
  if (has('freckles'))
    out.push(
      piece(`freckles-${shape}`, () => {
        const spots: [number, number][] = [
          [0.13, -0.06],
          [0.165, -0.045],
          [0.2, -0.06],
          [0.15, -0.09],
          [0.19, -0.098],
          [0.225, -0.085],
          [0.17, -0.125],
        ]
        const pts = [...spots, ...spots.map(([x, y]): [number, number] => [-x - 0.004, y + 0.004])].map(([x, y], i) => ({ p: project(face, x, y, 0.5, 0), r: 0.0085 + (i % 3) * 0.0016 }))
        return rig(discs(pts, face, SLOT.freckle, 0.0025), rigid(B.Head))
      }),
    )
  if (has('hoopEarrings')) out.push(piece('hoops', () => rig(fromGeometry(SLOT.gold, ...[1, -1].map((s) => torusAt(0.06, 0.0125, [s * 0.366, -0.15, -0.015], [0, Math.PI / 2 + s * 0.2, 0]))), rigid(B.Head))))
  if (has('glasses') || has('sunglasses')) {
    const dark = has('sunglasses')
    out.push(
      piece(dark ? 'shades' : 'specs', () => {
        const z = 0.372
        const frames: BufferGeometry[] = []
        const lenses: BufferGeometry[] = []
        for (const s of [1, -1]) {
          const rim: V3 = dark ? [1.12, 0.82, 1] : [1, 1, 1]
          frames.push(torusAt(dark ? 0.107 : 0.112, dark ? 0.017 : 0.0135, [s * 0.128, 0.04, z], [0, s * 0.24, 0], rim, 8, 32))
          if (dark) {
            const l = new SphereGeometry(1, 20, 12)
            l.applyMatrix4(new Matrix4().compose(new Vector3(s * 0.128, 0.04, z - 0.004), new Quaternion().setFromEuler(new Euler(0, s * 0.24, 0)), new Vector3(0.12, 0.088, 0.02)))
            lenses.push(l)
          }
          const hingeX = dark ? 0.246 : 0.236
          frames.push(tubeThrough([[s * hingeX, 0.055, z - 0.03], [s * 0.325, 0.055, 0.24], [s * 0.368, 0.05, 0.08], [s * 0.372, 0.035, -0.02]], 0.0125))
        }
        frames.push(tubeThrough([[-0.03, 0.055, z + 0.02], [0, 0.07, z + 0.034], [0.03, 0.055, z + 0.02]], dark ? 0.015 : 0.0125, 8))
        const f = rig(fromGeometry(SLOT.frame, ...frames), rigid(B.Head))
        return dark ? merge([f, rig(fromGeometry(SLOT.shades, ...lenses), rigid(B.Head))]) : f
      }),
    )
  }
  return out
}

/* ------------------------------ geometry ------------------------------ */

export function toGeometry(p: Piece): BufferGeometry {
  const g = new BufferGeometry()
  g.setAttribute('position', new BufferAttribute(p.pos, 3))
  g.setAttribute('normal', new BufferAttribute(p.nrm, 3))
  g.setAttribute('surf', new BufferAttribute(p.surf, 4))
  if (p.bones) {
    g.setAttribute('skinIndex', new BufferAttribute(p.bones, 4))
    g.setAttribute('skinWeight', new BufferAttribute(p.weights!, 4))
  }
  g.setIndex(new BufferAttribute(p.index, 1))
  return g
}

/** Everything that changes the mesh. Colours and proportions are deliberately absent. */
export const figureKey = (a: CharacterAppearance, low: boolean) => [low, a.faceShape, a.hairStyle, a.topStyle, a.bottomStyle, ...a.accessories].join('|')

interface Shared {
  geometry: BufferGeometry
  users: number
}
const figures = new Map<string, Shared>()
/** Outfits kept ready after their last user leaves, so matches and the creator switch instantly. */
const KEEP = 6

export function acquireFigure(a: CharacterAppearance, low: boolean): BufferGeometry {
  const key = figureKey(a, low)
  coarse = low ? LOW_GRID : 1
  let f = figures.get(key)
  if (!f) {
    f = {
      geometry: toGeometry(merge([...topPieces(a.topStyle), ...bottomPieces(a.bottomStyle, a.topStyle), ...shoePieces(), ...handPieces(), ...wristPieces(a.accessories), ...headPieces(a)])),
      users: 0,
    }
  }
  figures.delete(key) // most recently used goes last
  figures.set(key, f)
  return f.geometry
}
export function retainFigure(key: string) {
  const f = figures.get(key)
  if (f) f.users++
}
export function releaseFigure(key: string) {
  const f = figures.get(key)
  if (f) f.users--
  let idle = [...figures.values()].filter((x) => x.users <= 0).length
  for (const [k, x] of figures) {
    if (idle <= KEEP) break
    if (x.users > 0) continue
    x.geometry.dispose()
    figures.delete(k)
    idle--
  }
}

const loose = new Map<string, BufferGeometry>()
function looseGeometry(key: string, build: () => BufferGeometry) {
  let g = loose.get(key)
  if (!g) loose.set(key, (g = build()))
  return g
}

/** Jersey number decal, wrapped onto the chest and skinned with it. */
export const numberGeometry = () =>
  looseGeometry('number', () => {
    const { cloth } = topGarment('jersey')
    const p = patch(14, 8, (u, v) => project(cloth, (u - 0.5) * 0.33, 1.235 + (v - 0.5) * 0.165, 0.5, 0.004))
    const g = toGeometry(rig(p.piece, bodyWeights))
    g.setAttribute('uv', new BufferAttribute(p.uv, 2))
    return g
  })

/** Mouth decal, wrapped onto the face around the mouth bone. */
export const MOUTH_Y = -0.163
const mouthAnchors = new Map<FaceShape, V3>()
export function mouthAnchor(shape: FaceShape): V3 {
  let m = mouthAnchors.get(shape)
  if (!m) mouthAnchors.set(shape, (m = project(headField(shape), 0, MOUTH_Y, 0.6, 0.004)))
  return m
}
export const mouthGeometry = (shape: FaceShape, mouth: MouthShape) =>
  looseGeometry(`mouth-${shape}-${mouth}`, () => {
    const f = headField(shape)
    const c = mouthAnchor(shape)
    const row = MOUTHS.indexOf(mouth)
    const p = patch(14, 10, (u, v) => {
      const q = project(f, (u - 0.5) * 0.25, c[1] + (v - 0.5) * 0.166, 0.6, 0.004)
      return [q[0] - c[0], q[1] - c[1], q[2] - c[2]]
    })
    for (let i = 0; i < p.uv.length; i += 2) p.uv[i + 1] = (2 - row + p.uv[i + 1]!) / 3
    const g = toGeometry(p.piece)
    g.setAttribute('uv', new BufferAttribute(p.uv, 2))
    return g
  })

function patch(nu: number, nv: number, at: (u: number, v: number) => V3) {
  const pos: number[] = []
  const uv: number[] = []
  const index: number[] = []
  for (let j = 0; j <= nv; j++)
    for (let i = 0; i <= nu; i++) {
      pos.push(...at(i / nu, j / nv))
      uv.push(i / nu, j / nv)
      if (i < nu && j < nv) {
        const a = j * (nu + 1) + i
        index.push(a, a + 1, a + nu + 1, a + 1, a + nu + 2, a + nu + 1)
      }
    }
  const g = new BufferGeometry()
  g.setAttribute('position', new BufferAttribute(Float32Array.from(pos), 3))
  g.setIndex(index)
  g.computeVertexNormals()
  const n = pos.length / 3
  const piece: Piece = { pos: Float32Array.from(pos), nrm: Float32Array.from(g.attributes.normal!.array), surf: new Float32Array(n * 4), index: Uint32Array.from(index) }
  return { piece, uv: Float32Array.from(uv) }
}

export const browGeometry = (style: BrowStyle) =>
  looseGeometry(`brow-${style}`, () => toGeometry(sculpt(browField(style), { min: [-0.15, -0.07, -0.08], max: [0.15, 0.07, 0.07], h: style === 'thin' ? 0.0075 : 0.01, slot: SLOT.brow, ao: 0.02 })))

/** Front-facing half of the eyeball (unit sphere; scaled per mesh). */
export const eyeGeometry = () =>
  looseGeometry('eye', () => {
    const g = new SphereGeometry(1, 32, 24)
    const n = g.attributes.position!.count
    const surf = new Float32Array(n * 4)
    for (let i = 0; i < n; i++) surf.set([SLOT.skin, 1, 0, -1], i * 4)
    g.setAttribute('surf', new BufferAttribute(surf, 4))
    return g
  })
export const lensGeometry = () => looseGeometry('lens', () => new SphereGeometry(1, 20, 12))

/* ------------------------------ skinning ------------------------------ */

const tmpQ = new Quaternion()
const bindQ = new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), ARM_BIND)
const bindQR = bindQ.clone().invert()
const identity = new Quaternion()
const ONE = new Vector3(1, 1, 1)

interface Helper {
  node: Object3D
  parent: Object3D
  source: Object3D
  rest: Quaternion
}

/** A skinned mesh that refreshes its half-way joints right after the bones have moved. */
class FigureMesh extends SkinnedMesh {
  helpers: Helper[] = []
  override updateMatrixWorld(force?: boolean) {
    for (const h of this.helpers) {
      // Same pivot as the child joint, half of its rotation.
      tmpQ.slerpQuaternions(h.rest, h.source.quaternion, 0.5)
      h.node.matrix.compose(h.source.position, tmpQ, ONE)
      h.node.matrixWorld.multiplyMatrices(h.parent.matrixWorld, h.node.matrix)
    }
    super.updateMatrixWorld(force)
  }
}

export interface Figure {
  mesh: SkinnedMesh
  outline: SkinnedMesh
  decal: SkinnedMesh
  /** Connects the meshes to the rig's bone groups (once they are mounted). */
  bind(b: RigBones, a: CharacterAppearance): void
  setProportions(a: CharacterAppearance): void
  dispose(): void
}

const MID: [SkinBone, BoneName, BoneName, Quaternion][] = [
  ['LeftShoulderMid', 'Chest', 'LeftArm', bindQ],
  ['RightShoulderMid', 'Chest', 'RightArm', bindQR],
  ['LeftElbowMid', 'LeftArm', 'LeftForeArm', identity],
  ['RightElbowMid', 'RightArm', 'RightForeArm', identity],
  ['LeftHipMid', 'Hips', 'LeftUpLeg', identity],
  ['RightHipMid', 'Hips', 'RightUpLeg', identity],
  ['LeftKneeMid', 'LeftUpLeg', 'LeftLeg', identity],
  ['RightKneeMid', 'RightUpLeg', 'RightLeg', identity],
]

const viewSize = new Vector2()

export function createFigure(geometry: BufferGeometry, toon: Material, ink: Material, number: Material): Figure {
  const mesh = new FigureMesh(geometry, toon)
  const outline = new SkinnedMesh(geometry, ink)
  outline.onBeforeRender = (renderer) => {
    inkView.value = renderer.getDrawingBufferSize(viewSize).y
  }
  const decal = new SkinnedMesh(numberGeometry(), number)
  mesh.castShadow = mesh.receiveShadow = true
  decal.receiveShadow = true
  decal.renderOrder = 1
  for (const m of [mesh, outline, decal]) m.frustumCulled = false
  const inverses = BONES.map(() => new Matrix4())
  let skeleton: Skeleton | null = null

  const setProportions = (a: CharacterAppearance) => {
    const { bodyWidth: bw, armLength, headSize: hs } = a.proportions
    const depth = 1 + (bw - 1) * 0.6
    const limb = 1 + (bw - 1) * 0.55
    const legT = 1 + (bw - 1) * 0.75
    const m = new Matrix4()
    const set = (bone: SkinBone, x: number, y: number, z: number, roll: number, sx: number, sy: number, sz: number) => {
      inverses[B[bone]]!.makeScale(sx, sy, sz).multiply(m.makeRotationZ(-roll)).multiply(m.makeTranslation(-x, -y, -z))
    }
    set('Hips', 0, RIG.hipHeight, 0, 0, bw, 1, depth)
    set('Spine', 0, JOINT.spine, 0, 0, bw, 1, depth)
    set('Chest', 0, JOINT.chest, 0, 0, bw, 1, depth)
    set('Neck', 0, JOINT.neck, 0, 0, 1 + (bw - 1) * 0.7, 1, depth)
    const head = FACE_SHAPES_3D[a.faceShape].head
    inverses[B.Head]!.makeTranslation(0, HEAD_LIFT * hs, 0).multiply(m.makeScale(hs * HEAD_SCALE * head[0], hs * HEAD_SCALE * head[1], hs * HEAD_SCALE * head[2]))
    for (const s of [1, -1] as const) {
      const P = s === 1 ? 'Left' : 'Right'
      const [shX, shY] = JOINT.shoulder
      const roll = s * ARM_BIND
      const along = (d: number): [number, number] => [s * (shX + Math.sin(ARM_BIND) * d), shY - Math.cos(ARM_BIND) * d]
      const elbow = along(JOINT.upperArm)
      for (const n of ['Arm', 'ShoulderMid'] as const) set(`${P}${n}`, s * shX, shY, 0, roll, limb, armLength, limb)
      for (const n of ['ForeArm', 'ElbowMid'] as const) set(`${P}${n}`, elbow[0], elbow[1], 0, roll, limb, armLength, limb)
      set(`${P}Hand`, 0, 0, 0, 0, 1.16, 1.02, 1.16)
      const hx = s * JOINT.hip[0]
      for (const n of ['UpLeg', 'HipMid'] as const) set(`${P}${n}`, hx, JOINT.hip[1], 0, 0, legT, 1, legT)
      for (const n of ['Leg', 'KneeMid'] as const) set(`${P}${n}`, hx, JOINT.knee, 0, 0, legT, 1, legT)
      set(`${P}Foot`, hx, JOINT.ankle, 0, 0, 1 + (bw - 1) * 0.4, 1, 1 + (bw - 1) * 0.25)
    }
  }

  return {
    mesh,
    outline,
    decal,
    setProportions,
    bind(b, a) {
      const helpers = new Map<SkinBone, Object3D>()
      mesh.helpers = MID.map(([name, parent, source, rest]) => {
        const node = new Object3D()
        helpers.set(name, node)
        return { node, parent: b[parent], source: b[source], rest }
      })
      setProportions(a)
      // Skeleton only reads matrixWorld, so the rig's plain groups work as bones.
      skeleton?.dispose()
      skeleton = new Skeleton(BONES.map((n) => helpers.get(n) ?? b[n as BoneName]) as unknown as Bone[], inverses)
      for (const m of [mesh, outline, decal]) m.bind(skeleton, new Matrix4())
    },
    dispose() {
      skeleton?.dispose()
    },
  }
}
