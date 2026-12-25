import { Color, DoubleSide, ShaderMaterial, Vector3 } from 'three';
import { NOISE, type Shared } from './shaders';

/**
 * The sky: four colours, the sun or moon with its glow, soft drifting clouds, and stars.
 * It's drawn without tone mapping, so its top edge is exactly the colour of the page above it.
 */
export function skyMaterial(uniforms: Shared): ShaderMaterial {
  return new ShaderMaterial({
    side: DoubleSide,
    depthWrite: false,
    depthTest: false,
    uniforms: {
      ...uniforms,
      uTop: { value: new Color() },
      uSunColor: { value: new Color() },
      uCloud: { value: new Color() },
      /** Its place, from 0 to 1, and its size. */
      uSun: { value: new Vector3() },
      uStars: { value: 0 },
      uAspect: { value: 1 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vAt;
      void main() {
        vAt = position.xy * .5 + .5;
        gl_Position = vec4(position.xy, .9999, 1.);
      }`,
    fragmentShader: /* glsl */ `
      #include <common>
      ${NOISE}
      uniform vec3 uTop, uSkyMid, uSkyLow, uSunColor, uCloud, uSun;
      uniform float uStars, uAspect, uTime, uNight;
      varying vec2 vAt;

      float billows(vec2 p) {
        return noise(p) * .5 + noise(p * 2.1 + 3.) * .27 + noise(p * 4.3 + 7.) * .15 + noise(p * 8.7) * .08;
      }
      float cloud(vec2 p, float band) { return smoothstep(.52, .7, billows(p) + band); }

      void main() {
        float y = vAt.y;
        vec3 color = mix(uSkyLow, uSkyMid, smoothstep(.18, .62, y));
        color = mix(color, uTop, smoothstep(.55, .97, y));

        // the sun, or the moon with its spots
        vec2 fromSun = vec2((vAt.x - uSun.x) * uAspect, y - uSun.y);
        float far = length(fromSun), size = uSun.z;
        float shine = exp(-far * 4.2) * .55 + smoothstep(size * 2.1, size * .9, far) * .16;
        color = mix(color, uSunColor, shine * smoothstep(1., .82, y));
        vec3 face = uSunColor;
        if (uNight > .5) face *= .98 - smoothstep(.45, .7, noise(fromSun * 22. + 5.)) * .1;
        color = mix(color, face, smoothstep(size + .0035, size - .0035, far));

        // clouds, brighter on the side that catches the light
        vec2 at = vec2(vAt.x * uAspect * 2.3 + uTime * .008, y * 6.5);
        float band = .16 * (1. - abs(y - .62) * 3.);
        float here = cloud(at, band), beside = cloud(at + vec2(.05, .12), band);
        vec3 light = mix(uCloud, uSunColor, clamp(here - beside + .25, 0., 1.) * .6);
        color = mix(color, light, here * .62 * smoothstep(.98, .8, y) * smoothstep(.2, .4, y));

        // stars, one in some of the squares of a grid
        vec2 grid = vec2(vAt.x * uAspect, y) * 34., id = floor(grid);
        float luck = hash(id);
        vec2 off = vec2(hash(id + 3.), hash(id + 9.)) - .5;
        float star = smoothstep(.07, .0, length(fract(grid) - .5 - off * .7)) * step(.86, luck);
        star *= .6 + .4 * sin(uTime * 1.6 + luck * 60.);
        star *= smoothstep(.35, .7, y) * smoothstep(1., .9, y) * (1. - here);
        color += vec3(.9, .95, 1.) * star * uStars;

        gl_FragColor = vec4(color, 1.);
        #include <colorspace_fragment>
        gl_FragColor.rgb += (hash(gl_FragCoord.xy) - .5) / 255.; // a little grain, so slow blends don't show steps
      }`,
  });
}
