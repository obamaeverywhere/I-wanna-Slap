/**
 * Moving parts of the face: eyes, brows and mouths. (The skull, ears and nose are part of the
 * sculpted figure.) The eye / look / brow / mouth groups are rig "bones" and always mounted; the
 * animator moves them every frame:
 *  - eye group scale.y = eyelid opening and look group position = pupil offset. Both are read by
 *    the eye shader, which closes real eyelids instead of squashing the eyeball.
 *  - brow rotation also slants the eyelid, so anger and worry read in the eyes.
 */
import { useMemo } from 'react'
import type { Group } from 'three'
import type { CharacterAppearance } from '@slap/shared'
import type { RigRefs } from '../rig'
import type { EyeUniforms, Mats } from './materials'
import { browGeometry, EYE, eyeGeometry, lensGeometry, mouthAnchor, mouthGeometry } from './figure'
import { mouthAtlas } from './textures'

const [RX, RY, RZ] = EYE.r

/** Copies the eye bones into the eye shader just before the eye is drawn. */
function feedEye(u: EyeUniforms, eye: Group | null, look: Group | null, brow: Group | null, side: 1 | -1) {
  if (!eye || !look || !brow) return
  const lid = eye.scale.y
  u.uLid.value = lid
  // Inward bias keeps the gaze converging on the opponent instead of drifting wall-eyed.
  u.uLook.value.set(look.position.x / RX - side * 0.13, look.position.y / RY - 0.02)
  u.uTilt.value = Math.max(-0.3, Math.min(0.3, brow.rotation.z * 0.42))
}

export function FaceMeshes({ refs, a, mats }: { refs: RigRefs; a: CharacterAppearance; mats: Mats }) {
  const mouth = mouthAnchor(a.faceShape)
  useMemo(() => {
    mats.mouth.map = mouthAtlas()
  }, [mats])
  return (
    <>
      {([1, -1] as const).map((s) => {
        const L = s === 1
        const eye = L ? refs.LeftEye : refs.RightEye
        const look = L ? refs.LeftLook : refs.RightLook
        const brow = L ? refs.LeftBrow : refs.RightBrow
        return (
          <group key={s}>
            <group ref={eye}>
              <group ref={look} />
            </group>
            <mesh
              material={L ? mats.eyeMatL : mats.eyeMatR}
              geometry={eyeGeometry()}
              position={[s * EYE.x, EYE.y, EYE.z]}
              rotation-y={s * EYE.yaw}
              scale={[RX, RY, RZ]}
              receiveShadow
              onBeforeRender={() => feedEye(L ? mats.eyeL : mats.eyeR, eye.current, look.current, brow.current, s)}
            />
            {/* Brows: the sculpt's +x end is the outer, tapering one (mirrored on the right). */}
            <group ref={brow} position={[s * 0.126, 0.165, 0.318]} rotation-y={s * 0.24}>
              <mesh material={mats.toon} geometry={browGeometry(a.browStyle)} scale-x={s} position-y={a.accessories.includes('cap') ? 0 : 0.014} castShadow />
            </group>
          </group>
        )
      })}

      {/* Mouths, toggled by expression. The animator turns the smile upside down (its rest is PI), so it is flipped back here. */}
      <group position={[mouth[0], mouth[1], mouth[2]]}>
        <group ref={refs.MouthSmile}>
          <mesh material={mats.mouth} geometry={mouthGeometry(a.faceShape, 'smile')} rotation-z={Math.PI} renderOrder={2} />
        </group>
        <group ref={refs.MouthFrown} visible={false}>
          <mesh material={mats.mouth} geometry={mouthGeometry(a.faceShape, 'frown')} renderOrder={2} />
        </group>
        <group ref={refs.MouthOpen} visible={false}>
          <mesh material={mats.mouth} geometry={mouthGeometry(a.faceShape, 'open')} renderOrder={2} />
        </group>
      </group>

      {a.accessories.includes('glasses') &&
        ([1, -1] as const).map((s) => (
          <mesh key={s} material={mats.lens} geometry={lensGeometry()} position={[s * 0.128, 0.04, 0.372]} rotation-y={s * 0.24} scale={[0.11, 0.11, 0.014]} renderOrder={3} />
        ))}
    </>
  )
}
