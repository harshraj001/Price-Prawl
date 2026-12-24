import {
  Color,
  CustomBlending,
  Data3DTexture,
  LinearFilter,
  OneFactor,
  OneMinusSrcAlphaFactor,
  RGFormat,
  RepeatWrapping,
  ShaderMaterial,
  UnsignedByteType,
  Vector3,
  Vector4,
} from 'three';
import type { Coat } from './coats';

/** Lets the page answer a tap or a key before the next heavy step. */
export const breathe = (): Promise<void> => new Promise((done) => setTimeout(done));

let strands: Data3DTexture | null = null;
/** Hairs seen end-on, as a repeating block. Red: how tall the hair is here. Green: a random number for that hair. */
export function strandTexture(): Data3DTexture {
  if (strands) return strands;
  const N = 96,
    C = 24,
    k = N / C,
    d = new Uint8Array(N * N * N * 2);
  let seed = 1234567;
  const rnd = () => {
    seed = (seed * 1664525 + 1013904223) | 0;
    return ((seed >>> 8) & 0xffff) / 65536;
  };
  for (let c = 0; c < C * C * C; c++) {
    const cx = ((c % C) + 0.5 + (rnd() - 0.5) * 0.9) * k,
      cy = ((((c / C) | 0) % C) + 0.5 + (rnd() - 0.5) * 0.9) * k,
      cz = (((c / (C * C)) | 0) + 0.5 + (rnd() - 0.5) * 0.9) * k,
      tall = 0.62 + 0.38 * rnd(),
      id = (rnd() * 255) | 0,
      R = 2.7;
    // Only the points inside the sphere are visited. This runs while the page is starting, so it has to be quick
    for (let z = Math.ceil(cz - R); z <= cz + R; z++) {
      const slab = ((z + N) % N) * N * N;
      for (let y = Math.ceil(cy - R); y <= cy + R; y++) {
        const away = (z - cz) ** 2 + (y - cy) ** 2;
        if (away >= R * R) continue;
        const row = slab + ((y + N) % N) * N,
          half = Math.sqrt(R * R - away);
        for (let x = Math.ceil(cx - half); x <= cx + half; x++) {
          const v = (tall * (1 - Math.sqrt((x - cx) ** 2 + away) / R) * 255) | 0,
            i = (row + ((x + N) % N)) * 2;
          if (v > d[i]!) {
            d[i] = v;
            d[i + 1] = id;
          }
        }
      }
    }
  }
  const t = new Data3DTexture(d, N, N, N);
  t.format = RGFormat;
  t.type = UnsignedByteType;
  t.minFilter = t.magFilter = LinearFilter;
  t.wrapS = t.wrapT = t.wrapR = RepeatWrapping;
  t.unpackAlignment = 1;
  t.needsUpdate = true;
  return (strands = t);
}

export interface Light {
  key: string;
  keyDir: [number, number, number];
  keyAmt: number;
  sky: string;
  ground: string;
  rim: string;
  rimAmt: number;
}
export const DAYLIGHT: Light = {
  key: '#fff0d8',
  keyDir: [-0.45, 0.8, 0.75],
  keyAmt: 1.9,
  sky: '#cfe3ff',
  ground: '#a68b78',
  rim: '#ffe2b0',
  rimAmt: 0.9,
};

export function furMaterial(shells: number): ShaderMaterial {
  return new ShaderMaterial({
    transparent: true,
    depthWrite: true,
    blending: CustomBlending,
    blendSrc: OneFactor,
    blendDst: OneMinusSrcAlphaFactor,
    blendSrcAlpha: OneFactor,
    blendDstAlpha: OneMinusSrcAlphaFactor,
    uniforms: {
      uShells: { value: shells },
      uTime: { value: 0 },
      uFur: { value: strandTexture() },
      uDensity: { value: 3.9 },
      uLen: { value: 1 },
      uWind: { value: 0.5 },
      uHand: { value: new Vector4(0, 0, 0, 0) },
      uStroke: { value: new Vector3() },
      cBase: { value: new Color() },
      cUnder: { value: new Color() },
      cWhite: { value: new Color() },
      cA: { value: new Color() },
      cB: { value: new Color() },
      cStripe: { value: new Color() },
      cPoints: { value: new Color() },
      cSkin: { value: new Color() },
      uAmt: { value: new Vector4() },
      uPointsAmt: { value: 0 },
      uSheen: { value: 0.3 },
      uKey: { value: new Color() },
      uKeyDir: { value: new Vector3() },
      uSky: { value: new Color() },
      uGround: { value: new Color() },
      uRim: { value: new Color() },
    },
    vertexShader: /* glsl */ `
      #include <common>
      #include <skinning_pars_vertex>
      attribute vec3 comb; attribute vec2 body; attribute float stripe; attribute vec4 marks; attribute vec4 more;
      uniform float uShells, uTime, uLen, uWind; uniform vec4 uHand; uniform vec3 uStroke;
      varying vec3 vRest, vN, vT, vW; varying vec4 vMarks; varying vec4 vInfo; varying float vH, vPoints;
      void main() {
        float h = uShells > 1. ? float(gl_InstanceID) / (uShells - 1.) : 0.;
        #include <skinbase_vertex>
        mat4 sk = bindMatrixInverse * (skinWeight.x * boneMatX + skinWeight.y * boneMatY + skinWeight.z * boneMatZ + skinWeight.w * boneMatW) * bindMatrix;
        mat3 turn = mat3(modelMatrix) * mat3(sk);
        vec3 p = (modelMatrix * sk * vec4(position, 1.)).xyz, n = normalize(turn * normal), c = turn * comb;
        float size = length(modelMatrix[0].xyz);
        // a stroking hand presses the fur down and combs it along
        vec3 toHand = p - uHand.xyz; float press = uHand.w * exp(-dot(toHand, toHand) / (.075 * size * size));
        float L = body.x * uLen * size * (1. - .45 * press);
        vec3 sway = vec3(sin(uTime * 1.3 + p.x * 3. + p.y * 2.), 0., cos(uTime * 1.1 + p.z * 3.)) * .09 * uWind;
        vec3 lean = c * .85 + vec3(0., -.22, 0.) + sway + uStroke * press * 1.6;
        lean -= n * min(0., dot(lean, n));
        vec3 q = p + (n * h * (1. - .18 * h) + lean * h * h * .75) * L;
        vRest = position; vN = n; vT = normalize(n + lean * 1.5 * h); vW = q; vH = h; vMarks = marks; vInfo = vec4(stripe, body.y, body.x, more.g); vPoints = more.r;
        gl_Position = projectionMatrix * viewMatrix * vec4(q, 1.);
      }`,
    fragmentShader: /* glsl */ `
      precision highp sampler3D;
      #include <common>
      uniform sampler3D uFur; uniform float uDensity, uSheen, uShells, uPointsAmt; uniform vec4 uAmt;
      uniform vec3 cBase, cUnder, cWhite, cA, cB, cStripe, cPoints, cSkin, uKey, uKeyDir, uSky, uGround, uRim;
      varying vec3 vRest, vN, vT, vW; varying vec4 vMarks; varying vec4 vInfo; varying float vH, vPoints;
      float n3(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); vec4 a = vec4(0., 1., 57., 58.) + dot(i, vec3(1., 57., 113.)); vec4 x = fract(sin(a) * 43758.5453), y = fract(sin(a + 113.) * 43758.5453); vec4 z = mix(x, y, f.z); vec2 w = mix(z.xz, z.yw, f.x); return mix(w.x, w.y, f.y); }
      void main() {
        // hairs lean together into little tufts towards their tips
        float tuft = n3(vRest * 15.), broad = n3(vRest * 5.);
        vec3 at = vRest * uDensity + (vec3(tuft, broad, tuft * broad) - .5) * .05 * vH;
        vec2 hair = texture(uFur, at).rg; float reach = hair.r * (.82 + .36 * broad);
        float fade = vH < .001 ? 1. : smoothstep(0., .2, reach - vH * .9);
        if (fade < .03) discard;
        // the coat
        float rag = (n3(vRest * 9.) - .5) * .5 + (hair.g - .5) * .22;
        float white = smoothstep(.4, .6, vMarks.r + rag) * uAmt.x, a = smoothstep(.42, .58, vMarks.g + rag) * uAmt.y, b = smoothstep(.42, .58, vMarks.b + rag * 1.1) * uAmt.z;
        float bar = sin(vInfo.x * 3.14159 + (n3(vRest * 4.) - .5) * 2.2), stripe = smoothstep(.05, .55, bar + rag * .7) * uAmt.w;
        vec3 col = mix(cBase, cUnder, .35 * (1. - vInfo.y));
        col = mix(col, cA, a); col = mix(col, cStripe, stripe * (uAmt.y > .5 ? a : 1.)); col = mix(col, cB, b); col = mix(col, cPoints, smoothstep(.3, .75, vPoints + rag * .8) * uPointsAmt);
        col = mix(col, cWhite, white * (1. - uPointsAmt * vPoints)); col = mix(col, cSkin, vMarks.a * mix(.95, .35, vH));
        col *= .86 + .28 * hair.g;
        // light: wrapped sun, sky above, bounce below, shine along each hair, glow at the edges
        vec3 N = normalize(vN), T = normalize(vT), V = normalize(cameraPosition - vW), Lk = normalize(uKeyDir);
        vec3 bent = normalize(mix(N, T, .35 * vH)); float d = dot(bent, Lk), wrap = clamp((d + .45) / 1.45, 0., 1.); wrap *= wrap;
        float deep = mix(.5, 1.12, pow(vH, .7)); if (vInfo.z < .02) deep = 1.; float open = mix(.35, 1., vInfo.y);
        vec3 light = uKey * wrap * mix(.55, 1., open) + mix(uGround, uSky, bent.y * .5 + .5) * .95 * open;
        vec3 H = normalize(Lk + V); float th = dot(T, H), shine = pow(max(0., 1. - th * th), 28.) * clamp(d + .3, 0., 1.);
        float edge = pow(1. - clamp(dot(N, V), 0., 1.), 2.6);
        vec3 outc = col * light * deep + uKey * shine * uSheen * .2 * vH * open + uSky * uSheen * (.05 + .22 * edge) * vH * open + uRim * edge * (.25 + .75 * vH) * mix(.35, 1., clamp(N.y + .6, 0., 1.)) * (.25 + col * .75) * open;
        gl_FragColor = vec4(outc, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        gl_FragColor.rgb *= fade; gl_FragColor.a = fade;
      }`,
  });
}
export function applyCoat(m: ShaderMaterial, c: Coat): void {
  const u = m.uniforms;
  const set = (k: string, v: string) => (u[k]!.value as Color).set(v);
  set('cBase', c.base);
  set('cUnder', c.under);
  set('cWhite', c.white);
  set('cA', c.a);
  set('cB', c.b);
  set('cStripe', c.stripe);
  set('cPoints', c.points);
  set('cSkin', c.skin);
  (u['uAmt']!.value as Vector4).set(c.whiteAmt, c.aAmt, c.bAmt, c.stripeAmt);
  u['uPointsAmt']!.value = c.pointsAmt;
  u['uSheen']!.value = c.sheen;
}
export function applyLight(m: ShaderMaterial, l: Light): void {
  const u = m.uniforms;
  (u['uKey']!.value as Color).set(l.key).multiplyScalar(l.keyAmt);
  (u['uKeyDir']!.value as Vector3).set(...l.keyDir);
  (u['uSky']!.value as Color).set(l.sky);
  (u['uGround']!.value as Color).set(l.ground);
  (u['uRim']!.value as Color).set(l.rim).multiplyScalar(l.rimAmt);
}
