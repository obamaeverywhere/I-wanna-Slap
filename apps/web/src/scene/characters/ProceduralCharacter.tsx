import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { Color, MeshPhysicalMaterial, MeshStandardMaterial, type Group, type Mesh } from 'three'
import type { CharacterAppearance, CharacterProps, FaceShape, HairStyle } from './types'
import { createRigRefs, resolveBones, RIG, type RigRefs } from './rig'
import { createIdleState, updateIdle } from './idleAnimation'

/** Head radius before the headSize multiplier. */
const HEAD_R = 0.36

/** Builds the material set for a character. Shared across all of its meshes. */
function useCharacterMaterials(a: CharacterAppearance) {
  const mats = useMemo(() => {
    const skin = new MeshPhysicalMaterial({
      color: a.skinTone,
      roughness: 0.55,
      sheen: 0.4,
      sheenRoughness: 0.6,
      sheenColor: new Color(a.skinTone).offsetHSL(0, 0.1, 0.15),
    })
    const skinShade = new MeshStandardMaterial({
      color: new Color(a.skinTone).offsetHSL(0.01, 0.05, -0.06),
      roughness: 0.55,
    })
    return {
      skin,
      skinShade,
      blush: new MeshStandardMaterial({ color: '#ff6b7f', roughness: 0.6, transparent: true, opacity: 0.35 }),
      hair: new MeshPhysicalMaterial({ color: a.hairColor, roughness: 0.45, sheen: 1, sheenColor: new Color(a.hairColor).offsetHSL(0, 0, 0.25) }),
      top: new MeshStandardMaterial({ color: a.topColor, roughness: 0.7 }),
      bottom: new MeshStandardMaterial({ color: a.bottomColor, roughness: 0.65 }),
      shoe: new MeshPhysicalMaterial({ color: a.shoeColor, roughness: 0.35, clearcoat: 0.6 }),
      accent: new MeshStandardMaterial({ color: a.accentColor, roughness: 0.5 }),
      eyeWhite: new MeshPhysicalMaterial({ color: '#fbfaf6', roughness: 0.08, clearcoat: 1 }),
      iris: new MeshPhysicalMaterial({ color: a.eyeColor, roughness: 0.15, clearcoat: 1 }),
      pupil: new MeshStandardMaterial({ color: '#0b0710', roughness: 0.1 }),
      glint: new MeshStandardMaterial({ color: '#ffffff', emissive: '#ffffff', emissiveIntensity: 2 }),
      mouth: new MeshStandardMaterial({ color: '#4a1420', roughness: 0.5 }),
      brow: new MeshStandardMaterial({ color: new Color(a.hairColor).offsetHSL(0, 0, -0.12), roughness: 0.7 }),
      gold: new MeshPhysicalMaterial({ color: '#ffc94a', metalness: 1, roughness: 0.25 }),
    }
  }, [a])

  useEffect(() => () => Object.values(mats).forEach((m) => m.dispose()), [mats])
  return mats
}

type Mats = ReturnType<typeof useCharacterMaterials>

const FACE_SCALE: Record<FaceShape, [number, number, number]> = {
  round: [1, 1, 1],
  oval: [0.93, 1.08, 0.96],
  square: [1.07, 0.96, 1.02],
}

export function ProceduralCharacter({
  appearance,
  position,
  facing,
  expression = 'neutral',
  phaseOffset = 0,
}: CharacterProps) {
  const mats = useCharacterMaterials(appearance)
  const refs = useMemo<RigRefs>(createRigRefs, [])
  const idle = useMemo(createIdleState, [])
  const root = useRef<Group>(null)
  const p = appearance.proportions
  const bw = p.bodyWidth
  const arm = p.armLength

  // All meshes cast and receive shadows.
  useEffect(() => {
    root.current?.traverse((o) => {
      if ((o as Mesh).isMesh) {
        o.castShadow = true
        o.receiveShadow = true
      }
    })
  }, [appearance])

  useFrame((state, dt) => {
    const bones = resolveBones(refs)
    if (!bones) return
    updateIdle(bones, idle, state.clock.elapsedTime + phaseOffset, Math.min(dt, 0.1), appearance.handedness, expression)
  })

  return (
    <group ref={root} position={position} rotation-y={facing} scale={0.78 * p.height} name={appearance.displayName}>
      <group ref={refs.Hips} name="Hips" position-y={RIG.hipHeight}>
        {/* Shorts + belt */}
        <mesh material={mats.bottom} position-y={-0.04}>
          <cylinderGeometry args={[0.255 * bw, 0.265 * bw, 0.26, 24]} />
        </mesh>
        <mesh material={mats.accent} position-y={0.1} rotation-x={Math.PI / 2} scale={[bw, 0.78, 1]}>
          <torusGeometry args={[0.275, 0.035, 10, 32]} />
        </mesh>

        <Leg refs={refs} side={1} bw={bw} mats={mats} />
        <Leg refs={refs} side={-1} bw={bw} mats={mats} />

        <group ref={refs.Spine} name="Spine" position-y={0.08}>
          <group ref={refs.Chest} name="Chest" position-y={0.22}>
            {/* Torso */}
            <mesh material={mats.top} scale={[bw, 1, 0.8]}>
              <capsuleGeometry args={[0.3, 0.32, 8, 24]} />
            </mesh>
            {/* Tank-top neckline (skin showing) */}
            <mesh material={mats.skin} position={[0, 0.36, 0.07]} scale={[bw * 0.75, 0.5, 0.6]}>
              <sphereGeometry args={[0.2, 20, 12]} />
            </mesh>

            <Arm refs={refs} side={1} bw={bw} arm={arm} mats={mats} />
            <Arm refs={refs} side={-1} bw={bw} arm={arm} mats={mats} />

            <group ref={refs.Neck} name="Neck" position-y={0.42}>
              <mesh material={mats.skinShade} position-y={0.05}>
                <cylinderGeometry args={[0.085, 0.1, 0.18, 16]} />
              </mesh>
              <group ref={refs.Head} name="Head" position-y={0.1}>
                <group position-y={HEAD_R * p.headSize} scale={p.headSize}>
                  <group scale={FACE_SCALE[appearance.faceShape]}>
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
  bw: number
  mats: Mats
}

function Leg({ refs, side, bw, mats }: LimbProps) {
  const L = side === 1
  return (
    <group ref={L ? refs.LeftUpLeg : refs.RightUpLeg} name={L ? 'LeftUpLeg' : 'RightUpLeg'} position={[side * 0.15 * bw, -0.02, 0]}>
      <mesh material={mats.skin} position-y={-RIG.thigh / 2}>
        <capsuleGeometry args={[0.1, RIG.thigh - 0.12, 6, 16]} />
      </mesh>
      {/* Shorts leg */}
      <mesh material={mats.bottom} position-y={-0.09}>
        <cylinderGeometry args={[0.125, 0.13, 0.18, 16]} />
      </mesh>
      <group ref={L ? refs.LeftLeg : refs.RightLeg} name={L ? 'LeftLeg' : 'RightLeg'} position-y={-RIG.thigh}>
        <mesh material={mats.skin} position-y={-RIG.shin / 2}>
          <capsuleGeometry args={[0.085, RIG.shin - 0.1, 6, 16]} />
        </mesh>
        {/* Sock */}
        <mesh material={mats.shoe} position-y={-RIG.shin + 0.09}>
          <cylinderGeometry args={[0.09, 0.085, 0.1, 16]} />
        </mesh>
        <group ref={L ? refs.LeftFoot : refs.RightFoot} name={L ? 'LeftFoot' : 'RightFoot'} position-y={-RIG.shin}>
          {/* Chunky cartoon sneaker */}
          <mesh material={mats.shoe} position={[0, -0.01, 0.06]} scale={[0.13, 0.09, 0.22]}>
            <sphereGeometry args={[1, 24, 16]} />
          </mesh>
          <mesh material={mats.accent} position={[0, -0.055, 0.06]} scale={[0.135, 0.03, 0.225]}>
            <sphereGeometry args={[1, 24, 8]} />
          </mesh>
        </group>
      </group>
    </group>
  )
}

function Arm({ refs, side, bw, arm, mats }: LimbProps & { arm: number }) {
  const L = side === 1
  const upper = 0.3 * arm
  const lower = 0.28 * arm
  return (
    <group ref={L ? refs.LeftArm : refs.RightArm} name={L ? 'LeftArm' : 'RightArm'} position={[side * 0.37 * bw, 0.28, 0]}>
      {/* Shoulder ball */}
      <mesh material={mats.skin}>
        <sphereGeometry args={[0.1, 16, 12]} />
      </mesh>
      <mesh material={mats.skin} position-y={-upper / 2}>
        <capsuleGeometry args={[0.085, upper - 0.1, 6, 16]} />
      </mesh>
      <group ref={L ? refs.LeftForeArm : refs.RightForeArm} name={L ? 'LeftForeArm' : 'RightForeArm'} position-y={-upper}>
        <mesh material={mats.skin} position-y={-lower / 2}>
          <capsuleGeometry args={[0.075, lower - 0.08, 6, 16]} />
        </mesh>
        {/* Wristband */}
        <mesh material={mats.accent} position-y={-lower + 0.04}>
          <cylinderGeometry args={[0.088, 0.088, 0.08, 16]} />
        </mesh>
        <group ref={L ? refs.LeftHand : refs.RightHand} name={L ? 'LeftHand' : 'RightHand'} position-y={-lower}>
          <SlapHand side={side} mats={mats} />
        </group>
      </group>
    </group>
  )
}

/** Oversized open palm — the star of the show. */
function SlapHand({ side, mats }: { side: 1 | -1; mats: Mats }) {
  const fingers = [-0.075, -0.025, 0.025, 0.075]
  // Deliberately oversized (1.3x) for cartoon readability.
  return (
    <group scale={1.3}>
      <mesh material={mats.skin} position-y={-0.1} scale={[0.13, 0.12, 0.055]}>
        <sphereGeometry args={[1, 20, 14]} />
      </mesh>
      {fingers.map((x, i) => (
        <mesh key={i} material={mats.skin} position={[x * 1.1, -0.24 + Math.abs(x) * 0.5, 0]} rotation-z={-x * 1.2}>
          <capsuleGeometry args={[0.03, 0.11 - Math.abs(x) * 0.25, 4, 10]} />
        </mesh>
      ))}
      {/* Thumb points toward the body's centre line */}
      <mesh material={mats.skin} position={[-side * 0.12, -0.09, 0.02]} rotation-z={-side * 0.9}>
        <capsuleGeometry args={[0.032, 0.08, 4, 10]} />
      </mesh>
    </group>
  )
}

/* ------------------------------------------------------------------ */

function HeadMeshes({ refs, a, mats }: { refs: RigRefs; a: CharacterAppearance; mats: Mats }) {
  const R = HEAD_R
  return (
    <>
      <mesh material={mats.skin}>
        <sphereGeometry args={[R, 48, 32]} />
      </mesh>
      {/* Jaw / cheek mass gives a less perfectly spherical silhouette */}
      <mesh material={mats.skin} position={[0, -0.12, 0.05]} scale={[0.9, 0.7, 0.85]}>
        <sphereGeometry args={[R * 0.82, 32, 20]} />
      </mesh>
      {/* Ears */}
      {[1, -1].map((s) => (
        <mesh key={s} material={mats.skinShade} position={[s * R * 0.97, -0.01, -0.01]} scale={[0.45, 1, 0.75]}>
          <sphereGeometry args={[0.075, 16, 12]} />
        </mesh>
      ))}

      {/* Eyes: white + iris + pupil + glint. Eye group scales on Y to blink. */}
      {([1, -1] as const).map((s) => (
        <group key={s} ref={s === 1 ? refs.LeftEye : refs.RightEye} position={[s * 0.125, 0.045, 0.285]} rotation-y={s * 0.32}>
          <mesh material={mats.eyeWhite} scale={[1, 1.15, 0.8]}>
            <sphereGeometry args={[0.085, 24, 16]} />
          </mesh>
          <group ref={s === 1 ? refs.LeftLook : refs.RightLook}>
            <mesh material={mats.iris} position-z={0.062} scale={[1, 1.1, 0.45]}>
              <sphereGeometry args={[0.048, 20, 14]} />
            </mesh>
            <mesh material={mats.pupil} position-z={0.078} scale={[1, 1.1, 0.4]}>
              <sphereGeometry args={[0.026, 16, 10]} />
            </mesh>
            <mesh material={mats.glint} position={[0.017, 0.022, 0.086]}>
              <sphereGeometry args={[0.011, 8, 6]} />
            </mesh>
          </group>
        </group>
      ))}

      {/* Brows */}
      {([1, -1] as const).map((s) => (
        <group key={s} ref={s === 1 ? refs.LeftBrow : refs.RightBrow} position={[s * 0.13, 0.165, 0.315]} rotation-y={s * 0.3}>
          <mesh material={mats.brow} rotation-z={Math.PI / 2}>
            <capsuleGeometry args={[0.022, 0.1, 4, 8]} />
          </mesh>
        </group>
      ))}

      {/* Nose */}
      <mesh material={mats.skinShade} position={[0, -0.04, 0.355]} scale={[1.1, 0.9, 0.9]}>
        <sphereGeometry args={[0.055, 20, 14]} />
      </mesh>
      {/* Blush */}
      {[1, -1].map((s) => (
        <mesh key={s} material={mats.blush} position={[s * 0.2, -0.075, 0.285]} rotation-y={s * 0.6} scale={[1, 0.6, 0.3]}>
          <sphereGeometry args={[0.06, 16, 10]} />
        </mesh>
      ))}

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
          <mesh material={mats.mouth} scale={[0.8, 1.1, 0.4]}>
            <sphereGeometry args={[0.07, 20, 14]} />
          </mesh>
        </group>
      </group>

      <Hair style={a.hairStyle} mats={mats} />
      {a.accessories.includes('headband') && (
        <mesh material={mats.accent} position-y={0.12} rotation-x={Math.PI / 2 - 0.25}>
          <torusGeometry args={[R * 0.97, 0.035, 10, 40]} />
        </mesh>
      )}
      {a.accessories.includes('mustache') && (
        <group position={[0, -0.1, 0.335]}>
          {[1, -1].map((s) => (
            <mesh key={s} material={mats.hair} position-x={s * 0.065} rotation-z={s * 1.25} rotation-y={s * 0.45} scale={[1, 1, 0.55]}>
              <capsuleGeometry args={[0.035, 0.09, 6, 12]} />
            </mesh>
          ))}
        </group>
      )}
      {a.accessories.includes('hoopEarrings') &&
        [1, -1].map((s) => (
          <mesh key={s} material={mats.gold} position={[s * R * 0.98, -0.1, 0]} rotation-y={Math.PI / 2}>
            <torusGeometry args={[0.045, 0.009, 8, 24]} />
          </mesh>
        ))}
    </>
  )
}

function Hair({ style, mats }: { style: HairStyle; mats: Mats }) {
  const R = HEAD_R
  // Skull cap: a partial sphere tilted back so the forehead stays visible.
  const cap = (thetaLen: number, tilt: number, r = R * 1.04) => (
    <mesh material={mats.hair} rotation-x={-tilt}>
      <sphereGeometry args={[r, 40, 24, 0, Math.PI * 2, 0, thetaLen]} />
    </mesh>
  )

  switch (style) {
    case 'bald':
      return null
    case 'spiky': {
      const spikes: [number, number, number][] = [
        [0, 0.15, 0.0],
        [0.45, -0.1, 0.4],
        [-0.45, -0.1, -0.4],
        [0.2, 0.55, 0.15],
        [-0.2, 0.55, -0.15],
        [0.5, -0.5, 0.6],
        [-0.5, -0.5, -0.6],
        [0, -0.6, 0],
      ]
      return (
        <group>
          {cap(Math.PI * 0.42, 0.35)}
          {spikes.map(([rz, rx], i) => (
            <group key={i} rotation={[rx - 0.25, 0, rz]}>
              <mesh material={mats.hair} position-y={R * 1.05}>
                <coneGeometry args={[0.1, 0.24, 12]} />
              </mesh>
            </group>
          ))}
        </group>
      )
    }
    case 'mohawk':
      return (
        <group>
          {cap(Math.PI * 0.3, 0.3, R * 1.01)}
          {[-0.5, -0.2, 0.1, 0.4, 0.7].map((rx, i) => (
            <group key={i} rotation-x={rx - 0.2}>
              <mesh material={mats.hair} position-y={R * 1.08} scale={[0.35, 1, 1]}>
                <coneGeometry args={[0.1, 0.26, 10]} />
              </mesh>
            </group>
          ))}
        </group>
      )
    case 'bun':
      return (
        <group>
          {cap(Math.PI * 0.5, 0.55)}
          {/* Swept fringe */}
          <mesh material={mats.hair} position={[0.08, 0.24, 0.2]} rotation={[0.6, 0, -0.5]} scale={[1.3, 0.55, 0.7]}>
            <sphereGeometry args={[0.13, 20, 12]} />
          </mesh>
          <mesh material={mats.hair} position={[0, 0.34, -0.17]}>
            <sphereGeometry args={[0.15, 24, 16]} />
          </mesh>
          <mesh material={mats.hair} position={[0, 0.27, -0.12]} rotation-x={0.9}>
            <torusGeometry args={[0.1, 0.025, 8, 20]} />
          </mesh>
        </group>
      )
    case 'bob':
      return (
        <group>
          {cap(Math.PI * 0.62, 0.6, R * 1.08)}
          <mesh material={mats.hair} position={[0, 0.2, 0.18]} rotation-x={0.4} scale={[1.6, 0.5, 0.8]}>
            <sphereGeometry args={[0.15, 20, 12]} />
          </mesh>
        </group>
      )
  }
}
