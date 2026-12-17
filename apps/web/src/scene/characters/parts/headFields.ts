/**
 * Sculpted head, hair, hats and facial hair in head space: origin at the head's centre, radius
 * about HEAD_R, face towards +Z. Hats and bands share one fit for every hairstyle: hair under
 * them is simply pressed down or cut away, so nothing ever pokes through.
 */
import type { FaceShape, HairStyle } from '@slap/shared'
import { ball, chain, clamp01, cluster, cone, ellipsoid, smax, smin, sstep, type Field, type Knot } from './sculpt'

export const HEAD_R = 0.36
/** Head group placement above the Head bone, per unit of head size: slightly big and low, so the neck stays short. */
export const HEAD_SCALE = 1.05
export const HEAD_LIFT = HEAD_R * HEAD_SCALE - 0.045

/** Whole-head scale per face shape (hair and hats follow) and the jaw's sculpted proportions. */
export const FACE_SHAPES_3D: Record<FaceShape, { head: [number, number, number]; jaw: number; chin: number; cheek: number }> = {
  round: { head: [1.02, 0.98, 1], jaw: 1.0, chin: 0.9, cheek: 1.12 },
  oval: { head: [0.94, 1.06, 0.97], jaw: 0.86, chin: 1.0, cheek: 0.95 },
  square: { head: [1.04, 0.98, 1.01], jaw: 1.14, chin: 1.3, cheek: 0.96 },
  heart: { head: [1.02, 1.0, 0.98], jaw: 0.7, chin: 0.72, cheek: 1.08 },
  long: { head: [0.91, 1.12, 0.97], jaw: 0.92, chin: 1.2, cheek: 0.85 },
}

export const skull: Field = (x, y, z) => ellipsoid(x, y, z, 0, 0.035, -0.02, 0.338, 0.332, 0.342)

export function headField(shape: FaceShape): Field {
  const s = FACE_SHAPES_3D[shape]
  const square = shape === 'square'
  return (xx, y, z) => {
    const x = Math.abs(xx)
    let d = skull(x, y, z)
    d = smin(d, ellipsoid(x, y, z, 0, -0.14, 0.035, 0.265 * s.jaw, 0.19, 0.25), 0.13) // jaw
    if (square) d = smin(d, ball(x, y, z, 0.17, -0.2, 0.04, 0.1), 0.1) // strong jaw corners
    d = smin(d, ball(x, y, z, 0, -0.262, 0.17, 0.066 * s.chin), 0.1) // chin
    d = smin(d, ball(x, y, z, 0.165, -0.095, 0.185, 0.118 * s.cheek), 0.06) // cheeks
    d = smax(d, -ellipsoid(x, y, z, 0.125, 0.04, 0.4, 0.1, 0.1, 0.085), 0.06) // eye sockets
    d = smin(d, ellipsoid(x, y, z, 0, 0.17, 0.2, 0.2, 0.05, 0.115), 0.07) // brow ridge
    // Nose: bridge, round tip and soft nostril wings.
    d = smin(d, cone(x, y, z, 0, 0.03, 0.3, 0, -0.05, 0.35, 0.026, 0.045), 0.04)
    d = smin(d, ball(x, y, z, 0, -0.062, 0.37, 0.052), 0.028)
    d = smin(d, ball(x, y, z, 0.04, -0.075, 0.335, 0.03), 0.025)
    // Ears with a scooped bowl.
    let ear = ellipsoid(x, y, z - (x - 0.34) * -0.5, 0.35, -0.015, -0.02, 0.038, 0.09, 0.066)
    ear = smax(ear, -ellipsoid(x, y, z, 0.392, -0.005, 0.012, 0.026, 0.055, 0.04), 0.018)
    return smin(d, ear, 0.025)
  }
}

/** Rosy cheeks, nose tip and ears. */
export const headBlush: Field = (xx, y, z) => {
  const x = Math.abs(xx)
  const cheek = 1 - Math.hypot((x - 0.205) / 0.085, (y + 0.085) / 0.062)
  const nose = 1 - Math.hypot(x / 0.055, (y + 0.06) / 0.055)
  return Math.max(z > 0.1 ? sstep(0, 0.75, cheek) * 0.75 : 0, z > 0.35 ? sstep(0, 0.9, nose) * 0.45 : 0, x > 0.35 ? 0.4 : 0)
}

/* ------------------------------- hair ------------------------------- */

const k = (x: number, y: number, z: number, r: number): Knot => [x, y, z, r]
/** The same locks on both sides. */
const both = (locks: Knot[][]): Knot[][] => [...locks, ...locks.map((l) => l.map(([x, y, z, r]) => k(-x, y, z, r)))]

/** Height of the hairline around the head: forehead, temples, over the ears, nape. Negative = hair grows here. */
function hairline(x: number, y: number, z: number, front = 0.215, side = 0.02, nape = -0.17) {
  const a = Math.abs(Math.atan2(x, z)) // 0 at the face, PI at the back
  const sideburn = -0.1 * Math.exp(-(((a - 1.32) / 0.13) ** 2))
  const line = a < 1.15 ? front + (side + 0.05 - front) * sstep(0.62, 1.15, a) : side + 0.05 + (nape - side - 0.05) * sstep(1.55, 2.25, a)
  return (line + sideburn - y) * 0.8
}

/** Close layer of hair following the skull, with combed grooves radiating from `crown`. */
function scalp(thick: number, groove: number, freq: number, crown: [number, number] = [0, -0.1], front?: number, side?: number, nape?: number): Field {
  return (x, y, z) => {
    const d = skull(x, y, z)
    if (d > 0.14) return d - thick
    const a = Math.atan2(x - crown[0], z - crown[1])
    const strands = groove * Math.sin(a * freq) * clamp01(Math.hypot(x - crown[0], z - crown[1]) * 5)
    const line = hairline(x, y, z, front, side, nape)
    // Thins out towards the hairline, so the edge looks grown rather than like a helmet.
    return smax(d - thick * (0.45 + 0.55 * sstep(0, -0.1, line)) - strands, line, 0.022)
  }
}

const join = (kk: number, ...f: Field[]): Field => (x, y, z) => {
  let d = f[0]!(x, y, z)
  for (let i = 1; i < f.length; i++) d = smin(d, f[i]!(x, y, z), kk)
  return d
}

/** A lock that leaves the skull at angles (yaw from the face, pitch up) and bends towards `bend`. */
function tuft(yaw: number, pitch: number, len: number, r: number, bend: [number, number, number], root = 0.27): Knot[] {
  const dx = Math.sin(yaw) * Math.cos(pitch)
  const dy = Math.sin(pitch)
  const dz = Math.cos(yaw) * Math.cos(pitch)
  const p = (t: number, w: number, rr: number): Knot => k(dx * (root + len * t) + bend[0] * w, 0.035 + dy * (root + len * t) + bend[1] * w, -0.02 + dz * (root + len * t) + bend[2] * w, rr)
  return [p(0, 0, r), p(0.5, 0.3, r * 0.72), p(1, 1, 0.007)]
}

const rand = (seed: number) => {
  let s = seed
  return () => (s = (s * 16807) % 2147483647) / 2147483647
}

const HAIR: Record<Exclude<HairStyle, 'bald'>, () => Field> = {
  buzz: () => scalp(0.02, 0, 1),
  spiky: () => {
    const locks: Knot[][] = []
    // Front row sweeps up and forward, then rows fan out to the back.
    for (const [yaw, pitch, len, r] of [
      [-0.62, 0.78, 0.2, 0.085],
      [-0.2, 0.86, 0.25, 0.095],
      [0.24, 0.88, 0.27, 0.095],
      [0.66, 0.76, 0.21, 0.085],
      [-1.1, 1.0, 0.22, 0.095],
      [0.05, 1.3, 0.28, 0.105],
      [1.1, 1.0, 0.23, 0.095],
      [-1.5, 0.52, 0.16, 0.085],
      [1.5, 0.52, 0.16, 0.085],
      [-2.2, 0.8, 0.22, 0.1],
      [3.1, 1.0, 0.25, 0.105],
      [2.2, 0.8, 0.22, 0.1],
      [-2.0, 0.22, 0.15, 0.085],
      [2.0, 0.22, 0.15, 0.085],
      [-2.75, 0.35, 0.17, 0.095],
      [2.75, 0.35, 0.17, 0.095],
    ] as const)
      locks.push(tuft(yaw, pitch, len, r, [Math.sin(yaw) * 0.03 + 0.035, 0.03, -0.05]))
    return join(0.035, scalp(0.035, 0.004, 22), cluster(locks, 0.022))
  },
  mohawk: () => {
    const fins: Knot[][] = []
    for (let i = 0; i < 8; i++) {
      const a = 0.95 + i * 0.3 // from the forehead over the crown to the nape
      const c = Math.cos(a)
      const s = Math.sin(a)
      const len = 0.13 + 0.13 * Math.sin(clamp01((i + 1.2) / 8) * Math.PI)
      const at = (r: number, sweep: number, rad: number, side = 0) => k(side, 0.035 + s * r + (c < 0 ? 0 : 0.01), -0.02 + c * r - sweep, rad)
      fins.push([at(0.29, 0, 0.07), at(0.34 + len * 0.45, 0.02, 0.058, i % 2 ? 0.008 : -0.008), at(0.34 + len, 0.07, 0.012)])
    }
    return join(0.03, scalp(0.012, 0, 1), cluster(fins, 0.02))
  },
  quiff: () => {
    const locks: Knot[][] = []
    for (let i = 0; i < 6; i++) {
      const x = -0.2 + i * 0.076
      const lift = 0.1 * Math.sin(((i + 0.8) / 6.4) * Math.PI)
      locks.push([
        k(x * 0.9, 0.31, -0.08, 0.08),
        k(x, 0.33 + lift * 0.6, 0.12, 0.08),
        k(x * 1.02 + 0.015, 0.37 + lift, 0.24, 0.066),
        k(x + 0.05, 0.43 + lift * 1.1, 0.19, 0.03),
        k(x + 0.07, 0.44 + lift, 0.12, 0.01),
      ])
    }
    return join(0.03, scalp(0.026, 0.004, 26, [0, 0.2]), cluster(locks, 0.018, 0.04))
  },
  bun: () => {
    const swirl: Field = (x, y, z) => {
      const a = Math.atan2(x, z + 0.17)
      return ellipsoid(x, y, z, 0, 0.44, -0.17, 0.14, 0.12, 0.135) - 0.009 * Math.sin(a * 2 + (y - 0.44) * 42)
    }
    const loose = both([
      [k(0.19, 0.24, 0.23, 0.028), k(0.27, 0.14, 0.215, 0.024), k(0.292, 0.0, 0.17, 0.02), k(0.272, -0.1, 0.19, 0.006)],
    ])
    return join(0.02, scalp(0.034, 0.006, 20, [0, -0.16], 0.215), swirl, cluster([...loose, [k(0.0, 0.36, -0.05, 0.04), k(0.09, 0.3, 0.2, 0.05), k(0.17, 0.23, 0.245, 0.02)], [k(0.0, 0.36, -0.05, 0.04), k(-0.07, 0.31, 0.2, 0.05), k(-0.17, 0.235, 0.245, 0.02)]], 0.018))
  },
  ponytail: () => {
    const tail = cluster(
      [
        [k(0, 0.22, -0.33, 0.05), k(0, 0.25, -0.46, 0.085), k(0.01, 0.1, -0.56, 0.1), k(0.0, -0.1, -0.53, 0.08), k(0.03, -0.27, -0.45, 0.05), k(0.05, -0.36, -0.49, 0.01)],
        [k(0.02, 0.22, -0.4, 0.05), k(0.075, 0.1, -0.53, 0.06), k(0.075, -0.08, -0.5, 0.05), k(0.1, -0.22, -0.46, 0.01)],
        [k(-0.02, 0.22, -0.4, 0.05), k(-0.075, 0.1, -0.53, 0.06), k(-0.07, -0.1, -0.5, 0.05), k(-0.06, -0.27, -0.49, 0.01)],
      ],
      0.016,
      0.05,
    )
    const bangs = cluster(
      [
        [k(0.07, 0.37, 0.05, 0.05), k(-0.03, 0.33, 0.22, 0.055), k(-0.16, 0.25, 0.265, 0.042), k(-0.25, 0.15, 0.22, 0.01)],
        [k(0.07, 0.37, 0.05, 0.05), k(0.06, 0.33, 0.225, 0.05), k(-0.02, 0.25, 0.305, 0.035), k(-0.09, 0.205, 0.31, 0.008)],
        [k(0.08, 0.37, 0.05, 0.05), k(0.17, 0.3, 0.2, 0.05), k(0.265, 0.17, 0.19, 0.032), k(0.3, 0.02, 0.15, 0.007)],
      ],
      0.028,
      0.06,
    )
    return join(0.02, scalp(0.032, 0.006, 22, [0, -0.3]), tail, bangs)
  },
  bob: () => {
    const locks: Knot[][] = []
    for (let i = 0; i < 11; i++) {
      const a = 1.12 + (i / 10) * (2 * Math.PI - 2.24)
      const s = Math.sin(a)
      const c = Math.cos(a)
      const back = -c * 0.02
      locks.push([
        k(s * 0.05, 0.335, c * 0.05 - 0.02, 0.06),
        k(s * 0.2, 0.28, c * 0.19 - 0.02, 0.07),
        k(s * 0.305, 0.13, c * 0.29 - 0.02, 0.08),
        k(s * 0.345, -0.1, c * 0.32 - 0.02, 0.085),
        k(s * 0.325, -0.22 - back, c * 0.3 - 0.01, 0.06),
        k(s * 0.27, -0.28 - back, c * 0.26 + 0.01, 0.012),
      ])
    }
    const fringe: Knot[][] = []
    for (let i = 0; i < 5; i++) {
      const x = -0.19 + i * 0.095
      fringe.push([k(x * 0.5, 0.36, 0.06, 0.06), k(x * 0.95, 0.32, 0.21, 0.056), k(x * 1.12 - 0.01, 0.235, 0.3 - Math.abs(x) * 0.35, 0.034), k(x * 1.15 - 0.02, 0.2, 0.305 - Math.abs(x) * 0.4, 0.01)])
    }
    return join(0.02, scalp(0.04, 0.004, 22, [0, -0.05]), cluster(locks, 0.03, 0.06), cluster(fringe, 0.014, 0.04))
  },
  long: () => {
    const locks: Knot[][] = []
    const r = rand(17)
    for (let i = 0; i < 11; i++) {
      const a = 1.08 + (i / 10) * (2 * Math.PI - 2.16)
      const s = Math.sin(a)
      const c = Math.cos(a)
      const w = (r() - 0.5) * 0.06
      const drop = 0.5 + (r() - 0.5) * 0.07
      locks.push([
        k(s * 0.05, 0.335, c * 0.05 - 0.02, 0.06),
        k(s * 0.2, 0.28, c * 0.19 - 0.02, 0.07),
        k(s * 0.31, 0.11, c * 0.295 - 0.02, 0.078),
        k(s * 0.34 + w, -0.14, c * 0.31 - 0.04, 0.085),
        k(s * 0.35 - w, -0.32, c * 0.28 - 0.07, 0.078),
        k(s * 0.32 + w, -drop, c * 0.26 - 0.08, 0.014),
      ])
    }
    const part = both([[k(0.02, 0.36, 0.04, 0.05), k(0.1, 0.315, 0.2, 0.055), k(0.235, 0.18, 0.215, 0.045), k(0.3, 0.02, 0.14, 0.04), k(0.32, -0.14, 0.1, 0.03)]])
    return join(0.02, scalp(0.036, 0.005, 24, [0, -0.02]), cluster(locks, 0.03, 0.07), cluster(part, 0.014, 0.05))
  },
  curly: () => {
    const r = rand(11)
    const curls: Knot[][] = []
    const n = 140
    const g = Math.PI * (3 - Math.sqrt(5))
    for (let i = 0; i < n; i++) {
      const y = 1 - (i / (n - 1)) * 2
      const q = Math.sqrt(1 - y * y)
      const x = Math.cos(g * i) * q
      const z = Math.sin(g * i) * q
      if (hairline(x * 0.36, y * 0.36 - 0.03, z * 0.36, 0.2, 0.0) > 0) continue
      const rr = 0.345 + r() * 0.04 + 0.045 * Math.max(0, y)
      const t = r() * 6.28
      const c = k(x * rr, 0.045 + y * rr, -0.02 + z * rr, 0.046 + r() * 0.012)
      curls.push([c, k(c[0] + Math.cos(t) * 0.035, c[1] + Math.sin(t) * 0.035, c[2] + z * 0.015, 0.04)])
    }
    return join(0.02, scalp(0.04, 0, 1), cluster(curls, 0.02))
  },
  afro: () => {
    const puff: Field = (x, y, z) => {
      const n = Math.sin(x * 21 + 1.2 * Math.sin(y * 15)) * Math.sin(y * 20 + Math.sin(z * 17)) * Math.sin(z * 21 + Math.sin(x * 14))
      const fine = Math.sin(x * 47 + y * 13) * Math.sin(y * 49 + z * 17) * Math.sin(z * 46 + x * 11)
      return ellipsoid(x, y, z, 0, 0.16, -0.08, 0.5, 0.46, 0.45) - 0.02 * n - 0.006 * fine
    }
    // Opens softly around the face.
    const face: Field = (x, y, z) => ellipsoid(x, y, z, 0, -0.1, 0.36, 0.33, 0.315, 0.42)
    return (x, y, z) => smax(smax(puff(x, y, z), -face(x, y, z), 0.05), -0.16 - y + Math.max(0, -z) * -0.1, 0.06)
  },
}

/* ------------------------------- hats ------------------------------- */

export type Hat = 'cap' | 'bandana' | 'headband' | null

/** Signed distance above the hat's edge plane (positive = under the hat): just above the brows, lower at the back. */
const hatPlane = (y: number, z: number) => (y - 0.24) * Math.cos(0.3) - (z - 0.3) * Math.sin(0.3)
const bandPlane = (y: number, z: number) => (y - 0.252) * Math.cos(0.22) - (z - 0.3) * Math.sin(0.22)

const hatShell: Field = (x, y, z) => ellipsoid(x, y, z, 0, 0.045, -0.02, 0.338, 0.345, 0.342)

/** Hair for a style, pressed down or trimmed by whatever is worn on the head. */
export function hairField(style: HairStyle, hat: Hat): Field | null {
  if (style === 'bald') return null
  const f = HAIR[style]()
  if (hat === 'cap' || hat === 'bandana') return (x, y, z) => smax(f(x, y, z), hatPlane(y, z) - 0.012, 0.02)
  if (hat === 'headband') return (x, y, z) => {
    const d = f(x, y, z)
    const squeeze = smax(skull(x, y, z) - 0.034, Math.abs(bandPlane(y, z)) - 0.05, 0.01)
    // Outside the band the hair is untouched; inside it is flattened to the skull.
    const cut = Math.abs(bandPlane(y, z)) - 0.04
    return Math.min(smax(d, -cut, style === 'afro' ? 0.16 : 0.03), Math.max(d, squeeze))
  }
  return f
}

/** Cloth headband with a soft padded profile. */
export const headband: Field = (x, y, z) => smax(skull(x, y, z) - 0.046, Math.abs(bandPlane(y, z)) - 0.034, 0.026)
export const headbandStripe: Field = (_x, y, z) => 0.01 - Math.abs(bandPlane(y, z))

export const capCrown: Field = (x, y, z) => {
  const crown = ellipsoid(x, y, z, 0, 0.075, -0.02, 0.392, 0.39, 0.4)
  const a = Math.atan2(x, z + 0.02)
  const seam = 0.006 * Math.exp(-((Math.sin(a * 3) / 0.07) ** 2)) * clamp01(Math.hypot(x, z) * 12)
  return smax(crown + seam, -hatPlane(y, z), 0.016)
}
export const capTrim: Field = (x, y, z) => {
  const band = smax(ellipsoid(x, y, z, 0, 0.075, -0.02, 0.392, 0.39, 0.4) - 0.007, Math.abs(hatPlane(y, z) - 0.018) - 0.018, 0.01)
  return Math.min(band, ellipsoid(x, y, z, 0, 0.472, -0.02, 0.036, 0.02, 0.036))
}
export const capBrim: Field = (x, y, z) => {
  // A curved bill: a rounded slab that droops to the sides and forward.
  const bend = y - (0.25 - x * x * 0.75 - Math.max(0, z - 0.33) * 0.22)
  const plan = (Math.hypot(x / 1.05, (z - 0.3) / 1.12) - 0.262) * 0.95
  return smax(Math.abs(bend) * 0.85 - 0.015, Math.max(plan, 0.24 - z), 0.02)
}

export const bandanaCloth: Field = (x, y, z) => {
  const dome = hatShell(x, y, z) - 0.048
  const a = Math.atan2(x, z)
  const fold = 0.006 * Math.sin(a * 9 + y * 16) * sstep(0.1, -0.3, z)
  return smax(dome - fold, -hatPlane(y, z), 0.014)
}
export const bandanaTrim: Field = (x, y, z) => {
  const roll = smax(hatShell(x, y, z) - 0.058, Math.abs(hatPlane(y, z) - 0.016) - 0.02, 0.016)
  // Knot and tails at the back.
  const knot = ellipsoid(x, y, z, 0, 0.015, -0.41, 0.07, 0.056, 0.05)
  const ax = Math.abs(x)
  const tail = (Math.hypot((ax - 0.05 - (0.0 - y) * 0.35) / 0.052, (z + 0.425 + (0.0 - y) * 0.22) / 0.018) - 1) * 0.018
  const tails = smax(tail * 0.8, Math.max(y - 0.01, -0.2 + ax * 0.5 - y), 0.012)
  return Math.min(roll, smin(knot, tails, 0.02))
}
export const isOnBandana = (x: number, y: number, z: number) => hatPlane(y, z) > 0.06 && bandanaCloth(x, y, z) < 0.01

/* ---------------------------- facial hair ---------------------------- */

export function beardField(head: Field): Field {
  const locks = cluster(
    both([
      [k(0.05, -0.25, 0.23, 0.07), k(0.055, -0.36, 0.22, 0.05), k(0.03, -0.43, 0.215, 0.01)],
      [k(0.13, -0.22, 0.21, 0.07), k(0.15, -0.32, 0.19, 0.052), k(0.13, -0.39, 0.19, 0.01)],
      [k(0.2, -0.17, 0.15, 0.06), k(0.225, -0.265, 0.13, 0.045), k(0.215, -0.325, 0.135, 0.01)],
      [k(0.25, -0.1, 0.09, 0.045), k(0.268, -0.19, 0.07, 0.036), k(0.265, -0.245, 0.075, 0.01)],
    ]),
    0.016,
  )
  return (xx, y, z) => {
    const x = Math.abs(xx)
    // Grows from the sideburns along the jaw, leaving the mouth and upper cheeks clear.
    const line = -0.075 - 0.07 * sstep(0.3, 0.16, x) + 0.11 * sstep(0.27, 0.33, x)
    const shell = smax(head(x, y, z) - 0.034 - 0.004 * Math.sin(x * 75 + y * 18), Math.max((y - line) * 0.8, -0.02 - z), 0.03)
    const mouth = ellipsoid(x, y, z, 0, -0.165, 0.36, 0.108, 0.062, 0.2)
    return smax(smin(shell, locks(x, y, z), 0.03), -mouth, 0.025)
  }
}

export const mustache: Field = cluster(
  both([
    [k(0.012, -0.112, 0.352, 0.03), k(0.07, -0.122, 0.34, 0.036), k(0.135, -0.135, 0.295, 0.026), k(0.18, -0.105, 0.265, 0.007)],
    [k(0.02, -0.106, 0.355, 0.024), k(0.08, -0.105, 0.34, 0.026), k(0.135, -0.1, 0.305, 0.008)],
  ]),
  0.012,
  0.03,
)

/** Brow shapes in brow-bone space (bone at the eye's centre line; +x is the character's left). */
export const BROW_SHAPES = {
  classic: { r: 0.022, w: 0.085, arch: 0.02 },
  thick: { r: 0.033, w: 0.092, arch: 0.014 },
  thin: { r: 0.013, w: 0.088, arch: 0.03 },
} as const

export const browField = (style: keyof typeof BROW_SHAPES): Field => {
  const { r, w, arch } = BROW_SHAPES[style]
  // Outer end tapers; the inner end (towards the nose, -x) is blunt.
  return chain(
    [
      [-w * 0.9, 0.006, 0.004, r * 0.88],
      [-w * 0.2, 0.004 + arch * 0.8, 0.012, r],
      [w * 0.45, arch * 0.75, 0.0, r * 0.8],
      [w * 1.08, -arch * 0.9 - 0.006, -0.034, r * 0.25],
    ],
    0.02,
  )
}
