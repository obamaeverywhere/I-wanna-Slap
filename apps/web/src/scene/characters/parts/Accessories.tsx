/**
 * Head accessories (head-local units inside the face-shape group). Wrist accessories
 * (sweatbands) live with the arm in Clothing.tsx.
 */
import type { Accessory, HairStyle } from '@slap/shared'
import type { Mats } from './materials'
import { HAT_FIT } from './Hair'
import { beardGeometry, capsule, HEAD_R, sphereCap, torus, unitSphere } from './geometry'

export function HeadAccessories({ accessories, hairStyle, mats }: { accessories: readonly Accessory[]; hairStyle: HairStyle; mats: Mats }) {
  const has = (x: Accessory) => accessories.includes(x)
  const R = HEAD_R
  const fit = HAT_FIT[hairStyle]
  return (
    <>
      {has('headband') && (
        <group position-y={0.12} rotation-x={Math.PI / 2 - 0.25}>
          <mesh material={mats.accent} geometry={torus(0.036)} scale={R * 0.97 * (hairStyle === 'afro' ? 1.03 : 1)} />
        </group>
      )}

      {has('cap') && <BaseballCap mats={mats} scale={fit.scale} lift={fit.lift} />}
      {has('bandana') && (hairStyle === 'afro' ? <BandanaBand mats={mats} /> : <Bandana mats={mats} scale={fit.scale} lift={fit.lift} />)}

      {has('glasses') && <Specs mats={mats} dark={false} />}
      {has('sunglasses') && <Specs mats={mats} dark />}

      {has('beard') && <mesh material={mats.hair} geometry={beardGeometry()} />}
      {has('mustache') && (
        <group position={[0, -0.1, 0.335]}>
          {[1, -1].map((s) => (
            <mesh key={s} material={mats.hair} geometry={capsule(0.035, 0.09)} position-x={s * 0.065} rotation-z={s * 1.25} rotation-y={s * 0.45} scale={[1, 1, 0.55]} />
          ))}
        </group>
      )}
      {has('hoopEarrings') &&
        [1, -1].map((s) => (
          <mesh key={s} material={mats.gold} geometry={torus(0.16)} position={[s * R * 0.99, -0.13, 0]} rotation-y={Math.PI / 2} scale={0.06} />
        ))}
    </>
  )
}

/** Baseball cap: crown + brim + button, sized to clear the hair style. Front edge sits above the brows. */
function BaseballCap({ mats, scale, lift }: { mats: Mats; scale: number; lift: number }) {
  const R = HEAD_R * scale
  const theta = Math.PI * 0.42
  const tilt = 0.42
  const edge = theta - tilt // front edge angle from the top
  return (
    <group position-y={lift}>
      <group rotation-x={-tilt}>
        <mesh material={mats.accent} geometry={sphereCap(0, theta)} scale={R} />
        {/* Panel seams */}
        {[0, Math.PI / 3, -Math.PI / 3].map((a) => (
          <mesh key={a} material={mats.accentShade} geometry={torus(0.012, theta)} rotation={[0, a, Math.PI / 2]} scale={R * 1.004} />
        ))}
        {/* Rolled band */}
        <mesh material={mats.accentShade} geometry={torus(0.035)} position-y={R * Math.cos(theta)} rotation-x={Math.PI / 2} scale={R * Math.sin(theta)} />
        <mesh material={mats.top} geometry={S()} position-y={R} scale={[0.04, 0.022, 0.04]} />
      </group>
      {/* Brim, attached at the front edge and pitched slightly down */}
      <group position={[0, R * Math.cos(edge) - 0.015, R * Math.sin(edge) - 0.02]} rotation-x={0.22}>
        <mesh material={mats.accent} geometry={unitSphere()} position-z={0.09} scale={[0.24 * scale, 0.022, 0.16 * scale]} />
        <mesh material={mats.accentShade} geometry={unitSphere()} position={[0, -0.006, 0.09]} scale={[0.235 * scale, 0.02, 0.155 * scale]} />
      </group>
    </group>
  )
}
const S = () => unitSphere()

/** Tied head scarf with polka dots and a knot at the back. */
function Bandana({ mats, scale, lift }: { mats: Mats; scale: number; lift: number }) {
  const R = HEAD_R * (scale - 0.02)
  const theta = Math.PI * 0.42
  return (
    <group position-y={lift * 0.5} rotation-x={-0.45}>
      <mesh material={mats.accentSheet} geometry={sphereCap(0, theta)} scale={R} />
      <mesh material={mats.dots} geometry={sphereCap(0, theta)} scale={R * 1.004} />
      {/* Rolled edge */}
      <mesh material={mats.accent} geometry={torus(0.07)} position-y={R * Math.cos(theta)} rotation-x={Math.PI / 2} scale={R * Math.sin(theta)} />
      {/* Knot + tails at the back */}
      <group position={[0, R * Math.cos(theta) + 0.02, -R * Math.sin(theta) - 0.01]}>
        <mesh material={mats.accent} geometry={S()} scale={[0.065, 0.055, 0.05]} />
        {[1, -1].map((s) => (
          <mesh key={s} material={mats.accent} geometry={S()} position={[s * 0.05, -0.09, -0.03]} rotation={[0.3, 0, s * 0.45]} scale={[0.045, 0.11, 0.016]} />
        ))}
      </group>
    </group>
  )
}

/** Bandana folded into a wide band (worn under big hair such as an afro). */
function BandanaBand({ mats }: { mats: Mats }) {
  const R = HEAD_R
  return (
    <group position-y={0.2} rotation-x={Math.PI / 2 - 0.3}>
      <mesh material={mats.accent} geometry={torus(0.13)} scale={[R * 1.06, R * 1.06, R * 0.8]} />
      <mesh material={mats.dots} geometry={torus(0.13)} scale={[R * 1.065, R * 1.065, R * 0.81]} />
      <group position={[0, -R * 1.14, 0]} rotation-x={-Math.PI / 2}>
        <mesh material={mats.accent} geometry={S()} scale={[0.065, 0.055, 0.05]} />
        {[1, -1].map((s) => (
          <mesh key={s} material={mats.accent} geometry={S()} position={[s * 0.05, -0.09, -0.03]} rotation={[0.3, 0, s * 0.45]} scale={[0.045, 0.11, 0.016]} />
        ))}
      </group>
    </group>
  )
}

/** Round specs (clear lenses) or chunky sunglasses. Parented to the head, not the eye bones (those scale to blink). */
function Specs({ mats, dark }: { mats: Mats; dark: boolean }) {
  const z = 0.39
  return (
    <group position={[0, 0.045, 0]}>
      {([1, -1] as const).map((s) => (
        <group key={s} position={[s * 0.13, 0, z - 0.01]} rotation-y={s * 0.3}>
          {dark ? (
            <>
              <mesh material={mats.shades} geometry={S()} scale={[0.1, 0.075, 0.025]} />
              <mesh material={mats.frame} geometry={torus(0.12)} scale={[0.1, 0.075, 0.1]} />
            </>
          ) : (
            <>
              <mesh material={mats.frame} geometry={torus(0.12)} scale={0.085} />
              <mesh material={mats.lens} geometry={S()} scale={[0.082, 0.082, 0.012]} />
            </>
          )}
        </group>
      ))}
      {/* Bridge */}
      <mesh material={mats.frame} geometry={capsule(0.011, 0.06)} position={[0, dark ? 0.035 : 0.01, z + 0.01]} rotation-z={Math.PI / 2} />
      {dark && <mesh material={mats.frame} geometry={capsule(0.012, 0.38)} position={[0, 0.07, z - 0.03]} rotation-z={Math.PI / 2} />}
      {/* Temples back to the ears */}
      {[1, -1].map((s) => (
        <mesh key={s} material={mats.frame} geometry={capsule(0.01, 0.3)} position={[s * 0.33, 0.01, 0.17]} rotation={[Math.PI / 2, s * 0.22, 0]} />
      ))}
    </group>
  )
}
