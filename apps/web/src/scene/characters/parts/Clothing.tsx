/**
 * Clothing pieces. Each component is mounted inside the matching rig bone group
 * (Chest, Hips, UpLeg, Leg, Arm, ForeArm) so it follows the animation without skinning.
 */
import type { BottomStyle, TopStyle } from '@slap/shared'
import { RIG } from '../rig'
import type { Mats } from './materials'
import { capsule, frontPatch, skirtGeometry, taperTube, torus, unitCylinder, unitSphere } from './geometry'

type Side = 1 | -1

/* ------------------------------- tops ------------------------------- */

/** Torso garment, mounted in the Chest bone. */
export function TorsoTop({ style, bw, mats }: { style: TopStyle; bw: number; mats: Mats }) {
  const S = unitSphere()
  return (
    <>
      {/* Torso */}
      <mesh material={mats.top} scale={[bw, 1, 0.8]}>
        <capsuleGeometry args={[0.3, 0.32, 8, 24]} />
      </mesh>

      {style === 'tank' && (
        /* Tank-top neckline (skin showing) */
        <mesh material={mats.skin} geometry={S} position={[0, 0.36, 0.07]} scale={[0.2 * bw * 0.75, 0.2 * 0.5, 0.2 * 0.6]} />
      )}

      {style === 'tee' && (
        <>
          <mesh material={mats.skin} geometry={S} position={[0, 0.39, 0.05]} scale={[0.2 * bw * 0.55, 0.2 * 0.38, 0.2 * 0.5]} />
          {/* Crew-neck ribbing */}
          <mesh material={mats.topShade} geometry={torus(0.17)} position={[0, 0.4, 0.035]} rotation-x={Math.PI / 2 - 0.25} scale={[0.115 * bw, 0.1, 0.1]} />
          {/* Hem */}
          <mesh material={mats.topShade} geometry={torus(0.06)} position-y={-0.34} rotation-x={Math.PI / 2} scale={[0.302 * bw, 0.243, 0.24]} />
        </>
      )}

      {style === 'hoodie' && (
        <>
          {/* Collar + hood bunched behind the neck */}
          <mesh material={mats.topShade} geometry={torus(0.3)} position={[0, 0.4, 0.0]} rotation-x={Math.PI / 2 - 0.2} scale={[0.13 * bw, 0.12, 0.12]} />
          <mesh material={mats.top} geometry={S} position={[0, 0.42, -0.17]} rotation-x={-0.35} scale={[0.24 * bw, 0.15, 0.13]} />
          <mesh material={mats.topShade} geometry={S} position={[0, 0.45, -0.14]} rotation-x={-0.35} scale={[0.18 * bw, 0.1, 0.09]} />
          {/* Drawstrings */}
          {[1, -1].map((s) => (
            <group key={s} position={[s * 0.05, 0.27, 0.235]} rotation-x={-0.12}>
              <mesh material={mats.terry} geometry={capsule(0.011, 0.13)} />
              <mesh material={mats.accent} geometry={S} position-y={-0.08} scale={0.018} />
            </group>
          ))}
          {/* Kangaroo pocket */}
          <mesh material={mats.topShade} geometry={frontPatch(1.3)} position-y={-0.17} scale={[0.307 * bw, 0.15, 0.307 * 0.8]} />
          {/* Ribbed hem */}
          <mesh material={mats.topShade} geometry={torus(0.09)} position-y={-0.33} rotation-x={Math.PI / 2} scale={[0.3 * bw, 0.24, 0.24]} />
        </>
      )}

      {style === 'jersey' && (
        <>
          {/* Deep V neckline */}
          <mesh material={mats.skin} geometry={S} position={[0, 0.35, 0.08]} scale={[0.2 * bw * 0.6, 0.2 * 0.62, 0.2 * 0.55]} />
          {[1, -1].map((s) => (
            <mesh key={s} material={mats.accent} geometry={capsule(0.016, 0.14)} position={[s * 0.045, 0.335, 0.205]} rotation={[-0.3, 0, s * 0.55]} />
          ))}
          {/* Arm-hole trims */}
          {[1, -1].map((s) => (
            <mesh key={s} material={mats.accent} geometry={torus(0.12)} position={[s * 0.3 * bw, 0.26, 0]} rotation={[0, Math.PI / 2, 0.25 * s]} scale={[0.11, 0.13, 0.11]} />
          ))}
          {/* Side stripes */}
          {[1, -1].map((s) => (
            <mesh key={s} material={mats.accent} geometry={capsule(0.02, 0.44)} position={[s * 0.297 * bw, -0.07, 0]} />
          ))}
          {/* Hem */}
          <mesh material={mats.accent} geometry={torus(0.05)} position-y={-0.34} rotation-x={Math.PI / 2} scale={[0.302 * bw, 0.243, 0.24]} />
          {/* Chest number */}
          <mesh material={mats.number} geometry={frontPatch(1.15)} position-y={0.04} scale={[0.306 * bw, 0.24, 0.306 * 0.8]} />
        </>
      )}
    </>
  )
}

/** Upper-arm sleeve, mounted in the Arm bone (shoulder at the origin, arm hangs along -Y). */
export function UpperSleeve({ style, upper, mats }: { style: TopStyle; upper: number; mats: Mats }) {
  if (style === 'tank' || style === 'jersey') return null
  const S = unitSphere()
  if (style === 'tee') {
    return (
      <>
        <mesh material={mats.top} geometry={S} scale={0.118} />
        <mesh material={mats.topSheet} geometry={taperTube(0.93)} position-y={-0.075} scale={[0.112, 0.15, 0.112]} />
        <mesh material={mats.topShade} geometry={torus(0.12)} position-y={-0.15} rotation-x={Math.PI / 2} scale={0.104} />
      </>
    )
  }
  // hoodie: full sleeve
  return (
    <>
      <mesh material={mats.top} geometry={S} scale={0.116} />
      <mesh material={mats.topSheet} geometry={taperTube(0.9)} position-y={-upper / 2} scale={[0.106, upper, 0.106]} />
      <mesh material={mats.top} geometry={S} position-y={-upper} scale={0.096} />
    </>
  )
}

/** Forearm: hoodie sleeve + cuff, and the wristband / sweatband. Mounted in the ForeArm bone. */
export function ForeArmWear({ style, lower, sweatbands, mats }: { style: TopStyle; lower: number; sweatbands: boolean; mats: Mats }) {
  return (
    <>
      {style === 'hoodie' && (
        <>
          <mesh material={mats.topSheet} geometry={taperTube(0.92)} position-y={-(lower - 0.08) / 2} scale={[0.096, lower - 0.08, 0.096]} />
          <mesh material={mats.topShade} geometry={unitCylinder()} position-y={-lower + 0.1} scale={[0.093, 0.05, 0.093]} />
        </>
      )}
      {sweatbands ? (
        <group position-y={-lower + 0.045}>
          <mesh material={mats.accent} geometry={unitCylinder()} scale={[0.1, 0.12, 0.1]} />
          {[0.03, -0.03].map((y) => (
            <mesh key={y} material={mats.terry} geometry={torus(0.12)} position-y={y} rotation-x={Math.PI / 2} scale={0.1} />
          ))}
        </group>
      ) : (
        /* Slim wristband */
        <mesh material={mats.accent} geometry={unitCylinder()} position-y={-lower + 0.04} scale={[0.088, 0.08, 0.088]} />
      )}
    </>
  )
}

/* ------------------------------ bottoms ------------------------------ */

/** Waist garment, mounted in the Hips bone. */
export function HipWear({ style, bw, mats }: { style: BottomStyle; bw: number; mats: Mats }) {
  return (
    <>
      <mesh material={mats.bottom} geometry={unitCylinder()} position-y={-0.04} scale={[0.26 * bw, 0.26, 0.26 * bw]} />
      {style === 'skirt' && (
        <mesh material={mats.bottomSheet} geometry={skirtGeometry()} position-y={-0.09} scale={[0.268 * bw, 0.32, 0.268 * bw * 0.92]} />
      )}
      {/* Waistband / belt */}
      <mesh material={mats.accent} position-y={0.1} rotation-x={Math.PI / 2} scale={[bw, 0.78, 1]}>
        <torusGeometry args={[0.275, 0.035, 10, 32]} />
      </mesh>
    </>
  )
}

/** Thigh garment, mounted in the UpLeg bone. */
export function ThighWear({ style, side, mats }: { style: BottomStyle; side: Side; mats: Mats }) {
  if (style === 'skirt') return null
  if (style === 'shorts') {
    return <mesh material={mats.bottom} geometry={unitCylinder()} position-y={-0.09} scale={[0.1275, 0.18, 0.1275]} />
  }
  // track pants
  return (
    <>
      <mesh material={mats.bottomSheet} geometry={taperTube(0.9)} position-y={-RIG.thigh / 2 + 0.01} scale={[0.13, RIG.thigh + 0.02, 0.13]} />
      <mesh material={mats.accent} geometry={capsule(0.016, RIG.thigh - 0.04)} position={[side * 0.122, -RIG.thigh / 2, 0]} rotation-z={side * 0.025} />
      <mesh material={mats.bottom} geometry={unitSphere()} position-y={-RIG.thigh} scale={0.114} />
    </>
  )
}

/** Shin garment, mounted in the Leg (knee) bone. */
export function ShinWear({ style, side, mats }: { style: BottomStyle; side: Side; mats: Mats }) {
  if (style !== 'trackPants') return null
  const len = RIG.shin - 0.06
  return (
    <>
      <mesh material={mats.bottomSheet} geometry={taperTube(0.92)} position-y={-len / 2} scale={[0.112, len, 0.112]} />
      <mesh material={mats.accent} geometry={capsule(0.015, len - 0.06)} position={[side * 0.106, -len / 2, 0]} />
      {/* Elastic ankle cuff */}
      <mesh material={mats.bottom} geometry={unitCylinder()} position-y={-len + 0.01} scale={[0.1, 0.05, 0.1]} />
    </>
  )
}

/** Socks are hidden under track pants. */
export const showSock = (style: BottomStyle) => style !== 'trackPants'
