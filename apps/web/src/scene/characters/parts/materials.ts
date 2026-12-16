/**
 * Per-character material set. Created once per mounted character and recoloured in place
 * when the appearance changes, so the creator's live preview never recompiles shaders or
 * remounts the rig (which would reset the animation).
 */
import { useEffect, useLayoutEffect, useMemo } from 'react'
import { Color, DoubleSide, MeshPhysicalMaterial, MeshStandardMaterial } from 'three'
import type { CharacterAppearance } from '@slap/shared'
import { jerseyNumberTexture, polkaDotTexture } from './geometry'

function createMaterials() {
  return {
    skin: new MeshPhysicalMaterial({ roughness: 0.55, sheen: 0.4, sheenRoughness: 0.6 }),
    skinShade: new MeshStandardMaterial({ roughness: 0.55 }),
    freckle: new MeshStandardMaterial({ roughness: 0.7 }),
    blush: new MeshStandardMaterial({ color: '#ff6b7f', roughness: 0.6, transparent: true, opacity: 0.35, depthWrite: false }),
    hair: new MeshPhysicalMaterial({ roughness: 0.45, sheen: 1 }),
    /** Two-sided hair for open shells (long hair curtain, bob). */
    hairSheet: new MeshPhysicalMaterial({ roughness: 0.5, sheen: 1, side: DoubleSide }),
    top: new MeshStandardMaterial({ roughness: 0.7 }),
    /** Slightly darker top colour for seams, pockets and ribbing. */
    topShade: new MeshStandardMaterial({ roughness: 0.8 }),
    topSheet: new MeshStandardMaterial({ roughness: 0.7, side: DoubleSide }),
    bottom: new MeshStandardMaterial({ roughness: 0.65 }),
    bottomSheet: new MeshStandardMaterial({ roughness: 0.7, side: DoubleSide }),
    shoe: new MeshPhysicalMaterial({ roughness: 0.35, clearcoat: 0.6 }),
    accent: new MeshStandardMaterial({ roughness: 0.5 }),
    accentSheet: new MeshStandardMaterial({ roughness: 0.55, side: DoubleSide }),
    accentShade: new MeshStandardMaterial({ roughness: 0.6 }),
    terry: new MeshStandardMaterial({ color: '#fff7ea', roughness: 0.95 }),
    eyeWhite: new MeshPhysicalMaterial({ color: '#fbfaf6', roughness: 0.08, clearcoat: 1 }),
    iris: new MeshPhysicalMaterial({ roughness: 0.15, clearcoat: 1 }),
    pupil: new MeshStandardMaterial({ color: '#0b0710', roughness: 0.1 }),
    glint: new MeshStandardMaterial({ color: '#ffffff', emissive: '#ffffff', emissiveIntensity: 2 }),
    mouth: new MeshStandardMaterial({ color: '#4a1420', roughness: 0.5 }),
    brow: new MeshStandardMaterial({ roughness: 0.7 }),
    gold: new MeshPhysicalMaterial({ color: '#ffc94a', metalness: 1, roughness: 0.25 }),
    frame: new MeshPhysicalMaterial({ color: '#1d1826', roughness: 0.3, clearcoat: 0.8 }),
    lens: new MeshPhysicalMaterial({
      color: '#d8f3ff',
      roughness: 0.05,
      transparent: true,
      opacity: 0.22,
      depthWrite: false,
      clearcoat: 1,
    }),
    shades: new MeshPhysicalMaterial({ color: '#120d1c', roughness: 0.08, metalness: 0.4, clearcoat: 1, iridescence: 0.6 }),
    dots: new MeshStandardMaterial({ color: '#ffffff', roughness: 0.6, transparent: true, alphaTest: 0.5, map: polkaDotTexture() }),
    number: new MeshStandardMaterial({ roughness: 0.6, transparent: true, alphaTest: 0.3, depthWrite: false }),
  }
}

export type Mats = ReturnType<typeof createMaterials>

const tmp = new Color()

/** Builds the material set for a character, shared across all of its meshes. */
export function useCharacterMaterials(a: CharacterAppearance, jerseyNumber: number): Mats {
  const mats = useMemo(createMaterials, [])

  useLayoutEffect(() => {
    mats.skin.color.set(a.skinTone)
    mats.skin.sheenColor.set(a.skinTone).offsetHSL(0, 0.1, 0.15)
    mats.skinShade.color.set(a.skinTone).offsetHSL(0.01, 0.05, -0.06)
    mats.freckle.color.set(a.skinTone).offsetHSL(0.0, 0.15, -0.22)
    for (const m of [mats.hair, mats.hairSheet]) {
      m.color.set(a.hairColor)
      m.sheenColor.set(a.hairColor).offsetHSL(0, 0, 0.25)
    }
    mats.brow.color.set(a.hairColor).offsetHSL(0, 0, -0.12)
    mats.top.color.set(a.topColor)
    mats.topSheet.color.set(a.topColor)
    mats.topShade.color.set(a.topColor).multiplyScalar(0.78)
    mats.bottom.color.set(a.bottomColor)
    mats.bottomSheet.color.set(a.bottomColor)
    mats.shoe.color.set(a.shoeColor)
    mats.accent.color.set(a.accentColor)
    mats.accentSheet.color.set(a.accentColor)
    mats.accentShade.color.set(a.accentColor).multiplyScalar(0.72)
    mats.iris.color.set(a.eyeColor)
    // Jersey number: white on dark tops, ink on very light ones.
    tmp.set(a.topColor)
    const light = tmp.r * 0.3 + tmp.g * 0.59 + tmp.b * 0.11 > 0.72
    mats.number.color.set(light ? '#1a1226' : a.accentColor === a.topColor ? '#ffffff' : a.accentColor).lerp(tmp.set('#ffffff'), light ? 0 : 0.15)
  }, [mats, a.skinTone, a.hairColor, a.topColor, a.bottomColor, a.shoeColor, a.accentColor, a.eyeColor])

  useLayoutEffect(() => {
    mats.number.map = jerseyNumberTexture(jerseyNumber)
    mats.number.needsUpdate = true
  }, [mats, jerseyNumber])

  useEffect(() => () => Object.values(mats).forEach((m) => m.dispose()), [mats])
  return mats
}
