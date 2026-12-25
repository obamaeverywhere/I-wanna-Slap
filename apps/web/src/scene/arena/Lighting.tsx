import { useMemo } from 'react'
import { Environment, Lightformer } from '@react-three/drei'
import { Object3D } from 'three'
import { useGameStore } from '../../state/gameStore'

/**
 * Three-point stage lighting:
 *  - warm key spot from above-front (the only shadow caster, to keep shadows cheap)
 *  - magenta and cyan rim lights behind each fighter for cartoon silhouettes
 *  - soft hemisphere fill so shadows never go fully black
 * Reflections come from a local Lightformer environment, so nothing is downloaded.
 */
export function Lighting() {
  const quality = useGameStore((s) => s.quality)
  const target = useMemo(() => new Object3D(), [])
  const shadowSize = quality === 'high' ? 2048 : 1024

  return (
    <>
      <primitive object={target} position={[0, 0.8, 0]} />
      <hemisphereLight args={['#8a8cff', '#3a1630', 0.7]} />
      <spotLight
        position={[2.5, 9, 6]}
        target={target}
        angle={0.5}
        penumbra={0.7}
        intensity={420}
        color="#fff1dc"
        castShadow
        shadow-mapSize={[shadowSize, shadowSize]}
        shadow-bias={-0.0002}
        shadow-normalBias={0.02}
        shadow-camera-near={4}
        shadow-camera-far={20}
      />
      <spotLight position={[-6, 5, -5]} target={target} angle={0.6} penumbra={1} intensity={260} color="#ff4fa8" />
      <spotLight position={[6, 5, -5]} target={target} angle={0.6} penumbra={1} intensity={260} color="#38d6ff" />
      <directionalLight position={[0, 3, 10]} intensity={0.55} color="#ffd9b8" />

      <Environment resolution={256} frames={1}>
        <Lightformer form="rect" intensity={2.5} color="#fff1dc" position={[0, 6, 4]} scale={[8, 2, 1]} />
        <Lightformer form="rect" intensity={3} color="#ff4fa8" position={[-8, 2, -4]} rotation-y={Math.PI / 3} scale={[4, 6, 1]} />
        <Lightformer form="rect" intensity={3} color="#38d6ff" position={[8, 2, -4]} rotation-y={-Math.PI / 3} scale={[4, 6, 1]} />
        <Lightformer form="ring" intensity={1.5} color="#ffd23f" position={[0, 8, 0]} rotation-x={Math.PI / 2} scale={4} />
      </Environment>
    </>
  )
}
