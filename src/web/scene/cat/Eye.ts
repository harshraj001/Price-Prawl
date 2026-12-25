import { Color, Group, InstancedBufferGeometry, Mesh, ShaderMaterial, SphereGeometry, Vector2, Vector3 } from 'three';
import type { Coat } from './coats';
import face from './face.json';
import { SOFT } from './fur';
import { applyLight, type Light, lightUniforms } from './light';
import { strandTexture } from './strands';

/** Layers of short fur on the lids. */
const LAYERS = 10;

/** A glassy eye with a real iris behind the cornea, and furry lids that can blink, squint or smile. */
export class Eye {
  readonly group = new Group();
  private readonly ball = ballMaterial();
  private readonly lid: ShaderMaterial;

  constructor(readonly side: -1 | 1) {
    const { x, y, z, r } = face.eye;
    this.lid = lidMaterial(side);
    this.group.position.set(side * x, y, z);
    const sphere = new SphereGeometry(r * 1.03, 44, 30),
      layers = new InstancedBufferGeometry();
    layers.setAttribute('position', sphere.attributes['position']!);
    layers.setAttribute('normal', sphere.attributes['normal']!);
    layers.setIndex(sphere.index);
    layers.instanceCount = LAYERS;
    const ball = new Mesh(new SphereGeometry(r, 40, 28), this.ball),
      lids = new Mesh(layers, this.lid);
    lids.renderOrder = 3;
    ball.frustumCulled = lids.frustumCulled = false;
    this.group.add(ball, lids);
  }

  dress(coat: Coat): void {
    const lid = coat.lids[this.side < 0 ? 0 : 1],
      fur = new Color(lid),
      dark = fur.r * 0.3 + fur.g * 0.6 + fur.b * 0.1 < 0.06;
    this.ball.uniforms['uIris']!.value.set(coat.iris);
    this.ball.uniforms['uInner']!.value.set(coat.irisIn);
    this.lid.uniforms['uFur']!.value.copy(fur);
    // On dark fur the lash line is lighter than the lid, or a closed eye would look like a black ball
    this.lid.uniforms['uInk']!.value.copy(dark ? fur.lerp(new Color('#ffe3cf'), 0.42) : new Color(coat.ink));
  }
  light(light: Light): void {
    applyLight(this.lid, light);
    this.ball.uniforms['uAmbient']!.value.set(light.key)
      .lerp(new Color(light.sky), 0.45)
      .multiplyScalar(0.62 + 0.24 * light.keyAmt);
  }
  /**
   * `open` and `smile` go from 0 to 1, and a smile turns a closed eye into a happy arch.
   * `pupil` goes from a slit at 0 to round at 1. `gaze` is a direction, seen from the head.
   */
  set(open: number, smile: number, pupil: number, gaze: Vector3): void {
    const mix = (whenOpen: number, whenShut: number) => whenOpen * open + whenShut * (1 - open),
      shut = -0.3 + 0.42 * smile,
      bend = -0.4 + smile,
      top = mix(0.78, shut),
      bottom = mix(-0.88, shut + 0.015);
    this.ball.uniforms['uLids']!.value.set(top, bottom);
    this.ball.uniforms['uPupil']!.value = pupil;
    this.ball.uniforms['uGaze']!.value.copy(gaze);
    this.lid.uniforms['uLids']!.value.set(top, bottom);
    this.lid.uniforms['uCurve']!.value.set(mix(0.34, bend), mix(0.34, -bend));
    this.group.scale.z = 0.8 + 0.2 * Math.min(1, open * 1.6); // a closed eye sits flatter
  }
}

const ballMaterial = () =>
  new ShaderMaterial({
    uniforms: {
      uGaze: { value: new Vector3(0, 0, 1) },
      uPupil: { value: 0.4 },
      uIris: { value: new Color() },
      uInner: { value: new Color() },
      uLids: { value: new Vector2(1, -1) },
      uAmbient: { value: new Color(1, 1, 1) },
    },
    vertexShader: /* glsl */ `
      varying vec3 vOut, vToCamera;
      void main() {
        vOut = normalize(position);
        vToCamera = (inverse(modelMatrix) * vec4(cameraPosition, 1.)).xyz - position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }`,
    fragmentShader: /* glsl */ `
      #include <common>
      uniform vec3 uGaze, uIris, uInner, uAmbient;
      uniform float uPupil;
      uniform vec2 uLids;
      varying vec3 vOut, vToCamera;

      float hash(float n) { return fract(sin(n) * 43758.5453); }
      float fibre(float at) {
        float i = floor(at), f = fract(at);
        return mix(hash(i), hash(i + 1.), f * f * (3. - 2. * f));
      }
      vec3 iris(vec2 at, float far) {
        float angle = atan(at.y, at.x);
        float fibres = fibre(angle * 14. + far * 2.) * .5 + fibre(angle * 31. - far * 3.) * .32 + fibre(angle * 70.) * .18;
        vec3 color = mix(uInner, uIris, smoothstep(.2, .82, far + (fibres - .5) * .34));
        color *= .72 + .62 * fibres;
        color *= mix(1., .28, smoothstep(.76, 1.02, far));
        // light gathers low in the iris
        float glow = smoothstep(.25, 1., -at.y * .75 + .45 - abs(at.x) * .2) * smoothstep(1.05, .55, far);
        color += uInner * glow * .55;
        float pupil = length(at / vec2(mix(.13, .66, uPupil), mix(.74, .72, uPupil)));
        return mix(color * smoothstep(.9, 1.12, pupil), vec3(.012, .01, .02), smoothstep(1.06, .92, pupil));
      }
      void main() {
        vec3 N = normalize(vOut), view = normalize(vToCamera), gaze = normalize(uGaze);
        vec3 right = normalize(cross(vec3(0., 1., 0.), gaze)), up = cross(gaze, right);
        // look through the cornea, bent like in water, at a flat iris behind it
        vec3 bent = refract(-view, N, 1. / 1.34);
        vec3 hit = N + bent * max(0., (.5 - dot(N, gaze)) / min(-.12, dot(bent, gaze)));
        vec2 at = vec2(dot(hit, right), dot(hit, up)) / .93;
        float far = length(at);
        vec3 color = mix(iris(at, far), vec3(.275, .2, .215), smoothstep(.97, 1.04, far)) * uAmbient;
        color *= mix(1., .34, smoothstep(uLids.x - .55, uLids.x + .02, N.y + abs(N.x) * .12)); // the lid's shadow

        // two lamps, the sky and the edge, on the wet surface
        float lamp = smoothstep(.945, .965, dot(N, normalize(vec3(-.42, .5, .82)))) * .95;
        lamp += smoothstep(.985, .992, dot(N, normalize(vec3(.4, -.3, .9)))) * .6;
        float sky = smoothstep(.55, .95, reflect(-view, N).y) * .16;
        color += lamp + vec3(.75, .88, 1.) * (sky + pow(1. - max(0., dot(N, view)), 4.) * .35);
        gl_FragColor = vec4(color, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });

const lidMaterial = (side: number) =>
  new ShaderMaterial({
    ...SOFT,
    uniforms: {
      ...lightUniforms(),
      uLids: { value: new Vector2(1, -1) },
      uCurve: { value: new Vector2(0.3, 0.3) },
      uFur: { value: new Color() },
      uInk: { value: new Color() },
      uSide: { value: side },
      uStrands: { value: strandTexture() },
    },
    vertexShader: /* glsl */ `
      uniform float uSide;
      varying vec3 vOut, vNormalAt;
      varying float vHeight;
      void main() {
        vHeight = float(gl_InstanceID) / ${LAYERS - 1}.;
        vOut = normalize(position);
        vec3 away = normalize(vec3(vOut.x + uSide * .25, vOut.y - .1, 0.));
        vec3 at = position + (vOut * vHeight + away * vHeight * vHeight * .8) * .034;
        vNormalAt = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(at, 1.);
      }`,
    fragmentShader: /* glsl */ `
      precision highp sampler3D;
      #include <common>
      uniform vec2 uLids, uCurve;
      uniform float uSide;
      uniform sampler3D uStrands;
      uniform vec3 uFur, uInk, uKey, uKeyDir, uSky, uGround;
      varying vec3 vOut, vNormalAt;
      varying float vHeight;
      void main() {
        vec3 at = normalize(vOut);
        if (at.z < -.2) discard;
        // the opening between the lids
        float tilt = at.x * uSide * .1, bow = at.x * at.x;
        float top = uLids.x - bow * uCurve.x + tilt, bottom = uLids.y + bow * uCurve.y + tilt;
        float inside = min(top - at.y, at.y - bottom);
        if (inside > 0.) discard;
        float line = smoothstep(-.115, -.05, inside) * smoothstep(1.02, .8, abs(at.x));

        vec2 hair = texture(uStrands, vec3(at.xy, at.z + .3) * .78).rg;
        float fade = 1.;
        if (vHeight >= .001) fade = smoothstep(0., .22, hair.r - vHeight * .85) * (1. - smoothstep(.05, .5, line));
        if (fade < .03) discard;
        vec3 N = normalize(vNormalAt), color = uFur * (.86 + .28 * hair.g);
        float wrapped = clamp((dot(N, normalize(uKeyDir)) + .45) / 1.45, 0., 1.);
        color *= (uKey * wrapped * wrapped + mix(uGround, uSky, N.y * .5 + .5) * .85) * mix(.6, 1.08, vHeight);
        gl_FragColor = vec4(mix(color, uInk * (.6 + .4 * wrapped), line), 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        gl_FragColor.rgb *= fade;
        gl_FragColor.a = fade;
      }`,
  });
