import { MeshLambertMaterial } from 'three';
import { after, NOISE, type Shared } from './shaders';
import { BRICK, DECO, OFFICE, STYLES } from './styles';

/** Picks each style's own numbers inside the shader. */
const byStyle = (values: [number, number][]): string =>
  values
    .map(([x, y]) => `vec2(${x}, ${y})`)
    .reduceRight((rest, value, style) => `style == ${style} ? ${value} : ${rest}`);

const PAINTING = /* glsl */ `
  // broad patches, rain streaks under the roof, and darker towards the street
  vec3 plaster(vec3 wall, vec2 at, float seed) {
    float patches = noise(at * 1.3 + seed * 9.), streaks = noise(vec2(at.x * 9. + seed * 31., at.y * .7));
    wall *= .86 + .2 * patches;
    wall *= 1. - .22 * smoothstep(.45, .95, streaks) * exp(-at.y * .9);
    return wall * mix(1., .74, smoothstep(1.5, 9., at.y));
  }

  vec3 bricks(vec3 wall, vec2 at) {
    vec2 grid = at * vec2(5.2, 12.5);
    grid.x += .5 * mod(floor(grid.y), 2.);
    vec2 inside = fract(grid);
    float mortar = min(1., step(inside.x, .07) + step(inside.y, .13));
    return wall * mix(.86 + .26 * hash(floor(grid)), 1.25, mortar * .55);
  }

  // what you see of a room when you look through one spot on its window
  vec3 room(vec2 spot, vec3 look, vec2 size, float luck, float taste, bool lit, vec3 lamp) {
    // follow the look into a box, up to the first side that it hits
    vec3 from = vec3(spot.x, -spot.y, 0.), way = vec3(look.xy / size, look.z), per = 1. / way;
    vec3 sides = (sign(way) * .5 - from) * per;
    float back = 1.15 * per.z, first = min(min(sides.x, sides.y), back);
    vec3 hit = from + way * first;

    vec3 paper = mix(vec3(.75, .55, .4), mix(vec3(.4, .62, .6), vec3(.85, .6, .55), taste), hash(luck * 9.));
    vec3 color = paper * .8;
    if (first == sides.y) color = hit.y < 0. ? vec3(.36, .22, .15) : vec3(.92); // floor or ceiling
    else if (first == back) {
      vec2 fromPicture = abs(hit.xy - vec2((luck - .5) * .4, -.05));
      float picture = step(max(fromPicture.x - .12, fromPicture.y - .1), 0.);
      float sofa = step(abs(hit.x - (taste - .5) * .3) - .26, 0.) * step(hit.y, -.26);
      color = mix(paper * .92, mix(vec3(.2, .25, .3), vec3(.75, .3, .25), luck), picture);
      color = mix(color, vec3(.32, .16, .2) + .25 * vec3(taste, luck, .3), sofa);
    }
    vec3 fromLamp = hit - vec3(0., .38, .5);
    float light = 1. / (1. + 1.6 * dot(fromLamp, fromLamp));
    return color * (lit ? lamp * light * 1.9 : vec3(.13, .16, .2) * (.5 + .5 * light));
  }`;

const FRONT = /* glsl */ `
  roomGlow = vec3(0.);
  {
    int style = int(floor(vInfo.z + .5));
    float seed = vInfo.w;
    vec2 at = vWall; // in units, from the top left
    vec3 wall = plaster(diffuseColor.rgb, at, seed);
    if (style == ${BRICK}) wall = bricks(wall, at);

    // windows stand in a grid. id is which one we're at, and w where in it, from -.5 to .5
    vec2 size = ${byStyle(STYLES.map((style) => style.every))};
    vec2 pane = ${byStyle(STYLES.map((style) => style.half))};
    float columns = floor((vInfo.x - .22) / size.x), left = (vInfo.x - columns * size.x) * .5;
    vec2 grid = vec2((at.x - left) / size.x, (at.y - .3) / size.y), id = floor(grid), w = fract(grid) - .5;
    bool inside = grid.x >= 0. && grid.x <= columns && grid.y >= 0.;
    float luck = hash(id + seed * 17.), taste = hash(id.yx + seed * 41.);
    float blur = max(fwidth(grid.x), fwidth(grid.y)); // how much of the grid one pixel covers
    float far = smoothstep(.12, .4, blur);

    if (style == ${DECO}) wall = mix(wall, vec3(.93, .88, .78), .55 * step(abs(w.y + .43), .05) * step(0., grid.y)); // bands

    // how far outside the pane we are. Brick houses have round tops on theirs
    float edge = max(abs(w.x) - pane.x, abs(w.y) - pane.y);
    float arch = -pane.y + pane.x;
    if (style == ${BRICK} && w.y < arch) edge = max(length(vec2(w.x, w.y - arch)) - pane.x, edge);

    if (inside && edge < .075) {
      bool isLit = luck < uLit;
      vec3 lamp = taste > .93 ? vec3(.55, .75, 1.) : mix(vec3(1., .72, .36), vec3(1., .88, .66), taste); // some watch TV
      vec3 along = abs(vNor.x) > .5 ? vec3(0., 0., -sign(vNor.x)) : vec3(1., 0., 0.);
      vec3 view = normalize(vPos - cameraPosition), look = vec3(dot(view, along), view.y, -dot(view, vNor));
      vec3 behind = room(w, look, size, luck, taste, isLit, lamp);

      float drawn = .12 + .3 * hash(luck * 5. + 2.);
      float curtain = step(1. - drawn, abs(w.x) / pane.x) * step(.35, taste);
      vec3 cloth = mix(vec3(.9, .85, .75), vec3(.8, .35, .3), hash(luck * 3.3)) * (.75 + .25 * sin(w.x * 90.));
      behind = mix(behind, cloth * (isLit ? lamp * .8 : vec3(.2, .23, .28)), curtain);

      // the sky in the glass
      float mirror = .08 + .5 * pow(1. - abs(look.z), 3.);
      vec3 sky = mix(uSkyLow, uSkyMid, clamp(.5 + w.y * -.9 + taste * .25, 0., 1.)) * (1. - uNight * .65);
      float streak = abs(w.x + w.y * .6 - .3 + taste * .6) - .03 - taste * .03;
      float glint = smoothstep(.02, .0, streak) * .3 * step(.45, taste);
      vec3 glass = behind + sky * (mirror + glint * (isLit ? .2 : .55)) * (isLit ? .5 : 1.4);
      glass = mix(glass, isLit ? lamp * .85 : mix(vec3(.1, .13, .17), sky * .5, .5), far); // too small for detail

      float bars = style == ${OFFICE} ? 0. : max(
        1. - smoothstep(.0, blur * 1.2, abs(w.x) - .016),
        1. - smoothstep(0., blur * 1.2, abs(w.y + pane.y * .38) - .014)
      );
      float frame = max(smoothstep(-.035 - blur, -.035 + blur, edge), bars * (1. - far));
      float see = edge > .06 ? 0. : 1. - frame;
      float shade = smoothstep(-pane.y - .02, -pane.y + .16, w.y);

      vec3 wood = mix(vec3(.1, .3, .28), vec3(.42, .2, .14), hash(seed * 3.1));
      vec3 paint = hash(seed * 7.3) < .5 ? vec3(.93, .91, .86) : wood;
      if (w.y >= pane.y - .01) paint = wall * 1.28; // the sill
      roomGlow = glass * see * mix(.55, 1., shade) * (isLit ? mix(1., 1.75, uNight) : 1.);
      wall = mix(paint * mix(.6, 1., shade), vec3(0.), see);
    } else if (inside) {
      // a little dirt below every sill
      wall *= 1. - .16 * smoothstep(.3, .0, abs(w.x) - pane.x * .8) * smoothstep(pane.y + .02, pane.y + .1, w.y);
    }
    diffuseColor.rgb = wall;
  }`;

/** Building fronts. Behind each window is a small room worked out from the viewing angle, so rooms shift as you move. */
export function wallMaterial(uniforms: Shared): MeshLambertMaterial {
  const material = new MeshLambertMaterial({ vertexColors: true });
  material.onBeforeCompile = (program) => {
    Object.assign(program.uniforms, uniforms);
    const passedOn = 'varying vec4 vInfo; varying vec2 vWall; varying vec3 vPos, vNor;';
    program.vertexShader = after(program.vertexShader, 'common', `attribute vec4 info; ${passedOn}`);
    program.vertexShader = after(
      program.vertexShader,
      'begin_vertex',
      'vInfo = info; vWall = uv; vPos = position; vNor = normal;',
    );
    let { fragmentShader } = program;
    fragmentShader = after(
      fragmentShader,
      'common',
      `${NOISE}
      uniform float uTime, uLit, uNight;
      uniform vec3 uHaze, uSkyLow, uSkyMid;
      ${passedOn}
      vec3 roomGlow;
      ${PAINTING}`,
    );
    fragmentShader = after(fragmentShader, 'color_fragment', FRONT);
    fragmentShader = after(fragmentShader, 'emissivemap_fragment', 'totalEmissiveRadiance += roomGlow;');
    program.fragmentShader = after(
      fragmentShader,
      'opaque_fragment',
      `float low = smoothstep(2.2, -.4, vPos.y); // haze near the street
      gl_FragColor.rgb = mix(gl_FragColor.rgb, uHaze, low * .18);`,
    );
  };
  return material;
}
