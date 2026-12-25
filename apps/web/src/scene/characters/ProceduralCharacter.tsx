import { useLayoutEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { MathUtils, type Group } from 'three'
import type { CharacterProps } from './types'
import { createRigRefs, resolveBones, RIG, type RigRefs } from './rig'
import { createAnimator } from './animation'
import { getFighterView } from '../../game/matchView'
import { getTimeScale } from '../camera/cameraFx'
import { useCharacterMaterials } from './parts/materials'
import { jerseyNumberFor } from './parts/textures'
import { FaceMeshes } from './parts/Face'
import { FACE_SHAPES_3D, HEAD_LIFT, HEAD_SCALE } from './parts/headFields'
import { acquireFigure, createFigure, figureKey, releaseFigure, retainFigure } from './parts/figure'
import { useGameStore } from '../../state/gameStore'

/** Yaw (radians) fighters turn toward the camera during a match, so faces read side-on. */
const MATCH_CHEAT_YAW = 0.32

/**
 * Stylised procedural fighter (no external assets). The bone groups below follow rig.ts and are
 * ALWAYS mounted; they hold no body meshes. The body, clothes, hair and hat are one sculpted mesh
 * skinned to those groups (parts/figure.ts), so limbs bend smoothly. Colours and proportions are
 * updated in place; only the moving face parts are separate meshes (parts/Face.tsx).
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

  // ---- Sculpted figure: one skinned mesh (plus ink outline on High and the jersey number). ----
  const low = useGameStore((s) => s.quality === 'low')
  const key = figureKey(appearance, low)
  const geometry = useMemo(() => acquireFigure(appearance, low), [key]) // eslint-disable-line react-hooks/exhaustive-deps
  const figure = useMemo(() => createFigure(geometry, mats.toon, mats.ink, mats.number), [mats]) // eslint-disable-line react-hooks/exhaustive-deps
  useLayoutEffect(() => {
    figure.mesh.geometry = figure.outline.geometry = geometry
    retainFigure(key)
    return () => releaseFigure(key)
  }, [figure, geometry, key])
  useLayoutEffect(() => {
    const bones = resolveBones(refs)
    if (bones) figure.bind(bones, appearance)
    return () => figure.dispose()
  }, [figure, refs]) // eslint-disable-line react-hooks/exhaustive-deps
  useLayoutEffect(() => figure.setProportions(appearance), [figure, appearance])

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
    // games do, so faces read from the side-on match camera. Purely visual.
    const targetYaw = view ? view.facing * (Math.PI / 2 - MATCH_CHEAT_YAW) : facing
    // Sim positions arrive at the tick rate; damp to hide the steps.
    const step = Math.min(rawDt, 0.1)
    r.position.x = MathUtils.damp(r.position.x, targetX, 18, step)
    r.position.y = MathUtils.damp(r.position.y, position[1] + (view ? view.y : 0), 28, step)
    // Turning around after a jump-over passes through "facing the camera", never the back.
    r.rotation.y = view ? MathUtils.damp(r.rotation.y, targetYaw, 16, step) : targetYaw
    animator.update(bones, {
      t: visualTime.current + phaseOffset,
      dt,
      handedness: appearance.handedness,
      index: fighterIndex ?? null,
      rootScale: r.scale.x,
      baseExpression: expression,
      fighter: view,
    })
  })
  // ---- end integration plumbing ----

  const limbs = [1, -1] as const
  return (
    <group ref={root} position={position} rotation-y={facing} scale={0.78 * p.height} name={appearance.displayName}>
      <group ref={refs.Hips} name="Hips" position-y={RIG.hipHeight}>
        {limbs.map((s) => {
          const L = s === 1
          return (
            <group key={s} ref={L ? refs.LeftUpLeg : refs.RightUpLeg} name={L ? 'LeftUpLeg' : 'RightUpLeg'} position={[s * 0.15 * bw, -0.02, 0]}>
              <group ref={L ? refs.LeftLeg : refs.RightLeg} name={L ? 'LeftLeg' : 'RightLeg'} position-y={-RIG.thigh}>
                <group ref={L ? refs.LeftFoot : refs.RightFoot} name={L ? 'LeftFoot' : 'RightFoot'} position-y={-RIG.shin} />
              </group>
            </group>
          )
        })}

        <group ref={refs.Spine} name="Spine" position-y={0.08}>
          <group ref={refs.Chest} name="Chest" position-y={0.22}>
            {limbs.map((s) => {
              const L = s === 1
              return (
                <group key={s} ref={L ? refs.LeftArm : refs.RightArm} name={L ? 'LeftArm' : 'RightArm'} position={[s * 0.37 * bw, 0.28, 0]}>
                  <group ref={L ? refs.LeftForeArm : refs.RightForeArm} name={L ? 'LeftForeArm' : 'RightForeArm'} position-y={-0.3 * arm}>
                    <group ref={L ? refs.LeftHand : refs.RightHand} name={L ? 'LeftHand' : 'RightHand'} position-y={-0.28 * arm} />
                  </group>
                </group>
              )
            })}

            <group ref={refs.Neck} name="Neck" position-y={0.42}>
              <group ref={refs.Head} name="Head" position-y={0.1}>
                <group position-y={HEAD_LIFT * p.headSize} scale={HEAD_SCALE * p.headSize}>
                  <group scale={FACE_SHAPES_3D[appearance.faceShape].head}>
                    <FaceMeshes refs={refs} a={appearance} mats={mats} />
                  </group>
                </group>
              </group>
            </group>
          </group>
        </group>
      </group>

      {/* After the bones, so their matrices are current when the skin reads them. */}
      <primitive object={figure.mesh} />
      {!low && <primitive object={figure.outline} />}
      {appearance.topStyle === 'jersey' && <primitive object={figure.decal} />}
    </group>
  )
}
