/**
 * Shared, lazily-built geometries for character parts. Module-level and never disposed:
 * every character on screen reuses the same GPU buffers (scaled per mesh), and the
 * multi-blob styles (afro, curls, beard, freckles, ponytail) are merged into a single
 * geometry each so they cost one draw call.
 */
import {
  BufferGeometry,
  CanvasTexture,
  CapsuleGeometry,
  CatmullRomCurve3,
  CylinderGeometry,
  LatheGeometry,
  TubeGeometry,
  Vector2,
  SphereGeometry,
  SRGBColorSpace,
  TorusGeometry,
  Vector3,
  type Texture,
} from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

/** Head radius before the headSize multiplier (character-local units). */
export const HEAD_R = 0.36

const cache = new Map<string, BufferGeometry>()
function cached(key: string, build: () => BufferGeometry): BufferGeometry {
  let g = cache.get(key)
  if (!g) {
    g = build()
    cache.set(key, g)
  }
  return g
}

/** Unit sphere (radius 1). Scale per mesh. */
export const unitSphere = () => cached('sphere', () => new SphereGeometry(1, 32, 20))
/** Low-poly unit sphere for tiny details. */
export const unitSphereLo = () => cached('sphereLo', () => new SphereGeometry(1, 12, 8))
/** Unit cylinder (radius 1, height 1), closed. */
export const unitCylinder = () => cached('cyl', () => new CylinderGeometry(1, 1, 1, 24))
/** Unit cylinder, open ended (sleeves, trouser legs). */
export const unitTube = () => cached('tube', () => new CylinderGeometry(1, 1, 1, 24, 1, true))
/** Tapered open tube: top radius 1, bottom radius `bottom`. */
export const taperTube = (bottom: number) =>
  cached(`taper${bottom}`, () => new CylinderGeometry(1, bottom, 1, 24, 1, true))
export const torus = (tube: number, arc = Math.PI * 2) =>
  cached(`torus${tube}-${arc}`, () => new TorusGeometry(1, tube, 10, 36, arc))
export const capsule = (r: number, len: number) =>
  cached(`cap${r}-${len}`, () => new CapsuleGeometry(r, len, 6, 14))

/** Partial sphere (skull caps, hats): thetaLength measured from the top pole. */
export const sphereCap = (thetaStart: number, thetaLength: number) =>
  cached(`scap${thetaStart}-${thetaLength}`, () => new SphereGeometry(1, 40, 20, 0, Math.PI * 2, thetaStart, thetaLength))

/** Open cylinder segment centred on the front (+Z): torso decals and trims. */
export const frontPatch = (thetaLength: number) =>
  cached(`patch${thetaLength}`, () => new CylinderGeometry(1, 1, 1, 16, 1, true, -thetaLength / 2, thetaLength))

/* ---------------- merged blob builders ---------------- */

interface Blob {
  p: [number, number, number]
  s: [number, number, number] | number
  rot?: [number, number, number]
}

function mergeBlobs(blobs: Blob[], detail: [number, number] = [14, 10]): BufferGeometry {
  const parts = blobs.map(({ p, s, rot }) => {
    const g = new SphereGeometry(1, detail[0], detail[1])
    const sc = typeof s === 'number' ? [s, s, s] : s
    g.scale(sc[0], sc[1], sc[2])
    if (rot) {
      g.rotateX(rot[0])
      g.rotateY(rot[1])
      g.rotateZ(rot[2])
    }
    g.translate(p[0], p[1], p[2])
    return g
  })
  const merged = mergeGeometries(parts, false)!
  parts.forEach((g) => g.dispose())
  return merged
}

/** Deterministic pseudo-random so the shapes are identical on every client. */
function rand(seed: number) {
  let s = seed
  return () => {
    s = (s * 16807) % 2147483647
    return (s - 1) / 2147483646
  }
}

/** Fibonacci-sphere directions. */
function fibDirs(n: number): Vector3[] {
  const out: Vector3[] = []
  const g = Math.PI * (3 - Math.sqrt(5))
  for (let i = 0; i < n; i++) {
    const y = 1 - (i / (n - 1)) * 2
    const r = Math.sqrt(1 - y * y)
    out.push(new Vector3(Math.cos(g * i) * r, y, Math.sin(g * i) * r))
  }
  return out
}

/** Is a direction (from the head centre) in the face area that hair must leave clear? */
function inFace(d: Vector3, hairline: number, sideClear = 0.55) {
  return d.z > 0.2 && d.y < hairline && Math.abs(d.x) < sideClear + (d.z - 0.2)
}

/** Big round afro: a soft cloud of overlapping puffs around a filler ellipsoid. */
export const afroGeometry = () =>
  cached('afro', () => {
    const r = rand(7)
    const c = new Vector3(0, 0.15, -0.11)
    const e = new Vector3(0.45, 0.43, 0.42) // filler radii
    const blobs: Blob[] = [{ p: [c.x, c.y, c.z], s: [e.x, e.y, e.z] }]
    for (const d of fibDirs(110)) {
      const world = new Vector3(d.x * e.x, d.y * e.y, d.z * e.z).add(c)
      const fromHead = world.clone().normalize()
      // Keep the face and the lower neck clear.
      if (inFace(fromHead, 0.5, 0.62)) continue
      if (world.y < -0.14) continue
      blobs.push({ p: [world.x, world.y, world.z], s: 0.095 + r() * 0.03 })
    }
    return mergeBlobs(blobs, [12, 9])
  })

/** Tight curls hugging the skull with a curly fringe. */
export const curlyGeometry = () =>
  cached('curly', () => {
    const r = rand(11)
    const blobs: Blob[] = [{ p: [0, 0.05, -0.04], s: [0.355, 0.35, 0.355] }]
    for (const d of fibDirs(70)) {
      if (d.y < -0.15) continue
      if (inFace(d, 0.62, 0.7)) continue
      const rr = HEAD_R * (1.0 + r() * 0.05)
      blobs.push({ p: [d.x * rr, d.y * rr + 0.02, d.z * rr], s: 0.065 + r() * 0.03 })
    }
    // Fringe curls along the hairline.
    for (let i = -3; i <= 3; i++) {
      const a = i * 0.17
      blobs.push({ p: [Math.sin(a) * 0.3, 0.25 - Math.abs(i) * 0.012, Math.cos(a) * 0.25], s: 0.06 + r() * 0.015 })
    }
    return mergeBlobs(blobs, [12, 8])
  })

/** Ponytail: a smooth tapered tube swinging down from the back of the head, with a rounded root. */
export const ponytailGeometry = () =>
  cached('ponytail', () => {
    const curve = new CatmullRomCurve3([
      new Vector3(0, 0.19, -0.36),
      new Vector3(0, 0.16, -0.48),
      new Vector3(0, 0.02, -0.54),
      new Vector3(0, -0.16, -0.52),
      new Vector3(0, -0.32, -0.46),
    ])
    const segs = 40
    const radial = 16
    const tube = new TubeGeometry(curve, segs, 1, radial, false)
    const pos = tube.attributes.position
    const v = new Vector3()
    const centre = new Vector3()
    for (let i = 0; i <= segs; i++) {
      const t = i / segs
      curve.getPointAt(t, centre)
      // Full near the tie, bulging mid-way, then tapering to a point.
      const radius = 0.03 + 0.085 * Math.sin(Math.min(1, t * 1.15 + 0.12) * Math.PI) * (1 - 0.35 * t)
      for (let j = 0; j <= radial; j++) {
        const k = i * (radial + 1) + j
        v.fromBufferAttribute(pos, k).sub(centre).multiplyScalar(radius).add(centre)
        pos.setXYZ(k, v.x, v.y, v.z)
      }
    }
    tube.computeVertexNormals()
    const root = new SphereGeometry(0.085, 16, 12)
    root.translate(0, 0.19, -0.37)
    const tip = new SphereGeometry(0.03, 10, 8)
    tip.translate(0, -0.32, -0.46)
    const merged = mergeGeometries([tube.toNonIndexed(), root.toNonIndexed(), tip.toNonIndexed()], false)!
    ;[tube, root, tip].forEach((g) => g.dispose())
    return merged
  })

/**
 * Long hair: a lathe shell from the crown to below the shoulders, open at the face.
 * `underHat` stops below the hat line and tucks in, so caps and bandanas sit on top cleanly.
 */
export const longHairGeometry = (underHat = false) =>
  cached(`longHair${underHat}`, () => {
    const R = HEAD_R
    // Listed bottom-to-top so the lathe's normals face outward. Runs over the crown so there
    // is no ledge where it meets the fringe cap.
    const pts = [
      new Vector2(R * 0.8, -0.49),
      new Vector2(R * 0.95, -0.53),
      new Vector2(R * 1.03, -0.48),
      new Vector2(R * 1.0, -0.36),
      new Vector2(R * 1.01, -0.2),
      new Vector2(R * 1.06, -0.04),
      new Vector2(R * 1.075, 0.08),
      new Vector2(R * 1.04, 0.2),
      new Vector2(R * 0.9, 0.3),
      new Vector2(R * 0.62, 0.37),
      new Vector2(R * 0.3, 0.4),
      new Vector2(0.001, 0.405),
    ]
    if (underHat) {
      pts.splice(pts.findIndex((p) => p.y > 0.0))
      pts.push(new Vector2(R * 1.0, 0.04), new Vector2(R * 0.9, 0.08))
    }
    const open = 0.75 // half-angle of the face opening (radians)
    const g = new LatheGeometry(pts, 40, open, Math.PI * 2 - open * 2)
    g.computeVertexNormals()
    return g
  })

/** Full beard: blobs along the jaw from sideburn to sideburn, leaving the mouth clear. */
export const beardGeometry = () =>
  cached('beard', () => {
    const r = rand(3)
    const blobs: Blob[] = []
    const steps = 15
    for (let i = 0; i <= steps; i++) {
      const a = -1.45 + (i / steps) * 2.9 // around the jaw, radians from the front
      const front = Math.cos(a)
      const x = Math.sin(a) * 0.33
      const z = 0.02 + front * 0.3
      // Higher at the sideburns, lowest under the chin.
      const y = -0.05 - front * 0.21
      const s = 0.07 + front * 0.03 + r() * 0.012
      blobs.push({ p: [x, y, z], s: [s, s * 1.2, s * 0.9] })
    }
    // Chin volume.
    blobs.push({ p: [0, -0.28, 0.24], s: [0.13, 0.1, 0.1] })
    blobs.push({ p: [0, -0.21, 0.27], s: [0.1, 0.06, 0.07] })
    return mergeBlobs(blobs, [12, 8])
  })

/** Freckles: tiny dots projected onto the cheeks and nose bridge. */
export const frecklesGeometry = () =>
  cached('freckles', () => {
    const r = rand(5)
    const blobs: Blob[] = []
    const place = (x: number, y: number) => {
      const z = Math.sqrt(Math.max(0, HEAD_R * HEAD_R - x * x - y * y))
      const d = new Vector3(x, y, z).normalize().multiplyScalar(HEAD_R * 1.004)
      blobs.push({ p: [d.x, d.y, d.z], s: [0.011, 0.011, 0.004], rot: [-Math.asin(d.y / HEAD_R), Math.atan2(d.x, d.z), 0] })
    }
    for (const s of [1, -1]) {
      for (let i = 0; i < 7; i++) place(s * (0.12 + r() * 0.12), -0.02 - r() * 0.08)
    }
    for (let i = 0; i < 3; i++) place((i - 1) * 0.035, 0.0 + r() * 0.015)
    return mergeBlobs(blobs, [6, 4])
  })

/** Pleated flared skirt shell (unit scale: top radius 1, height 1). */
export const skirtGeometry = () =>
  cached('skirt', () => {
    const g = new CylinderGeometry(1, 1.38, 1, 64, 2, true)
    const pos = g.attributes.position
    const v = new Vector3()
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i)
      const theta = Math.atan2(v.x, v.z)
      const down = 0.5 - v.y // 0 at top, 1 at hem
      const pleat = 1 + 0.06 * down * Math.abs(Math.sin(theta * 8))
      pos.setXYZ(i, v.x * pleat, v.y, v.z * pleat)
    }
    g.computeVertexNormals()
    return g
  })

/* ---------------- canvas textures ---------------- */

const texCache = new Map<string, Texture>()

/** White jersey number on transparent background, for the jersey top. */
export function jerseyNumberTexture(n: number): Texture {
  const key = `num${n}`
  let t = texCache.get(key)
  if (t) return t
  const c = document.createElement('canvas')
  c.width = 256
  c.height = 128
  const ctx = c.getContext('2d')!
  ctx.clearRect(0, 0, c.width, c.height)
  ctx.font = '900 104px "Arial Black", Impact, system-ui, sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.lineWidth = 10
  ctx.strokeStyle = 'rgba(20, 12, 30, 0.85)'
  ctx.strokeText(String(n), 128, 70)
  ctx.fillStyle = '#ffffff'
  ctx.fillText(String(n), 128, 70)
  t = new CanvasTexture(c)
  t.colorSpace = SRGBColorSpace
  t.anisotropy = 4
  texCache.set(key, t)
  return t
}

/** Polka-dot alpha pattern for the bandana overlay. */
export function polkaDotTexture(): Texture {
  let t = texCache.get('dots')
  if (t) return t
  const c = document.createElement('canvas')
  c.width = 256
  c.height = 128
  const ctx = c.getContext('2d')!
  ctx.fillStyle = '#ffffff'
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 16; x++) {
      ctx.beginPath()
      ctx.arc(x * 16 + (y % 2) * 8 + 4, y * 16 + 8, 3.2, 0, Math.PI * 2)
      ctx.fill()
    }
  }
  t = new CanvasTexture(c)
  t.colorSpace = SRGBColorSpace
  texCache.set('dots', t)
  return t
}

/** Stable 1–99 jersey number derived from the fighter's name. */
export function jerseyNumberFor(name: string): number {
  let h = 0
  for (const ch of name) h = (h * 31 + (ch.codePointAt(0) ?? 0)) % 9973
  return (h % 99) + 1
}
