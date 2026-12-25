import {
  AdditiveBlending,
  Color,
  DoubleSide,
  type IUniform,
  MeshBasicMaterial,
  MeshLambertMaterial,
  ShaderMaterial,
  Vector2,
  type WebGLProgramParametersWithUniforms as Program,
} from 'three';

/** What every shader in the street needs to know, set once for all of them. */
export interface Shared {
  uTime: IUniform<number>;
  /** How many of the windows are lit, from 0 to 1. */
  uLit: IUniform<number>;
  uNight: IUniform<number>;
  uHaze: IUniform<Color>;
  uSkyLow: IUniform<Color>;
  uSkyMid: IUniform<Color>;
}
export const shared = (): Shared => ({
  uTime: { value: 0 },
  uLit: { value: 0.3 },
  uNight: { value: 0 },
  uHaze: { value: new Color() },
  uSkyLow: { value: new Color() },
  uSkyMid: { value: new Color() },
});

/** Numbers that look random but are the same for the same place, and a soft noise made of them. */
export const NOISE = /* glsl */ `
  float hash(float n) { return fract(sin(n * 91.17) * 43758.5453); }
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3. - 2. * f);
    return mix(mix(hash(i), hash(i + vec2(1., 0.)), f.x), mix(hash(i + vec2(0., 1.)), hash(i + 1.), f.x), f.y);
  }`;

/** Adds code after a named part of one of three.js's own shaders. */
export const after = (code: string, part: string, more: string): string =>
  code.replace(`#include <${part}>`, `#include <${part}>\n${more}`);

/** Everything solid on the roofs and in the street. `extra` above 0 glows. Between -1 and 0 it's cloth in the wind. */
export function solidMaterial(uniforms: Shared): MeshLambertMaterial {
  const material = new MeshLambertMaterial({ vertexColors: true, side: DoubleSide });
  material.onBeforeCompile = (program) => {
    Object.assign(program.uniforms, uniforms);
    program.vertexShader = after(
      program.vertexShader,
      'common',
      `attribute float extra;
      uniform float uTime;
      varying float vGlow;
      varying vec3 vPos;`,
    );
    program.vertexShader = after(
      program.vertexShader,
      'begin_vertex',
      `vGlow = max(0., extra);
      vPos = position;
      if (extra < 0.) {
        float x = position.x;
        transformed.z += (sin(uTime * 2.1 + x * 3.1) * .16 + sin(uTime * 3.7 + x * 7.) * .05) * -extra;
        transformed.x += sin(uTime * 1.7 + x * 2.) * .05 * -extra;
      }`,
    );
    program.fragmentShader = after(
      program.fragmentShader,
      'common',
      `uniform vec3 uHaze;
      uniform float uNight, uTime;
      varying float vGlow;
      varying vec3 vPos;`,
    );
    program.fragmentShader = after(
      program.fragmentShader,
      'emissivemap_fragment',
      `float flicker = .75 + .25 * sin(uTime * 2.4 + floor(vPos.x * 3.) * 2.1);
      totalEmissiveRadiance += diffuseColor.rgb * vGlow * flicker * mix(.8, 1.25, uNight);`,
    );
    program.fragmentShader = after(
      program.fragmentShader,
      'opaque_fragment',
      `float low = smoothstep(2.2, -.4, vPos.y) * step(vGlow, .01); // haze near the street
      gl_FragColor.rgb = mix(gl_FragColor.rgb, uHaze, low * .14);`,
    );
  };
  return material;
}

/** Birds and kites. */
export const plain = new MeshLambertMaterial({ vertexColors: true, side: DoubleSide });

/** Traffic, with lamps that glow. */
export const plainGlow = new MeshLambertMaterial({ vertexColors: true });
plainGlow.onBeforeCompile = (program: Program) => {
  program.vertexShader = after(program.vertexShader, 'common', 'attribute float extra; varying float vGlow;');
  program.vertexShader = after(program.vertexShader, 'begin_vertex', 'vGlow = max(0., extra);');
  program.fragmentShader = after(program.fragmentShader, 'common', 'varying float vGlow;');
  program.fragmentShader = after(
    program.fragmentShader,
    'emissivemap_fragment',
    'totalEmissiveRadiance += diffuseColor.rgb * vGlow;',
  );
};

/** Rows of far buildings that fade into the evening haze. `extra` says how much. */
export function farMaterial(uniforms: Shared): ShaderMaterial {
  return new ShaderMaterial({
    vertexColors: true,
    uniforms: {
      ...uniforms,
      uTint: { value: new Color() },
      uSun: { value: new Vector2() },
      uSunColor: { value: new Color() },
    },
    vertexShader: /* glsl */ `
      attribute float extra;
      varying vec3 vPos, vNor;
      varying float vHaze;
      void main() {
        vPos = position;
        vNor = normal;
        vHaze = extra;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }`,
    fragmentShader: /* glsl */ `
      #include <common>
      ${NOISE}
      uniform vec3 uHaze, uTint, uSkyLow, uSunColor;
      uniform float uLit, uNight;
      uniform vec2 uSun;
      varying vec3 vPos, vNor;
      varying float vHaze;
      void main() {
        vec3 color = mix(uTint, uHaze, vHaze);
        color *= vNor.y > .5 ? 1.16 : abs(vNor.x) > .5 ? .92 : 1.;
        float sun = exp(-length(vPos.xy - uSun) * .32);
        color = mix(color, uSunColor, sun * .38 * (1. - uNight * .4));

        // small lit windows
        vec2 grid = vec2(vPos.x * 2.6, vPos.y * 2.1), id = floor(grid), at = fract(grid);
        float window = step(.28, at.x) * step(at.x, .72) * step(.3, at.y) * step(at.y, .74) * step(.5, vNor.z);
        window *= step(hash(id + floor(vHaze * 9.)), uLit * .55);
        color = mix(color, mix(vec3(1., .82, .46), color, .25 + .45 * vHaze), window * (.35 + .55 * uNight));

        color = mix(color, mix(uHaze, uSkyLow, .4), smoothstep(6., -1., vPos.y) * .5);
        gl_FragColor = vec4(color, 1.);
        #include <colorspace_fragment>
      }`,
  });
}

/** The soft shine around lamps, bulbs and the fish. */
export function glowMaterial(): ShaderMaterial {
  return new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    uniforms: { uColor: { value: new Color('#ffd27a') }, uAmt: { value: 1 } },
    vertexShader: /* glsl */ `
      varying vec2 vAt;
      void main() {
        vAt = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uAmt;
      varying vec2 vAt;
      void main() {
        float shine = pow(max(0., 1. - length(vAt - .5) * 2.), 2.2) * uAmt;
        gl_FragColor = vec4(uColor * shine, shine);
      }`,
  });
}

/** The cat's shadow: dark in the middle, nothing at the edge. */
export function softShadow(): MeshBasicMaterial {
  const material = new MeshBasicMaterial({ color: '#1a1020', transparent: true, depthWrite: false });
  material.onBeforeCompile = (program) => {
    program.vertexShader = after(program.vertexShader, 'common', 'varying vec2 vAt;');
    program.vertexShader = after(program.vertexShader, 'begin_vertex', 'vAt = uv;');
    program.fragmentShader = after(program.fragmentShader, 'common', 'varying vec2 vAt;');
    program.fragmentShader = after(
      program.fragmentShader,
      'opaque_fragment',
      'gl_FragColor.a *= smoothstep(1., .1, length(vAt - .5) * 2.);',
    );
  };
  return material;
}
