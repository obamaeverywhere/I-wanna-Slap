/**
 * The sculpted body, in bind space: character-root units, facing +Z, legs straight, arms raised to
 * a relaxed A-pose. Garments are offsets of the same fields cut by a "zone" (negative where the
 * cloth is), so every outfit fits the body exactly and its hems and trims follow the cut.
 */
import type { BottomStyle, TopStyle } from '@slap/shared'
import { ball, chain, cone, ellipsoid, smax, smin, type Field } from './sculpt'

/** Joint positions at neutral proportions; they must match the bone groups in ProceduralCharacter. */
export const JOINT = {
  shoulder: [0.37, 1.5] as const,
  hip: [0.15, 0.9] as const,
  upperArm: 0.3,
  foreArm: 0.28,
  knee: 0.49,
  ankle: 0.08,
  spine: 1.0,
  chest: 1.22,
  neck: 1.64,
}
/** Shoulder roll of the bind pose (radians from hanging straight down). */
export const ARM_BIND = 0.95
const CA = Math.cos(ARM_BIND)
const SA = Math.sin(ARM_BIND)

/** Arm space: u = distance down the arm from the shoulder, v = towards the thumb-less side, z = front. */
export const armU = (x: number, y: number) => (x - JOINT.shoulder[0]) * SA - (y - JOINT.shoulder[1]) * CA
export const armV = (x: number, y: number) => (x - JOINT.shoulder[0]) * CA + (y - JOINT.shoulder[1]) * SA

export const torso: Field = (xx, y, z) => {
  const x = Math.abs(xx)
  let d = ellipsoid(x, y, z, 0, 1.37, -0.005, 0.262, 0.23, 0.18) // ribcage
  d = smin(d, cone(x, y, z, 0, 1.485, -0.01, 0.29, 1.495, -0.005, 0.1, 0.088), 0.09) // shoulder girdle
  d = smin(d, ellipsoid(x, y, z, 0.1, 1.4, 0.1, 0.12, 0.1, 0.085), 0.07) // chest
  d = smin(d, ellipsoid(x, y, z, 0, 1.11, 0.015, 0.212, 0.2, 0.172), 0.1) // belly
  d = smin(d, ellipsoid(x, y, z, 0, 0.93, -0.01, 0.235, 0.13, 0.175), 0.09) // pelvis
  return smin(d, ball(x, y, z, 0.1, 0.9, -0.085, 0.115), 0.06)
}
const neckField: Field = (x, y, z) => cone(x, y, z, 0, 1.53, -0.02, 0, 1.78, 0.0, 0.128, 0.09)

const armKnots = [
  [0, 0, 0, 0.1],
  [0, -0.13, 0.008, 0.087],
  [0, -0.28, 0, 0.068],
  [0, -0.37, 0.004, 0.077],
  [0, -0.585, 0, 0.056],
] as const
const armLocal = chain(armKnots, 0.05)
export const arm: Field = (xx, y, z) => {
  const x = Math.abs(xx)
  return armLocal(armV(x, y), -armU(x, y), z)
}
const legLocal = chain(
  [
    [0.145, 0.88, -0.005, 0.122],
    [0.15, 0.66, 0.008, 0.099],
    [0.15, 0.49, 0.01, 0.083],
    [0.15, 0.34, -0.01, 0.083],
    [0.15, 0.1, 0, 0.058],
  ],
  0.09,
)
export const leg: Field = (xx, y, z) => legLocal(Math.abs(xx), y, z)

const upper: Field = (x, y, z) => smin(smin(torso(x, y, z), neckField(x, y, z), 0.07), arm(x, y, z), 0.075)
export const body: Field = (x, y, z) => smin(upper(x, y, z), leg(x, y, z), 0.04)

/* ------------------------------- tops ------------------------------- */

interface Garment {
  /** Solid cloth. */
  cloth: Field
  /** Negative where the cloth covers the body. */
  zone: Field
  /** Painted piping along the cut edges (positive inside the trim). */
  trim: Field
  /** Extra solid pieces such as ribbed cuffs. */
  extra?: Field
}

/** Soft folds: gentle ripples that fade away from a bunching point. */
const ripple = (s: number, phase: number, amount: number) => Math.sin(s + phase) * amount

const TOPS: Record<TopStyle, () => Garment> = {
  tank: () => {
    const zone: Field = (xx, y, z) => {
      const x = Math.abs(xx)
      const neck = ellipsoid(x, y, z, 0, 1.64, 0.1, 0.15, 0.2, 0.27)
      const hole = ellipsoid(x, y, z, 0.42, 1.485, 0, 0.175, 0.185, 0.4)
      return Math.max(0.97 - y, -smin(neck, hole, 0.02), y - 1.62, x - 0.34)
    }
    const base: Field = (x, y, z) => smin(torso(x, y, z), neckField(x, y, z), 0.07) - 0.02
    return {
      zone,
      cloth: (x, y, z) => smax(base(x, y, z) - ripple(y * 42 + Math.abs(x) * 14, 0, 0.0028) * Math.max(0, 1 - Math.abs(y - 1.1) * 8), zone(x, y, z), 0.014),
      trim: (x, y, z) => Math.min(0.021 + zone(x, y, z), y - 1.06),
    }
  },
  tee: () => {
    const zone: Field = (xx, y, z) => {
      const x = Math.abs(xx)
      const neck = ellipsoid(x, y, z, 0, 1.655, 0.045, 0.145, 0.125, 0.2)
      return Math.max(0.9 - y, -neck, armU(x, y) - 0.2)
    }
    const base: Field = (x, y, z) => {
      const loose = ellipsoid(x, y, z, 0, 0.98, 0, 0.262, 0.2, 0.205) // untucked skirt of the shirt
      const t = smin(smin(torso(x, y, z), neckField(x, y, z), 0.07) - 0.024, loose, 0.08)
      const sleeve = arm(x, y, z) - 0.03 - 0.07 * Math.max(0, armU(Math.abs(x), y))
      return smin(t, sleeve, 0.06)
    }
    return {
      zone,
      cloth: (x, y, z) => smax(base(x, y, z) - ripple(y * 36 + Math.abs(x) * 22, 1, 0.0035) * Math.max(0, 1 - Math.abs(y - 1.08) * 6), zone(x, y, z), 0.016),
      trim: (x, y, z) => 0.024 + zone(x, y, z),
    }
  },
  jersey: () => {
    const zone: Field = (xx, y, z) => {
      const x = Math.abs(xx)
      const vee = Math.max((x - (y - 1.36) * 0.62) * 0.85, -z - 0.02)
      const round = ellipsoid(x, y, z, 0, 1.66, 0, 0.15, 0.12, 0.2)
      const hole = ellipsoid(x, y, z, 0.43, 1.48, 0, 0.155, 0.18, 0.4)
      return Math.max(0.885 - y, -Math.min(vee, round, hole), x - 0.34)
    }
    const base: Field = (x, y, z) => {
      const loose = ellipsoid(x, y, z, 0, 0.98, 0, 0.268, 0.22, 0.21)
      return smin(smin(torso(x, y, z), neckField(x, y, z), 0.07) - 0.024, loose, 0.09)
    }
    return {
      zone,
      cloth: (x, y, z) => smax(base(x, y, z) - ripple(y * 34 + Math.abs(x) * 18, 2, 0.003) * Math.max(0, 1 - Math.abs(y - 1.05) * 6), zone(x, y, z), 0.014),
      trim: (x, y, z) => Math.max(0.024 + zone(x, y, z), 0.032 - Math.abs(z + 0.005)), // piping and side stripes
    }
  },
  hoodie: () => {
    const zone: Field = (xx, y, z) => {
      const x = Math.abs(xx)
      const neck = ellipsoid(x, y, z, 0, 1.7, 0.06, 0.135, 0.16, 0.19)
      return Math.max(0.89 - y, -neck, armU(x, y) - 0.53)
    }
    const base: Field = (xx, y, z) => {
      const x = Math.abs(xx)
      const loose = ellipsoid(x, y, z, 0, 1.03, 0.01, 0.272, 0.2, 0.22)
      const t = smin(smin(torso(x, y, z), neckField(x, y, z), 0.07) - 0.036, loose, 0.1)
      const u = armU(x, y)
      // Baggy sleeve that bunches up above the cuff and at the elbow.
      const bag = 0.034 + 0.016 * Math.exp(-(((u - 0.44) / 0.08) ** 2)) + ripple(u * 75 + z * 9, 0, 0.0045) * (Math.exp(-(((u - 0.45) / 0.09) ** 2)) + 0.6 * Math.exp(-(((u - 0.29) / 0.07) ** 2)))
      let d = smin(t, arm(x, y, z) - bag, 0.07)
      // Hood: a thick roll around the neck that piles up behind the head.
      const a = Math.hypot(x / 1.12, z - 0.0) - 0.155
      const ring = Math.hypot(a, y - (1.6 - z * 0.42)) - (0.05 - z * 0.06)
      d = smin(d, ring, 0.035)
      return smin(d, ellipsoid(x, y, z, 0, 1.56, -0.2, 0.17, 0.13, 0.085), 0.05)
    }
    /** Kangaroo pocket, drawn as a stitched seam. */
    const pocket: Field = (xx, y, z) => {
      if (z < 0) return -1
      const x = Math.abs(xx)
      return 0.0065 - Math.abs(Math.max((x - 0.17 + Math.max(0, y - 1.03) * 0.75) * 0.8, Math.abs(y - 1.05) - 0.085))
    }
    return {
      zone,
      cloth: (x, y, z) => smax(base(x, y, z) - ripple(y * 34 + Math.abs(x) * 16, 1, 0.003) * Math.max(0, 1 - Math.abs(y - 0.98) * 9), zone(x, y, z), 0.016),
      trim: pocket,
      // Ribbed hem and cuffs.
      extra: (xx, y, z) => {
        const x = Math.abs(xx)
        const u = armU(x, y)
        const rib = 0.0025 * Math.sin(Math.atan2(x, z) * 34)
        const hem = smax(base(x, y, z) + 0.004 - rib, Math.abs(y - 0.9) - 0.03, 0.012)
        const cuff = smax(arm(x, y, z) - 0.03 - rib, Math.abs(u - 0.525) - 0.028, 0.012)
        return Math.min(hem, cuff)
      },
    }
  },
}

/* ------------------------------ bottoms ------------------------------ */

const BOTTOMS: Record<BottomStyle, () => Garment> = {
  shorts: () => {
    const zone: Field = (_x, y) => Math.max(y - 1.02, 0.6 - y)
    const shell: Field = (xx, y, z) => {
      const x = Math.abs(xx)
      const l = cone(x, y, z, 0.15, 0.88, 0, 0.162, 0.57, 0.006, 0.142, 0.158)
      return smin(torso(x, y, z) - 0.018, l, 0.035)
    }
    return {
      zone: (x, y, z) => zone(x, y, z) + 0.02,
      cloth: (xx, y, z) => {
        const x = Math.abs(xx)
        const fold = ripple(Math.atan2(x - 0.15, z) * 5 + y * 20, 0, 0.004) * Math.max(0, 1 - Math.abs(y - 0.72) * 6)
        return smax(shell(x, y, z) - fold, zone(x, y, z), 0.014)
      },
      trim: (_x, y) => 0.638 - y,
    }
  },
  trackPants: () => {
    const zone: Field = (_x, y) => Math.max(y - 1.02, 0.115 - y)
    const shell: Field = (xx, y, z) => {
      const x = Math.abs(xx)
      const bag = 0.03 + 0.016 * Math.exp(-(((y - 0.2) / 0.06) ** 2))
      const fold = ripple(y * 62 + z * 12, 0, 0.0055) * (Math.exp(-(((y - 0.2) / 0.07) ** 2)) + 0.6 * Math.exp(-(((y - 0.49) / 0.07) ** 2)))
      return smin(torso(x, y, z) - 0.02, leg(x, y, z) - bag - fold, 0.035)
    }
    return {
      zone,
      cloth: (x, y, z) => smax(shell(x, y, z), zone(x, y, z), 0.014),
      trim: (xx, _y, z) => Math.min(0.026 - Math.abs(z), Math.abs(xx) - 0.16), // side stripe
    }
  },
  skirt: () => {
    const shell: Field = (xx, y, z) => {
      const x = Math.abs(xx)
      const t = Math.max(0, (1.0 - y) / 0.36)
      const a = Math.atan2(x / 1.05, z)
      const pleat = Math.abs(Math.sin(a * 7)) * 0.03 * t
      const r = 0.215 + 0.15 * t ** 0.85 + pleat
      return (Math.hypot(x / 1.08, z * 1.08) - r) * 0.82
    }
    const zone: Field = (_x, y) => Math.max(y - 1.02, 0.655 - y)
    return {
      zone: (x, y, z) => zone(x, y, z) + 0.06,
      cloth: (x, y, z) => smax(smax(shell(x, y, z), zone(x, y, z), 0.012), -Math.max(shell(x, y, z) + 0.055, y - 0.8), 0.02),
      trim: (_x, y) => 0.692 - y,
    }
  },
}

const once = <K extends string, T>(table: Record<K, () => T>) => {
  const made = new Map<K, T>()
  return (k: K) => {
    let v = made.get(k)
    if (!v) made.set(k, (v = table[k]()))
    return v
  }
}
export const topGarment = once(TOPS)
export const bottomGarment = once(BOTTOMS)

/** Elastic waistband. */
export const waistband: Field = (x, y, z) => smax(torso(x, y, z) - 0.03, Math.abs(y - 1.005) - 0.026, 0.014)

/** Bare skin above the waist: whatever the top leaves uncovered (hidden skin is removed, so it can never poke through). */
export const upperBody = upper
export const upperSkin = (top: TopStyle): Field => {
  const { zone } = topGarment(top)
  return (x, y, z) => Math.max(upper(x, y, z), -(zone(x, y, z) + 0.045), 1.05 - y)
}
export const legSkin = (bottom: BottomStyle): Field => {
  const top = bottom === 'shorts' ? 0.72 : bottom === 'skirt' ? 0.86 : 0.15
  return (x, y, z) => Math.max(leg(x, y, z), y - top)
}

/** Sneaker sock / ankle. */
export const sock: Field = (xx, y, z) => {
  const x = Math.abs(xx)
  const rib = 0.002 * Math.sin(y * 260)
  return smax(leg(x, y, z) - 0.014 - rib, Math.max(y - 0.215, 0.07 - y), 0.014)
}

export const wristband: Field = (xx, y, z) => {
  const x = Math.abs(xx)
  return smax(arm(x, y, z) - 0.018, Math.abs(armU(x, y) - 0.555) - 0.024, 0.016)
}
export const sweatband: Field = (xx, y, z) => {
  const x = Math.abs(xx)
  return smax(arm(x, y, z) - 0.028, Math.abs(armU(x, y) - 0.53) - 0.055, 0.024)
}
/** White stripe painted around the sweatband. */
export const sweatbandStripe: Field = (xx, y) => 0.019 - Math.abs(armU(Math.abs(xx), y) - 0.53)

/* ------------------------------ shoes ------------------------------ */

const FX = 0.155
const shoeBody: Field = (xx, y, z) => {
  const x = Math.abs(xx) - FX
  let d = ellipsoid(x, y, z, 0.006, 0.062, 0.165, 0.098, 0.074, 0.11) // toe box
  d = smin(d, ellipsoid(x, y, z, 0, 0.07, -0.012, 0.08, 0.085, 0.1), 0.07) // heel
  return smin(d, cone(x, y, z, 0, 0.1, 0.07, 0, 0.14, 0.0, 0.07, 0.075), 0.06) // tongue and collar
}
export const shoe: Field = (x, y, z) => smax(smax(shoeBody(x, y, z), 0.03 - y, 0.01), -ball(Math.abs(x), y, z, FX, 0.235, -0.012, 0.075), 0.02)
export const sole: Field = (x, y, z) => smax(shoeBody(x, Math.max(y, 0.05), z) - 0.014, Math.abs(y - 0.027) - 0.026, 0.018)
/** Rubber toe cap and laces. */
export const shoeTrim: Field = (xx, y, z) => {
  const x = Math.abs(xx) - FX
  const cap = smax(shoeBody(xx, y, z) - 0.007, Math.max(0.215 - z, 0.03 - y), 0.01)
  let laces = 1e9
  for (let i = 0; i < 3; i++) {
    const zz = 0.125 - i * 0.034
    laces = Math.min(laces, smax(Math.abs(shoeBody(xx, y, z) - 0.004) - 0.008, Math.max(Math.abs(z - zz + (y - 0.13) * 0.4) - 0.009, Math.abs(x) - 0.042, 0.08 - y), 0.006))
  }
  return Math.min(cap, laces)
}

/* ------------------------------ hands ------------------------------ */

/** Open slapping hand in hand-bone space (wrist at the origin, fingers down -Y, thumb towards -X for the left hand). */
const fingers = [
  { x: -0.078, y: -0.385, s: -0.16, r: 0.041 },
  { x: 0.0, y: -0.415, s: 0.0, r: 0.043 },
  { x: 0.078, y: -0.375, s: 0.17, r: 0.04 },
].map((f) =>
  chain(
    [
      [f.x * 0.82, -0.19, 0, f.r * 1.06],
      [f.x + f.s * 0.08, (f.y - 0.19) / 2 - 0.02, 0.006, f.r * 0.97],
      [f.x + f.s * 0.2, f.y + f.r, 0.014, f.r],
    ],
    0.03,
  ),
)
const thumb = chain(
  [
    [-0.05, -0.085, 0.012, 0.05],
    [-0.13, -0.145, 0.03, 0.044],
    [-0.168, -0.215, 0.04, 0.04],
  ],
  0.03,
)
export const hand: Field = (x, y, z) => {
  let d = ellipsoid(x, y, z, 0, -0.135, 0, 0.122, 0.118, 0.055) // palm
  d = smin(d, cone(x, y, z, 0, 0.008, 0, 0, -0.07, 0, 0.041, 0.055), 0.05) // wrist
  d = smin(d, ellipsoid(x, y, z, -0.05, -0.1, 0.03, 0.06, 0.07, 0.035), 0.03) // thumb pad
  let f = fingers[0]!(x, y, z)
  f = Math.min(f, fingers[1]!(x, y, z), fingers[2]!(x, y, z)) // crisp gaps between the fingers
  d = smin(d, f, 0.028)
  return smin(d, thumb(x, y, z), 0.035)
}
