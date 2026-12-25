import { Color, ShaderMaterial } from 'three';
import { FOLLOW_BONES, lightUniforms } from './light';

/** GLSL for the surroundings that a shiny surface mirrors: a floor, a sky and a bright sun. */
export const MIRROR = /* glsl */ `
  vec3 mirrored(vec3 way) {
    vec3 color = mix(uGround * .5, uSky * 1.1, smoothstep(-.35, .6, way.y));
    float sun = max(0., dot(way, normalize(uKeyDir)));
    return color + uKey * (smoothstep(.86, .93, sun) * 1.6 + pow(sun, 6.) * .35);
  }`;

/** Smooth, shiny things: nose, collar and bell. Reflections come from a painted sky, so no environment map is needed. */
export function gloss(kind: 'skin' | 'cloth' | 'metal', color: string): ShaderMaterial {
  return new ShaderMaterial({
    defines: { [kind.toUpperCase()]: 1 },
    uniforms: { ...lightUniforms(), uColor: { value: new Color(color) } },
    vertexShader: /* glsl */ `
      #include <common>
      #include <skinning_pars_vertex>
      varying vec3 vNormalAt, vWorld, vRest;
      void main() {
        vec3 at = position, outward = normal;
        vRest = position;
        #ifdef USE_SKINNING
          #include <skinbase_vertex>
          ${FOLLOW_BONES}
          at = (follow * vec4(at, 1.)).xyz;
          outward = mat3(follow) * outward;
        #endif
        vec4 world = modelMatrix * vec4(at, 1.);
        vWorld = world.xyz;
        vNormalAt = normalize(mat3(modelMatrix) * outward);
        gl_Position = projectionMatrix * viewMatrix * world;
      }`,
    fragmentShader: /* glsl */ `
      #include <common>
      uniform vec3 uColor, uKey, uKeyDir, uSky, uGround, uRim;
      varying vec3 vNormalAt, vWorld, vRest;

      ${MIRROR}

      void main() {
        vec3 N = normalize(vNormalAt), view = normalize(cameraPosition - vWorld), mirror = mirrored(reflect(-view, N));
        float wrapped = clamp((dot(N, normalize(uKeyDir)) + .3) / 1.3, 0., 1.);
        float edge = pow(1. - max(0., dot(N, view)), 4.);
        vec3 around = mix(uGround, uSky, N.y * .5 + .5), color;
        #ifdef METAL
          color = uColor * mirror * 1.15 + uColor * wrapped * uKey * .15 + mirror * edge * .5;
        #elif defined(CLOTH)
          float weave = .9 + .1 * sin(vRest.x * 160.) * sin(vRest.y * 160.);
          color = uColor * weave * (uKey * wrapped * .85 + around * .7) + uRim * edge * .25 + mirror * .03;
        #else
          color = uColor * (uKey * wrapped * .75 + around * .75) + mirror * (.055 + .5 * edge);
          color += vec3(.9, .25, .2) * pow(1. - wrapped, 2.) * .06; // light that shines through
        #endif
        gl_FragColor = vec4(color, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}
