/**
 * Crowd materials. All movement happens in the vertex shader from two shared uniforms, so hundreds of fans
 * cost the CPU nothing per frame.
 *  uTime    seconds
 *  uExcite  0 (chatting) .. 1 (K.O.): how many fans throw their arms up, and how high they jump
 */
import { DoubleSide, MeshStandardMaterial, type Texture } from 'three'
import { RAMPED_LIGHTS } from '../../characters/parts/materials'
import { ANY_HAIR, LEGS, LUNGI, LOOK, MOUTH_Y, PART, SHOULDER } from './fanGeometry'

export const POSE = { calm: 0, clap: 1, cheer: 2, sign: 3, flag: 4 } as const

export interface CrowdUniforms {
  uTime: { value: number }
  uExcite: { value: number }
}
export const createCrowdUniforms = (): CrowdUniforms => ({ uTime: { value: 0 }, uExcite: { value: 0 } })

/** iAnim = (phase, speed, hype, threshold): threshold is the excitement that gets this fan on their feet. */
const COMMON = /* glsl */ `
uniform float uTime;
uniform float uExcite;
attribute vec4 iAnim;
float fanUp() { return smoothstep( iAnim.w, iAnim.w + 0.25, uExcite ); }
float fanJump() {
	float beat = max( 0.0, sin( uTime * iAnim.y + iAnim.x ) );
	return beat * ( iAnim.z + 0.2 * fanUp() );
}
float fanSway() { return sin( uTime * iAnim.y * 0.5 + iAnim.x ) * 0.035; }
mat2 rot( float a ) { float c = cos( a ), s = sin( a ); return mat2( c, s, -s, c ); }
`

const FAN_VERTEX = /* glsl */ `
attribute float aPart;
attribute float aArm;
attribute float aLook;
attribute vec3 iSkin;
attribute vec3 iShirt;
attribute vec3 iHair;
attribute vec4 iStyle; // look, pose, shirt pattern, lungi (0/1)
varying vec3 vFan;
varying vec4 vCloth; // resting x, y, z and which pattern (0 = none)
// Arm angles: x = raised sideways, y = swung forward (negative for raised arms, which lean back).
vec2 fanArm() {
	float pose = iStyle.y;
	float t = uTime * iAnim.y + iAnim.x;
	vec2 calm = vec2( 0.16, 0.3 + 0.08 * sin( t * 0.4 ) );
	vec2 clap = vec2( -0.42 + 0.3 * ( 0.5 + 0.5 * sin( t * 1.7 ) ), 1.8 );
	vec2 cheer = vec2( 2.55 + 0.28 * sin( t + aArm ), -0.15 );
	vec2 a = pose == ${POSE.clap}.0 ? clap : pose == ${POSE.cheer}.0 ? cheer : calm;
	a = mix( a, cheer, fanUp() );
	if ( pose == ${POSE.sign}.0 ) a = vec2( 2.8, -0.15 );
	if ( pose == ${POSE.flag}.0 && aArm > 0.0 ) a = vec2( 2.5, -0.15 );
	return a;
}
vec3 turnArm( vec3 p, vec2 a ) {
	p.xy = rot( aArm * a.x ) * p.xy;
	p.yz = rot( -a.y ) * p.yz;
	return p;
}
`

export function createFanMaterial(u: CrowdUniforms): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ roughness: 0.85, side: DoubleSide })
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u)
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\n${COMMON}${FAN_VERTEX}`)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>\nif ( aArm != 0.0 ) objectNormal = turnArm( objectNormal, fanArm() );`)
      .replace(
        '#include <begin_vertex>',
        /* glsl */ `vec3 transformed = position;
bool hairy = iStyle.x == ${LOOK.short}.0 || iStyle.x == ${LOOK.long}.0 || iStyle.x == ${LOOK.bun}.0;
if ( aLook >= ${LEGS}.0 ) { if ( ( aLook == ${LUNGI}.0 ) != ( iStyle.w > 0.5 ) ) transformed = vec3( 0.0, 0.4, 0.0 ); }
else if ( aLook > 0.0 && aLook != iStyle.x && !( aLook == ${ANY_HAIR}.0 && hairy ) ) transformed = vec3( 0.0, 0.5, 0.0 ); // another fan's hairstyle: fold it away
if ( aArm != 0.0 ) {
	vec3 shoulder = vec3( aArm * ${SHOULDER.x}, ${SHOULDER.y}, 0.0 );
	transformed = shoulder + turnArm( transformed - shoulder, fanArm() );
}
if ( aPart == ${PART.mouth}.0 ) transformed.y = ${MOUTH_Y} + ( transformed.y - ${MOUTH_Y} ) * ( 0.45 + fanUp() + ( iStyle.y == ${POSE.cheer}.0 ? 0.6 : 0.0 ) );
transformed.x += fanSway() * transformed.y;
transformed.y += fanJump();
vFan = aPart < 0.5 ? iSkin : aPart < 1.5 ? iShirt : aPart < 2.5 ? iHair : aPart < 3.5 ? vec3( 0.012 ) : aPart < 4.5 ? vec3( 0.16, 0.015, 0.03 ) : aPart < 5.5 ? ( iStyle.w > 0.5 ? iHair.gbr * 0.6 + iShirt.brg * 0.6 : iShirt.brg * 0.3 + 0.012 ) : vec3( 0.03, 0.018, 0.012 );
vCloth = vec4( position, aPart == ${PART.shirt}.0 && aArm == 0.0 ? iStyle.z : aLook == ${LUNGI}.0 ? 2.0 : 0.0 );`,
      )
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vFan;\nvarying vec4 vCloth;')
      .replace('#include <lights_physical_pars_fragment>', RAMPED_LIGHTS)
      .replace(
        '#include <color_fragment>',
        /* glsl */ `diffuseColor.rgb = vFan;
// Clothes: 1 stripes, 2 checks, 3 panjabi placket. Fades out with distance so far rows don't shimmer.
if ( vCloth.w > 0.5 ) {
	float across = atan( vCloth.x, vCloth.z ) * 0.16;
	float near = 1.0 - smoothstep( 0.012, 0.03, fwidth( vCloth.y ) );
	float bandY = step( 0.5, fract( vCloth.y * 13.0 ) );
	float bandX = step( 0.5, fract( across * 13.0 ) );
	float k = vCloth.w < 1.5 ? bandY : vCloth.w < 2.5 ? 0.5 * ( bandX + bandY ) : ( 1.0 - smoothstep( 0.012, 0.018, abs( vCloth.x ) ) ) * step( 0.0, vCloth.z ) * step( 0.46, vCloth.y );
	diffuseColor.rgb = mix( diffuseColor.rgb, vCloth.w < 2.5 ? diffuseColor.rgb * 0.45 + 0.05 : vec3( 0.55, 0.5, 0.38 ), k * near );
}
// Baked shade where the shirt hangs over the legs.
diffuseColor.rgb *= 0.55 + 0.45 * smoothstep( 0.0, 0.42, vCloth.y );`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `{ float f = pow( 1.0 - saturate( abs( dot( normalize( vNormal ), normalize( vViewPosition ) ) ) ), 3.0 ); totalEmissiveRadiance += diffuseColor.rgb * ( 0.03 + 0.4 * f ); }`,
      )
  }
  m.customProgramCacheKey = () => 'slap-crowd-fan'
  return m
}

/** Signs and flags: planes that move with the fan holding them. `wave` ripples the cloth and swings it. */
export function createPropMaterial(u: CrowdUniforms, map: Texture, cells: number, wave: boolean): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ map, roughness: 0.9, side: DoubleSide })
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u)
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\n${COMMON}attribute float iCell;`)
      .replace('#include <uv_vertex>', `#include <uv_vertex>\nvMapUv = vec2( uv.x, ( uv.y + iCell ) / ${cells}.0 );`)
      .replace(
        '#include <begin_vertex>',
        /* glsl */ `vec3 transformed = position;
${
  wave
    ? `float flutter = uTime * 7.0 + iAnim.x;
transformed.z += sin( flutter - position.x * 9.0 ) * 0.05 * smoothstep( 0.0, 0.3, position.x );
transformed.xy = rot( sin( uTime * 2.6 + iAnim.x ) * ( 0.22 + 0.25 * uExcite ) ) * transformed.xy;
transformed += vec3( 0.42, 0.97, 0.07 );`
    : `transformed.xy = rot( sin( uTime * 2.0 + iAnim.x ) * 0.07 ) * transformed.xy;
transformed += vec3( 0.0, 1.27, 0.1 );`
}
transformed.x += fanSway();
transformed.y += fanJump();`,
      )
  }
  m.customProgramCacheKey = () => `slap-crowd-prop-${cells}-${wave}`
  return m
}

/** How common each look is in the stands. */
export const LOOKS_WITH_WEIGHT: readonly [look: number, weight: number][] = [
  [LOOK.short, 0.4],
  [LOOK.long, 0.16],
  [LOOK.scarf, 0.16],
  [LOOK.cap, 0.12],
  [LOOK.bun, 0.08],
  [LOOK.bald, 0.08],
]
