/** Scenery pieces shared by the rooftop, tea stall and wedding arenas. */
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { AdditiveBlending, BackSide, CatmullRomCurve3, Color, DoubleSide, InstancedMesh, Object3D, ShaderMaterial, Vector3, type Texture } from 'three'
import { Reflector } from './Reflector'
import { useRichFx } from '../effects/richFx'
import { STAGE_RADIUS } from './StadiumArena'

/** A texture built once for this component and disposed with it. */
export function useTexture<T extends Texture>(make: () => T): T {
  const t = useMemo(make, []) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => t.dispose(), [t])
  return t
}

/** A light brighter than white, so only real lamps bloom and pale floors don't. */
export const glow = (hex: string, k: number) => new Color(hex).multiplyScalar(k)
const BULB_GLOW = glow('#ffffff', 2.6)

/** A shaft of light: a cone along local -Y that is brightest at the lamp and melts away at its edges. */
export function LightBeam({ top, bottom, length, color, opacity }: { top: number; bottom: number; length: number; color: string; opacity: number }) {
  const mat = useMemo(
    () =>
      new ShaderMaterial({
        uniforms: { uColor: { value: new Color(color) }, uOpacity: { value: opacity } },
        transparent: true,
        depthWrite: false,
        side: DoubleSide,
        blending: AdditiveBlending,
        vertexShader: /* glsl */ `
varying vec3 vN; varying vec3 vV; varying float vT;
void main() {
	vec4 mv = modelViewMatrix * vec4( position, 1.0 );
	vN = normalMatrix * normal; vV = -mv.xyz; vT = uv.y;
	gl_Position = projectionMatrix * mv;
}`,
        fragmentShader: /* glsl */ `
varying vec3 vN; varying vec3 vV; varying float vT;
uniform vec3 uColor; uniform float uOpacity;
void main() {
	float facing = abs( dot( normalize( vN ), normalize( vV ) ) );
	float a = pow( facing, 2.5 ) * vT * ( 0.25 + 0.75 * vT ) * uOpacity;
	gl_FragColor = vec4( uColor * a, 1.0 );
}`,
      }),
    [color, opacity],
  )
  useEffect(() => () => mat.dispose(), [mat])
  return (
    <mesh position-y={-length / 2} material={mat}>
      <cylinderGeometry args={[top, bottom, length, 40, 1, true]} />
    </mesh>
  )
}

/** Sky painted on the inside of a big sphere. Not fogged, not lit. */
export function SkyDome({ map, radius = 110 }: { map: Texture; radius?: number }) {
  return (
    <mesh renderOrder={-1}>
      <sphereGeometry args={[radius, 48, 24]} />
      <meshBasicMaterial map={map} side={BackSide} fog={false} depthWrite={false} toneMapped={false} />
    </mesh>
  )
}

/** Ground that mirrors the scene on computers that can afford it, and is a normal surface elsewhere. */
export function GlossyMaterial({ map, roughness, strength, mirror = 0.35, metalness = 0 }: { map: Texture; roughness: number; strength: number; mirror?: number; metalness?: number }) {
  if (!useRichFx()) return <meshStandardMaterial map={map} roughness={roughness} metalness={metalness} />
  return (
    <Reflector
      map={map}
      resolution={512}
      blur={[220, 90]}
      mixBlur={1}
      mixStrength={strength}
      mirror={mirror}
      depthScale={0.6}
      minDepthThreshold={0.4}
      maxDepthThreshold={1.3}
      roughness={roughness}
      metalness={metalness}
    />
  )
}

/** The fighting floor: a disc the size of the stadium stage, at y = 0. */
export function FightFloor({ map, radius = STAGE_RADIUS, roughness = 0.8, tint = '#ffffff' }: { map: Texture; radius?: number; roughness?: number; tint?: string }) {
  return (
    <mesh rotation-x={-Math.PI / 2} position-y={0.004} receiveShadow>
      <circleGeometry args={[radius, 96]} />
      <meshStandardMaterial map={map} color={tint} roughness={roughness} />
    </mesh>
  )
}

type V3 = [number, number, number]

/** Points along a hanging wire between two posts. */
function sagPoints(from: V3, to: V3, sag: number, n: number): Vector3[] {
  const out: Vector3[] = []
  for (let i = 0; i < n; i++) {
    const t = n === 1 ? 0.5 : i / (n - 1)
    out.push(new Vector3(from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t - sag * 4 * t * (1 - t), from[2] + (to[2] - from[2]) * t))
  }
  return out
}

/** A wire with glowing bulbs along it (fairy lights / festoon lights). */
export function StringLights({ from, to, sag = 0.6, count = 16, colors = ['#ffd27a'], bulb = 0.06, wire = '#1a1410' }: {
  from: V3
  to: V3
  sag?: number
  count?: number
  colors?: string[]
  bulb?: number
  wire?: string
}) {
  const curve = useMemo(() => new CatmullRomCurve3(sagPoints(from, to, sag, 12)), [from, to, sag])
  const bulbs = useMemo(() => sagPoints(from, to, sag, count), [from, to, sag, count])
  const ref = useRef<InstancedMesh>(null)
  useLayoutEffect(() => {
    const m = ref.current
    if (!m) return
    const o = new Object3D()
    const c = new Color()
    bulbs.forEach((p, i) => {
      o.position.copy(p).setY(p.y - bulb * 1.2)
      o.updateMatrix()
      m.setMatrixAt(i, o.matrix)
      m.setColorAt(i, c.set(colors[i % colors.length]!))
    })
    m.instanceMatrix.needsUpdate = true
    if (m.instanceColor) m.instanceColor.needsUpdate = true
  }, [bulbs, colors, bulb])
  return (
    <group>
      <mesh>
        <tubeGeometry args={[curve, 24, 0.012, 4, false]} />
        <meshBasicMaterial color={wire} />
      </mesh>
      <instancedMesh ref={ref} args={[undefined, undefined, bulbs.length]} frustumCulled={false}>
        <sphereGeometry args={[bulb, 8, 6]} />
        <meshBasicMaterial color={BULB_GLOW} toneMapped={false} />
      </instancedMesh>
    </group>
  )
}

/** A string of little triangular flags. */
export function Bunting({ from, to, sag = 0.5, count = 14, colors = ['#d9243d', '#ffd23f', '#1fa060', '#38a0ff', '#ff8fc8'] }: {
  from: V3
  to: V3
  sag?: number
  count?: number
  colors?: string[]
}) {
  const curve = useMemo(() => new CatmullRomCurve3(sagPoints(from, to, sag, 12)), [from, to, sag])
  const flags = useMemo(() => sagPoints(from, to, sag, count), [from, to, sag, count])
  const yaw = Math.atan2(-(to[2] - from[2]), to[0] - from[0])
  return (
    <group>
      <mesh>
        <tubeGeometry args={[curve, 24, 0.01, 4, false]} />
        <meshBasicMaterial color="#2a1f18" />
      </mesh>
      {flags.map((p, i) => (
        <mesh key={i} position={p} rotation={[0, yaw, Math.PI]}>
          <circleGeometry args={[0.16, 3, Math.PI / 2]} />
          <meshStandardMaterial color={colors[i % colors.length]} side={DoubleSide} roughness={0.8} />
        </mesh>
      ))}
    </group>
  )
}
