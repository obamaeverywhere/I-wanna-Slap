/**
 * Pooled GPU particle system: ONE instanced draw call for every VFX particle in the match.
 *
 * - Camera-facing quads (billboarded in the vertex shader), shapes from a procedural atlas.
 * - Optional velocity stretch (sparks, speed lines) and confetti "flutter".
 * - Premultiplied blending with a per-particle `additive` amount, so glows (additive) and
 *   cartoon shapes (alpha) share the same draw call.
 * - Simulation is CPU-side in flat typed arrays (struct-of-arrays). Nothing allocates per frame:
 *   callers fill the shared `spec` object and call emit(spec).
 * - "Immediate" instances (e.g. dizzy stars orbiting a head) are drawn for one frame only without
 *   being simulated.
 */
import {
  BufferAttribute,
  Color,
  CustomBlending,
  DynamicDrawUsage,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  OneFactor,
  OneMinusSrcAlphaFactor,
  ShaderMaterial,
  Vector2,
  type Texture,
} from 'three'
import { ATLAS_COLS, ATLAS_ROWS, type ShapeId } from './particleAtlas'

/** Everything needed to spawn a particle. Reuse one instance; emit() copies the values. */
export interface ParticleSpec {
  x: number
  y: number
  z: number
  vx: number
  vy: number
  vz: number
  /** Seconds. */
  life: number
  size0: number
  size1: number
  /** Linear-space colour (THREE.Color stores linear); values > 1 feed bloom. */
  color: Color
  alpha: number
  shape: ShapeId
  /** 0 = alpha blended, 1 = fully additive. */
  additive: number
  /** Radians, and radians/second. */
  rot: number
  rotVel: number
  /** Acceleration on Y (negative = falls). */
  gravity: number
  /** Velocity damping per second (0 = none, ~3 = strong). */
  drag: number
  /** Stretch along screen-space velocity (0 = none). Overrides rot. */
  stretch: number
  /** Confetti-style flip: the quad's height oscillates at this rate (0 = off). */
  flutter: number
  /** Fraction of life spent fading in (0 = pop in). */
  fadeIn: number
}

export function createSpec(): ParticleSpec {
  return {
    x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 0.5, size0: 0.1, size1: 0.1,
    color: new Color(1, 1, 1), alpha: 1, shape: 0, additive: 0, rot: 0, rotVel: 0,
    gravity: 0, drag: 0, stretch: 0, flutter: 0, fadeIn: 0,
  }
}

/** Resets a spec to neutral defaults (keeps the Color instance). */
export function resetSpec(s: ParticleSpec): ParticleSpec {
  s.x = s.y = s.z = s.vx = s.vy = s.vz = 0
  s.life = 0.5
  s.size0 = s.size1 = 0.1
  s.color.setRGB(1, 1, 1)
  s.alpha = 1
  s.shape = 0
  s.additive = 0
  s.rot = s.rotVel = s.gravity = s.drag = s.stretch = s.flutter = s.fadeIn = 0
  return s
}

const vertexShader = /* glsl */ `
  attribute vec3 iPos;
  attribute vec4 iColor;   // rgb, alpha
  attribute vec4 iParams;  // size, rotation, shape, additive
  attribute vec4 iVel;     // velocity xyz, stretch (>0) or flutter height factor (<0)
  varying vec2 vUv;
  varying vec4 vColor;
  varying float vAdd;
  uniform vec2 uAtlas;

  void main() {
    vec4 mv = modelViewMatrix * vec4(iPos, 1.0);
    vec2 corner = position.xy;
    float size = iParams.x;
    vec2 dir = vec2(cos(iParams.y), sin(iParams.y));
    if (iVel.w > 0.0) {
      vec2 v = (modelViewMatrix * vec4(iVel.xyz, 0.0)).xy;
      float l = length(v);
      if (l > 1e-4) dir = v / l;
      corner.x *= 1.0 + iVel.w * l;
      corner.x -= 0.5 * iVel.w * l; // the streak trails behind the particle
    } else if (iVel.w < 0.0) {
      corner.y *= -iVel.w;
    }
    vec2 p = vec2(corner.x * dir.x - corner.y * dir.y, corner.x * dir.y + corner.y * dir.x) * size;
    mv.xy += p;
    gl_Position = projectionMatrix * mv;

    float shape = iParams.z;
    vec2 cell = vec2(mod(shape, uAtlas.x), floor(shape / uAtlas.x));
    // Canvas row 0 is the top of the texture (flipY): flip the row index.
    cell.y = uAtlas.y - 1.0 - cell.y;
    vUv = (uv + cell) / uAtlas;
    vColor = iColor;
    vAdd = iParams.w;
  }
`

const fragmentShader = /* glsl */ `
  uniform sampler2D uMap;
  varying vec2 vUv;
  varying vec4 vColor;
  varying float vAdd;

  void main() {
    vec4 tex = texture2D(uMap, vUv);
    float a = tex.a * vColor.a;
    if (a < 0.003) discard;
    // Premultiplied output; alpha 0 means pure additive.
    gl_FragColor = vec4(vColor.rgb * tex.rgb * a, a * (1.0 - vAdd));
  }
`

export class ParticleSystem {
  readonly mesh: Mesh<InstancedBufferGeometry, ShaderMaterial>
  readonly capacity: number
  /** Number of simulated particles alive. */
  private alive = 0
  /** Instances written this frame (alive + immediate). */
  private written = 0

  // Simulation state (struct of arrays).
  private readonly pos: Float32Array
  private readonly vel: Float32Array
  private readonly col: Float32Array // r, g, b, alpha
  private readonly age: Float32Array
  private readonly life: Float32Array
  private readonly size0: Float32Array
  private readonly size1: Float32Array
  private readonly rot: Float32Array
  private readonly rotVel: Float32Array
  private readonly gravity: Float32Array
  private readonly drag: Float32Array
  private readonly shape: Float32Array
  private readonly additive: Float32Array
  private readonly stretch: Float32Array
  private readonly flutter: Float32Array
  private readonly fadeIn: Float32Array

  // GPU attributes.
  private readonly aPos: InstancedBufferAttribute
  private readonly aColor: InstancedBufferAttribute
  private readonly aParams: InstancedBufferAttribute
  private readonly aVel: InstancedBufferAttribute
  private readonly attrs: InstancedBufferAttribute[]

  constructor(capacity: number, atlas: Texture) {
    this.capacity = capacity
    const f = (n: number) => new Float32Array(capacity * n)
    this.pos = f(3)
    this.vel = f(3)
    this.col = f(4)
    this.age = f(1)
    this.life = f(1)
    this.size0 = f(1)
    this.size1 = f(1)
    this.rot = f(1)
    this.rotVel = f(1)
    this.gravity = f(1)
    this.drag = f(1)
    this.shape = f(1)
    this.additive = f(1)
    this.stretch = f(1)
    this.flutter = f(1)
    this.fadeIn = f(1)

    const geo = new InstancedBufferGeometry()
    geo.setAttribute('position', new BufferAttribute(new Float32Array([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0]), 3))
    geo.setAttribute('uv', new BufferAttribute(new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]), 2))
    geo.setIndex([0, 1, 2, 0, 2, 3])
    const inst = (n: number) => {
      const a = new InstancedBufferAttribute(new Float32Array(capacity * n), n)
      a.setUsage(DynamicDrawUsage)
      return a
    }
    this.aPos = inst(3)
    this.aColor = inst(4)
    this.aParams = inst(4)
    this.aVel = inst(4)
    geo.setAttribute('iPos', this.aPos)
    geo.setAttribute('iColor', this.aColor)
    geo.setAttribute('iParams', this.aParams)
    geo.setAttribute('iVel', this.aVel)
    this.attrs = [this.aPos, this.aColor, this.aParams, this.aVel]
    geo.instanceCount = 0

    const mat = new ShaderMaterial({
      vertexShader,
      fragmentShader,
      uniforms: { uMap: { value: atlas }, uAtlas: { value: new Vector2(ATLAS_COLS, ATLAS_ROWS) } },
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: CustomBlending,
      blendSrc: OneFactor,
      blendDst: OneMinusSrcAlphaFactor,
      blendSrcAlpha: OneFactor,
      blendDstAlpha: OneMinusSrcAlphaFactor,
      toneMapped: false,
      fog: false,
    })
    this.mesh = new Mesh(geo, mat)
    // Particles move far from the (empty) geometry bounds: never cull.
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = 20
    this.mesh.name = 'MatchParticles'
  }

  /** Spawns one particle (silently dropped when the pool is full). */
  emit(s: ParticleSpec): void {
    if (this.alive >= this.capacity) return
    const i = this.alive++
    const i3 = i * 3
    const i4 = i * 4
    this.pos[i3] = s.x
    this.pos[i3 + 1] = s.y
    this.pos[i3 + 2] = s.z
    this.vel[i3] = s.vx
    this.vel[i3 + 1] = s.vy
    this.vel[i3 + 2] = s.vz
    this.col[i4] = s.color.r
    this.col[i4 + 1] = s.color.g
    this.col[i4 + 2] = s.color.b
    this.col[i4 + 3] = s.alpha
    this.age[i] = 0
    this.life[i] = Math.max(0.01, s.life)
    this.size0[i] = s.size0
    this.size1[i] = s.size1
    this.rot[i] = s.rot
    this.rotVel[i] = s.rotVel
    this.gravity[i] = s.gravity
    this.drag[i] = s.drag
    this.shape[i] = s.shape
    this.additive[i] = s.additive
    this.stretch[i] = s.stretch
    this.flutter[i] = s.flutter
    this.fadeIn[i] = s.fadeIn
  }

  /** Simulates by dt and writes live particles to the GPU buffers. Call once per frame, before addImmediate. */
  update(dt: number): void {
    const { pos, vel, age, life } = this
    let i = 0
    while (i < this.alive) {
      age[i] += dt
      if (age[i] >= life[i]) {
        this.kill(i)
        continue // the swapped-in particle now sits at i
      }
      const i3 = i * 3
      const damp = this.drag[i] > 0 ? Math.exp(-this.drag[i] * dt) : 1
      vel[i3] = vel[i3] * damp
      vel[i3 + 1] = vel[i3 + 1] * damp + this.gravity[i] * dt
      vel[i3 + 2] = vel[i3 + 2] * damp
      pos[i3] = pos[i3] + vel[i3] * dt
      pos[i3 + 1] = pos[i3 + 1] + vel[i3 + 1] * dt
      pos[i3 + 2] = pos[i3 + 2] + vel[i3 + 2] * dt
      // Simple floor: things that hit the stage stop and slide out.
      if (pos[i3 + 1] < 0.01 && vel[i3 + 1] < 0) {
        pos[i3 + 1] = 0.01
        vel[i3 + 1] = -vel[i3 + 1] * 0.15
        vel[i3] = vel[i3] * 0.5
        vel[i3 + 2] = vel[i3 + 2] * 0.5
        this.rotVel[i] = this.rotVel[i] * 0.3
      }
      this.rot[i] = this.rot[i] + this.rotVel[i] * dt
      i++
    }

    this.written = 0
    for (let k = 0; k < this.alive; k++) this.writeSimulated(k)
  }

  /** Draws one non-simulated instance for this frame only. */
  addImmediate(s: ParticleSpec): void {
    if (this.written >= this.capacity) return
    const w = this.written++
    this.write(w, s.x, s.y, s.z, s.color.r, s.color.g, s.color.b, s.alpha, s.size0, s.rot, s.shape, s.additive, s.vx, s.vy, s.vz, s.stretch)
  }

  /** Uploads this frame's instances. Call after update/addImmediate. */
  commit(): void {
    const geo = this.mesh.geometry
    geo.instanceCount = this.written
    if (this.written === 0) return
    for (const a of this.attrs) {
      a.clearUpdateRanges()
      a.addUpdateRange(0, this.written * a.itemSize)
      a.needsUpdate = true
    }
  }

  /** Removes every particle immediately. */
  clear(): void {
    this.alive = 0
    this.written = 0
    this.mesh.geometry.instanceCount = 0
  }

  get count(): number {
    return this.alive
  }

  dispose(): void {
    this.mesh.geometry.dispose()
    this.mesh.material.dispose()
  }

  private writeSimulated(i: number): void {
    const t = this.age[i] / this.life[i]
    const i3 = i * 3
    const i4 = i * 4
    // Size eases out toward size1 (fast pop, then settle).
    const e = 1 - (1 - t) * (1 - t)
    const size = this.size0[i] + (this.size1[i] - this.size0[i]) * e
    // Alpha: optional fade-in, then fade out over the last 40% of life.
    const fi = this.fadeIn[i]
    let alpha = this.col[i4 + 3]
    if (fi > 0 && t < fi) alpha *= t / fi
    if (t > 0.6) alpha *= 1 - (t - 0.6) / 0.4
    let w = this.stretch[i]
    const fl = this.flutter[i]
    if (w <= 0 && fl > 0) w = -Math.max(0.12, Math.abs(Math.cos(this.age[i] * fl + i)))
    this.write(
      this.written++,
      this.pos[i3], this.pos[i3 + 1], this.pos[i3 + 2],
      this.col[i4], this.col[i4 + 1], this.col[i4 + 2], alpha,
      size, this.rot[i], this.shape[i], this.additive[i],
      this.vel[i3], this.vel[i3 + 1], this.vel[i3 + 2], w,
    )
  }

  private write(
    w: number,
    x: number, y: number, z: number,
    r: number, g: number, b: number, a: number,
    size: number, rot: number, shape: number, additive: number,
    vx: number, vy: number, vz: number, stretch: number,
  ): void {
    const p = this.aPos.array as Float32Array
    const c = this.aColor.array as Float32Array
    const q = this.aParams.array as Float32Array
    const v = this.aVel.array as Float32Array
    const w3 = w * 3
    const w4 = w * 4
    p[w3] = x
    p[w3 + 1] = y
    p[w3 + 2] = z
    c[w4] = r
    c[w4 + 1] = g
    c[w4 + 2] = b
    c[w4 + 3] = a
    q[w4] = size
    q[w4 + 1] = rot
    q[w4 + 2] = shape
    q[w4 + 3] = additive
    v[w4] = vx
    v[w4 + 1] = vy
    v[w4 + 2] = vz
    v[w4 + 3] = stretch
  }

  private static copySlot(arr: Float32Array, n: number, to: number, from: number): void {
    for (let k = 0; k < n; k++) arr[to * n + k] = arr[from * n + k]
  }

  /** Swap-remove particle i with the last alive one. */
  private kill(i: number): void {
    const last = --this.alive
    if (i === last) return
    const cp = ParticleSystem.copySlot
    cp(this.pos, 3, i, last)
    cp(this.vel, 3, i, last)
    cp(this.col, 4, i, last)
    cp(this.age, 1, i, last)
    cp(this.life, 1, i, last)
    cp(this.size0, 1, i, last)
    cp(this.size1, 1, i, last)
    cp(this.rot, 1, i, last)
    cp(this.rotVel, 1, i, last)
    cp(this.gravity, 1, i, last)
    cp(this.drag, 1, i, last)
    cp(this.shape, 1, i, last)
    cp(this.additive, 1, i, last)
    cp(this.stretch, 1, i, last)
    cp(this.flutter, 1, i, last)
    cp(this.fadeIn, 1, i, last)
  }
}
