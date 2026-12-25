import {
  Color,
  CustomBlending,
  Matrix4,
  OneFactor,
  OneMinusSrcAlphaFactor,
  ShaderMaterial,
  Vector3,
  Vector4,
} from 'three';
import type { Coat } from './coats';
import { LIPS } from './Face';
import { FOLLOW_BONES, lightUniforms } from './light';
import { strandTexture } from './strands';

/** Colours that are already multiplied by how solid they are. Fur edges stay clean on any background that way. */
export const SOFT = {
  transparent: true,
  blending: CustomBlending,
  blendSrc: OneFactor,
  blendDst: OneMinusSrcAlphaFactor,
  blendSrcAlpha: OneFactor,
  blendDstAlpha: OneMinusSrcAlphaFactor,
} as const;

/**
 * Real-looking fur: the body is drawn many times, each copy a little further out, and on every copy only the dots
 * where a hair passes through are kept. Seen together, the dots are hairs.
 */
export function furMaterial(shells: number): ShaderMaterial {
  return new ShaderMaterial({
    ...SOFT,
    depthWrite: true,
    uniforms: {
      ...lightUniforms(),
      uShells: { value: shells },
      uTime: { value: 0 },
      uWind: { value: 0.5 },
      /** Where a hand is, and how firmly it presses. */
      uHand: { value: new Vector4() },
      uStroke: { value: new Vector3() },
      /** How far the mouth is open for a fish, where the fish is, and the way from the body to the head and back. */
      uBite: { value: 0 },
      uFish: { value: [new Vector4(), new Vector4(), new Vector4()] },
      uHead: { value: new Matrix4() },
      uUnhead: { value: new Matrix4() },
      uStrands: { value: strandTexture() },
      uBase: { value: new Color() },
      uUnder: { value: new Color() },
      uWhite: { value: new Color() },
      uPatchA: { value: new Color() },
      uPatchB: { value: new Color() },
      uStripe: { value: new Color() },
      uPoints: { value: new Color() },
      uSkin: { value: new Color() },
      /** How much there is of white, both patches and stripes. */
      uAmounts: { value: new Vector4() },
      uPointsAmount: { value: 0 },
      uSheen: { value: 0.3 },
    },
    vertexShader: /* glsl */ `
      #include <common>
      #include <skinning_pars_vertex>
      attribute vec3 comb;   // the way hairs lie
      attribute vec2 body;   // how long they are, and how much light reaches the skin
      attribute float stripe;
      attribute vec4 marks;  // white, patch A, patch B, bare skin
      attribute vec4 more;   // dark points like a Siamese has
      uniform float uShells, uTime, uWind;
      uniform vec4 uHand, uFish[3];
      uniform mat4 uHead, uUnhead;
      uniform float uBite;
      uniform vec3 uKeyDir;
      uniform vec3 uStroke;
      varying vec3 vRest, vNormalAt, vAlong, vWorld;
      varying vec4 vMarks;
      varying float vStripe, vOpen, vLength, vHeight, vPoints, vShade;

      float within(vec3 p, vec3 middle, vec3 size) {
        return 1. - smoothstep(.1, 1., length((p - middle) / size));
      }
      /** The mouth holds something: the jaw goes down, the lips up and over it, and the cheeks bulge. */
      vec3 bitten(vec3 p) {
        vec3 at = (uUnhead * vec4(p, 1.)).xyz, twin = vec3(abs(at.x), at.yz);
        float way = at.x < 0. ? -1. : 1., middle = smoothstep(0., .05, twin.x);
        float lip = smoothstep(-.256, -.228, at.y), chin = smoothstep(-.31, -.4, at.y);
        vec3 moved = within(at, vec3(0., -.34, .42), vec3(.3, .17, .32)) * vec3(0., -.15, mix(-.2, .08, chin)) * (1. - lip);
        moved += within(twin, vec3(.1, -.2, .5), vec3(.22, .15, .24)) * vec3(way * middle * .02, ${LIPS.up}, ${LIPS.out}) * 1.25 * lip;
        moved += within(twin, vec3(.42, -.16, .24), vec3(.34, .3, .36)) * vec3(way * .05, .02, .02);
        return p + mat3(uHead) * moved * uBite;
      }
      /** How far a point is from the skin of the fish. */
      float toFish(vec3 p) {
        float near = 1e3;
        for (int i = 0; i < 2; i++) {
          vec3 from = uFish[i].xyz, along = uFish[i + 1].xyz - from, to = p - from;
          float part = clamp(dot(to, along) / dot(along, along), 0., 1.);
          near = min(near, length(to - along * part) - mix(uFish[i].w, uFish[i + 1].w, part));
        }
        return near;
      }

      void main() {
        float height = uShells > 1. ? float(gl_InstanceID) / (uShells - 1.) : 0.; // 0 at the skin, 1 at the tips
        #include <skinbase_vertex>
        ${FOLLOW_BONES}
        mat3 turn = mat3(modelMatrix) * mat3(follow);
        vec3 skin = (modelMatrix * follow * vec4(uBite > 0. ? bitten(position) : position, 1.)).xyz, outward = normalize(turn * normal);
        float size = length(modelMatrix[0].xyz);

        // a stroking hand presses the fur down and combs it along
        vec3 toHand = skin - uHand.xyz;
        float press = uHand.w * exp(-dot(toHand, toHand) / (.075 * size * size));
        float hairLength = body.x * size * (1. - .45 * press);
        vShade = 1.;
        if (uBite > 0. && distance(skin, uFish[1].xyz) < size * 1.2) {
          // hair next to the fish lies flat, and what's under it is in its shadow
          hairLength *= mix(1., .3 + .7 * smoothstep(-.02, .12, toFish(skin) / size), uBite);
          vec3 sun = normalize(uKeyDir);
          for (float i = 1.; i < 5.; i++) vShade = min(vShade, smoothstep(-.06, .035 + .03 * i, toFish(skin + sun * size * .11 * i) / size));
          vShade = 1. - uBite * .5 * (1. - vShade);
        }
        vec3 sway = vec3(sin(uTime * 1.3 + skin.x * 3. + skin.y * 2.), 0., cos(uTime * 1.1 + skin.z * 3.));
        vec3 lean = turn * comb * .85 + vec3(0., -.22, 0.) + sway * .09 * uWind + uStroke * press * 1.6;
        lean -= outward * min(0., dot(lean, outward)); // never into the body
        vec3 at = skin + (outward * height * (1. - .18 * height) + lean * height * height * .75) * hairLength;

        vRest = position;
        vNormalAt = outward;
        vAlong = normalize(outward + lean * 1.5 * height);
        vWorld = at;
        vHeight = height;
        vMarks = marks;
        vStripe = stripe;
        vOpen = body.y;
        vLength = body.x;
        vPoints = more.r;
        gl_Position = projectionMatrix * viewMatrix * vec4(at, 1.);
      }`,
    fragmentShader: /* glsl */ `
      precision highp sampler3D;
      #include <common>
      uniform sampler3D uStrands;
      uniform float uSheen, uPointsAmount;
      uniform vec4 uAmounts;
      uniform vec3 uBase, uUnder, uWhite, uPatchA, uPatchB, uStripe, uPoints, uSkin;
      uniform vec3 uKey, uKeyDir, uSky, uGround, uRim;
      varying vec3 vRest, vNormalAt, vAlong, vWorld;
      varying vec4 vMarks;
      varying float vStripe, vOpen, vLength, vHeight, vPoints, vShade;

      float noise(vec3 p) {
        vec3 i = floor(p), f = fract(p);
        f = f * f * (3. - 2. * f);
        vec4 corners = vec4(0., 1., 57., 58.) + dot(i, vec3(1., 57., 113.));
        vec4 front = fract(sin(corners) * 43758.5453), back = fract(sin(corners + 113.) * 43758.5453);
        vec4 layer = mix(front, back, f.z);
        vec2 line = mix(layer.xz, layer.yw, f.x);
        return mix(line.x, line.y, f.y);
      }
      vec3 coat(float own) {
        // edges between colours are ragged, because single hairs cross them
        float rag = (noise(vRest * 9.) - .5) * .5 + (own - .5) * .22;
        float white = smoothstep(.4, .6, vMarks.r + rag) * uAmounts.x;
        float patchA = smoothstep(.42, .58, vMarks.g + rag) * uAmounts.y;
        float patchB = smoothstep(.42, .58, vMarks.b + rag * 1.1) * uAmounts.z;
        float bar = sin(vStripe * 3.14159 + (noise(vRest * 4.) - .5) * 2.2);
        float stripe = smoothstep(.05, .55, bar + rag * .7) * uAmounts.w;
        vec3 color = mix(uBase, uUnder, .35 * (1. - vOpen));
        color = mix(color, uPatchA, patchA);
        color = mix(color, uStripe, stripe * (uAmounts.y > .5 ? patchA : 1.));
        color = mix(color, uPatchB, patchB);
        color = mix(color, uPoints, smoothstep(.3, .75, vPoints + rag * .8) * uPointsAmount);
        color = mix(color, uWhite, white * (1. - uPointsAmount * vPoints));
        color = mix(color, uSkin, vMarks.a * mix(.95, .35, vHeight));
        return color * (.86 + .28 * own);
      }
      void main() {
        // hairs lean together into little tufts towards their tips
        float tuft = noise(vRest * 15.), broad = noise(vRest * 5.);
        vec3 at = vRest * 3.9 + (vec3(tuft, broad, tuft * broad) - .5) * .05 * vHeight;
        vec2 hair = texture(uStrands, at).rg;
        float reach = hair.r * (.82 + .36 * broad);
        float fade = vHeight < .001 ? 1. : smoothstep(0., .2, reach - vHeight * .9);
        if (fade < .03) discard;
        vec3 color = coat(hair.g);

        // light: a wrapped sun, the sky above, some bounce below, a shine along each hair and a glow at the edges
        vec3 N = normalize(vNormalAt), along = normalize(vAlong), view = normalize(cameraPosition - vWorld);
        vec3 sun = normalize(uKeyDir), bent = normalize(mix(N, along, .35 * vHeight));
        float facing = dot(bent, sun), wrapped = clamp((facing + .45) / 1.45, 0., 1.);
        float open = mix(.35, 1., vOpen);
        float deep = vLength < .02 ? 1. : mix(.5, 1.12, pow(vHeight, .7)); // darker between the hairs
        vec3 light = uKey * wrapped * wrapped * mix(.55, 1., open) * vShade;
        light += mix(uGround, uSky, bent.y * .5 + .5) * .95 * open * (.6 + .4 * vShade);
        float across = dot(along, normalize(sun + view));
        float shine = pow(max(0., 1. - across * across), 28.) * clamp(facing + .3, 0., 1.);
        float edge = pow(1. - clamp(dot(N, view), 0., 1.), 2.6);

        vec3 seen = color * light * deep;
        seen += uKey * shine * uSheen * .2 * vHeight * open;
        seen += uSky * uSheen * (.05 + .22 * edge) * vHeight * open;
        float fromAbove = mix(.35, 1., clamp(N.y + .6, 0., 1.));
        seen += uRim * edge * (.25 + .75 * vHeight) * fromAbove * (.25 + color * .75) * open;
        gl_FragColor = vec4(seen, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        gl_FragColor.rgb *= fade;
        gl_FragColor.a = fade;
      }`,
  });
}

export function applyCoat(material: ShaderMaterial, coat: Coat): void {
  const u = material.uniforms;
  u['uBase']!.value.set(coat.base);
  u['uUnder']!.value.set(coat.under);
  u['uWhite']!.value.set(coat.white);
  u['uPatchA']!.value.set(coat.a);
  u['uPatchB']!.value.set(coat.b);
  u['uStripe']!.value.set(coat.stripe);
  u['uPoints']!.value.set(coat.points);
  u['uSkin']!.value.set(coat.skin);
  u['uAmounts']!.value.set(coat.whiteAmt, coat.aAmt, coat.bAmt, coat.stripeAmt);
  u['uPointsAmount']!.value = coat.pointsAmt;
  u['uSheen']!.value = coat.sheen;
}
