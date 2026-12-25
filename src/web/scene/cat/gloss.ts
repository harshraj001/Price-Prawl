import { Color, ShaderMaterial } from 'three';
import { FOLLOW_BONES, lightUniforms } from './light';

/** Smooth, shiny things: nose, collar, bell, fish. Reflections come from a painted sky, so no environment map is needed. */
export function gloss(kind: 'skin' | 'cloth' | 'metal' | 'fish', color: string): ShaderMaterial {
  return new ShaderMaterial({
    defines: { [kind.toUpperCase()]: 1 },
    uniforms: { ...lightUniforms(), uColor: { value: new Color(color) } },
    vertexShader: /* glsl */ `
      #include <common>
      #include <skinning_pars_vertex>
      attribute vec4 marks; // on the fish: belly and fins
      varying vec3 vNormalAt, vWorld, vRest;
      varying vec4 vMarks;
      void main() {
        vec3 at = position, outward = normal;
        vRest = position;
        vMarks = marks;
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
      varying vec4 vMarks;

      /** The surroundings that the surface mirrors: a floor, a sky and a bright sun. */
      vec3 mirrored(vec3 way) {
        vec3 color = mix(uGround * .5, uSky * 1.1, smoothstep(-.35, .6, way.y));
        float sun = max(0., dot(way, normalize(uKeyDir)));
        return color + uKey * (smoothstep(.86, .93, sun) * 1.6 + pow(sun, 6.) * .35);
      }
      #ifdef FISH
        float onBody() {
          return smoothstep(-.3, -.2, vRest.x) * (1. - smoothstep(.2, .3, vRest.x)) * (1. - vMarks.g);
        }
        vec3 fishSkin(vec3 color) {
          vec2 grid = vec2(vRest.x * 24., vRest.y * 20.);
          grid.x += mod(floor(grid.y), 2.) * .5;
          float scale = smoothstep(.52, .8, length((fract(grid) - vec2(.15, .5)) * vec2(.95, 1.25)));
          color = mix(color, vec3(1., .82, .55), vMarks.r * .75); // belly
          color = mix(color, color * vec3(1.12, .5, .3), scale * onBody() * .8);
          color = mix(color, vec3(1., .34, .1), vMarks.g * .8); // fins, with rays
          color *= mix(1., .72 + .28 * sin(vRest.x * 90. + vRest.y * 40.), vMarks.g * .6);

          vec2 eye = vRest.xy - vec2(-.265, .035);
          float far = length(eye);
          color = mix(color, vec3(1.), smoothstep(.044, .038, far));
          color = mix(color, vec3(.02), smoothstep(.028, .022, far));
          color = mix(color, vec3(1.), smoothstep(.011, .007, length(eye - vec2(-.009, .011))));
          float gill = smoothstep(.012, .004, abs(length(vRest.xy - vec2(-.29, 0.)) - .13));
          return color * (1. - .35 * gill * smoothstep(.12, .05, abs(vRest.y)) * step(-.2, vRest.x));
        }
      #endif

      void main() {
        vec3 N = normalize(vNormalAt), view = normalize(cameraPosition - vWorld), mirror = mirrored(reflect(-view, N));
        float wrapped = clamp((dot(N, normalize(uKeyDir)) + .3) / 1.3, 0., 1.);
        float edge = pow(1. - max(0., dot(N, view)), 4.);
        vec3 around = mix(uGround, uSky, N.y * .5 + .5), color;
        #ifdef FISH
          color = fishSkin(uColor) * (uKey * wrapped * .8 + around * .7) + mirror * (.1 + .55 * edge);
          color += vec3(.3, .7, .8) * pow(max(0., dot(N, normalize(view + vec3(0., .8, 0.)))), 8.) * .22 * onBody();
        #elif defined(METAL)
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
