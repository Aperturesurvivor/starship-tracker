import * as THREE from 'three';

/** Two sun lights share the direct light: light 0 inside its sharp shadow map, light 1 everywhere else. */
export function splitShadows() {
  const src = THREE.ShaderChunk.lights_fragment_begin, key = 'directLight.color *= ( directLight.visible && receiveShadow ) ? getShadow( directionalShadowMap[ i ]';
  const at = src.indexOf(key); if (at < 0) throw new Error('three.js light chunk changed');
  const mask = `{ vec3 sc = vDirectionalShadowCoord[ 0 ].xyz / vDirectionalShadowCoord[ 0 ].w; vec2 e = abs( sc.xy - .5 ); float inNear = step( max( e.x, e.y ), .496 );
    #if UNROLLED_LOOP_INDEX == 0
      directLight.color *= inNear;
    #else
      directLight.color *= 1. - inNear;
    #endif
    }\n`;
  // A light that the mask turned off does not read its shadow map.
  THREE.ShaderChunk.lights_fragment_begin = src.slice(0, at) + mask + src.slice(at).replace('directLight.visible && receiveShadow )', 'directLight.visible && receiveShadow && directLight.color != vec3( 0. ) )');
}
