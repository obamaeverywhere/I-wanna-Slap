/**
 * Character shading. One "toon" material per character covers skin, cloth, hair, shoes and trim:
 * each sculpted vertex names a palette slot, so a whole fighter draws in one call and recolouring
 * is a uniform update (the creator never recompiles shaders or remounts the rig).
 *
 * Look: a standard PBR base whose direct light is remapped to a soft cartoon ramp, warm bounce in
 * the shadows, baked creases and a gentle rim. On High a dark inverted hull adds an ink outline.
 */
import { useEffect, useLayoutEffect, useMemo } from 'react'
import { BackSide, Color, MeshBasicMaterial, MeshStandardMaterial, ShaderChunk, Vector2 } from 'three'
import type { CharacterAppearance } from '@slap/shared'
import { jerseyNumberTexture } from './textures'

export const SLOT = {
  skin: 0,
  hair: 1,
  top: 2,
  topShade: 3,
  bottom: 4,
  bottomShade: 5,
  shoe: 6,
  accent: 7,
  accentShade: 8,
  white: 9,
  gold: 10,
  frame: 11,
  shades: 12,
  brow: 13,
  freckle: 14,
} as const
const SLOTS = 15

/** roughness, metalness per slot */
const FINISH: [number, number][] = [
  [0.62, 0],
  [0.5, 0],
  [0.85, 0],
  [0.88, 0],
  [0.82, 0],
  [0.85, 0],
  [0.45, 0],
  [0.7, 0],
  [0.75, 0],
  [0.75, 0],
  [0.25, 1],
  [0.3, 0],
  [0.08, 0.5],
  [0.7, 0],
  [0.8, 0],
]

/** three's physical lighting with N.L bent into a soft two-tone ramp. */
export const RAMPED_LIGHTS = ShaderChunk.lights_physical_pars_fragment.replace(
  'float dotNL = saturate( dot( geometryNormal, directLight.direction ) );',
  `float dotNL = saturate( dot( geometryNormal, directLight.direction ) );
	float ramp = smoothstep( 0.0, 0.34, dotNL );
	dotNL = mix( dotNL, 0.2 * ramp + 0.57 * smoothstep( 0.12, 0.6, dotNL ) * ramp, 0.75 );`,
)

export interface EyeUniforms {
  /** Pupil offset in eye units. */
  uLook: { value: Vector2 }
  /** Eyelid opening: 0 shut, 1 relaxed, above 1 wide. */
  uLid: { value: number }
  /** Lid slant (from the brow), positive = outer corner lower on the +x side. */
  uTilt: { value: number }
  uSide: { value: number }
}

const EYE_PARS = /* glsl */ `
varying vec3 vEye;
uniform vec2 uLook; uniform float uLid; uniform float uTilt; uniform float uSide; uniform vec3 uIris;
float eyeEdge( float d, float w ) { float a = fwidth( d ) + w; return smoothstep( -a, a, d ); }
`
/** Paints the whole eye (white, iris, pupil, lids, lash line) on one bulging eyeball. */
const EYE_PAINT = /* glsl */ `
vec2 e = vEye.xy;
float lid = clamp( uLid, 0.0, 1.25 );
float upper = mix( -0.42, 0.74, lid ) - 0.26 * e.x * e.x * mix( -0.9, 1.0, smoothstep( 0.1, 0.6, lid ) ) + uTilt * e.x;
float lower = mix( -0.44, -0.8, smoothstep( 0.1, 1.0, lid ) ) + 0.22 * e.x * e.x;
upper = max( upper, lower - 0.02 );
vec2 q = e - uLook;
float r = length( q * vec2( 1.0, 0.9 ) );
vec3 white = mix( vec3( 0.8, 0.8, 0.83 ), vec3( 0.46, 0.46, 0.62 ), smoothstep( 0.42, 0.0, upper - e.y ) * 0.75 );
vec3 iris = mix( uIris * 0.55, uIris * 1.5 + 0.06, smoothstep( 0.3, -0.5, q.y ) );
iris = mix( iris, uIris * 0.22, smoothstep( 0.4, 0.52, r ) );
vec3 eye = mix( iris, white, eyeEdge( r - 0.53, 0.01 ) );
eye = mix( vec3( 0.012, 0.008, 0.02 ), eye, eyeEdge( r - 0.29, 0.01 ) );
vec2 g1 = e - uLook * 0.8 - vec2( 0.17, 0.2 );
vec2 g2 = e - uLook * 0.8 - vec2( -0.17, -0.22 );
float glint = max( 1.0 - eyeEdge( length( g1 * vec2( 1.0, 0.85 ) ) - 0.135, 0.01 ), 0.65 * ( 1.0 - eyeEdge( length( g2 ) - 0.065, 0.01 ) ) );
eye = mix( eye, vec3( 1.0 ), glint );
float open = min( eyeEdge( upper - e.y, 0.004 ), eyeEdge( e.y - lower, 0.004 ) );
float lash = 1.0 - eyeEdge( abs( e.y - upper - 0.035 ) - ( 0.052 + 0.05 * smoothstep( 0.0, 0.9, e.x * uSide ) ), 0.006 );
lash = max( lash, 0.55 * ( 1.0 - eyeEdge( abs( e.y - lower + 0.015 ) - 0.016, 0.006 ) ) );
float crease = 1.0 - eyeEdge( abs( e.y - upper - 0.24 ) - 0.012, 0.02 );
vec3 lidColor = diffuseColor.rgb * ( 1.0 - 0.16 * crease ) * 0.97;
diffuseColor.rgb = mix( lidColor, eye, open );
diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.03, 0.015, 0.03 ), lash );
float eyeOpen = open * ( 1.0 - lash );
`

type Shared = { uPalette: { value: Color[] }; uFinish: { value: Vector2[] }; uIris: { value: Color }; uBlush: { value: Color } }

function toonMaterial(shared: Shared, eye?: EyeUniforms) {
  const m = new MeshStandardMaterial({ color: '#ffffff', envMapIntensity: 0.55 })
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, shared, eye)
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\nattribute vec4 surf; varying vec4 vSurf; ${eye ? 'varying vec3 vEye;' : ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvSurf = surf; ${eye ? 'vEye = position;' : ''}`)
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec4 vSurf;
uniform vec3 uPalette[ ${SLOTS} ]; uniform vec2 uFinish[ ${SLOTS} ]; uniform vec3 uBlush;
${eye ? EYE_PARS : ''}`,
      )
      .replace('#include <lights_physical_pars_fragment>', RAMPED_LIGHTS)
      .replace(
        '#include <color_fragment>',
        `int slot = int( vSurf.x + 0.01 );
float crease0 = vSurf.y;
diffuseColor.rgb = uPalette[ slot ];
float trimAA = fwidth( vSurf.w ) + 0.0004;
float trim = smoothstep( -trimAA, trimAA, vSurf.w );
float trimStyle = fract( vSurf.x + 0.01 );
vec3 trimColor = trimStyle < 0.15 ? uPalette[ ${SLOT.accent} ] : trimStyle < 0.4 ? diffuseColor.rgb * 0.62 : uPalette[ ${SLOT.white} ];
diffuseColor.rgb = mix( diffuseColor.rgb, trimColor, trim );
// Stitched edge: a thin darker line where the trim meets the cloth.
diffuseColor.rgb *= 1.0 - 0.45 * ( 1.0 - smoothstep( 0.0022, 0.0022 + trimAA, abs( vSurf.w ) ) );
diffuseColor.rgb = mix( diffuseColor.rgb, diffuseColor.rgb * uBlush, vSurf.z );
${eye ? EYE_PAINT : ''}
vec3 creaseTint = mix( diffuseColor.rgb * vec3( 0.62, 0.42, 0.5 ), vec3( 1.0 ) * diffuseColor.rgb, smoothstep( 0.35, 0.95, crease0 ) );
diffuseColor.rgb = creaseTint;`,
      )
      .replace('#include <roughnessmap_fragment>', `float roughnessFactor = uFinish[ slot ].x;${eye ? ' roughnessFactor = mix( roughnessFactor, 0.12, eyeOpen );' : ''}`)
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = uFinish[ slot ].y;')
      .replace(
        '#include <emissivemap_fragment>',
        `{
	float fres = pow( 1.0 - saturate( dot( normalize( vNormal ), normalize( vViewPosition ) ) ), 3.0 );
	totalEmissiveRadiance += diffuseColor.rgb * ( 0.05 + 0.3 * fres * crease0 );
	${eye ? 'totalEmissiveRadiance += vec3( 0.6 ) * glint * eyeOpen;' : ''}
}`,
      )
  }
  m.customProgramCacheKey = () => (eye ? 'slap-toon-eye' : 'slap-toon')
  return m
}

/** Elbow helper bones (see BONES in figure.ts): the line thins out there so folds stay clean. */
const ELBOWS = [12, 22]

/** Height of the drawn picture in pixels (figure.ts keeps it current). */
export const inkView = { value: 1080 }

/**
 * Ink outline: back faces pushed out along the normal. On small or less sharp pictures the line would be thinner
 * than a pixel and break into dots, so it never gets thinner than about a pixel and a half.
 */
function outlineMaterial(width: number) {
  const m = new MeshBasicMaterial({ color: '#1a0d1c', side: BackSide, fog: true })
  m.onBeforeCompile = (s) => {
    s.uniforms.uInkView = inkView
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 surf; uniform float uInkView;').replace('#include <begin_vertex>', `float ink = ${width.toFixed(4)};
float inkDist = -( viewMatrix * modelMatrix * vec4( 0.0, 1.0, 0.0, 1.0 ) ).z;
float inkPixel = 2.0 * inkDist / ( projectionMatrix[ 1 ][ 1 ] * uInkView * length( modelMatrix[ 1 ].xyz ) );
ink = max( ink, min( 1.5 * inkPixel, 0.02 ) );
for ( int i = 0; i < 4; i ++ ) if ( int( skinIndex[ i ] + 0.5 ) == ${ELBOWS[0]} || int( skinIndex[ i ] + 0.5 ) == ${ELBOWS[1]} ) ink *= 1.0 - smoothstep( 0.0, 0.2, skinWeight[ i ] );
// No line along a top's piped openings, where it would fight with the skin underneath.
if ( int( surf.x + 0.01 ) == ${SLOT.top} ) ink *= 1.0 - smoothstep( -0.012, 0.0, surf.w );
vec3 transformed = position + normal * ink;`)
  }
  m.customProgramCacheKey = () => `slap-ink-${width}`
  return m
}

function createMaterials() {
  const shared: Shared = {
    uPalette: { value: Array.from({ length: SLOTS }, () => new Color()) },
    uFinish: { value: FINISH.map(([r, m]) => new Vector2(r, m)) },
    uIris: { value: new Color() },
    uBlush: { value: new Color(1.0, 0.52, 0.5) },
  }
  const eyeUniforms = (side: 1 | -1): EyeUniforms => ({ uLook: { value: new Vector2() }, uLid: { value: 1 }, uTilt: { value: 0 }, uSide: { value: side } })
  const eyeL = eyeUniforms(1)
  const eyeR = eyeUniforms(-1)
  return {
    shared,
    eyeL,
    eyeR,
    toon: toonMaterial(shared),
    eyeMatL: toonMaterial(shared, eyeL),
    eyeMatR: toonMaterial(shared, eyeR),
    ink: outlineMaterial(0.0085),
    mouth: new MeshStandardMaterial({ roughness: 0.6, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }),
    lens: new MeshStandardMaterial({ color: '#d8f3ff', roughness: 0.05, transparent: true, opacity: 0.16, depthWrite: false }),
    number: new MeshStandardMaterial({ roughness: 0.85, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
  }
}

export type Mats = ReturnType<typeof createMaterials>

const tmp = new Color()

export function useCharacterMaterials(a: CharacterAppearance, jerseyNumber: number): Mats {
  const mats = useMemo(createMaterials, [])

  useLayoutEffect(() => {
    const p = mats.shared.uPalette.value
    const set = (slot: keyof typeof SLOT, hex: string, shade = 1) => p[SLOT[slot]]!.set(hex).multiplyScalar(shade)
    set('skin', a.skinTone).offsetHSL(0, 0.04, 0)
    set('hair', a.hairColor)
    set('brow', a.hairColor, 0.62)
    set('top', a.topColor)
    set('topShade', a.topColor, 0.66)
    set('bottom', a.bottomColor)
    set('bottomShade', a.bottomColor, 0.6)
    set('shoe', a.shoeColor)
    set('accent', a.accentColor)
    set('accentShade', a.accentColor, 0.6)
    set('white', '#fff7ea', 0.92)
    set('gold', '#ffc94a')
    set('frame', '#1d1826')
    set('shades', '#120d1c')
    set('freckle', a.skinTone).offsetHSL(0, 0.12, -0.17)
    // Near-black hair would lose all its sculpted detail: lift it a touch.
    for (const s of [SLOT.hair, SLOT.brow]) {
      const c = p[s]!
      const l = c.r * 0.3 + c.g * 0.59 + c.b * 0.11
      if (l < 0.02) c.lerp(tmp.set('#5a4258'), 0.16)
    }
    mats.shared.uIris.value.set(a.eyeColor)
    // Jersey number: white on dark tops, ink on very light ones.
    tmp.set(a.topColor)
    const light = tmp.r * 0.3 + tmp.g * 0.59 + tmp.b * 0.11 > 0.72
    mats.number.color.set(light ? '#1a1226' : a.accentColor === a.topColor ? '#ffffff' : a.accentColor)
  }, [mats, a.skinTone, a.hairColor, a.topColor, a.bottomColor, a.shoeColor, a.accentColor, a.eyeColor])

  useLayoutEffect(() => {
    mats.number.map = jerseyNumberTexture(jerseyNumber)
    mats.number.needsUpdate = true
  }, [mats, jerseyNumber])

  useEffect(
    () => () => {
      for (const m of [mats.toon, mats.eyeMatL, mats.eyeMatR, mats.ink, mats.mouth, mats.lens, mats.number]) m.dispose()
    },
    [mats],
  )
  return mats
}
