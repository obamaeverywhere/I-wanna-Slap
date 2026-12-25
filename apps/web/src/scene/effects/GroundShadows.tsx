/**
 * Soft contact shadows under both fighters. The key light's shadow falls behind them, so without
 * these the feet look like they hover. They shrink and fade while a fighter is in the air.
 */
import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { type Mesh } from 'three'
import { getFighterView } from '../../game/matchView'
import { Follow } from '../perf/follow'
import { createBlobMaterial } from '../arena/blobShadow'
import { FIGHTER_X } from '../camera/shots'

const STRENGTH = 0.62

function GroundShadow({ index }: { index: 0 | 1 }) {
  const ref = useRef<Mesh>(null)
  const follow = useMemo(() => new Follow(), [])
  const mat = useMemo(() => createBlobMaterial(STRENGTH), [])
  useEffect(() => () => mat.dispose(), [mat])
  useFrame((_, rawDt) => {
    const m = ref.current
    if (!m) return
    const view = getFighterView(index)
    const dt = Math.min(rawDt, 0.1)
    // Same motion as the character root, so it stays under the feet.
    m.position.x = follow.to(view ? view.x : index === 0 ? -FIGHTER_X : FIGHTER_X, dt)
    const air = Math.min(1, (view?.y ?? 0) / 1.2)
    m.scale.setScalar(1 - 0.45 * air)
    mat.uniforms.uStrength!.value = STRENGTH * (1 - 0.65 * air)
  })
  return (
    <mesh ref={ref} material={mat} rotation-x={-Math.PI / 2} position={[index === 0 ? -FIGHTER_X : FIGHTER_X, 0.009, 0]}>
      <planeGeometry args={[1.25, 1.05]} />
    </mesh>
  )
}

export function GroundShadows() {
  return (
    <>
      <GroundShadow index={0} />
      <GroundShadow index={1} />
    </>
  )
}
