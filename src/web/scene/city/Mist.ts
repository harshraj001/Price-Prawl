import { type Color, type IUniform, Mesh, PlaneGeometry, ShaderMaterial } from 'three';
import { NOISE, type Shared } from './shaders';
import { mistFrom } from './view';

/** How long it takes to clear, in seconds. */
const LIFTING = 0.9;

/** Hides the street ahead of the cat, so that nobody knows the next price before it does. */
export class Mist {
  readonly body: Mesh<PlaneGeometry, ShaderMaterial>;
  /** From 0, closed, to 1, gone. */
  private gone = 1;
  private lifting = false;

  constructor(uniforms: Shared, cloud: IUniform<Color>) {
    this.body = new Mesh(new PlaneGeometry(2, 2), mistMaterial(uniforms, cloud));
    this.body.frustumCulled = false;
    this.body.renderOrder = 20; // over everything
    this.body.visible = false;
  }
  close(): void {
    this.gone = 0;
    this.lifting = false;
  }
  lift(): void {
    this.lifting = true;
  }
  clear(): void {
    this.gone = 1;
  }
  /** `x` is where the cat is, from 0 to 1. `aspect` is the width of the picture for a height of 1. */
  update(dt: number, x: number, aspect: number, still: boolean): void {
    if (this.lifting) this.gone = still ? 1 : Math.min(1, this.gone + dt / LIFTING);
    this.body.visible = this.gone < 1;
    const { uniforms } = this.body.material,
      from = mistFrom(x, aspect);
    uniforms['uAspect']!.value = aspect;
    uniforms['uFrom']!.value = from + (aspect + 0.4 - from) * this.gone ** 1.6;
    uniforms['uThick']!.value = 1 - this.gone ** 3;
  }
  dispose(): void {
    this.body.geometry.dispose();
    this.body.material.dispose();
  }
}

/** Banks of low cloud in the colours of the sky. The road stays clear, because it's the same everywhere. */
function mistMaterial(uniforms: Shared, cloud: IUniform<Color>): ShaderMaterial {
  return new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    depthTest: false,
    uniforms: { ...uniforms, uCloud: cloud, uAspect: { value: 1 }, uFrom: { value: 0 }, uThick: { value: 1 } },
    vertexShader: /* glsl */ `
      varying vec2 vAt;
      void main() {
        vAt = position.xy * .5 + .5;
        gl_Position = vec4(position.xy, 0., 1.);
      }`,
    fragmentShader: /* glsl */ `
      #include <common>
      ${NOISE}
      uniform vec3 uHaze, uSkyLow, uCloud;
      uniform float uTime, uAspect, uFrom, uThick;
      varying vec2 vAt;

      float billows(vec2 p) {
        return noise(p) * .54 + noise(p * 2.1 + 3.) * .28 + noise(p * 4.3 + 7.) * .18;
      }
      void main() {
        float x = vAt.x * uAspect, y = vAt.y;
        vec2 at = vec2(x * 2.3 - uTime * .07, y * 4.);
        float here = billows(at), above = billows(at + vec2(-.1, .35));
        float puff = smoothstep(.3, .7, here) - .5;

        // Thick enough to hide the tallest roof, and gone before the top, where the page begins
        float alpha = smoothstep(0., .16, x - uFrom + puff * .14);
        alpha *= smoothstep(.96, .87, y - puff * .07) * smoothstep(1., .96, y);
        alpha *= smoothstep(.03, .12, y + puff * .04);

        // Each billow is lighter on top, and the glow of the low sky comes through near the street
        vec3 color = mix(uHaze, uCloud, clamp(.45 + puff * .35 + (here - above) * .9, 0., 1.));
        color = mix(color, uSkyLow, .34 * smoothstep(.75, .1, y));
        gl_FragColor = vec4(color, alpha * uThick);
        #include <colorspace_fragment>
      }`,
  });
}
