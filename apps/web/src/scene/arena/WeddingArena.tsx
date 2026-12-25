/**
 * বিয়ে বাড়ি: a wedding tent at night. A striped canopy, draped walls with curtains of fairy lights,
 * marigold garlands, a decorated stage with the couple's sofa under a flower arch, guest tables,
 * a patterned rug to fight on and guests crowding round.
 */
import { useLayoutEffect, useMemo, useRef } from 'react'
import { Color, DoubleSide, InstancedMesh, Object3D, RepeatWrapping } from 'three'
import { StaticScenery } from '../perf/StaticScenery'
import { useGameStore } from '../../state/gameStore'
import { Crowd, type SeatRow } from './Crowd'
import { FightFloor, GlossyMaterial, StringLights, useTexture } from './parts'
import { createCanopyTexture, createMarbleTexture, createRugTexture, createSignboardTexture, seeded } from './sceneryTextures'

const WALL_R = 11.5
/** Back arc of the tent (angles counter-clockwise from +X; the back is -Z, around π/2 in these terms). */
const ARC_START = 0.05
const ARC_LEN = Math.PI - 0.1

const ROWS: SeatRow[] = [
  { kind: 'arc', r: 7.4, y: 0, start: 0.25, length: Math.PI - 0.5, props: true },
  { kind: 'line', from: [-9.8, -1], to: [-9.8, 3], y: 0 },
  { kind: 'line', from: [9.8, -1], to: [9.8, 3], y: 0 },
]

const MARIGOLD = ['#ff8a1a', '#ffb020', '#ff7010', '#ffc830']

export function WeddingArena() {
  const high = useGameStore((s) => s.quality) === 'high'
  const marble = useTexture(() => createMarbleTexture())
  const rug = useTexture(() => createRugTexture())
  return (
    <group>
      <mesh rotation-x={-Math.PI / 2} position={[0, 0, -2]} receiveShadow>
        <circleGeometry args={[16, 64]} />
        <GlossyMaterial map={marble} roughness={0.5} strength={0.9} mirror={0.35} />
      </mesh>
      <FightFloor map={rug} roughness={0.95} tint="#c4b8b4" />
      <StaticScenery>
        <Drapes />
        <Canopy />
        <LightCurtain strings={high ? 30 : 16} />
        <Garlands strands={high ? 18 : 10} />
        <CoupleStage />
        <GuestTables />
      </StaticScenery>
      <Crowd rows={ROWS} density={high ? 1 : 0.6} size={1.45} spacing={1.9} brightness={1.75} />
    </group>
  )
}

/** Striped cloth walls around the back of the tent. */
function Drapes() {
  const tex = useTexture(() => {
    const t = createCanopyTexture(['#f4e6c8', '#d9243d', '#f4e6c8', '#ffd23f'])
    t.wrapS = RepeatWrapping
    t.repeat.set(3, 1)
    return t
  })
  return (
    <mesh position-y={3.2}>
      {/* CylinderGeometry measures angles from +Z, rings from +X: add π/2. */}
      <cylinderGeometry args={[WALL_R, WALL_R, 6.4, 64, 1, true, ARC_START + Math.PI / 2, ARC_LEN]} />
      <meshStandardMaterial map={tex} color="#b09a9c" side={DoubleSide} roughness={0.9} />
    </mesh>
  )
}

/** Cone-shaped tent roof seen from underneath. */
function Canopy() {
  const tex = useTexture(() => {
    const t = createCanopyTexture()
    t.wrapS = RepeatWrapping
    t.repeat.set(4, 1)
    return t
  })
  return (
    <group>
      <mesh position-y={8.2}>
        <coneGeometry args={[WALL_R + 0.5, 2.8, 64, 1, true]} />
        <meshStandardMaterial map={tex} side={DoubleSide} roughness={0.9} />
      </mesh>
      {/* Scalloped valance along the roof edge */}
      <mesh position-y={6.55}>
        <cylinderGeometry args={[WALL_R + 0.45, WALL_R + 0.45, 0.5, 64, 1, true]} />
        <meshStandardMaterial color="#ffd23f" side={DoubleSide} roughness={0.8} />
      </mesh>
      {/* Gold poles */}
      {Array.from({ length: 7 }, (_, i) => {
        const a = ARC_START + (i / 6) * ARC_LEN
        return (
          <mesh key={i} position={[Math.cos(a) * (WALL_R - 0.3), 3.3, -Math.sin(a) * (WALL_R - 0.3)]}>
            <cylinderGeometry args={[0.1, 0.12, 6.6, 10]} />
            <meshStandardMaterial color="#d8a630" metalness={0.7} roughness={0.35} />
          </mesh>
        )
      })}
    </group>
  )
}

/** Curtains of tiny warm lights hanging down the walls. */
function LightCurtain({ strings }: { strings: number }) {
  const lines = useMemo(
    () =>
      Array.from({ length: strings }, (_, i) => {
        const a = ARC_START + 0.06 + (i / (strings - 1)) * (ARC_LEN - 0.12)
        const r = WALL_R - 0.25
        const x = Math.cos(a) * r
        const z = -Math.sin(a) * r
        return { from: [x, 6.2, z] as [number, number, number], to: [x, 1.4, z] as [number, number, number] }
      }),
    [strings],
  )
  return (
    <group>
      {lines.map((l, i) => (
        <StringLights key={i} from={l.from} to={l.to} sag={0} count={14} colors={['#ffe2a0', '#fff4d8']} bulb={0.04} wire="#3a2a1a" />
      ))}
    </group>
  )
}

/** Marigold garlands: strands hanging from the roof edge and swags between the poles. One draw call. */
function Garlands({ strands }: { strands: number }) {
  const flowers = useMemo(() => {
    const rnd = seeded(53)
    const list: { x: number; y: number; z: number; c: string }[] = []
    for (let s = 0; s < strands; s++) {
      const a = ARC_START + 0.1 + (s / (strands - 1)) * (ARC_LEN - 0.2)
      const r = WALL_R - 0.6
      const len = 1.6 + rnd() * 1.4
      for (let k = 0; k < len / 0.11; k++) list.push({ x: Math.cos(a) * r, y: 6.35 - k * 0.11, z: -Math.sin(a) * r, c: MARIGOLD[(k + s) % MARIGOLD.length]! })
    }
    // Swags between neighbouring poles.
    for (let i = 0; i < 6; i++) {
      const a0 = ARC_START + (i / 6) * ARC_LEN
      const a1 = ARC_START + ((i + 1) / 6) * ARC_LEN
      for (let k = 0; k <= 40; k++) {
        const t = k / 40
        const a = a0 + (a1 - a0) * t
        const r = WALL_R - 0.45
        list.push({ x: Math.cos(a) * r, y: 6.1 - Math.sin(t * Math.PI) * 0.9, z: -Math.sin(a) * r, c: k % 2 ? '#ffffff' : MARIGOLD[k % MARIGOLD.length]! })
      }
    }
    return list
  }, [strands])
  const ref = useRef<InstancedMesh>(null)
  useLayoutEffect(() => {
    const m = ref.current
    if (!m) return
    const o = new Object3D()
    const c = new Color()
    flowers.forEach((f, i) => {
      o.position.set(f.x, f.y, f.z)
      o.updateMatrix()
      m.setMatrixAt(i, o.matrix)
      m.setColorAt(i, c.set(f.c))
    })
    m.instanceMatrix.needsUpdate = true
    if (m.instanceColor) m.instanceColor.needsUpdate = true
  }, [flowers])
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, flowers.length]} frustumCulled={false}>
      <icosahedronGeometry args={[0.065, 1]} />
      <meshStandardMaterial roughness={0.8} />
    </instancedMesh>
  )
}

/** The couple's stage: sofa, flower arch and a "শুভ বিবাহ" banner. */
function CoupleStage() {
  const banner = useTexture(() => createSignboardTexture('শুভ বিবাহ', '#9e1b32', '#ffd23f', 'বর ও কনের জন্য দোয়া করবেন', 1024, 300))
  const arch = useMemo(() => {
    const list: { x: number; y: number; c: string }[] = []
    for (let k = 0; k <= 60; k++) {
      const a = (k / 60) * Math.PI
      list.push({ x: Math.cos(a) * 2.9, y: 0.5 + Math.sin(a) * 3.2, c: k % 3 === 0 ? '#ff3d6a' : MARIGOLD[k % MARIGOLD.length]! })
    }
    return list
  }, [])
  const ref = useRef<InstancedMesh>(null)
  useLayoutEffect(() => {
    const m = ref.current
    if (!m) return
    const o = new Object3D()
    const c = new Color()
    arch.forEach((f, i) => {
      o.position.set(f.x, f.y, 0)
      o.scale.setScalar(1)
      o.updateMatrix()
      m.setMatrixAt(i, o.matrix)
      m.setColorAt(i, c.set(f.c))
    })
    m.instanceMatrix.needsUpdate = true
    if (m.instanceColor) m.instanceColor.needsUpdate = true
  }, [arch])
  return (
    <group position={[0, 0, -9.6]}>
      <mesh position-y={0.25} receiveShadow castShadow>
        <boxGeometry args={[7.5, 0.5, 3]} />
        <meshStandardMaterial color="#f4e6c8" roughness={0.6} />
      </mesh>
      <mesh position={[0, 0.25, 1.51]}>
        <planeGeometry args={[7.5, 0.5]} />
        <meshStandardMaterial color="#d8a630" metalness={0.6} roughness={0.4} />
      </mesh>
      {/* Sofa */}
      <group position={[0, 0.5, -0.3]}>
        <mesh position-y={0.3} castShadow>
          <boxGeometry args={[2.4, 0.45, 0.9]} />
          <meshStandardMaterial color="#b3122f" roughness={0.5} />
        </mesh>
        <mesh position={[0, 0.85, -0.4]} castShadow>
          <boxGeometry args={[2.6, 1.2, 0.2]} />
          <meshStandardMaterial color="#d8a630" metalness={0.6} roughness={0.35} />
        </mesh>
        <mesh position={[0, 0.85, -0.29]}>
          <planeGeometry args={[2.3, 1]} />
          <meshStandardMaterial color="#b3122f" roughness={0.5} />
        </mesh>
      </group>
      {/* Flower arch */}
      <instancedMesh ref={ref} args={[undefined, undefined, arch.length]} position-z={-0.9} frustumCulled={false}>
        <icosahedronGeometry args={[0.2, 1]} />
        <meshStandardMaterial roughness={0.8} />
      </instancedMesh>
      <mesh position={[0, 4.35, -0.85]}>
        <planeGeometry args={[3.4, 1]} />
        <meshBasicMaterial map={banner} toneMapped={false} color="#dcdcdc" />
      </mesh>
      <pointLight position={[0, 3, 1.5]} color="#ffd9a0" intensity={14} distance={8} decay={2} />
    </group>
  )
}

function GuestTables() {
  const tables: [number, number][] = [
    [-8.6, -4.6],
    [8.6, -4.6],
  ]
  return (
    <group>
      {tables.map(([x, z], i) => (
        <group key={i} position={[x, 0, z]}>
          <mesh position-y={0.4} castShadow receiveShadow>
            <cylinderGeometry args={[0.85, 0.95, 0.8, 24]} />
            <meshStandardMaterial color="#f8f4ec" roughness={0.7} />
          </mesh>
          <mesh position-y={0.82}>
            <cylinderGeometry args={[0.9, 0.9, 0.04, 24]} />
            <meshStandardMaterial color="#d8a630" metalness={0.6} roughness={0.4} />
          </mesh>
          {/* Centrepiece and plates of sweets */}
          <mesh position-y={1.05}>
            <icosahedronGeometry args={[0.2, 1]} />
            <meshStandardMaterial color="#ff8a1a" roughness={0.8} />
          </mesh>
          {[0, 1, 2].map((k) => (
            <mesh key={k} position={[Math.cos(k * 2.1) * 0.55, 0.88, Math.sin(k * 2.1) * 0.55]}>
              <cylinderGeometry args={[0.15, 0.15, 0.06, 14]} />
              <meshStandardMaterial color={k === 1 ? '#f4f1ea' : '#ffd8a0'} roughness={0.5} />
            </mesh>
          ))}
        </group>
      ))}
    </group>
  )
}
