/**
 * 3D preview of the creator DRAFT, standing at the origin facing +Z (CREATOR_SHOT frames it).
 * Turntable: an outer group damps toward the draft store's yaw (the character's own root
 * rotation is owned by the integration plumbing, so we never touch it).
 */
import { useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { MathUtils, type Group } from 'three'
import { useGameStore } from '../state/gameStore'
import { ProceduralCharacter } from '../scene/characters/ProceduralCharacter'
import { useCreatorDraft } from './draftStore'

export function CreatorPreview() {
  const saved = useGameStore((s) => s.playerAppearance)
  const draft = useCreatorDraft((s) => s.draft)
  const expression = useCreatorDraft((s) => s.expression)
  const turntable = useRef<Group>(null)

  useFrame((_, dt) => {
    const g = turntable.current
    if (!g) return
    g.rotation.y = MathUtils.damp(g.rotation.y, useCreatorDraft.getState().yaw, 9, Math.min(dt, 0.1))
  })

  return (
    // Slightly smaller than life so tall hair and shoes both stay in CREATOR_SHOT's frame.
    <group ref={turntable} scale={0.88}>
      {/* No key: the character recolours/reshapes in place, so the idle animation never restarts. */}
      <ProceduralCharacter appearance={draft ?? saved} position={[0, 0, 0]} facing={0} expression={expression} />
      {/* Soft contact shadow disc so the fighter feels grounded on the stage */}
      <mesh rotation-x={-Math.PI / 2} position-y={0.005}>
        <circleGeometry args={[0.55, 40]} />
        <meshBasicMaterial color="#000000" transparent opacity={0.28} depthWrite={false} />
      </mesh>
    </group>
  )
}
