/** Scenery pieces shared by the rooftop, tea stall and wedding arenas. */
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { BackSide, CatmullRomCurve3, Color, DoubleSide, InstancedMesh, Object3D, Vector3, type Texture } from 'three'
import { STAGE_RADIUS } from './StadiumArena'

/** A texture built once for this component and disposed with it. */
export function useTexture<T extends Texture>(make: () => T): T {
  const t = useMemo(make, []) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => t.dispose(), [t])
  return t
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

/** The fighting floor: a disc the size of the stadium stage, at y = 0. */
export function FightFloor({ map, radius = STAGE_RADIUS, roughness = 0.8 }: { map: Texture; radius?: number; roughness?: number }) {
  return (
    <mesh rotation-x={-Math.PI / 2} position-y={0.004} receiveShadow>
      <circleGeometry args={[radius, 96]} />
      <meshStandardMaterial map={map} roughness={roughness} />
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
        <meshBasicMaterial toneMapped={false} />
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
