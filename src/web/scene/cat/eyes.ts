import { strandTexture, type Light } from './fur';
import {
  Color,
  CustomBlending,
  Group,
  InstancedBufferGeometry,
  Mesh,
  OneFactor,
  OneMinusSrcAlphaFactor,
  ShaderMaterial,
  SphereGeometry,
  Vector2,
  Vector3,
} from 'three';
import face from './face.json';

/** A glassy eye with a real iris behind the cornea, plus lids that can blink, squint or smile. */
export class Eye {
  readonly group = new Group();
  private readonly ball: ShaderMaterial;
  private readonly lid: ShaderMaterial;
  constructor(readonly side: -1 | 1) {
    const e = face.eye;
    this.group.position.set(side * e.x, e.y, e.z);
    const common =
      'varying vec3 vO, vEye; void main() { vO = normalize(position); vec3 cam = (inverse(modelMatrix) * vec4(cameraPosition, 1.)).xyz; vEye = cam - position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }';
    this.ball = new ShaderMaterial({
      uniforms: {
        uGaze: { value: new Vector3(0, 0, 1) },
        uPupil: { value: 0.4 },
        uIris: { value: new Color() },
        uInner: { value: new Color() },
        uLid: { value: new Vector2(1, -1) },
        uSpark: { value: 1 },
        uAmbient: { value: new Color(1, 1, 1) },
      },
      vertexShader: common,
      fragmentShader: /* glsl */ `
        #include <common>
        uniform vec3 uGaze, uIris, uInner, uAmbient; uniform float uPupil, uSpark; uniform vec2 uLid; varying vec3 vO, vEye;
        float h1(float n) { return fract(sin(n) * 43758.5453); }
        float fibre(float a) { float i = floor(a), f = fract(a); f = f * f * (3. - 2. * f); return mix(h1(i), h1(i + 1.), f); }
        void main() {
          vec3 N = normalize(vO), V = normalize(vEye), G = normalize(uGaze), X = normalize(cross(vec3(0., 1., 0.), G)), Y = cross(G, X);
          vec3 R = refract(-V, N, 1. / 1.34); float t = (.5 - dot(N, G)) / min(-.12, dot(R, G)); vec3 q = N + R * max(0., t); vec2 uv = vec2(dot(q, X), dot(q, Y)) / .93; float r = length(uv), ang = atan(uv.y, uv.x);
          float f = fibre(ang * 14. + r * 2.) * .5 + fibre(ang * 31. - r * 3.) * .32 + fibre(ang * 70.) * .18;
          vec3 iris = mix(uInner, uIris, smoothstep(.2, .82, r + (f - .5) * .34)); iris *= .72 + .62 * f; iris *= mix(1., .28, smoothstep(.76, 1.02, r));
          float glow = smoothstep(.25, 1., -uv.y * .75 + .45 - abs(uv.x) * .2) * smoothstep(1.05, .55, r); iris += uInner * glow * .55; // light pooling low in the iris
          float slit = mix(.13, .66, uPupil), tall = mix(.74, .72, uPupil); float p = length(uv / vec2(slit, tall)); iris *= smoothstep(.9, 1.12, p) ; iris = mix(iris, vec3(.012, .01, .02), smoothstep(1.06, .92, p));
          vec3 white = mix(vec3(.62, .5, .5), vec3(.16, .1, .12), .75); vec3 c = mix(iris, white, smoothstep(.97, 1.04, r)) * uAmbient;
          c *= mix(1., .34, smoothstep(uLid.x - .55, uLid.x + .02, N.y + abs(N.x) * .12)); // shade from the upper lid
          vec3 H1 = normalize(vec3(-.42, .5, .82)), H2 = normalize(vec3(.4, -.3, .9)); vec3 F = reflect(-V, N);
          float s1 = smoothstep(.945, .965, dot(N, H1)), s2 = smoothstep(.985, .992, dot(N, H2)), win = smoothstep(.55, .95, F.y) * .16, fres = pow(1. - max(0., dot(N, V)), 4.);
          c += vec3(1.) * (s1 * .95 + s2 * .6) * uSpark + vec3(.75, .88, 1.) * (win + fres * .35);
          gl_FragColor = vec4(c, 1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    this.lid = new ShaderMaterial({
      uniforms: {
        uLid: { value: new Vector2(1, -1) },
        uCurve: { value: new Vector2(0.3, 0.3) },
        uFurC: { value: new Color() },
        uInk: { value: new Color() },
        uSide: { value: side },
        uTex: { value: strandTexture() },
        uKey: { value: new Color() },
        uKeyDir: { value: new Vector3() },
        uSky: { value: new Color() },
        uGround: { value: new Color() },
      },
      transparent: true,
      blending: CustomBlending,
      blendSrc: OneFactor,
      blendDst: OneMinusSrcAlphaFactor,
      blendSrcAlpha: OneFactor,
      blendDstAlpha: OneMinusSrcAlphaFactor,
      vertexShader: /* glsl */ `
        uniform float uSide; varying vec3 vO, vN; varying float vH;
        void main() { vH = float(gl_InstanceID) / 9.; vO = normalize(position); vec3 away = normalize(vec3(vO.x + uSide * .25, vO.y - .1, 0.)); vec3 p = position + (vO * vH + away * vH * vH * .8) * .034; vN = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.); }`,
      fragmentShader: /* glsl */ `
        precision highp sampler3D;
        #include <common>
        uniform vec2 uLid, uCurve; uniform float uSide; uniform sampler3D uTex; uniform vec3 uFurC, uInk, uKey, uKeyDir, uSky, uGround; varying vec3 vO, vN; varying float vH;
        void main() {
          vec3 N = normalize(vO); if (N.z < -.2) discard;
          float x = N.x, tilt = x * uSide * .1, up = uLid.x - x * x * uCurve.x + tilt, low = uLid.y + x * x * uCurve.y + tilt, gap = min(up - N.y, N.y - low);
          if (gap > 0.) discard;
          float line = smoothstep(-.115, -.05, gap) * smoothstep(1.02, .8, abs(x)); vec2 hair = texture(uTex, vec3(N.xy, N.z + .3) * .78).rg;
          float fade = vH < .001 ? 1. : smoothstep(0., .22, hair.r - vH * .85) * (1. - smoothstep(.05, .5, line)); if (fade < .03) discard;
          vec3 n = normalize(vN), c = uFurC * (.86 + .28 * hair.g); float w = clamp((dot(n, normalize(uKeyDir)) + .45) / 1.45, 0., 1.);
          c *= (uKey * w * w + mix(uGround, uSky, n.y * .5 + .5) * .85) * mix(.6, 1.08, vH);
          c = mix(c, uInk * (.6 + .4 * w), line); gl_FragColor = vec4(c, 1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          gl_FragColor.rgb *= fade; gl_FragColor.a = fade;
        }`,
    });
    const lidShape = new InstancedBufferGeometry();
    {
      const s = new SphereGeometry(e.r * 1.03, 44, 30);
      lidShape.setAttribute('position', s.attributes['position']!);
      lidShape.setAttribute('normal', s.attributes['normal']!);
      lidShape.setIndex(s.index);
      lidShape.instanceCount = 10;
    }
    this.group.add(new Mesh(new SphereGeometry(e.r, 40, 28), this.ball), new Mesh(lidShape, this.lid));
    this.group.children[1]!.renderOrder = 3;
    for (const m of this.group.children) m.frustumCulled = false;
  }
  /** On dark fur the lash line is drawn lighter than the lid, or a closed eye would look like a black ball. */
  colours(iris: string, inner: string, lid: string, ink: string): void {
    const fur = new Color(lid),
      line =
        fur.r * 0.3 + fur.g * 0.6 + fur.b * 0.1 < 0.06 ? fur.clone().lerp(new Color('#ffe3cf'), 0.42) : new Color(ink);
    (this.ball.uniforms['uIris']!.value as Color).set(iris);
    (this.ball.uniforms['uInner']!.value as Color).set(inner);
    (this.lid.uniforms['uFurC']!.value as Color).set(lid);
    (this.lid.uniforms['uInk']!.value as Color).copy(line);
  }
  light(l: Light, ambient: Color): void {
    (this.ball.uniforms['uAmbient']!.value as Color).copy(ambient);
    const u = this.lid.uniforms;
    (u['uKey']!.value as Color).set(l.key).multiplyScalar(l.keyAmt);
    (u['uKeyDir']!.value as Vector3).set(...l.keyDir);
    (u['uSky']!.value as Color).set(l.sky);
    (u['uGround']!.value as Color).set(l.ground);
  }
  /** open 0..1 · smile 0..1 turns a closed eye into a happy arch · pupil 0 slit .. 1 round · gaze is a direction in head space */
  set(open: number, smile: number, pupil: number, gaze: Vector3): void {
    const mix = (a: number, b: number) => a * open + b * (1 - open),
      shut = -0.3 + 0.42 * smile,
      top = mix(0.78, shut),
      low = mix(-0.88, shut + 0.015),
      bend = -0.4 + 1.0 * smile;
    (this.ball.uniforms['uLid']!.value as Vector2).set(top, low);
    const l = this.lid.uniforms;
    (l['uLid']!.value as Vector2).set(top, low);
    (l['uCurve']!.value as Vector2).set(mix(0.34, bend), mix(0.34, -bend));
    this.group.scale.z = 0.8 + 0.2 * Math.min(1, open * 1.6); // a closed eye sits flatter
    this.ball.uniforms['uPupil']!.value = pupil;
    (this.ball.uniforms['uGaze']!.value as Vector3).copy(gaze);
  }
}
