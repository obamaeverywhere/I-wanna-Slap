/**
 * Hair styles. Lives inside the head's face-shape group (head-local units, face toward +Z).
 * When a hat (cap / bandana) is worn, tall styles collapse to what would peek out from under it.
 */
import type { HairStyle } from '@slap/shared'
import type { Mats } from './materials'
import {
  afroGeometry,
  capsule,
  curlyGeometry,
  HEAD_R,
  longHairGeometry,
  ponytailGeometry,
  sphereCap,
  torus,
  unitSphere,
} from './geometry'

export type Hat = 'cap' | 'bandana' | null

/** The bob's rolled hem runs round the back and sides only (never across the face). */
const BOB_HEM_ARC = Math.PI * 0.95

/** How big a hat must be (relative to HEAD_R) and how high it sits to clear each style. */
export const HAT_FIT: Record<HairStyle, { scale: number; lift: number }> = {
  bald: { scale: 1.06, lift: 0 },
  buzz: { scale: 1.07, lift: 0 },
  spiky: { scale: 1.08, lift: 0.01 },
  mohawk: { scale: 1.07, lift: 0 },
  quiff: { scale: 1.08, lift: 0.01 },
  bun: { scale: 1.1, lift: 0.01 },
  bob: { scale: 1.12, lift: 0.01 },
  long: { scale: 1.1, lift: 0.01 },
  ponytail: { scale: 1.1, lift: 0.01 },
  curly: { scale: 1.2, lift: 0.03 },
  afro: { scale: 1.12, lift: 0.36 },
}

/** Skull cap: a partial sphere tilted back so the forehead stays visible. */
function Cap({ mats, theta, tilt, r = HEAD_R * 1.04, start = 0, sheet = false }: { mats: Mats; theta: number; tilt: number; r?: number; start?: number; sheet?: boolean }) {
  return <mesh material={sheet ? mats.hairSheet : mats.hair} geometry={sphereCap(start, theta)} rotation-x={-tilt} scale={r} />
}

/** Short hair peeking out under a hat at the sides and back. */
function UnderHat({ mats }: { mats: Mats }) {
  return <Cap mats={mats} theta={Math.PI * 0.18} start={Math.PI * 0.36} tilt={0.35} r={HEAD_R * 1.025} sheet />
}

export function Hair({ style, mats, hat }: { style: HairStyle; mats: Mats; hat: Hat }) {
  const R = HEAD_R
  const S = unitSphere()

  switch (style) {
    case 'bald':
      return null
    case 'buzz':
      return hat ? <UnderHat mats={mats} /> : <Cap mats={mats} theta={Math.PI * 0.47} tilt={0.33} r={R * 1.012} />
    case 'spiky': {
      if (hat) return <UnderHat mats={mats} />
      const spikes: [number, number][] = [
        [0, 0.15],
        [0.45, -0.1],
        [-0.45, -0.1],
        [0.2, 0.55],
        [-0.2, 0.55],
        [0.5, -0.5],
        [-0.5, -0.5],
        [0, -0.6],
      ]
      return (
        <group>
          <Cap mats={mats} theta={Math.PI * 0.42} tilt={0.35} />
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
      if (hat) return <UnderHat mats={mats} />
      return (
        <group>
          <Cap mats={mats} theta={Math.PI * 0.3} tilt={0.3} r={R * 1.01} />
          {[-0.5, -0.2, 0.1, 0.4, 0.7].map((rx, i) => (
            <group key={i} rotation-x={rx - 0.2}>
              <mesh material={mats.hair} position-y={R * 1.08} scale={[0.35, 1, 1]}>
                <coneGeometry args={[0.1, 0.26, 10]} />
              </mesh>
            </group>
          ))}
        </group>
      )
    case 'quiff':
      if (hat) return <UnderHat mats={mats} />
      return (
        <group>
          <Cap mats={mats} theta={Math.PI * 0.44} tilt={0.3} r={R * 1.025} />
          {/* Swept-up pompadour */}
          <mesh material={mats.hair} geometry={S} position={[0.0, 0.3, 0.12]} rotation={[-0.55, 0, 0.12]} scale={[0.25, 0.13, 0.22]} />
          <mesh material={mats.hair} geometry={S} position={[0.03, 0.37, 0.2]} rotation={[-0.9, 0, 0.2]} scale={[0.19, 0.1, 0.13]} />
          <mesh material={mats.hair} geometry={S} position={[-0.02, 0.27, -0.05]} rotation={[0.2, 0, 0]} scale={[0.27, 0.12, 0.25]} />
        </group>
      )
    case 'bun':
      return (
        <group>
          {hat ? (
            <>
              <UnderHat mats={mats} />
              {/* Low bun under a hat */}
              <mesh material={mats.hair} geometry={S} position={[0, -0.02, -0.38]} scale={0.13} />
            </>
          ) : (
            <>
              <Cap mats={mats} theta={Math.PI * 0.5} tilt={0.55} />
              {/* Swept fringe */}
              <mesh material={mats.hair} geometry={S} position={[0.08, 0.24, 0.2]} rotation={[0.6, 0, -0.5]} scale={[0.13 * 1.3, 0.13 * 0.55, 0.13 * 0.7]} />
              <mesh material={mats.hair} geometry={S} position={[0, 0.34, -0.17]} scale={0.15} />
              <mesh material={mats.hair} geometry={torus(0.25)} position={[0, 0.27, -0.12]} rotation-x={0.9} scale={0.1} />
            </>
          )}
        </group>
      )
    case 'bob':
      return (
        <group>
          <Cap mats={mats} theta={Math.PI * 0.62} tilt={0.68} r={R * 1.08} sheet />
          {/* Rolled, slightly flipped-out hem */}
          <group rotation-x={-0.68}>
            <group position-y={R * 1.08 * Math.cos(Math.PI * 0.62)} rotation-y={-(Math.PI * 1.5 - BOB_HEM_ARC / 2)}>
              <mesh material={mats.hair} geometry={torus(0.11, BOB_HEM_ARC)} rotation-x={Math.PI / 2} scale={R * 1.08 * Math.sin(Math.PI * 0.62)} />
            </group>
          </group>
          {!hat && <mesh material={mats.hair} geometry={S} position={[0, 0.25, 0.17]} rotation-x={0.5} scale={[0.15 * 1.6, 0.15 * 0.45, 0.15 * 0.8]} />}
        </group>
      )
    case 'long':
      return (
        <group>
          {hat ? <UnderHat mats={mats} /> : <Cap mats={mats} theta={Math.PI * 0.56} tilt={0.5} r={R * 1.055} />}
          {/* Shell from the crown to below the shoulders, open at the face */}
          <mesh material={mats.hairSheet} geometry={longHairGeometry(hat !== null)} rotation-x={-0.06} />
          {/* Rounded front edges so the shell never looks paper-thin */}
          {[1, -1].map((s) => (
            <mesh key={s} material={mats.hair} geometry={capsule(0.05, 0.5)} position={[s * 0.265, -0.2, 0.255]} rotation={[0.08, 0, s * 0.02]} scale={[0.9, 1, 0.65]} />
          ))}
          {!hat && <mesh material={mats.hair} geometry={S} position={[-0.06, 0.25, 0.2]} rotation={[0.55, 0, 0.45]} scale={[0.2, 0.08, 0.11]} />}
        </group>
      )
    case 'ponytail':
      return (
        <group>
          {hat ? <UnderHat mats={mats} /> : <Cap mats={mats} theta={Math.PI * 0.52} tilt={0.5} r={R * 1.035} />}
          {!hat && (
            <mesh material={mats.hair} geometry={S} position={[-0.07, 0.24, 0.21]} rotation={[0.6, 0, 0.5]} scale={[0.17, 0.07, 0.09]} />
          )}
          <group position-y={hat ? -0.08 : 0}>
            <mesh material={mats.hair} geometry={ponytailGeometry()} />
            {/* Hair tie */}
            <mesh material={mats.accent} geometry={torus(0.3)} position={[0, 0.18, -0.37]} rotation-x={0.25} scale={0.075} />
          </group>
        </group>
      )
    case 'curly':
      return <mesh material={mats.hair} geometry={curlyGeometry()} position-y={hat ? -0.01 : 0} />
    case 'afro':
      return <mesh material={mats.hair} geometry={afroGeometry()} />
  }
}
