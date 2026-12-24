import { Color, MeshLambertMaterial, ShaderMaterial, Vector2, Vector3, DoubleSide, type IUniform } from 'three';

export interface Shared {
  uTime: IUniform<number>;
  uLit: IUniform<number>;
  uHaze: IUniform<Color>;
  uSkyLow: IUniform<Color>;
  uSkyMid: IUniform<Color>;
  uNight: IUniform<number>;
  uGrow: IUniform<number>;
}
export const shared = (): Shared => ({
  uTime: { value: 0 },
  uLit: { value: 0.3 },
  uHaze: { value: new Color() },
  uSkyLow: { value: new Color() },
  uSkyMid: { value: new Color() },
  uNight: { value: 0 },
  uGrow: { value: 1 },
});
const HASH =
  'float h11(float n) { return fract(sin(n * 91.17) * 43758.5453); } float h21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); } float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h21(i), h21(i + vec2(1., 0.)), f.x), mix(h21(i + vec2(0., 1.)), h21(i + 1.), f.x), f.y); }';

/** Building fronts. Behind each window is a small room worked out from the viewing angle, so rooms shift as you move. */
export function wallMaterial(s: Shared): MeshLambertMaterial {
  const m = new MeshLambertMaterial({ vertexColors: true });
  m.onBeforeCompile = (p) => {
    Object.assign(p.uniforms, s);
    p.vertexShader = p.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nattribute vec4 info; varying vec4 vInfo; varying vec2 vWall; varying vec3 vPos, vNor;',
      )
      .replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nvInfo = info; vWall = uv; vPos = position; vNor = normal;',
      );
    p.fragmentShader = p.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>\n${HASH}\nuniform float uTime, uLit, uNight; uniform vec3 uHaze, uSkyLow, uSkyMid; varying vec4 vInfo; varying vec2 vWall; varying vec3 vPos, vNor; vec3 roomGlow;`,
      )
      .replace(
        '#include <color_fragment>',
        /* glsl */ `#include <color_fragment>
      roomGlow = vec3(0.); {
        float style = floor(vInfo.z + .5), seed = vInfo.w; vec2 q = vWall; vec3 wall = diffuseColor.rgb;
        // plaster: broad patches, rain streaks under the parapet, darker towards the street
        float patchy = vn(q * 1.3 + seed * 9.), streak = vn(vec2(q.x * 9. + seed * 31., q.y * .7)); wall *= .86 + .2 * patchy; wall *= 1. - .22 * smoothstep(.45, .95, streak) * exp(-q.y * .9); wall *= mix(1., .74, smoothstep(1.5, 9., q.y));
        if (style > 1.5 && style < 2.5) { vec2 b = q * vec2(5.2, 12.5); b.x += .5 * mod(floor(b.y), 2.); vec2 f = fract(b); float mortar = step(f.x, .07) + step(f.y, .13); wall *= mix(.86 + .26 * h21(floor(b)), 1.25, min(1., mortar) * .55); }
        vec2 size = style < .5 ? vec2(.74, .74) : style < 1.5 ? vec2(.86, .7) : style < 2.5 ? vec2(.66, .8) : style < 3.5 ? vec2(.56, .62) : vec2(.62, .72);
        float n = floor((vInfo.x - .22) / size.x), left = (vInfo.x - n * size.x) * .5; vec2 g = vec2((q.x - left) / size.x, (q.y - .3) / size.y), id = floor(g), f = fract(g) - .5; float inside = step(0., g.x) * step(g.x, n) * step(0., g.y);
        if (style > .5 && style < 1.5) wall = mix(wall, vec3(.93, .88, .78), .55 * step(abs(f.y + .43), .05) * step(0., g.y)); // deco bands
        vec2 half_ = style < .5 ? vec2(.31, .33) : style < 1.5 ? vec2(.36, .27) : style < 2.5 ? vec2(.27, .33) : style < 3.5 ? vec2(.43, .4) : vec2(.29, .31); float rnd = h21(id + seed * 17.), r2 = h21(id.yx + seed * 41.);
        vec2 w = f; float d = max(abs(w.x) - half_.x, abs(w.y) - half_.y); if (style > 1.5 && style < 2.5) { float cy = -half_.y + half_.x; if (w.y < cy) d = max(length(vec2(w.x, (w.y - cy))) - half_.x, d); }
        float aa = max(fwidth(g.x), fwidth(g.y)); float far_ = smoothstep(.12, .4, aa);
        if (inside > .5 && d < .075) {
          float frame = smoothstep(-.035 - aa, -.035 + aa, d), sill = step(half_.y - .01, w.y); vec3 paint = h11(seed * 7.3) < .5 ? vec3(.93, .91, .86) : mix(vec3(.1, .3, .28), vec3(.42, .2, .14), h11(seed * 3.1)); vec3 fr = sill > .5 ? wall * 1.28 : paint;
          vec3 T = abs(vNor.x) > .5 ? vec3(0., 0., -sign(vNor.x)) : vec3(1., 0., 0.); vec3 V = normalize(vPos - cameraPosition), vd = vec3(dot(V, T), V.y, -dot(V, vNor));
          vec3 ro = vec3(w.x, -w.y, 0.), rd = vec3(vd.x / size.x, vd.y / size.y, vd.z / 1.); vec3 inv = 1. / rd; vec3 k = (sign(rd) * .5 - ro) * inv; float tz = 1.15 * inv.z, t = min(min(k.x, k.y), tz); vec3 hitp = ro + rd * t;
          bool lit = rnd < uLit; float warm = r2; vec3 lamp = mix(vec3(1., .72, .36), vec3(1., .88, .66), warm); if (r2 > .93) lamp = vec3(.55, .75, 1.);
          vec3 paper = mix(vec3(.75, .55, .4), mix(vec3(.4, .62, .6), vec3(.85, .6, .55), r2), h11(rnd * 9.)); vec3 room = paper;
          if (t == k.y) room = hitp.y < 0. ? vec3(.36, .22, .15) : vec3(.92); else if (t == tz) { room *= .92; vec2 a = hitp.xy - vec2((rnd - .5) * .4, -.05); room = mix(room, mix(vec3(.2, .25, .3), vec3(.75, .3, .25), rnd), step(max(abs(a.x) - .12, abs(a.y) - .1), 0.)); float sofa = step(abs(hitp.x - (r2 - .5) * .3) - .26, 0.) * step(hitp.y, -.26); room = mix(room, vec3(.32, .16, .2) + .25 * vec3(r2, rnd, .3), sofa); } else room *= .8;
          float fall = 1. / (1. + 1.6 * dot(hitp - vec3(0., .38, .5), hitp - vec3(0., .38, .5))); room *= lit ? lamp * fall * 1.9 : vec3(.13, .16, .2) * (.5 + .5 * fall);
          float draw = .12 + .3 * h11(rnd * 5. + 2.); float cx = abs(w.x) / half_.x; float cloth = step(1. - draw, cx) * step(.35, r2); vec3 cur = mix(vec3(.9, .85, .75), vec3(.8, .35, .3), h11(rnd * 3.3)) * (.75 + .25 * sin(w.x * 90.)); room = mix(room, cur * (lit ? lamp * .8 : vec3(.2, .23, .28)), cloth);
          float bars = 1. - smoothstep(.0, aa * 1.2, abs(w.x) - .016); if (style > 2.5 && style < 3.5) bars = 0.; else bars = max(bars, 1. - smoothstep(0., aa * 1.2, abs(w.y + half_.y * .38) - .014));
          float fres = .08 + .5 * pow(1. - abs(vd.z), 3.); vec3 refl = mix(uSkyLow, uSkyMid, clamp(.5 + w.y * -.9 + r2 * .25, 0., 1.)) * (1. - uNight * .65); float glint = smoothstep(.02, .0, abs(w.x + w.y * .6 - .3 + r2 * .6) - .03 - r2 * .03) * .3 * step(.45, r2);
          vec3 glass = room + refl * (fres + glint * (lit ? .2 : .55)) * (lit ? .5 : 1.4); vec3 flat_ = lit ? lamp * .85 : mix(vec3(.1, .13, .17), refl * .5, .5); glass = mix(glass, flat_, far_); float edge = max(frame, bars * (1. - far_)); float shade = smoothstep(-half_.y - .02, -half_.y + .16, w.y);
          float pane = 1. - edge; if (d > .06) pane = 0.; roomGlow = glass * pane * mix(.55, 1., shade) * (lit ? mix(1., 1.75, uNight) : 1.); wall = mix(fr * mix(.6, 1., shade), vec3(0.), pane);
        } else if (inside > .5) { float under = smoothstep(.3, .0, abs(f.x) - half_.x * .8) * smoothstep(half_.y + .02, half_.y + .1, f.y); wall *= 1. - .16 * under; }
        diffuseColor.rgb = wall;
      }`,
      )
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += roomGlow;')
      .replace(
        '#include <opaque_fragment>',
        '#include <opaque_fragment>\n{ float low = smoothstep(2.2, -.4, vPos.y); gl_FragColor.rgb = mix(gl_FragColor.rgb, uHaze, low * .18); }',
      );
  };
  return m;
}

/** Everything solid on the roofs and in the street. `extra` above 0 glows; between -1 and 0 it is cloth in the wind. */
export function solidMaterial(s: Shared): MeshLambertMaterial {
  const m = new MeshLambertMaterial({ vertexColors: true, side: 2 });
  m.onBeforeCompile = (p) => {
    Object.assign(p.uniforms, s);
    p.vertexShader = p.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nattribute float extra; uniform float uTime; varying float vGlow; varying vec3 vPos;',
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
      vGlow = max(0., extra); if (extra < 0.) { float k = -extra; transformed.z += sin(uTime * 2.1 + position.x * 3.1) * .16 * k + sin(uTime * 3.7 + position.x * 7.) * .05 * k; transformed.x += sin(uTime * 1.7 + position.x * 2.) * .05 * k; } vPos = position;`,
      );
    p.fragmentShader = p.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nuniform vec3 uHaze; uniform float uNight, uTime; varying float vGlow; varying vec3 vPos;',
      )
      .replace(
        '#include <emissivemap_fragment>',
        '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * vGlow * (.75 + .25 * sin(uTime * 2.4 + floor(vPos.x * 3.) * 2.1)) * mix(.8, 1.25, uNight);',
      )
      .replace(
        '#include <opaque_fragment>',
        '#include <opaque_fragment>\n{ float low = smoothstep(2.2, -.4, vPos.y) * step(vGlow, .01); gl_FragColor.rgb = mix(gl_FragColor.rgb, uHaze, low * .14); }',
      );
  };
  return m;
}

/** Rows of far buildings that fade into the evening haze. */
export function farMaterial(s: Shared): ShaderMaterial {
  return new ShaderMaterial({
    vertexColors: true,
    uniforms: { ...s, uTint: { value: new Color() }, uSun: { value: new Vector2() }, uSunCol: { value: new Color() } },
    vertexShader:
      'attribute float extra; varying vec3 vP, vN; varying float vF; void main() { vP = position; vN = normal; vF = extra; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `#include <common>\n${HASH}\nuniform vec3 uHaze, uTint, uSkyLow, uSunCol; uniform float uLit, uNight; uniform vec2 uSun; varying vec3 vP, vN; varying float vF; void main() { vec3 c = mix(uTint, uHaze, vF); c *= vN.y > .5 ? 1.16 : abs(vN.x) > .5 ? .92 : 1.; float s = exp(-length(vP.xy - uSun) * .32); c = mix(c, uSunCol, s * .38 * (1. - uNight * .4)); vec2 g = vec2(vP.x * 2.6, vP.y * 2.1), id = floor(g), f = fract(g); float w = step(.28, f.x) * step(f.x, .72) * step(.3, f.y) * step(f.y, .74) * step(.5, vN.z) * step(h21(id + floor(vF * 9.)), uLit * .55); c = mix(c, mix(vec3(1., .82, .46), c, .25 + .45 * vF), w * (.35 + .55 * uNight)); c = mix(c, mix(uHaze, uSkyLow, .4), smoothstep(6., -1., vP.y) * .5); gl_FragColor = vec4(c, 1.);\n#include <colorspace_fragment>\n}`,
  });
}

/** The sky: four colours, sun or moon with its glow, soft drifting clouds and stars. Drawn without tone mapping so its top edge equals the page colour exactly. */
export function skyMaterial(s: Shared): ShaderMaterial {
  return new ShaderMaterial({
    side: DoubleSide,
    depthWrite: false,
    depthTest: false,
    uniforms: {
      ...s,
      uTop: { value: new Color() },
      uSunC: { value: new Color() },
      uCloud: { value: new Color() },
      uSunP: { value: new Vector3() },
      uStars: { value: 0 },
      uAspect: { value: 1 },
    },
    vertexShader:
      'varying vec2 vU; void main() { vU = position.xy * .5 + .5; gl_Position = vec4(position.xy, .9999, 1.); }',
    fragmentShader: `#include <common>\n${HASH}\nuniform vec3 uTop, uSkyMid, uSkyLow, uSunC, uCloud, uSunP; uniform float uStars, uAspect, uTime, uNight; varying vec2 vU; float fbm(vec2 p) { return vn(p) * .5 + vn(p * 2.1 + 3.) * .27 + vn(p * 4.3 + 7.) * .15 + vn(p * 8.7) * .08; }
      void main() { float y = vU.y; vec3 c = mix(uSkyLow, uSkyMid, smoothstep(.18, .62, y)); c = mix(c, uTop, smoothstep(.55, .97, y)); vec2 q = vec2((vU.x - uSunP.x) * uAspect, y - uSunP.y); float d = length(q), r = uSunP.z;
        c = mix(c, uSunC, (exp(-d * 4.2) * .55 + smoothstep(r * 2.1, r * .9, d) * .16) * smoothstep(1., .82, y)); float disc = smoothstep(r + .0035, r - .0035, d); vec3 face = uSunC; if (uNight > .5) { float cr = smoothstep(.45, .7, vn(q * 22. + 5.)) * .1; face *= .98 - cr; } c = mix(c, face, disc);
        vec2 cp = vec2(vU.x * uAspect * 2.3 + uTime * .008, y * 6.5); float cl = smoothstep(.52, .7, fbm(cp) + .16 * (1. - abs(y - .62) * 3.)); float ed = smoothstep(.52, .7, fbm(cp + vec2(.05, .12)) + .16 * (1. - abs(y - .62) * 3.)); vec3 cc = mix(uCloud, uSunC, clamp(cl - ed + .25, 0., 1.) * .6); c = mix(c, cc, cl * .62 * smoothstep(.98, .8, y) * smoothstep(.2, .4, y));
        vec2 sg = vec2(vU.x * uAspect, y) * 34.; vec2 si = floor(sg), sf = fract(sg) - .5; float sr = h21(si); vec2 so = vec2(h21(si + 3.), h21(si + 9.)) - .5; float st = smoothstep(.07, .0, length(sf - so * .7)) * step(.86, sr) * (.6 + .4 * sin(uTime * 1.6 + sr * 60.)); c += vec3(.9, .95, 1.) * st * uStars * smoothstep(.35, .7, y) * smoothstep(1., .9, y) * (1. - cl); gl_FragColor = vec4(c, 1.);\n#include <colorspace_fragment>\n gl_FragColor.rgb += (h21(gl_FragCoord.xy) - .5) / 255.; }`,
  });
}
export function glowMaterial(): ShaderMaterial {
  return new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: 2,
    uniforms: { uColor: { value: new Color('#ffd27a') }, uAmt: { value: 1 } },
    vertexShader:
      'varying vec2 vU; void main() { vU = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader:
      'uniform vec3 uColor; uniform float uAmt; varying vec2 vU; void main() { float d = length(vU - .5) * 2.; float a = pow(max(0., 1. - d), 2.2); gl_FragColor = vec4(uColor * a * uAmt, a * uAmt); }',
  });
}
