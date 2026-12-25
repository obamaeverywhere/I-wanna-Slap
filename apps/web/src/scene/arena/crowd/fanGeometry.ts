/**
 * One cartoon spectator as a single merged geometry, so the whole audience is one instanced draw call.
 * Feet at y = 0, facing +Z, about 1.1 units tall.
 *
 * Vertex tags read by crowdMaterial.ts:
 *  aPart  which colour to use (PART)
 *  aArm   -1 / +1 for the arm on that side (rotated around its shoulder), 0 otherwise
 *  aLook  0 = always drawn, otherwise only for fans with that LOOK (hair, scarf, cap); ANY_HAIR = every hairstyle
 */
import { BufferAttribute, CapsuleGeometry, CylinderGeometry, SphereGeometry, type BufferGeometry } from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

export const PART = { skin: 0, shirt: 1, hair: 2, ink: 3, mouth: 4, trousers: 5, shoe: 6 } as const
export const LOOK = { short: 1, long: 2, scarf: 3, cap: 4, bun: 5, bald: 6 } as const
/** Tag for the hair shared by short, long and bun. */
export const ANY_HAIR = 7
/** Tags for the two kinds of lower half: trouser legs or a lungi. */
export const LEGS = 8
export const LUNGI = 9
/** Shoulder position (x mirrored per side) and mouth centre, shared with the shader. */
export const SHOULDER = { x: 0.19, y: 0.66 }
export const MOUTH_Y = 0.845

type Tag = { part: number; arm?: number; look?: number }

function tag(g: BufferGeometry, { part, arm = 0, look = 0 }: Tag): BufferGeometry {
  const n = g.getAttribute('position').count
  for (const [name, v] of [['aPart', part], ['aArm', arm], ['aLook', look]] as const) {
    g.setAttribute(name, new BufferAttribute(new Float32Array(n).fill(v), 1))
  }
  g.deleteAttribute('uv')
  return g
}

/** `detail` scales the roundness: fans are small on screen, so they can be much coarser than the fighters. */
export function createFanGeometry(detail = 1): BufferGeometry {
  const q = (n: number, min = 4) => Math.max(min, Math.round(n * detail))
  const ball = (r: number, x: number, y: number, z: number, t: Tag, sx = 1, sy = 1, sz = 1, w = 8, h = 6) =>
    tag(new SphereGeometry(r, q(w, 5), q(h)).scale(sx, sy, sz).translate(x, y, z), t)
  const HEAD = 0.92
  const parts: BufferGeometry[] = [
    // Lungi: a wrapped cloth, open at the bottom, with the ankles showing.
    tag(new CylinderGeometry(0.15, 0.185, 0.34, q(10, 7), 1, true).scale(1.05, 1, 0.82).translate(0, 0.25, 0), { part: PART.trousers, look: LUNGI }),
    ball(0.155, 0, 0.36, 0, { part: PART.trousers, look: LEGS }, 1.08, 0.75, 0.82),
    tag(new CapsuleGeometry(0.165, 0.2, q(3, 2), q(10, 7)).scale(1.12, 1, 0.8).translate(0, 0.5, 0), { part: PART.shirt }),
    tag(new CylinderGeometry(0.055, 0.065, 0.12, q(7, 5), 1, true).translate(0, 0.77, 0), { part: PART.skin }),
    ball(0.17, 0, HEAD, 0, { part: PART.skin }, 0.98, 1.05, 0.95, 12, 9),
    // Nose, eyes, open mouth.
    ball(0.028, 0, 0.9, 0.165, { part: PART.skin }, 1, 1, 1, 5, 4),
    ball(0.026, -0.062, 0.945, 0.143, { part: PART.ink }, 0.85, 1.25, 0.6, 5, 4),
    ball(0.026, 0.062, 0.945, 0.143, { part: PART.ink }, 0.85, 1.25, 0.6, 5, 4),
    ball(0.045, 0, MOUTH_Y, 0.138, { part: PART.mouth }, 1.1, 0.75, 0.5, 7, 5),
    // Hair: a cap of hair tilted back off the face, plus extras per look.
    tag(new SphereGeometry(0.19, q(12, 8), q(5), 0, Math.PI * 2, 0, Math.PI * 0.5).rotateX(-0.42).translate(0, HEAD + 0.012, -0.012), { part: PART.hair, look: ANY_HAIR }),
    ball(0.17, 0, 0.8, -0.07, { part: PART.hair, look: LOOK.long }, 1.08, 1.35, 0.6),
    ball(0.085, 0, 1.12, -0.06, { part: PART.hair, look: LOOK.bun }),
    // Headscarf: hood with the face left open, gathered over the shoulders.
    tag(new SphereGeometry(0.2, q(12, 8), q(7, 5), 0, Math.PI * 2, 0, Math.PI * 0.62).rotateX(-0.75).translate(0, HEAD + 0.005, -0.015), { part: PART.hair, look: LOOK.scarf }),
    tag(new CylinderGeometry(0.12, 0.215, 0.2, q(10, 7), 1, true).translate(0, 0.72, -0.005), { part: PART.hair, look: LOOK.scarf }),
    // Cricket cap.
    tag(new SphereGeometry(0.19, q(12, 8), q(4), 0, Math.PI * 2, 0, Math.PI * 0.46).rotateX(-0.08).translate(0, HEAD + 0.03, 0), { part: PART.hair, look: LOOK.cap }),
    tag(new CylinderGeometry(0.115, 0.115, 0.016, q(8, 6)).scale(1, 1, 1.05).translate(0, HEAD + 0.06, 0.15), { part: PART.hair, look: LOOK.cap }),
  ]
  for (const side of [-1, 1]) {
    const x = side * SHOULDER.x
    const leg = side * 0.082
    parts.push(
      tag(new CylinderGeometry(0.078, 0.062, 0.3, q(7, 5), 1, true).translate(leg, 0.19, 0), { part: PART.trousers, look: LEGS }),
      tag(new CylinderGeometry(0.04, 0.036, 0.1, q(6, 5), 1, true).translate(leg, 0.07, 0), { part: PART.skin }),
      ball(0.062, leg, 0.034, 0.03, { part: PART.shoe }, 0.95, 0.6, 1.5, 7, 5),
      tag(new CapsuleGeometry(0.056, 0.12, q(2, 1), q(6, 5)).translate(x, SHOULDER.y - 0.08, 0), { part: PART.shirt, arm: side }),
      tag(new CapsuleGeometry(0.04, 0.17, q(2, 1), q(6, 5)).translate(x, SHOULDER.y - 0.25, 0), { part: PART.skin, arm: side }),
      ball(0.06, x, SHOULDER.y - 0.39, 0, { part: PART.skin, arm: side }, 0.9, 1.1, 0.7, 6, 5),
    )
  }
  const merged = mergeGeometries(parts)
  for (const p of parts) p.dispose()
  if (!merged) throw new Error('crowd geometry parts do not match')
  return merged
}
