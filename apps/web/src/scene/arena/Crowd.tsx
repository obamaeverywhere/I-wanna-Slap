/**
 * The audience: cartoon spectators with faces, hair, headscarves and caps, some waving Bangladesh flags or
 * holding Bangla signs. They clap and sway between exchanges, jump up for big slaps and go wild on a K.O.
 *
 * Three instanced draw calls (fans, signs, flags) plus camera flashes. Placement is fixed; everything that
 * moves does so in the shaders (crowd/crowdMaterial.ts).
 */
import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { AdditiveBlending, BoxGeometry, BufferGeometry, Color, Float32BufferAttribute, InstancedBufferAttribute, InstancedMesh, Object3D, PlaneGeometry, Points, ShaderMaterial, type Material } from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { onMatchEvent } from '../../game/matchView'
import { prefersReducedMotion } from '../camera/cameraFx'
import { createFanGeometry, LOOK } from './crowd/fanGeometry'
import { createCrowdUniforms, createFanMaterial, createPropMaterial, LOOKS_WITH_WEIGHT, POSE, type CrowdUniforms } from './crowd/crowdMaterial'
import { createBlobMaterial } from './blobShadow'
import { createFlagTexture, createSignTexture, FLAG_CLOTH_U, SIGNS } from './crowd/propTextures'

/** Seating layout shared by the stands geometry and the crowd placement. */
export const STANDS = {
  /** RingGeometry angles (counter-clockwise from +X in the ring's plane; rotated flat this spans the back half, -Z). */
  arcStart: -0.35,
  arcLength: Math.PI + 0.7,
  depth: 1.4,
  step: 0.6,
  tiers: [0, 1, 2, 3].map((k) => ({ r: 8 + k * 1.4, y: -0.1 + k * 0.6 })),
} as const

/**
 * Where spectators go: arcs around the stage or straight rows. Everyone faces the stage centre.
 * `props` allows signs and flags in that row (keep them out of rows right behind the fighters).
 */
export type SeatRow =
  | { kind: 'arc'; r: number; y: number; start: number; length: number; props?: boolean }
  | { kind: 'line'; from: [number, number]; to: [number, number]; y: number; props?: boolean }

/** The stadium's tiers as seat rows. */
export const STADIUM_ROWS: SeatRow[] = STANDS.tiers.map((t, i) => ({
  kind: 'arc',
  r: t.r + STANDS.depth * 0.55,
  y: t.y,
  start: STANDS.arcStart,
  length: STANDS.arcLength,
  props: i > 0,
}))

interface Fan {
  x: number
  y: number
  z: number
  yaw: number
  scale: number
  /** phase, speed, resting bounce, excitement needed to get up (see crowdMaterial). */
  anim: [number, number, number, number]
  look: number
  pose: number
  /** 0 plain, 1 stripes, 2 checks, 3 panjabi */
  shirt: number
  lungi: boolean
}

const CLOTHES = ['#ff5a3c', '#38e1ff', '#ffd23f', '#ff3d9a', '#7c5cff', '#1fb5a3', '#f4f1ea', '#ff7a3d', '#0b8a5f', '#d9243d']
const SKIN = ['#e8b48c', '#d09468', '#b77b52', '#a06a44', '#8d5a3b', '#6e4630']
const HAIR = ['#17100e', '#17100e', '#2a1a14', '#3a2418', '#8a8a8a']
/** The stands are dimmed so the fighters stay the brightest thing on screen. */
const DIM = { clothes: 0.42, skin: 0.5, hair: 0.6 }

const pick = <T,>(a: readonly T[]): T => a[Math.floor(Math.random() * a.length)]!

function pickLook(): number {
  let r = Math.random()
  for (const [look, weight] of LOOKS_WITH_WEIGHT) if ((r -= weight) < 0) return look
  return LOOK.short
}

function seatFans(rows: readonly SeatRow[], density: number, spacingScale: number, size: number): Fan[] {
  const list: Fan[] = []
  const spacing = (0.62 * spacingScale * size) / Math.sqrt(density)
  for (const row of rows) {
    const length = row.kind === 'arc' ? row.length * row.r : Math.hypot(row.to[0] - row.from[0], row.to[1] - row.from[1])
    const count = Math.max(1, Math.floor(length / spacing))
    let sinceProp = 3
    for (let i = 0; i < count; i++) {
      if (Math.random() < 0.06) continue // a few empty seats look more natural
      const t = (i + 0.5 + (Math.random() - 0.5) * 0.35) / count
      let x: number
      let z: number
      if (row.kind === 'arc') {
        const a = row.start + t * row.length
        x = Math.cos(a) * row.r
        z = -Math.sin(a) * row.r
      } else {
        x = row.from[0] + (row.to[0] - row.from[0]) * t
        z = row.from[1] + (row.to[1] - row.from[1]) * t
      }
      // Props are spaced out and only in rows that allow them.
      let pose: number = Math.random() < 0.45 ? POSE.clap : Math.random() < 0.2 ? POSE.cheer : POSE.calm
      sinceProp++
      if (row.props && sinceProp > 3 && Math.random() < 0.3) {
        pose = Math.random() < 0.5 ? POSE.sign : POSE.flag
        sinceProp = 0
      }
      const look = pickLook()
      const shirt = Math.random()
      list.push({
        x,
        y: row.y,
        z,
        yaw: Math.atan2(-x, -z), // face the stage centre
        scale: (0.88 + Math.random() * 0.24) * size,
        anim: [Math.random() * Math.PI * 2, 5 + Math.random() * 4, pose === POSE.cheer ? 0.1 + Math.random() * 0.08 : 0.015, 0.12 + Math.random() * 0.6],
        look,
        pose,
        shirt: shirt < 0.4 ? 0 : shirt < 0.62 ? 1 : shirt < 0.8 ? 2 : 3,
        lungi: Math.random() < (look === LOOK.scarf || look === LOOK.long || look === LOOK.bun ? 0.7 : 0.35), // long skirt or lungi
      })
    }
  }
  return list
}

/** Builds one instanced mesh for the given fans, with the shared per-fan attributes filled in. */
function instanced(geometry: BufferGeometry, material: Material, fans: Fan[]): InstancedMesh {
  const mesh = new InstancedMesh(geometry, material, fans.length)
  const o = new Object3D()
  const anim = new Float32Array(fans.length * 4)
  fans.forEach((f, i) => {
    o.position.set(f.x, f.y, f.z)
    o.rotation.set(0, f.yaw, 0)
    o.scale.setScalar(f.scale)
    o.updateMatrix()
    mesh.setMatrixAt(i, o.matrix)
    anim.set(f.anim, i * 4)
  })
  geometry.setAttribute('iAnim', new InstancedBufferAttribute(anim, 4))
  mesh.frustumCulled = false
  mesh.matrixAutoUpdate = false
  return mesh
}

function buildFans(fans: Fan[], u: CrowdUniforms, detail: number, brightness: number): InstancedMesh {
  const g = createFanGeometry(detail)
  const c = new Color()
  const colours = (choose: (f: Fan) => string, dim: number) => {
    const data = new Float32Array(fans.length * 3)
    fans.forEach((f, i) => c.set(choose(f)).multiplyScalar(Math.min(1, dim * brightness) * (0.85 + Math.random() * 0.3)).toArray(data, i * 3))
    return new InstancedBufferAttribute(data, 3)
  }
  g.setAttribute('iSkin', colours(() => pick(SKIN), DIM.skin))
  g.setAttribute('iShirt', colours(() => pick(CLOTHES), DIM.clothes))
  g.setAttribute('iHair', colours((f) => (f.look === LOOK.scarf || f.look === LOOK.cap ? pick(CLOTHES) : pick(HAIR)), DIM.hair))
  g.setAttribute('iStyle', new InstancedBufferAttribute(new Float32Array(fans.flatMap((f) => [f.look, f.pose, f.shirt, f.lungi ? 1 : 0])), 4))
  return instanced(g, createFanMaterial(u), fans)
}

function buildSigns(fans: Fan[], u: CrowdUniforms) {
  const g: BufferGeometry = new PlaneGeometry(0.72, 0.36)
  const offset = Math.floor(Math.random() * SIGNS.length)
  g.setAttribute('iCell', new InstancedBufferAttribute(new Float32Array(fans.map((_, i) => (i + offset) % SIGNS.length)), 1))
  const map = createSignTexture()
  const mat = createPropMaterial(u, map, SIGNS.length, false)
  mat.color.setScalar(0.85)
  return { mesh: instanced(g, mat, fans), map }
}

function buildFlags(fans: Fan[], u: CrowdUniforms) {
  const cloth = new PlaneGeometry(0.5, 0.3, 8, 1).translate(0.25, 0.46, 0)
  const uv = cloth.getAttribute('uv')
  for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * FLAG_CLOTH_U)
  const pole = new BoxGeometry(0.022, 0.78, 0.022).translate(-0.01, 0.25, 0)
  const pv = pole.getAttribute('uv')
  for (let i = 0; i < pv.count; i++) pv.setX(i, 0.985)
  const g = mergeGeometries([cloth, pole])
  cloth.dispose()
  pole.dispose()
  if (!g) throw new Error('flag geometry parts do not match')
  g.setAttribute('iCell', new InstancedBufferAttribute(new Float32Array(fans.length), 1))
  const map = createFlagTexture()
  const mat = createPropMaterial(u, map, 1, true)
  mat.color.setScalar(0.6)
  return { mesh: instanced(g, mat, fans), map }
}

/** Soft dark spots under the feet, so spectators stand on the ground instead of floating. */
function buildFeetShadows(fans: Fan[]): InstancedMesh {
  const g = new PlaneGeometry(0.95, 0.8).rotateX(-Math.PI / 2).translate(0, 0.012, 0.02)
  return instanced(g, createBlobMaterial(0.6), fans)
}

/** Phone and camera flashes: rare sparkles that multiply when something big happens. */
function buildFlashes(fans: Fan[], u: CrowdUniforms): Points {
  const from = fans.filter((_, i) => i % 3 === 0)
  const g = new BufferGeometry()
  g.setAttribute('position', new Float32BufferAttribute(from.flatMap((f) => [f.x * 0.985, f.y + 0.85, f.z * 0.985]), 3))
  g.setAttribute('aSeed', new Float32BufferAttribute(from.map(() => Math.random() * 100), 1))
  const mat = new ShaderMaterial({
    uniforms: { ...u },
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    vertexShader: /* glsl */ `
uniform float uTime;
uniform float uExcite;
attribute float aSeed;
varying float vOn;
float hash( float n ) { return fract( sin( n * 12.9898 ) * 43758.5453 ); }
void main() {
	float slot = uTime * 1.6 + aSeed;
	float lit = step( 1.0 - 0.008 - 0.22 * uExcite * uExcite, hash( floor( slot ) + aSeed ) );
	vOn = lit * pow( max( 0.0, 1.0 - fract( slot ) * 5.0 ), 2.0 );
	vec4 mv = modelViewMatrix * vec4( position, 1.0 );
	gl_Position = vOn > 0.0 ? projectionMatrix * mv : vec4( 2.0, 2.0, 2.0, 1.0 );
	gl_PointSize = 420.0 / -mv.z;
}`,
    fragmentShader: /* glsl */ `
varying float vOn;
void main() {
	vec2 p = gl_PointCoord * 2.0 - 1.0;
	float core = max( 0.0, 1.0 - length( p ) );
	float star = max( 0.0, 1.0 - abs( p.x ) * 14.0 ) * max( 0.0, 1.0 - abs( p.y ) ) + max( 0.0, 1.0 - abs( p.y ) * 14.0 ) * max( 0.0, 1.0 - abs( p.x ) );
	gl_FragColor = vec4( vec3( 0.9, 0.95, 1.0 ) * ( core * core * core + star * 0.5 ) * vOn, 1.0 );
}`,
  })
  const points = new Points(g, mat)
  points.frustumCulled = false
  return points
}

export interface CrowdProps {
  density?: number
  rows?: readonly SeatRow[]
  /** Brightness of the spectators (1 = the stadium's dimmed look). */
  brightness?: number
  /** Gaps between spectators (1 = shoulder to shoulder as in the stadium). */
  spacing?: number
  /** Spectator size: about 1.1 units tall at 1; ground-level crowds near the camera need more. */
  size?: number
}

export function Crowd({ density = 1, rows = STADIUM_ROWS, brightness = 1, spacing = 1, size = 1 }: CrowdProps) {
  const uniforms = useMemo(createCrowdUniforms, [])
  const excitement = useRef(0)

  const crowd = useMemo(() => {
    // The stadium's hundreds of small, far fans are built coarser: at full detail they were most of the picture's triangles.
    const fans = seatFans(rows, density, spacing, size)
    const signs = buildSigns(fans.filter((f) => f.pose === POSE.sign), uniforms)
    const flags = buildFlags(fans.filter((f) => f.pose === POSE.flag), uniforms)
    // Flashing lights are left out for people who asked their device for less motion.
    const flashes = prefersReducedMotion() ? [] : [buildFlashes(fans, uniforms)]
    return { objects: [buildFans(fans, uniforms, size > 1.2 ? (density < 1 ? 0.65 : 1) : 0.5, brightness), buildFeetShadows(fans), signs.mesh, flags.mesh, ...flashes], textures: [signs.map, flags.map] }
  }, [density, rows, brightness, spacing, size, uniforms])

  useEffect(
    () => () => {
      for (const o of crowd.objects) {
        o.geometry.dispose()
        ;(o.material as Material).dispose()
        if (o instanceof InstancedMesh) o.dispose()
      }
      for (const t of crowd.textures) t.dispose()
    },
    [crowd],
  )

  useEffect(
    () =>
      onMatchEvent((e) => {
        const cheer = (level: number) => {
          excitement.current = Math.max(excitement.current, level)
        }
        if (e.type === 'hit') cheer((e.power === 'heavy' ? 0.7 : 0.42) + (e.counter ? 0.15 : 0))
        else if (e.type === 'dodged') cheer(0.35)
        else if (e.type === 'taunt') cheer(0.3)
        else if (e.type === 'countdown' && e.value === 0) cheer(0.6)
        else if (e.type === 'ko') cheer(1.4) // above 1 so the celebration lasts
        else if (e.type === 'matchEnd') cheer(1.8)
      }),
    [],
  )

  useFrame((_, dt) => {
    const step = Math.min(dt, 0.1)
    excitement.current = Math.max(0, excitement.current - step * 0.38)
    uniforms.uTime.value += step
    // Rise quickly, settle slowly.
    const target = Math.min(1, excitement.current)
    const u = uniforms.uExcite
    u.value += (target - u.value) * (1 - Math.exp(-step * (target > u.value ? 12 : 4)))
  })

  return (
    <group>
      {crowd.objects.map((o) => (
        <primitive key={o.uuid} object={o} />
      ))}
    </group>
  )
}
