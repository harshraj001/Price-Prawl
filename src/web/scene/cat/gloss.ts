import { Color, ShaderMaterial, Vector3 } from 'three';
import type { Light } from './fur';

/** Smooth, shiny things: nose, collar, bell, fish. Reflections come from a painted sky, so no environment map is needed. */
export function gloss(kind: 'skin' | 'cloth' | 'metal' | 'fish', color: string): ShaderMaterial {
  return new ShaderMaterial({
    defines: { [kind.toUpperCase()]: 1 },
    uniforms: {
      uColor: { value: new Color(color) },
      uKey: { value: new Color() },
      uKeyDir: { value: new Vector3() },
      uSky: { value: new Color() },
      uGround: { value: new Color() },
      uRim: { value: new Color() },
    },
    vertexShader: /* glsl */ `
      #include <common>
      #include <skinning_pars_vertex>
      attribute vec4 marks; varying vec3 vN, vW, vR; varying vec4 vM;
      void main() {
        vec3 p = position, n = normal; vR = position; vM = marks;
        #ifdef USE_SKINNING
          #include <skinbase_vertex>
          mat4 sk = bindMatrixInverse * (skinWeight.x * boneMatX + skinWeight.y * boneMatY + skinWeight.z * boneMatZ + skinWeight.w * boneMatW) * bindMatrix; p = (sk * vec4(p, 1.)).xyz; n = mat3(sk) * n;
        #endif
        vec4 w = modelMatrix * vec4(p, 1.); vW = w.xyz; vN = normalize(mat3(modelMatrix) * n); gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */ `
      #include <common>
      uniform vec3 uColor, uKey, uKeyDir, uSky, uGround, uRim; varying vec3 vN, vW, vR; varying vec4 vM;
      vec3 room(vec3 d) { vec3 c = mix(uGround * .5, uSky * 1.1, smoothstep(-.35, .6, d.y)); vec3 k = normalize(uKeyDir); float s = max(0., dot(d, k)); return c + uKey * (smoothstep(.86, .93, s) * 1.6 + pow(s, 6.) * .35); }
      void main() {
        vec3 N = normalize(vN), V = normalize(cameraPosition - vW), R = reflect(-V, N); float d = dot(N, normalize(uKeyDir)), wrap = clamp((d + .3) / 1.3, 0., 1.), f = pow(1. - max(0., dot(N, V)), 4.); vec3 base = uColor, c;
        #ifdef FISH
          vec2 q = vec2(vR.x * 24., vR.y * 20.); q.x += mod(floor(q.y), 2.) * .5; vec2 g = vec2(fract(q.x), fract(q.y)) - vec2(.15, .5); float sc = smoothstep(.52, .8, length(g * vec2(.95, 1.25))); float body = smoothstep(-.3, -.2, vR.x) * (1. - smoothstep(.2, .3, vR.x)) * (1. - vM.g);
          base = mix(base, vec3(1., .82, .55), vM.r * .75); base = mix(base, base * vec3(1.12, .5, .3), sc * body * .8); base = mix(base, vec3(1., .34, .1), vM.g * .8); base *= mix(1., .72 + .28 * sin(vR.x * 90. + vR.y * 40.), vM.g * .6);
          vec2 e = vR.xy - vec2(-.265, .035); float er = length(e); base = mix(base, vec3(1.), smoothstep(.044, .038, er)); base = mix(base, vec3(.02), smoothstep(.028, .022, er)); base = mix(base, vec3(1.), smoothstep(.011, .007, length(e - vec2(-.009, .011))));
          float gill = smoothstep(.012, .004, abs(length(vR.xy - vec2(-.29, 0.)) - .13)) * smoothstep(.12, .05, abs(vR.y)) * step(-.2, vR.x); base *= 1. - .35 * gill;
          c = base * (uKey * wrap * .8 + mix(uGround, uSky, N.y * .5 + .5) * .7) + room(R) * (.1 + .55 * f) + vec3(.3, .7, .8) * pow(max(0., dot(N, normalize(V + vec3(0., .8, 0.)))), 8.) * .22 * body;
        #elif defined(METAL)
          c = base * room(R) * 1.15 + base * wrap * uKey * .15 + room(R) * f * .5;
        #elif defined(CLOTH)
          float weave = .9 + .1 * sin(vR.x * 160.) * sin(vR.y * 160.); c = base * weave * (uKey * wrap * .85 + mix(uGround, uSky, N.y * .5 + .5) * .7) + uRim * f * .25 + room(R) * .03;
        #else
          c = base * (uKey * wrap * .75 + mix(uGround, uSky, N.y * .5 + .5) * .75) + vec3(.9, .25, .2) * pow(1. - wrap, 2.) * .06 + room(R) * (.055 + .5 * f);
        #endif
        gl_FragColor = vec4(c, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}
export function lightGloss(m: ShaderMaterial, l: Light): void {
  const u = m.uniforms;
  (u['uKey']!.value as Color).set(l.key).multiplyScalar(l.keyAmt);
  (u['uKeyDir']!.value as Vector3).set(...l.keyDir);
  (u['uSky']!.value as Color).set(l.sky);
  (u['uGround']!.value as Color).set(l.ground);
  (u['uRim']!.value as Color).set(l.rim).multiplyScalar(l.rimAmt);
}
