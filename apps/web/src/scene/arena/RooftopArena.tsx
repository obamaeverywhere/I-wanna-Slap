/**
 * ছাদ: a Dhaka rooftop at dusk. Concrete roof with a woven pati mat to fight on, a parapet, a water
 * tank and stair room, washing lines, fairy lights, kites over the city and neighbours watching.
 */
import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { DoubleSide, type Group } from 'three'
import { StaticScenery } from '../perf/StaticScenery'
import { useGameStore } from '../../state/gameStore'
import { GAME_NAME } from '../../game/brand'
import { Crowd, type SeatRow } from './Crowd'
import { glow, FightFloor, SkyDome, StringLights, useTexture } from './parts'
import {
  createClothTexture,
  createConcreteTexture,
  createPatiTexture,
  createSignboardTexture,
  createSkyTexture,
  createWindowsTexture,
  seeded,
} from './sceneryTextures'

/** Animated: left out of the merged scenery. */
const MOVES = { moves: true }
const WALL = '#d8c8ae'
const BACK_Z = -11
const SIDE_X = 13

const ROWS: SeatRow[] = [
  { kind: 'line', from: [-9.5, -8.2], to: [9.5, -8.2], y: 0, props: true },
  { kind: 'line', from: [-11.6, -6.5], to: [-11.6, 0.5], y: 0 },
  { kind: 'line', from: [11.6, -6.5], to: [11.6, 0.5], y: 0 },
]

export function RooftopArena() {
  const high = useGameStore((s) => s.quality) === 'high'
  const sky = useTexture(() =>
    createSkyTexture(
      [
        [0, '#4a3048'],
        [0.5, '#ffb46e'],
        [0.55, '#f48b68'],
        [0.64, '#c86a88'],
        [0.78, '#6c4180'],
        [1, '#22163a'],
      ],
      { u: 0.79, v: 0.56, r: 20, color: '#ffd08a' },
    ),
  )
  const concrete = useTexture(() => createConcreteTexture())
  const pati = useTexture(() => createPatiTexture())

  return (
    <group>
      <SkyDome map={sky} />
      {/* Roof slab */}
      <mesh rotation-x={-Math.PI / 2} position={[0, 0, -2.5]} receiveShadow>
        <planeGeometry args={[SIDE_X * 2, 19]} />
        <meshStandardMaterial map={concrete} roughness={0.95} />
      </mesh>
      <FightFloor map={pati} roughness={0.9} tint="#d8ccc6" />
      <StaticScenery>
        <Parapet />
        <WaterTank />
        <StairRoom />
        <WashingLine />
        <Plants />
        {/* Fairy lights criss-crossing above the back of the roof */}
        <StringLights from={[-SIDE_X + 0.3, 2.9, BACK_Z + 0.3]} to={[-2, 3.4, -4.5]} sag={0.7} count={22} colors={['#ffd27a', '#ff8fc8', '#8fe8ff', '#ffe9b8']} />
        <StringLights from={[SIDE_X - 0.3, 2.9, BACK_Z + 0.3]} to={[2, 3.4, -4.5]} sag={0.7} count={22} colors={['#ffe9b8', '#ffd27a', '#ff8fc8']} />
        <StringLights from={[-SIDE_X + 0.3, 2.6, BACK_Z + 0.3]} to={[SIDE_X - 0.3, 2.6, BACK_Z + 0.3]} sag={0.9} count={40} colors={['#ffd27a', '#ffe9b8']} />
        <Skyline count={high ? 46 : 24} />
      </StaticScenery>
      <Kites count={high ? 7 : 4} />
      <Crowd rows={ROWS} density={high ? 1 : 0.6} size={1.45} spacing={1.9} brightness={1.7} />
    </group>
  )
}

function Parapet() {
  const walls: { pos: [number, number, number]; size: [number, number, number] }[] = [
    { pos: [0, 0.5, BACK_Z], size: [SIDE_X * 2 + 0.3, 1, 0.3] },
    { pos: [-SIDE_X, 0.5, -2.5], size: [0.3, 1, 17] },
    { pos: [SIDE_X, 0.5, -2.5], size: [0.3, 1, 17] },
  ]
  return (
    <group>
      {walls.map((w, i) => (
        <group key={i}>
          <mesh position={w.pos} castShadow receiveShadow>
            <boxGeometry args={w.size} />
            <meshStandardMaterial color={WALL} roughness={0.95} />
          </mesh>
          {/* Cap */}
          <mesh position={[w.pos[0], 1.04, w.pos[2]]}>
            <boxGeometry args={[w.size[0] + 0.12, 0.08, w.size[2] + 0.12]} />
            <meshStandardMaterial color="#bfae94" roughness={0.9} />
          </mesh>
        </group>
      ))}
    </group>
  )
}

function WaterTank() {
  return (
    <group position={[-8.6, 0, -8.6]}>
      {/* Brick plinth */}
      <mesh position-y={0.4} castShadow receiveShadow>
        <boxGeometry args={[2.6, 0.8, 2.6]} />
        <meshStandardMaterial color="#a4553c" roughness={0.95} />
      </mesh>
      <mesh position-y={1.75} castShadow>
        <cylinderGeometry args={[1.05, 1.05, 1.9, 32]} />
        <meshStandardMaterial color="#1c1c20" roughness={0.55} />
      </mesh>
      {/* Ribs and lid */}
      {[1.2, 1.75, 2.3].map((y) => (
        <mesh key={y} position-y={y}>
          <torusGeometry args={[1.06, 0.035, 6, 32]} />
          <meshStandardMaterial color="#2c2c32" roughness={0.5} />
        </mesh>
      ))}
      <mesh position-y={2.78}>
        <cylinderGeometry args={[0.35, 0.55, 0.18, 20]} />
        <meshStandardMaterial color="#2c2c32" roughness={0.5} />
      </mesh>
    </group>
  )
}

function StairRoom() {
  return (
    <group position={[8.8, 0, -8.6]}>
      <mesh position-y={1.35} castShadow receiveShadow>
        <boxGeometry args={[3.4, 2.7, 2.8]} />
        <meshStandardMaterial color={WALL} roughness={0.95} />
      </mesh>
      <mesh position={[0, 2.76, 0]}>
        <boxGeometry args={[3.7, 0.12, 3.1]} />
        <meshStandardMaterial color="#bfae94" roughness={0.9} />
      </mesh>
      {/* Blue door and a bulb above it */}
      <mesh position={[-0.6, 1, 1.41]}>
        <planeGeometry args={[0.95, 2]} />
        <meshStandardMaterial color="#2d6fb0" roughness={0.7} />
      </mesh>
      <mesh position={[-0.6, 2.25, 1.5]}>
        <sphereGeometry args={[0.09, 12, 8]} />
        <meshBasicMaterial color={glow('#fff0c0', 2.5)} toneMapped={false} />
      </mesh>
      <pointLight position={[-0.6, 2.2, 1.9]} color="#ffd9a0" intensity={6} distance={5} decay={2} />
      {/* Dish antenna */}
      <group position={[1, 3.1, 0.6]} rotation={[-0.5, 0.6, 0]}>
        <mesh>
          <sphereGeometry args={[0.45, 20, 10, 0, Math.PI * 2, 0, 0.9]} />
          <meshStandardMaterial color="#cfd2d6" side={DoubleSide} roughness={0.5} />
        </mesh>
      </group>
    </group>
  )
}

/** Washing line along the back with lungis, gamchas and a sari drying. Swaying gently. */
function WashingLine() {
  const cloths = useMemo(
    () => [
      createClothTexture('#1f5fae', '#f4f1ea', true),
      createClothTexture('#d9243d', '#2a7a3a', true),
      createClothTexture('#f2c230', '#d9243d', false),
      createClothTexture('#1a8a6a', '#f4f1ea', false),
      createClothTexture('#7c3aa8', '#ffd23f', true),
      createClothTexture('#e8e2d6', '#3a6fd8', true),
    ],
    [],
  )
  useEffect(() => () => cloths.forEach((t) => t.dispose()), [cloths])
  const items = useMemo(() => {
    const rnd = seeded(41)
    return Array.from({ length: 9 }, (_, i) => ({ x: -6 + i * 1.5 + (rnd() - 0.5) * 0.3, w: 0.55 + rnd() * 0.45, h: 0.8 + rnd() * 0.5, tex: i % cloths.length, phase: rnd() * 6 }))
  }, [cloths.length])
  const group = useRef<Group>(null)
  useFrame(({ clock }) => {
    const t = clock.elapsedTime
    group.current?.children.forEach((c, i) => {
      const it = items[i]
      if (it) c.rotation.x = Math.sin(t * 1.3 + it.phase) * 0.12
    })
  })
  const lineY = 2.35
  return (
    <group>
      {[-7, 7].map((x) => (
        <mesh key={x} position={[x, lineY / 2, -9.6]}>
          <cylinderGeometry args={[0.04, 0.05, lineY, 8]} />
          <meshStandardMaterial color="#6b5a48" roughness={0.8} />
        </mesh>
      ))}
      <mesh position={[0, lineY - 0.04, -9.6]} rotation-z={Math.PI / 2}>
        <cylinderGeometry args={[0.01, 0.01, 14, 4]} />
        <meshBasicMaterial color="#2a2420" />
      </mesh>
      <group ref={group} userData={MOVES}>
        {items.map((it, i) => (
          <group key={i} position={[it.x, lineY - 0.05, -9.6]}>
            <mesh position-y={-it.h / 2} castShadow>
              <planeGeometry args={[it.w, it.h]} />
              <meshStandardMaterial map={cloths[it.tex]} side={DoubleSide} roughness={0.9} />
            </mesh>
          </group>
        ))}
      </group>
    </group>
  )
}

function Plants() {
  const pots: [number, number][] = [
    [-11.9, -9.6],
    [-11.9, -4],
    [11.9, -4.5],
    [-4.5, -10.3],
    [5, -10.3],
  ]
  return (
    <group>
      {pots.map(([x, z], i) => (
        <group key={i} position={[x, 0, z]}>
          <mesh position-y={0.25} castShadow>
            <cylinderGeometry args={[0.32, 0.24, 0.5, 14]} />
            <meshStandardMaterial color="#b0563a" roughness={0.9} />
          </mesh>
          <mesh position-y={0.75} castShadow>
            <sphereGeometry args={[0.45, 12, 10]} />
            <meshStandardMaterial color={i % 2 ? '#3f8a3a' : '#2f7a46'} roughness={0.9} />
          </mesh>
          {i % 2 === 0 &&
            [0, 1, 2].map((k) => (
              <mesh key={k} position={[Math.cos(k * 2.1) * 0.3, 0.95, Math.sin(k * 2.1) * 0.3]}>
                <sphereGeometry args={[0.08, 8, 6]} />
                <meshStandardMaterial color="#ff8a2a" roughness={0.6} />
              </mesh>
            ))}
        </group>
      ))}
    </group>
  )
}

/** City buildings beyond the roof, windows lit for the evening, with tanks and antennas on top. */
function Skyline({ count }: { count: number }) {
  const textures = useMemo(() => [1, 2, 3, 4].map((s) => createWindowsTexture(s, s % 2 ? '#3a2c40' : '#2c2a3c')), [])
  const sign = useTexture(() => createSignboardTexture(GAME_NAME, '#ffd23f', '#b3122f', 'রাগের একটাই সমাধান'))
  const buildings = useMemo(() => {
    const rnd = seeded(77)
    const list: { x: number; z: number; w: number; d: number; h: number; tex: number; tank: boolean }[] = []
    for (let i = 0; i < count; i++) {
      const ring = i % 3
      const x = (rnd() - 0.5) * (90 + ring * 60)
      const z = -28 - ring * 15 - rnd() * 10
      // Lower straight behind the fighters, so the sunset sky and kites show over the roofs.
      const central = Math.abs(x) < 14 + ring * 6
      const h = central ? 5 + ring * 3 + rnd() * 3 : 7 + ring * 4 + rnd() * (6 + ring * 5)
      list.push({ x, z, w: 5 + rnd() * 6, d: 5 + rnd() * 5, h, tex: i % 4, tank: rnd() < 0.5 })
    }
    return list
  }, [count])
  useEffect(() => () => textures.forEach((t) => t.dispose()), [textures])
  return (
    <group>
      {buildings.map((b, i) => (
        <group key={i} position={[b.x, -8, b.z]}>
          <mesh position-y={b.h / 2}>
            <boxGeometry args={[b.w, b.h, b.d]} />
            <meshStandardMaterial map={textures[b.tex]} emissiveMap={textures[b.tex]} emissive="#ffffff" emissiveIntensity={0.55} roughness={0.9} />
          </mesh>
          {b.tank && (
            <mesh position={[b.w * 0.2, b.h + 0.6, 0]}>
              <cylinderGeometry args={[0.6, 0.6, 1.2, 12]} />
              <meshStandardMaterial color="#1a1820" roughness={0.6} />
            </mesh>
          )}
          {i % 5 === 0 && (
            <mesh position={[-b.w * 0.25, b.h + 1.5, 0]}>
              <cylinderGeometry args={[0.04, 0.04, 3, 4]} />
              <meshStandardMaterial color="#1a1820" />
            </mesh>
          )}
        </group>
      ))}
      {/* A rooftop billboard on a nearby building */}
      <group position={[22, 9, -36]} rotation-y={-0.4}>
        <mesh>
          <planeGeometry args={[10, 2.5]} />
          <meshBasicMaterial map={sign} toneMapped={false} color="#d8d8d8" />
        </mesh>
        {[-3, 3].map((x) => (
          <mesh key={x} position={[x * 1.25, -3, -0.1]}>
            <boxGeometry args={[0.18, 3.5, 0.18]} />
            <meshStandardMaterial color="#1a1820" />
          </mesh>
        ))}
      </group>
    </group>
  )
}

/** Kites (ঘুড়ি) drifting over the city on long strings. */
function Kites({ count }: { count: number }) {
  const kites = useMemo(() => {
    const rnd = seeded(13)
    const colors = ['#d9243d', '#ffd23f', '#1fa060', '#ff8fc8', '#38a0ff', '#ff7a3d', '#f4f1ea']
    return Array.from({ length: count }, (_, i) => ({
      x: (rnd() - 0.5) * 50,
      y: 4.5 + rnd() * 5,
      z: -18 - rnd() * 16,
      s: 0.9 + rnd() * 0.6,
      a: colors[i % colors.length]!,
      b: colors[(i + 3) % colors.length]!,
      phase: rnd() * 6,
    }))
  }, [count])
  const group = useRef<Group>(null)
  useFrame(({ clock }) => {
    const t = clock.elapsedTime
    group.current?.children.forEach((c, i) => {
      const k = kites[i]
      if (!k) return
      c.position.x = k.x + Math.sin(t * 0.4 + k.phase) * 1.2
      c.position.y = k.y + Math.sin(t * 0.7 + k.phase) * 0.6
      c.rotation.z = Math.sin(t * 0.9 + k.phase) * 0.25
    })
  })
  return (
    <group ref={group}>
      {kites.map((k, i) => (
        <group key={i} position={[k.x, k.y, k.z]} scale={k.s}>
          {/* Diamond body in two colours */}
          <mesh rotation-z={Math.PI / 4}>
            <planeGeometry args={[1, 1]} />
            <meshBasicMaterial color={k.a} side={DoubleSide} fog={false} />
          </mesh>
          <mesh rotation-z={Math.PI / 4} position-z={0.01} scale={0.5}>
            <planeGeometry args={[1, 1]} />
            <meshBasicMaterial color={k.b} side={DoubleSide} fog={false} />
          </mesh>
          {/* Tail */}
          <mesh position={[0, -1.2, 0]}>
            <planeGeometry args={[0.06, 1.2]} />
            <meshBasicMaterial color={k.b} side={DoubleSide} fog={false} />
          </mesh>
          {/* String down toward the roofs */}
          <mesh position={[1.5, -6, 0]} rotation-z={0.25}>
            <cylinderGeometry args={[0.008, 0.008, 12, 3]} />
            <meshBasicMaterial color="#f4e8d8" transparent opacity={0.35} fog={false} />
          </mesh>
        </group>
      ))}
    </group>
  )
}
