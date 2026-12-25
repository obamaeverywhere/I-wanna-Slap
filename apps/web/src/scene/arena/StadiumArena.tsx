import { useEffect, useMemo } from 'react'
import { MeshReflectorMaterial, Sparkles } from '@react-three/drei'
import { AdditiveBlending, DoubleSide, Quaternion, Vector3 } from 'three'
import { useGameStore } from '../../state/gameStore'
import { StaticScenery } from '../perf/StaticScenery'
import { isStrongGpu, gpuName } from '../effects/gpu'
import { createBeamTexture, createScreenTexture, createStageTexture } from './textures'
import { Crowd, STANDS } from './Crowd'

/** Stage radius in world units. Fighters stand inside this disc. */
export const STAGE_RADIUS = 4.2
const FLOOR_Y = -0.6

/**
 * The mirror floor draws the whole scene a second time. Phones keep it (their picture is known to look right
 * and run well with it); a computer needs a separate graphics card, or fights turn choppy.
 */
const MIRROR_FLOOR = window.matchMedia?.('(pointer: coarse)').matches === true || isStrongGpu(gpuName())

/** The original neon slap stadium: raised stage, tiered stands, big screen, light truss. */
export function StadiumArena() {
  const quality = useGameStore((s) => s.quality)
  return (
    <group>
      {/* Things that never move are merged into a few draws. */}
      <StaticScenery>
        <Stage />
        <Stands />
        <BigScreen />
        <LightingRig />
      </StaticScenery>
      <Floor high={quality === 'high' && MIRROR_FLOOR} />
      <Crowd density={quality === 'high' ? 1 : 0.5} />
      <Sparkles count={quality === 'high' ? 70 : 30} scale={[9, 5, 7]} position={[0, 3, 0]} size={3} speed={0.25} opacity={0.55} color="#ffe2b8" />
    </group>
  )
}

function Stage() {
  const mat = useMemo(() => createStageTexture(), [])
  useEffect(() => () => mat.dispose(), [mat])
  return (
    <group>
      {/* Platform body */}
      <mesh position-y={-0.3} receiveShadow castShadow>
        <cylinderGeometry args={[STAGE_RADIUS, STAGE_RADIUS + 0.2, 0.6, 96]} />
        <meshStandardMaterial color="#2a1840" roughness={0.6} metalness={0.2} />
      </mesh>
      {/* Mat surface */}
      <mesh rotation-x={-Math.PI / 2} position-y={0.002} receiveShadow>
        <circleGeometry args={[STAGE_RADIUS, 96]} />
        <meshStandardMaterial map={mat} roughness={0.75} />
      </mesh>
      {/* Padded bumper */}
      <mesh position-y={0.04} rotation-x={Math.PI / 2} castShadow receiveShadow>
        <torusGeometry args={[STAGE_RADIUS, 0.13, 16, 128]} />
        <meshPhysicalMaterial color="#ff5a3c" roughness={0.35} clearcoat={0.8} clearcoatRoughness={0.3} />
      </mesh>
      {/* LED underglow strips */}
      {[-0.22, -0.45].map((y, i) => (
        <mesh key={y} position-y={y} rotation-x={Math.PI / 2}>
          <torusGeometry args={[STAGE_RADIUS + 0.05 + (y === -0.45 ? 0.12 : 0.02), 0.025, 8, 128]} />
          <meshBasicMaterial color={i === 0 ? '#38e1ff' : '#ff3d9a'} toneMapped={false} />
        </mesh>
      ))}
    </group>
  )
}

function Floor({ high }: { high: boolean }) {
  return (
    <mesh rotation-x={-Math.PI / 2} position-y={FLOOR_Y} receiveShadow>
      <circleGeometry args={[40, 64]} />
      {high ? (
        <MeshReflectorMaterial
          resolution={512}
          blur={[400, 120]}
          mixBlur={1}
          mixStrength={6}
          mirror={0.6}
          depthScale={0.8}
          minDepthThreshold={0.5}
          maxDepthThreshold={1.2}
          color="#140b20"
          roughness={0.85}
          metalness={0.4}
        />
      ) : (
        <meshStandardMaterial color="#140b20" roughness={0.6} metalness={0.3} />
      )}
    </mesh>
  )
}

/** Tiered seating wrapping the back half of the arena (front stays open for the camera). */
function Stands() {
  return (
    <group>
      {STANDS.tiers.map((t, i) => (
        <group key={i}>
          {/* Tread */}
          <mesh rotation-x={-Math.PI / 2} position-y={t.y} receiveShadow>
            <ringGeometry args={[t.r, t.r + STANDS.depth, 64, 1, STANDS.arcStart, STANDS.arcLength]} />
            <meshStandardMaterial color={i % 2 ? '#24163a' : '#2c1b46'} roughness={0.8} side={DoubleSide} />
          </mesh>
          {/* Riser. CylinderGeometry angle = ring angle + π/2 (it measures from +Z, not +X). */}
          <mesh position-y={t.y - STANDS.step / 2}>
            <cylinderGeometry args={[t.r, t.r, STANDS.step, 64, 1, true, STANDS.arcStart + Math.PI / 2, STANDS.arcLength]} />
            <meshStandardMaterial color="#1a1029" roughness={0.9} side={DoubleSide} />
          </mesh>
          {/* Tier-edge light strip */}
          <mesh position-y={t.y + 0.01} rotation-x={-Math.PI / 2}>
            <ringGeometry args={[t.r - 0.03, t.r + 0.03, 64, 1, STANDS.arcStart, STANDS.arcLength]} />
            <meshBasicMaterial color={i % 2 ? '#ff3d9a' : '#38e1ff'} toneMapped={false} side={DoubleSide} />
          </mesh>
        </group>
      ))}
    </group>
  )
}

function BigScreen() {
  const tex = useMemo(() => createScreenTexture(), [])
  useEffect(() => () => tex.dispose(), [tex])
  return (
    <group position={[0, 7.2, -15.5]}>
      <mesh position-z={-0.15}>
        <boxGeometry args={[13, 4.4, 0.25]} />
        <meshStandardMaterial color="#120a1f" roughness={0.5} metalness={0.6} />
      </mesh>
      <mesh>
        <planeGeometry args={[12.4, 3.88]} />
        <meshBasicMaterial map={tex} toneMapped={false} color="#d8d8d8" />
      </mesh>
      {/* Support pylons */}
      {[-5.5, 5.5].map((x) => (
        <mesh key={x} position={[x, -4.5, -0.3]}>
          <boxGeometry args={[0.4, 5, 0.4]} />
          <meshStandardMaterial color="#1a1029" roughness={0.6} metalness={0.5} />
        </mesh>
      ))}
    </group>
  )
}

/** Overhead truss with stage lamps and fake volumetric light shafts. */
function LightingRig() {
  const beamTex = useMemo(() => createBeamTexture(), [])
  useEffect(() => () => beamTex.dispose(), [beamTex])

  const TRUSS_Y = 8
  const beams = useMemo(() => {
    const colors = ['#ffe6c2', '#ff8fc8', '#8fe8ff', '#ffe6c2', '#ff8fc8', '#8fe8ff']
    return colors.map((color, i) => {
      const a = (i / colors.length) * Math.PI * 2 + Math.PI / 6
      const from = new Vector3(Math.cos(a) * 5.4, TRUSS_Y, Math.sin(a) * 5.4)
      const to = new Vector3(Math.cos(a) * 1.2, 0, Math.sin(a) * 1.2)
      const dir = to.clone().sub(from)
      const length = dir.length()
      const q = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), dir.clone().normalize().negate())
      return { color, from, length, q }
    })
  }, [])

  return (
    <group>
      <mesh position-y={TRUSS_Y} rotation-x={Math.PI / 2}>
        <torusGeometry args={[5.4, 0.12, 8, 96]} />
        <meshStandardMaterial color="#3a3350" metalness={0.9} roughness={0.35} />
      </mesh>
      <mesh position-y={TRUSS_Y + 0.35} rotation-x={Math.PI / 2}>
        <torusGeometry args={[5.4, 0.06, 6, 96]} />
        <meshStandardMaterial color="#3a3350" metalness={0.9} roughness={0.35} />
      </mesh>
      {beams.map((b, i) => (
        <group key={i} position={b.from} quaternion={b.q}>
          {/* Lamp housing */}
          <mesh position-y={0.15}>
            <cylinderGeometry args={[0.2, 0.28, 0.45, 16]} />
            <meshStandardMaterial color="#1c1828" metalness={0.8} roughness={0.4} />
          </mesh>
          <mesh position-y={-0.08} rotation-x={Math.PI / 2}>
            <circleGeometry args={[0.24, 20]} />
            <meshBasicMaterial color={b.color} toneMapped={false} side={DoubleSide} />
          </mesh>
          {/* Light shaft: cone pointing down its local -Y, bright at the lamp */}
          <mesh position-y={-b.length / 2}>
            <cylinderGeometry args={[0.24, 1.5, b.length, 32, 1, true]} />
            <meshBasicMaterial
              map={beamTex}
              color={b.color}
              transparent
              opacity={0.13}
              blending={AdditiveBlending}
              depthWrite={false}
              side={DoubleSide}
              toneMapped={false}
            />
          </mesh>
        </group>
      ))}
    </group>
  )
}
