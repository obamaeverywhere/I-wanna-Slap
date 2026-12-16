import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { MathUtils, type Group, type Material, type Mesh } from 'three'
import type { CharacterAppearance } from '@slap/shared'
import type { CharacterProps } from './types'
import { createRigRefs, resolveBones, RIG, type RigRefs } from './rig'
import { createAnimator } from './animation'
import { getFighterView } from '../../game/matchView'
import { getTimeScale } from '../camera/cameraFx'
import { useCharacterMaterials, type Mats } from './parts/materials'
import { capsule, HEAD_R, jerseyNumberFor, unitCylinder, unitSphere } from './parts/geometry'
import { FaceMeshes, FACE_SHAPES_3D } from './parts/Face'
import { Hair, type Hat } from './parts/Hair'
import { HeadAccessories } from './parts/Accessories'
import { ForeArmWear, HipWear, ShinWear, showSock, ThighWear, TorsoTop, UpperSleeve } from './parts/Clothing'

/** Yaw (radians) fighters turn toward the camera during a match, so faces read side-on. */
const MATCH_CHEAT_YAW = 0.32

/**
 * Stylised procedural fighter built from primitives (no external assets).
 * Bone groups follow rig.ts and are ALWAYS mounted (resolveBones needs every one);
 * appearance options only swap the meshes hung inside them (see ./parts).
 * Materials are recoloured in place, so appearance edits never remount the rig.
 */
export function ProceduralCharacter({
  appearance,
  position,
  facing,
  expression = 'neutral',
  phaseOffset = 0,
  fighterIndex,
}: CharacterProps) {
  const mats = useCharacterMaterials(appearance, jerseyNumberFor(appearance.displayName))
  const refs = useMemo<RigRefs>(createRigRefs, [])
  const animator = useMemo(createAnimator, [])
  const visualTime = useRef(0)
  const root = useRef<Group>(null)
  const p = appearance.proportions
  const bw = p.bodyWidth
  const arm = p.armLength

  // Opaque meshes cast and receive shadows (re-run when the outfit changes the mesh set).
  useEffect(() => {
    root.current?.traverse((o) => {
      if ((o as Mesh).isMesh) {
        const transparent = ((o as Mesh).material as Material).transparent
        o.castShadow = !transparent
        o.receiveShadow = !transparent
      }
    })
  }, [appearance])

  // ---- Integration plumbing (owned by integration; keep this block intact) ----
  // Each frame: read the match view (if any) for position/facing/action, then let the animator pose the bones.
  useFrame((_, rawDt) => {
    const bones = resolveBones(refs)
    const r = root.current
    if (!bones || !r) return
    const dt = Math.min(rawDt, 0.1) * getTimeScale()
    visualTime.current += dt
    const view = fighterIndex !== undefined ? getFighterView(fighterIndex) : null
    const targetX = view ? view.x : position[0]
    // In a match, fighters are "cheated" a little toward the camera (+Z), as 2.5D fighting
    // games do, so faces read from the side-on match camera. Purely visual; the sim is 1D.
    const targetYaw = view ? view.facing * (Math.PI / 2 - MATCH_CHEAT_YAW) : facing
    // Sim positions arrive at the tick rate; damp to hide the steps.
    r.position.x = MathUtils.damp(r.position.x, targetX, 18, Math.min(rawDt, 0.1))
    r.rotation.y = targetYaw
    animator.update(bones, {
      t: visualTime.current + phaseOffset,
      dt,
      handedness: appearance.handedness,
      baseExpression: expression,
      fighter: view,
    })
  })
  // ---- end integration plumbing ----

  return (
    <group ref={root} position={position} rotation-y={facing} scale={0.78 * p.height} name={appearance.displayName}>
      <group ref={refs.Hips} name="Hips" position-y={RIG.hipHeight}>
        <HipWear style={appearance.bottomStyle} bw={bw} mats={mats} />

        <Leg refs={refs} side={1} a={appearance} mats={mats} />
        <Leg refs={refs} side={-1} a={appearance} mats={mats} />

        <group ref={refs.Spine} name="Spine" position-y={0.08}>
          <group ref={refs.Chest} name="Chest" position-y={0.22}>
            <TorsoTop style={appearance.topStyle} bw={bw} mats={mats} />

            <Arm refs={refs} side={1} a={appearance} arm={arm} mats={mats} />
            <Arm refs={refs} side={-1} a={appearance} arm={arm} mats={mats} />

            <group ref={refs.Neck} name="Neck" position-y={0.42}>
              <mesh material={mats.skinShade} position-y={0.05}>
                <cylinderGeometry args={[0.085, 0.1, 0.18, 16]} />
              </mesh>
              <group ref={refs.Head} name="Head" position-y={0.1}>
                <group position-y={HEAD_R * p.headSize} scale={p.headSize}>
                  <group scale={FACE_SHAPES_3D[appearance.faceShape].head}>
                    <HeadMeshes refs={refs} a={appearance} mats={mats} />
                  </group>
                </group>
              </group>
            </group>
          </group>
        </group>
      </group>
    </group>
  )
}

/* ------------------------------------------------------------------ */

interface LimbProps {
  refs: RigRefs
  side: 1 | -1
  a: CharacterAppearance
  mats: Mats
}

function Leg({ refs, side, a, mats }: LimbProps) {
  const L = side === 1
  const bw = a.proportions.bodyWidth
  return (
    <group ref={L ? refs.LeftUpLeg : refs.RightUpLeg} name={L ? 'LeftUpLeg' : 'RightUpLeg'} position={[side * 0.15 * bw, -0.02, 0]}>
      <mesh material={mats.skin} geometry={capsule(0.1, RIG.thigh - 0.12)} position-y={-RIG.thigh / 2} />
      <ThighWear style={a.bottomStyle} side={side} mats={mats} />
      <group ref={L ? refs.LeftLeg : refs.RightLeg} name={L ? 'LeftLeg' : 'RightLeg'} position-y={-RIG.thigh}>
        <mesh material={mats.skin} geometry={capsule(0.085, RIG.shin - 0.1)} position-y={-RIG.shin / 2} />
        <ShinWear style={a.bottomStyle} side={side} mats={mats} />
        {/* Sock */}
        {showSock(a.bottomStyle) && (
          <mesh material={mats.shoe} geometry={unitCylinder()} position-y={-RIG.shin + 0.09} scale={[0.09, 0.1, 0.09]} />
        )}
        <group ref={L ? refs.LeftFoot : refs.RightFoot} name={L ? 'LeftFoot' : 'RightFoot'} position-y={-RIG.shin}>
          {/* Chunky cartoon sneaker */}
          <mesh material={mats.shoe} geometry={unitSphere()} position={[0, -0.01, 0.06]} scale={[0.13, 0.09, 0.22]} />
          <mesh material={mats.accent} geometry={unitSphere()} position={[0, -0.055, 0.06]} scale={[0.135, 0.03, 0.225]} />
        </group>
      </group>
    </group>
  )
}

function Arm({ refs, side, a, arm, mats }: LimbProps & { arm: number }) {
  const L = side === 1
  const bw = a.proportions.bodyWidth
  const upper = 0.3 * arm
  const lower = 0.28 * arm
  return (
    <group ref={L ? refs.LeftArm : refs.RightArm} name={L ? 'LeftArm' : 'RightArm'} position={[side * 0.37 * bw, 0.28, 0]}>
      {/* Shoulder ball */}
      <mesh material={mats.skin} geometry={unitSphere()} scale={0.1} />
      <mesh material={mats.skin} geometry={capsule(0.085, upper - 0.1)} position-y={-upper / 2} />
      <UpperSleeve style={a.topStyle} upper={upper} mats={mats} />
      <group ref={L ? refs.LeftForeArm : refs.RightForeArm} name={L ? 'LeftForeArm' : 'RightForeArm'} position-y={-upper}>
        <mesh material={mats.skin} geometry={capsule(0.075, lower - 0.08)} position-y={-lower / 2} />
        <ForeArmWear style={a.topStyle} lower={lower} sweatbands={a.accessories.includes('sweatbands')} mats={mats} />
        <group ref={L ? refs.LeftHand : refs.RightHand} name={L ? 'LeftHand' : 'RightHand'} position-y={-lower}>
          <SlapHand side={side} mats={mats} />
        </group>
      </group>
    </group>
  )
}

const FINGERS = [-0.075, -0.025, 0.025, 0.075]

/** Oversized open palm — the star of the show. */
function SlapHand({ side, mats }: { side: 1 | -1; mats: Mats }) {
  // Deliberately oversized (1.3x) for cartoon readability.
  return (
    <group scale={1.3}>
      <mesh material={mats.skin} geometry={unitSphere()} position-y={-0.1} scale={[0.13, 0.12, 0.055]} />
      {FINGERS.map((x, i) => (
        <mesh key={i} material={mats.skin} geometry={capsule(0.03, 0.11 - Math.abs(x) * 0.25)} position={[x * 1.1, -0.24 + Math.abs(x) * 0.5, 0]} rotation-z={-x * 1.2} />
      ))}
      {/* Thumb points toward the body's centre line */}
      <mesh material={mats.skin} geometry={capsule(0.032, 0.08)} position={[-side * 0.12, -0.09, 0.02]} rotation-z={-side * 0.9} />
    </group>
  )
}

/* ------------------------------------------------------------------ */

function HeadMeshes({ refs, a, mats }: { refs: RigRefs; a: CharacterAppearance; mats: Mats }) {
  const hat: Hat = a.accessories.includes('cap') ? 'cap' : a.accessories.includes('bandana') ? 'bandana' : null
  return (
    <>
      <FaceMeshes refs={refs} a={a} mats={mats} />
      <Hair style={a.hairStyle} mats={mats} hat={hat} />
      <HeadAccessories accessories={a.accessories} hairStyle={a.hairStyle} mats={mats} />
    </>
  )
}
