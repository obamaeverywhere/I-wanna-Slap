/**
 * Tiny sculpting toolkit: shapes are signed distance fields (negative inside) that melt into each
 * other with smooth unions, then get meshed once with surface nets. This is what gives the
 * fighters continuous, organic forms (no visible ball joints or intersecting primitives).
 *
 * Every sculpted vertex carries `surf` = (palette slot + trim style, baked ambient occlusion, blush,
 * distance inside the trim) which the character material reads, so one mesh can hold skin, cloth,
 * hair and crisp painted piping.
 */

export type Field = (x: number, y: number, z: number) => number
export type V3 = readonly [number, number, number]

export const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x)
/** Smoothstep; also works with a > b (falling edge). */
export const sstep = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a))
  return t * t * (3 - 2 * t)
}

/** Smooth union / intersection with blend radius k. */
export function smin(a: number, b: number, k: number) {
  const h = k - Math.abs(a - b)
  return h <= 0 ? Math.min(a, b) : Math.min(a, b) - (h * h) / (4 * k)
}
export const smax = (a: number, b: number, k: number) => -smin(-a, -b, k)

export function ball(x: number, y: number, z: number, cx: number, cy: number, cz: number, r: number) {
  return Math.hypot(x - cx, y - cy, z - cz) - r
}

export function ellipsoid(x: number, y: number, z: number, cx: number, cy: number, cz: number, rx: number, ry: number, rz: number) {
  const px = (x - cx) / rx
  const py = (y - cy) / ry
  const pz = (z - cz) / rz
  const k0 = Math.sqrt(px * px + py * py + pz * pz)
  if (k0 < 1e-4) return -Math.min(rx, ry, rz)
  const k1 = Math.sqrt((px * px) / (rx * rx) + (py * py) / (ry * ry) + (pz * pz) / (rz * rz))
  return (k0 * (k0 - 1)) / k1
}

/** Capsule between two points whose radius goes from r1 to r2. */
export function cone(x: number, y: number, z: number, ax: number, ay: number, az: number, bx: number, by: number, bz: number, r1: number, r2: number) {
  const dx = bx - ax
  const dy = by - ay
  const dz = bz - az
  const t = clamp01(((x - ax) * dx + (y - ay) * dy + (z - az) * dz) / (dx * dx + dy * dy + dz * dz))
  return Math.hypot(x - ax - dx * t, y - ay - dy * t, z - az - dz * t) - (r1 + (r2 - r1) * t)
}

/** [x, y, z, radius] */
export type Knot = readonly [number, number, number, number]

/** A lock / limb: tapered capsules through the knots, melted together. */
export function chain(knots: readonly Knot[], k = 0.02): Field {
  return (x, y, z) => {
    let d = 1e9
    for (let i = 0; i < knots.length - 1; i++) {
      const a = knots[i]!
      const b = knots[i + 1]!
      const c = cone(x, y, z, a[0], a[1], a[2], b[0], b[1], b[2], a[3], b[3])
      d = i === 0 ? c : smin(d, c, k)
    }
    return d
  }
}

/** Smooth union of many fields, each with a bounding ball so far-away ones are skipped. */
export function cluster(locks: readonly (readonly Knot[])[], k: number, inner = 0.02): Field {
  const items = locks.map((ks) => {
    let cx = 0
    let cy = 0
    let cz = 0
    for (const n of ks) {
      cx += n[0] / ks.length
      cy += n[1] / ks.length
      cz += n[2] / ks.length
    }
    let r = 0
    for (const n of ks) r = Math.max(r, Math.hypot(n[0] - cx, n[1] - cy, n[2] - cz) + n[3])
    return { f: chain(ks, inner), cx, cy, cz, r }
  })
  return (x, y, z) => {
    let d = 1e9
    for (const it of items) {
      const lower = Math.hypot(x - it.cx, y - it.cy, z - it.cz) - it.r
      if (lower > d + k) continue
      d = smin(d, it.f(x, y, z), k)
    }
    return d
  }
}

/* ------------------------------------------------------------------ */

/** A meshed sculpture (indexed). `bones` / `weights` hold 4 influences per vertex once rigged. */
export interface Piece {
  pos: Float32Array
  nrm: Float32Array
  surf: Float32Array
  index: Uint32Array
  bones?: Uint8Array
  weights?: Float32Array
}

export interface SculptOptions {
  min: V3
  max: V3
  /** Grid cell size. */
  h: number
  slot: number
  /** Field is symmetric in X: only x >= 0 is evaluated, then mirrored. `min[0]` is ignored. */
  mirror?: boolean
  /** Two separate left/right copies: sculpted as given (x > 0), then mirrored. */
  pair?: boolean
  /** Baked occlusion reach (bigger = softer, darker creases). */
  ao?: number
  /** Field used for occlusion (e.g. the whole outfit), defaults to the sculpted field. */
  aoField?: Field
  blush?: Field
  /** Painted piping / stripes: positive where the trim colour goes. */
  trim?: Field
  /** Trim colour: the accent, the slot's own shade, or white. */
  trimStyle?: 'accent' | 'shade' | 'white'
  /** Something solid in front of these faces: surface deeper than `cullDepth` inside it is never built. */
  cull?: Field
  cullDepth?: number
}

const BLOCK = 5

export function sculpt(f: Field, o: SculptOptions): Piece {
  const { h } = o
  const x0 = o.mirror ? -h / 2 : o.min[0]
  const nx = Math.ceil((o.max[0] - x0) / h) + 1
  const ny = Math.ceil((o.max[1] - o.min[1]) / h) + 1
  const nz = Math.ceil((o.max[2] - o.min[2]) / h) + 1
  const y0 = o.min[1]
  const z0 = o.min[2]
  const sx = nx + 1
  const sy = ny + 1
  const grid = new Float32Array(sx * sy * (nz + 1)).fill(NaN)
  const vert = new Int32Array(nx * ny * nz).fill(-1)
  const pos: number[] = []
  const at = (i: number, j: number, k: number) => i + sx * (j + sy * k)
  const cell = (i: number, j: number, k: number) => i + nx * (j + ny * k)
  const sample = (i: number, j: number, k: number) => {
    const n = at(i, j, k)
    let v = grid[n]!
    if (v !== v) {
      v = f(x0 + i * h, y0 + j * h, z0 + k * h)
      if (v === 0) v = 1e-9
      grid[n] = v
    }
    return v
  }

  // 1. One vertex per surface cell, at the average of its edge crossings.
  const half = (BLOCK * h) / 2
  const reach = half * 1.7321 * 1.35 + h
  const c = new Float32Array(8)
  const cells: number[] = []
  // Deep enough that the ragged edge of the missing surface stays buried.
  const cullAt = -(o.cullDepth ?? Math.max(0.02, h * 1.3))
  for (let bk = 0; bk < nz; bk += BLOCK)
    for (let bj = 0; bj < ny; bj += BLOCK)
      for (let bi = 0; bi < nx; bi += BLOCK) {
        if (Math.abs(f(x0 + bi * h + half, y0 + bj * h + half, z0 + bk * h + half)) > reach) continue
        for (let k = bk; k < Math.min(nz, bk + BLOCK); k++)
          for (let j = bj; j < Math.min(ny, bj + BLOCK); j++)
            for (let i = bi; i < Math.min(nx, bi + BLOCK); i++) {
              let mask = 0
              for (let n = 0; n < 8; n++) {
                c[n] = sample(i + (n & 1), j + ((n >> 1) & 1), k + (n >> 2))
                if (c[n]! < 0) mask |= 1 << n
              }
              if (mask === 0 || mask === 255) continue
              if (o.cull && o.cull(x0 + (i + 0.5) * h, y0 + (j + 0.5) * h, z0 + (k + 0.5) * h) < cullAt) continue
              let px = 0
              let py = 0
              let pz = 0
              let count = 0
              for (let a = 0; a < 8; a++)
                for (let axis = 1; axis < 8; axis <<= 1) {
                  if (a & axis) continue
                  const va = c[a]!
                  const vb = c[a | axis]!
                  if (va < 0 === vb < 0) continue
                  const t = va / (va - vb)
                  px += (a & 1) + (axis === 1 ? t : 0)
                  py += ((a >> 1) & 1) + (axis === 2 ? t : 0)
                  pz += (a >> 2) + (axis === 4 ? t : 0)
                  count++
                }
              vert[cell(i, j, k)] = pos.length / 3
              cells.push(i, j, k)
              pos.push(x0 + (i + px / count) * h, y0 + (j + py / count) * h, z0 + (k + pz / count) * h)
            }
      }

  // 2. A quad for every grid edge that crosses the surface.
  const tris: number[] = []
  const quad = (a: number, b: number, d: number, e: number, flip: boolean) => {
    if (a < 0 || b < 0 || d < 0 || e < 0) return
    if (!flip) tris.push(a, d, b, b, d, e)
    else tris.push(a, b, d, b, e, d)
  }
  for (let n = 0; n < cells.length; n += 3) {
    const i = cells[n]!
    const j = cells[n + 1]!
    const k = cells[n + 2]!
    const v = sample(i, j, k) < 0
    const me = vert[cell(i, j, k)]!
    if (j > 0 && k > 0 && !(o.mirror && i === 0) && v !== sample(i + 1, j, k) < 0)
      quad(me, vert[cell(i, j - 1, k)]!, vert[cell(i, j, k - 1)]!, vert[cell(i, j - 1, k - 1)]!, v)
    if (i > 0 && k > 0 && v !== sample(i, j + 1, k) < 0)
      quad(me, vert[cell(i, j, k - 1)]!, vert[cell(i - 1, j, k)]!, vert[cell(i - 1, j, k - 1)]!, v)
    if (i > 0 && j > 0 && v !== sample(i, j, k + 1) < 0)
      quad(me, vert[cell(i - 1, j, k)]!, vert[cell(i, j - 1, k)]!, vert[cell(i - 1, j - 1, k)]!, v)
  }

  // 3. Snap to the surface, take exact normals from the field, bake occlusion.
  const count = pos.length / 3
  const nrm = new Float32Array(count * 3)
  const surf = new Float32Array(count * 4)
  const slot = o.slot + (o.trimStyle === 'shade' ? 0.25 : o.trimStyle === 'white' ? 0.5 : 0)
  const e = h * 0.35
  const ao = o.ao ?? 0.07
  const aof = o.aoField ?? f
  for (let n = 0; n < count; n++) {
    let x = pos[n * 3]!
    const y = pos[n * 3 + 1]!
    const z = pos[n * 3 + 2]!
    const centre = o.mirror && cells[n * 3] === 0
    if (centre) x = 0
    let gx = centre ? 0 : f(x + e, y, z) - f(x - e, y, z)
    let gy = f(x, y + e, z) - f(x, y - e, z)
    let gz = f(x, y, z + e) - f(x, y, z - e)
    const l = Math.hypot(gx, gy, gz) || 1
    gx /= l
    gy /= l
    gz /= l
    const d = Math.max(-h / 2, Math.min(h / 2, f(x, y, z)))
    const qx = x - gx * d
    const qy = y - gy * d
    const qz = z - gz * d
    pos[n * 3] = qx
    pos[n * 3 + 1] = qy
    pos[n * 3 + 2] = qz
    nrm.set([gx, gy, gz], n * 3)
    const near = clamp01(aof(qx + gx * ao * 0.4, qy + gy * ao * 0.4, qz + gz * ao * 0.4) / (ao * 0.4))
    const far = clamp01(aof(qx + gx * ao, qy + gy * ao, qz + gz * ao) / ao)
    surf[n * 4] = slot
    surf[n * 4 + 1] = 0.35 + 0.65 * (near * 0.5 + far * 0.5)
    surf[n * 4 + 2] = o.blush ? clamp01(o.blush(qx, qy, qz)) : 0
    surf[n * 4 + 3] = o.trim ? o.trim(qx, qy, qz) : -1
  }
  const piece: Piece = { pos: Float32Array.from(pos), nrm, surf, index: Uint32Array.from(tris) }
  return o.mirror || o.pair ? withMirror(piece) : piece
}

/** Adds the x -> -x copy, welding vertices that lie on the mirror plane. */
export function withMirror(p: Piece): Piece {
  const n = p.pos.length / 3
  const map = new Uint32Array(n)
  let extra = 0
  for (let i = 0; i < n; i++) map[i] = p.pos[i * 3] === 0 ? i : n + extra++
  const pos = new Float32Array((n + extra) * 3)
  const nrm = new Float32Array((n + extra) * 3)
  const surf = new Float32Array((n + extra) * 4)
  pos.set(p.pos)
  nrm.set(p.nrm)
  surf.set(p.surf)
  for (let i = 0; i < n; i++) {
    const m = map[i]!
    if (m === i) continue
    for (const a of [pos, nrm]) for (let c = 0; c < 3; c++) a[m * 3 + c] = a[i * 3 + c]!
    for (let c = 0; c < 4; c++) surf[m * 4 + c] = surf[i * 4 + c]!
    pos[m * 3]! *= -1
    nrm[m * 3]! *= -1
  }
  const index = new Uint32Array(p.index.length * 2)
  index.set(p.index)
  for (let i = 0; i < p.index.length; i += 3) {
    index[p.index.length + i] = map[p.index[i]!]!
    index[p.index.length + i + 1] = map[p.index[i + 2]!]!
    index[p.index.length + i + 2] = map[p.index[i + 1]!]!
  }
  return { pos, nrm, surf, index }
}

/** Moves a point along -direction until it touches the field's surface (decal projection). */
export function project(f: Field, x: number, y: number, z: number, lift: number): V3 {
  for (let i = 0; i < 40; i++) {
    const d = f(x, y, z) - lift
    if (d < 1e-4) break
    z -= d * 0.8
  }
  return [x, y, z]
}
