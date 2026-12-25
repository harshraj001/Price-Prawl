import { MeshLambertMaterial } from 'three';
import { after, NOISE, type Shared } from './shaders';
import { BASE, BRICK, DECO, HAVELI, OFFICE, PLAIN, SHUTTERS, SIDE, STYLES, TOP } from './styles';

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

/** A number the shader reads as one with a point in it. */
const float = (value: number) => value.toFixed(3);

const FRONT = /* glsl */ `
  roomGlow = vec3(0.);
  {
    int style = int(floor(vInfo.z + .5));
    float seed = vInfo.w, wide = vInfo.x, high = vInfo.y;
    vec2 at = vWall; // in units, from the top left
    bool front = vNor.z > .5;
    vec3 paint = diffuseColor.rgb, wall = plaster(paint, at, seed);
    float px = max(fwidth(at.x), fwidth(at.y)); // how much of the wall one pixel covers
    if (style == ${BRICK}) wall = bricks(wall, at);
    else {
      // plaster that came off, with bricks under it
      float worn = noise(at * vec2(1.1, 1.5) + seed * 13.) + .12 * noise(at * 9.);
      float bare = smoothstep(.86, .87, worn + (front ? 0. : .05));
      wall = mix(wall, bricks(vec3(.55, .25, .16), at) * .9, bare);
      wall *= 1. - .25 * smoothstep(.83, .86, worn) * (1. - bare); // its edge
    }

    // windows stand in a grid. id is which one we're at, w where in it, from -.5 to .5, and u the same in units
    vec2 every = ${byStyle(STYLES.map((style) => style.every))};
    vec2 pane = ${byStyle(STYLES.map((style) => style.half))};
    float columns = max(wide > 1.05 ? 2. : 1., floor((wide - ${float(SIDE * 2)}) / every.x));
    float storeys = max(1., floor((high - ${float(TOP + BASE)}) / every.y));
    vec2 size = vec2((wide - ${float(SIDE * 2)}) / columns, (high - ${float(TOP + BASE)}) / storeys);
    vec2 grid = vec2((at.x - ${float(SIDE)}) / size.x, (at.y - ${float(TOP)}) / size.y), id = floor(grid);
    vec2 w = fract(grid) - .5, u = w * size;
    bool inside = grid.x >= 0. && grid.x <= columns && grid.y >= 0. && grid.y <= storeys && size.x > .12;
    pane.x = min(pane.x, size.x * .42); // a slit in a narrow tower
    float luck = hash(id + seed * 17.), taste = hash(id.yx + seed * 41.);
    float far = smoothstep(.09, .3, px);
    vec3 pale = mix(paint, vec3(.95, .9, .8), .62);
    vec3 accent = hash(seed * 3.1) < .3 ? vec3(.06, .27, .25) : hash(seed * 3.1) < .55 ? vec3(.3, .12, .07)
      : hash(seed * 3.1) < .8 ? vec3(.1, .22, .38) : vec3(.16, .3, .12);

    if (front) {
      float below = high - at.y; // up from the street
      if (style == ${DECO} || style == ${HAVELI} || style == ${SHUTTERS}) {
        // a band under every storey, and stones at the corners
        float band = step(abs(fract(grid.y + .5) - .5) * size.y, .035) * step(.5, grid.y) * step(grid.y, storeys + .1);
        wall = mix(wall, pale * (.9 + .1 * noise(at * 8.)), band * .8);
        wall *= 1. - .16 * smoothstep(.09, .035, abs(fract(grid.y + .5) - .5) * size.y) * (1. - band) * step(.5, grid.y);
      }
      if (wide > .9 && (style == ${BRICK} || style == ${HAVELI})) {
        float stone = step(min(at.x, wide - at.x), fract(at.y / .3) < .5 ? .15 : .09);
        wall = mix(wall, pale * (.86 + .16 * hash(floor(at.y / .15) + seed)), stone * .75);
      }
      wall = mix(wall, wall * mix(vec3(.62), accent * 2., .25), step(below, .55)); // painted darker where it gets dirty
    } else {
      // most of a side is bare, because another house stood there once
      if (hash(id.x * 3.7 + seed * 5.) < .45 || at.x > wide - .7) inside = false;
      float ghost = step(abs(at.x - wide * .5) - wide * .32, 0.) * step(abs(at.y - 1.25) - .5, 0.);
      if (hash(seed * 23.) < .55) { // an old advertisement, painted on the wall
        inside = inside && at.y > 2.;
        vec3 ad = hash(seed * 29.) < .5 ? vec3(.62, .2, .16) : vec3(.12, .32, .4);
        float fade = .5 + .3 * noise(at * 3. + seed);
        float line = step(abs(at.y - 1.1) - .16, 0.) * step(abs(at.x - wide * .5) - wide * .24, 0.) * step(.25, fract(at.x * 3.2));
        line = max(line, step(abs(at.y - 1.5) - .05, 0.) * step(abs(at.x - wide * .5) - wide * .2, 0.));
        wall = mix(wall, mix(ad, vec3(.93, .87, .74), line), ghost * fade);
      }
    }
    wall *= mix(.66, 1., smoothstep(.02, .4, at.y)); // the cornice keeps the light off

    // how far outside the pane we are. Some have round or pointed tops
    float edge = max(abs(u.x) - pane.x, abs(u.y) - pane.y);
    float arch = -pane.y + pane.x;
    if (style == ${BRICK} && u.y < arch) edge = max(length(vec2(u.x, u.y - arch)) - pane.x, edge);
    if (style == ${HAVELI} && u.y < arch + .05)
      edge = max(length(vec2(abs(u.x) + .14, u.y - arch - .05)) - pane.x - .14, abs(u.x) - pane.x);

    float around = style == ${HAVELI} ? .075 : .05;
    if (inside && edge < around) {
      bool isLit = luck < uLit;
      vec3 lamp = taste > .93 ? vec3(.55, .75, 1.) : mix(vec3(1., .72, .36), vec3(1., .88, .66), taste); // some watch TV
      vec3 along = abs(vNor.x) > .5 ? vec3(0., 0., -sign(vNor.x)) : vec3(1., 0., 0.);
      vec3 view = normalize(vPos - cameraPosition), look = vec3(dot(view, along), view.y, -dot(view, vNor));
      vec2 spot = u / (pane * 2.4);
      vec3 behind = room(spot, look, pane * 2.4, luck, taste, isLit, lamp);

      float drawn = .15 + .5 * hash(luck * 5. + 2.);
      float curtain = step(1. - drawn, abs(u.x) / pane.x) * step(.3, taste);
      vec3 cloth = mix(vec3(.9, .85, .75), vec3(.8, .35, .3), hash(luck * 3.3)) * (.75 + .25 * sin(u.x * 110.));
      behind = mix(behind, cloth * (isLit ? lamp * .8 : vec3(.2, .23, .28)), curtain);

      // the sky in the glass
      float mirror = .08 + .5 * pow(1. - abs(look.z), 3.);
      vec3 sky = mix(uSkyLow, uSkyMid, clamp(.5 + w.y * -.9 + taste * .25, 0., 1.)) * (1. - uNight * .65);
      float streak = abs(u.x + u.y * .6 - .2 + taste * .4) - .02 - taste * .03;
      float glint = smoothstep(.02, .0, streak) * .3 * step(.45, taste);
      vec3 glass = behind + sky * (mirror + glint * (isLit ? .2 : .55)) * (isLit ? .5 : 1.4);
      glass = mix(glass, isLit ? lamp * .85 : mix(vec3(.1, .13, .17), sky * .5, .5), far); // too small for detail

      float split = style == ${DECO} || style == ${OFFICE} ? abs(abs(u.x) - pane.x * .36) : abs(u.x);
      float bars = max(
        1. - smoothstep(.0, px * 1.2, split - .011),
        (1. - smoothstep(0., px * 1.2, abs(u.y + pane.y * .4) - .01)) * (style == ${OFFICE} ? 0. : 1.)
      );
      float frame = max(smoothstep(-.03 - px, -.03 + px, edge), bars * (1. - far));
      float see = edge > .01 ? 0. : 1. - frame;
      float shade = smoothstep(-pane.y - .02, -pane.y + .12, u.y) * smoothstep(-pane.x - .03, -pane.x + .05, u.x);

      vec3 trim = edge > .012 ? pale : hash(seed * 7.3) < .5 ? vec3(.93, .91, .86) : accent * 1.4;
      roomGlow = glass * see * mix(.5, 1., shade) * (isLit ? mix(1., 1.75, uNight) : 1.);
      wall = mix(trim * mix(.62, 1., edge > .012 ? 1. : shade), vec3(0.), see);
    } else if (inside) {
      if (style == ${SHUTTERS} || style == ${PLAIN} && hash(seed * 51.) < .5 && size.x > .7) {
        // open shutters, with slats
        vec2 leaf = vec2(abs(u.x) - pane.x * 1.5 - .055, u.y);
        if (max(abs(leaf.x) - pane.x * .46, abs(leaf.y) - pane.y - .01) < 0.) {
          float slats = .8 + .28 * fract(leaf.y * 18.) * (1. - far);
          float rim = step(pane.x * .46 - .02, abs(leaf.x)) + step(pane.y - .025, abs(leaf.y));
          wall = accent * 2. * (rim > 0. ? 1.12 : slats) * (.9 + .2 * luck);
        } else wall *= 1. - .2 * step(abs(leaf.x - .02) - pane.x * .46, 0.) * step(abs(leaf.y - .03) - pane.y, 0.);
      }
      // dirt that rain washed down from every sill
      float run = noise(vec2(at.x * 14. + seed * 7., at.y * .6));
      wall *= 1. - .3 * run * smoothstep(.02, -.03, abs(u.x) - pane.x) * smoothstep(pane.y + .4, pane.y + .04, u.y)
        * step(pane.y, u.y);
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
