import { ShaderMaterial } from 'three'

/** A soft dark spot for the ground under someone's feet. Works on plain and instanced planes. */
export function createBlobMaterial(strength: number): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: { uStrength: { value: strength } },
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
    vertexShader: /* glsl */ `
varying vec2 vUv;
void main() {
	vUv = uv * 2.0 - 1.0;
	vec4 p = vec4( position, 1.0 );
	#ifdef USE_INSTANCING
		p = instanceMatrix * p;
	#endif
	gl_Position = projectionMatrix * modelViewMatrix * p;
}`,
    fragmentShader: /* glsl */ `
varying vec2 vUv;
uniform float uStrength;
void main() {
	float d = 1.0 - smoothstep( 0.0, 1.0, length( vUv ) );
	gl_FragColor = vec4( 0.03, 0.01, 0.04, d * d * uStrength );
}`,
  })
}
