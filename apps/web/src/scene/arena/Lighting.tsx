import { useMemo } from 'react'
import { Environment, Lightformer } from '@react-three/drei'
import { Object3D } from 'three'
import { useGameStore } from '../../state/gameStore'
import { useShownArena } from '../../game/arenas'
import { ARENA_LOOKS } from './looks'

/**
 * Three-point stage lighting:
 *  - warm key spot from above-front (the only shadow caster, to keep shadows cheap)
 *  - magenta and cyan rim lights behind each fighter for cartoon silhouettes
 *  - soft hemisphere fill so shadows never go fully black
 * Reflections come from a local Lightformer environment, so nothing is downloaded.
 * Colours and strengths come from the current arena's look (looks.ts).
 */
export function Lighting() {
  const quality = useGameStore((s) => s.quality)
  const target = useMemo(() => new Object3D(), [])
  const shadowSize = quality === 'high' ? 2048 : 1024
  const look = ARENA_LOOKS[useShownArena()]

  return (
    <>
      <primitive object={target} position={[0, 0.8, 0]} />
      <hemisphereLight args={[look.hemi.sky, look.hemi.ground, look.hemi.intensity]} />
      <spotLight
        position={look.key.position}
        target={target}
        angle={0.5}
        penumbra={0.7}
        intensity={look.key.intensity}
        color={look.key.color}
        castShadow
        shadow-mapSize={[shadowSize, shadowSize]}
        shadow-bias={-0.0002}
        shadow-normalBias={0.02}
        shadow-camera-near={4}
        shadow-camera-far={20}
      />
      <spotLight position={[-6, 5, -5]} target={target} angle={0.6} penumbra={1} intensity={look.rimLeft.intensity} color={look.rimLeft.color} />
      <spotLight position={[6, 5, -5]} target={target} angle={0.6} penumbra={1} intensity={look.rimRight.intensity} color={look.rimRight.color} />
      <directionalLight position={[0, 3, 10]} intensity={look.front.intensity} color={look.front.color} />

      {/* Keyed by arena: the environment is rendered once (frames=1), so a new arena needs a new one. */}
      {/* One environment for the whole visit: it redraws itself when the arena's colours change (its children
          change). A new one per arena would leak, because three.js never frees the filtered copy. */}
      <Environment resolution={256} frames={1}>
        <Lightformer form="rect" intensity={2.5} color={look.env.key} position={[0, 6, 4]} scale={[8, 2, 1]} />
        <Lightformer form="rect" intensity={3} color={look.env.left} position={[-8, 2, -4]} rotation-y={Math.PI / 3} scale={[4, 6, 1]} />
        <Lightformer form="rect" intensity={3} color={look.env.right} position={[8, 2, -4]} rotation-y={-Math.PI / 3} scale={[4, 6, 1]} />
        <Lightformer form="ring" intensity={1.5} color={look.env.top} position={[0, 8, 0]} rotation-x={Math.PI / 2} scale={4} />
      </Environment>
    </>
  )
}
