/**
 * Head + face: skull, jaw, ears, eyes, brows, nose, blush, mouth and freckles.
 * The eye / look / brow / mouth groups are rig "bones" (see rig.ts) and are always mounted;
 * the animator moves them every frame, so option-driven offsets live on their children.
 */
import type { BrowStyle, CharacterAppearance, FaceShape } from '@slap/shared'
import type { RigRefs } from '../rig'
import type { Mats } from './materials'
import { capsule, frecklesGeometry, HEAD_R, unitSphere, unitSphereLo } from './geometry'

/** Whole-head scale per face shape, plus jaw mass placement/scale. */
export const FACE_SHAPES_3D: Record<FaceShape, { head: [number, number, number]; jaw: [number, number, number]; jawY: number; jawZ: number }> = {
  round: { head: [1, 1, 1], jaw: [0.9, 0.7, 0.85], jawY: -0.12, jawZ: 0.05 },
  oval: { head: [0.93, 1.08, 0.96], jaw: [0.86, 0.72, 0.85], jawY: -0.12, jawZ: 0.05 },
  square: { head: [1.07, 0.96, 1.02], jaw: [1.0, 0.68, 0.88], jawY: -0.12, jawZ: 0.05 },
  heart: { head: [1.04, 1.0, 0.98], jaw: [0.68, 0.74, 0.8], jawY: -0.15, jawZ: 0.08 },
  long: { head: [0.9, 1.14, 0.97], jaw: [0.84, 0.86, 0.86], jawY: -0.16, jawZ: 0.05 },
}

const BROWS: Record<BrowStyle, { r: number; len: number; sy: number }> = {
  classic: { r: 0.022, len: 0.1, sy: 1 },
  thick: { r: 0.03, len: 0.11, sy: 1.15 },
  thin: { r: 0.012, len: 0.11, sy: 1 },
}

export function FaceMeshes({ refs, a, mats }: { refs: RigRefs; a: CharacterAppearance; mats: Mats }) {
  const R = HEAD_R
  const shape = FACE_SHAPES_3D[a.faceShape]
  const brow = BROWS[a.browStyle]
  const S = unitSphere()
  return (
    <>
      <mesh material={mats.skin} geometry={S} scale={R} />
      {/* Jaw / cheek mass gives a less perfectly spherical silhouette */}
      <mesh material={mats.skin} geometry={S} position={[0, shape.jawY, shape.jawZ]} scale={[R * 0.82 * shape.jaw[0], R * 0.82 * shape.jaw[1], R * 0.82 * shape.jaw[2]]} />
      {/* Ears */}
      {[1, -1].map((s) => (
        <mesh key={s} material={mats.skinShade} geometry={S} position={[s * R * 0.97, -0.01, -0.01]} scale={[0.45 * 0.075, 0.075, 0.75 * 0.075]} />
      ))}

      {/* Eyes: white + iris + pupil + glint. Eye group scales on Y to blink. */}
      {([1, -1] as const).map((s) => (
        <group key={s} ref={s === 1 ? refs.LeftEye : refs.RightEye} position={[s * 0.125, 0.045, 0.285]} rotation-y={s * 0.32}>
          <mesh material={mats.eyeWhite} geometry={S} scale={[0.085, 0.085 * 1.15, 0.085 * 0.8]} />
          <group ref={s === 1 ? refs.LeftLook : refs.RightLook}>
            <mesh material={mats.iris} geometry={S} position-z={0.062} scale={[0.048, 0.048 * 1.1, 0.048 * 0.45]} />
            <mesh material={mats.pupil} geometry={S} position-z={0.078} scale={[0.026, 0.026 * 1.1, 0.026 * 0.4]} />
            <mesh material={mats.glint} geometry={unitSphereLo()} position={[0.017, 0.022, 0.086]} scale={0.011} />
          </group>
        </group>
      ))}

      {/* Brows (bone groups; style only changes the child mesh) */}
      {([1, -1] as const).map((s) => (
        <group key={s} ref={s === 1 ? refs.LeftBrow : refs.RightBrow} position={[s * 0.13, 0.165, 0.315]} rotation-y={s * 0.3}>
          <mesh material={mats.brow} geometry={capsule(brow.r, brow.len)} rotation-z={Math.PI / 2} scale={[brow.sy, 1, 0.8]} />
        </group>
      ))}

      {/* Nose */}
      <mesh material={mats.skinShade} geometry={S} position={[0, -0.04, 0.355]} scale={[0.055 * 1.1, 0.055 * 0.9, 0.055 * 0.9]} />
      {/* Blush */}
      {[1, -1].map((s) => (
        <mesh key={s} material={mats.blush} geometry={S} position={[s * 0.2, -0.075, 0.285]} rotation-y={s * 0.6} scale={[0.06, 0.036, 0.018]} />
      ))}
      {a.accessories.includes('freckles') && <mesh material={mats.freckle} geometry={frecklesGeometry()} />}

      {/* Mouth variants, toggled by expression */}
      <group position={[0, -0.14, 0.325]} rotation-x={0.45}>
        <group ref={refs.MouthSmile}>
          <mesh material={mats.mouth}>
            <torusGeometry args={[0.085, 0.02, 8, 24, Math.PI]} />
          </mesh>
        </group>
        <group ref={refs.MouthFrown} visible={false} position-y={-0.04}>
          <mesh material={mats.mouth} scale={[0.8, 0.7, 1]}>
            <torusGeometry args={[0.085, 0.02, 8, 24, Math.PI]} />
          </mesh>
        </group>
        <group ref={refs.MouthOpen} visible={false} position-y={-0.02}>
          <mesh material={mats.mouth} geometry={S} scale={[0.07 * 0.8, 0.07 * 1.1, 0.07 * 0.4]} />
        </group>
      </group>
    </>
  )
}
