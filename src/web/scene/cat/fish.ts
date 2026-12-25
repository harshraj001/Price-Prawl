import {
  BufferGeometry,
  Color,
  CubicInterpolant,
  Float32BufferAttribute,
  Mesh,
  ShaderMaterial,
  Vector2,
  Vector3,
} from 'three';
import { MIRROR } from './gloss';
import { lightUniforms } from './light';

/** What a point belongs to. The shader paints each kind in its own way. */
const BODY = 0,
  FIN = 1,
  EYE = 2;

/** The outline from nose to tail: where, how high over the middle, how deep under it, and how wide. */
const OUTLINE = [
  [-0.425, 0.012, 0.012, 0.012],
  [-0.41, 0.04, 0.036, 0.036],
  [-0.35, 0.086, 0.084, 0.072],
  [-0.25, 0.132, 0.14, 0.106],
  [-0.13, 0.16, 0.178, 0.124],
  [0, 0.162, 0.182, 0.122],
  [0.12, 0.134, 0.142, 0.096],
  [0.24, 0.083, 0.082, 0.056],
  [0.33, 0.05, 0.05, 0.032],
  [0.4, 0.047, 0.047, 0.018],
] as const;
const NOSE = OUTLINE[0][0],
  END = OUTLINE.at(-1)![0];
const outline = new CubicInterpolant(
  Float32Array.from(OUTLINE, ([x]) => x),
  new Float32Array(OUTLINE.flatMap(([, ...sizes]) => sizes)),
  3,
);
const thickAt = (x: number) => {
  const [high = 0, deep = 0, wide = 0] = outline.evaluate(x) as Float32Array;
  return { high, deep, wide };
};

/** Collects points and triangles. `kind` comes with three numbers of its own for the shader. */
class Clay {
  readonly places: number[] = [];
  readonly kinds: number[] = [];
  readonly triangles: number[] = [];
  point(at: Vector3, kind: number, a = 0, b = 0, c = 0): number {
    this.places.push(at.x, at.y, at.z);
    this.kinds.push(kind, a, b, c);
    return this.places.length / 3 - 1;
  }
  /** Joins two rows of points. */
  strip(first: number[], second: number[], flip = false): void {
    for (let i = 0; i + 1 < first.length; i++) {
      const [a, b, c, d] = [first[i]!, first[i + 1]!, second[i]!, second[i + 1]!];
      if (flip) this.triangles.push(a, c, b, b, c, d);
      else this.triangles.push(a, b, c, b, d, c);
    }
  }
}

function addBody(clay: Clay): void {
  const RINGS = 46,
    SIDES = 30;
  let before: number[] = [];
  for (let ring = 0; ring <= RINGS; ring++) {
    const part = (ring / RINGS) ** 1.35, // the nose is rounder, so it gets more rings
      x = NOSE + (END - NOSE) * part,
      { high, deep, wide } = thickAt(x),
      row = Array.from({ length: SIDES }, (_, side) => {
        const angle = (side / SIDES) * Math.PI * 2,
          up = Math.cos(angle);
        return clay.point(
          new Vector3(x, up * (up > 0 ? high : deep), Math.sin(angle) * wide),
          BODY,
          part,
          Math.acos(up) / Math.PI, // 0 along the back, 1 along the belly, the same on both sides
        );
      });
    row.push(row[0]!);
    if (ring) clay.strip(before, row);
    before = row;
  }
}
/** A fin is a thin lens: two sheets that meet at the edge. `across` runs along its foot, `out` from the foot to the edge.
 * One that `folds` vanishes into the body when lips close over it. */
function addFin(
  clay: Clay,
  thick: number,
  faces: Vector3,
  at: (across: number, out: number) => Vector3,
  folds = false,
): void {
  const ACROSS = 36,
    OUT = 6,
    middle = at(0.5, 0.5),
    outwards = at(0.5, 0.6).sub(middle).cross(at(0.6, 0.5).sub(middle)).dot(faces) > 0;
  for (const side of [1, -1]) {
    let before: number[] = [];
    for (let i = 0; i <= ACROSS; i++) {
      const across = i / ACROSS,
        row = Array.from({ length: OUT + 1 }, (_, j) => {
          const out = j / OUT,
            swell = thick * (1 - out * out) * Math.sqrt(Math.sin(Math.PI * across));
          return clay.point(at(across, out).addScaledVector(faces, side * swell), FIN, across, out, folds ? 1 : 0);
        });
      if (i) clay.strip(before, row, side > 0 !== outwards);
      before = row;
    }
  }
}
function addFins(clay: Clay): void {
  const flat = new Vector3(0, 0, 1),
    frill = (across: number, rays: number) => 1 + 0.03 * Math.cos(across * rays * Math.PI * 2);
  // the tail, forked
  addFin(clay, 0.016, flat, (across, out) => {
    const side = across * 2 - 1,
      long = 0.255 * (0.6 + 0.4 * Math.abs(side) ** 1.2) * frill(across, 9) * out,
      angle = side * 0.92;
    return new Vector3(
      0.365 + Math.cos(angle) * long,
      side * 0.036 + Math.sin(angle) * long,
      Math.sin(out * 2.6 + across * 5) * 0.018 * out,
    );
  });
  // along the back, and a short one near the tail below
  const ridge = (from: number, to: number, up: 1 | -1, tall: number) =>
    addFin(
      clay,
      0.012,
      flat,
      (across, out) => {
        const x = from + (to - from) * across,
          { high, deep } = thickAt(x),
          long = tall * Math.sin(Math.PI * Math.min(1, 0.16 + across * 0.8)) ** 0.7 * frill(across, 8) * out;
        return new Vector3(x + long * 0.75, up * ((up > 0 ? high : deep) - 0.012 + long), 0);
      },
      up > 0,
    );
  ridge(-0.2, 0.17, 1, 0.105);
  ridge(0.1, 0.25, -1, 0.075);
  // a pair at the sides and a pair under the belly
  for (const side of [1, -1]) {
    const fan = (x: number, y: number, z: number, turn: number, long: number, away: number) =>
      addFin(clay, 0.009, new Vector3(0.25, 0, side).normalize(), (across, out) => {
        const angle = turn + (across - 0.5) * 1.1,
          reach = long * (0.75 + 0.25 * Math.sin(Math.PI * across)) * frill(across, 6) * out;
        return new Vector3(
          x + Math.cos(angle) * reach,
          y + (0.5 - across) * 0.05 - Math.sin(angle) * reach,
          side * (z + reach * away),
        );
      });
    fan(-0.165, -0.045, 0.112, 0.42, 0.15, 0.3);
    fan(-0.05, -0.155, 0.045, 0.9, 0.11, 0.25);
  }
}
function addEyes(clay: Clay): void {
  const RINGS = 9,
    SIDES = 20,
    way = new Vector3();
  for (const side of [1, -1]) {
    let before: number[] = [];
    for (let ring = 0; ring <= RINGS; ring++) {
      const down = (ring / RINGS) * Math.PI,
        row = Array.from({ length: SIDES + 1 }, (_, i) => {
          const angle = (i / SIDES) * Math.PI * 2;
          way.set(Math.cos(angle) * Math.sin(down), Math.sin(angle) * Math.sin(down), Math.cos(down));
          return clay.point(
            new Vector3(-0.292 + way.x * 0.05, 0.038 + way.y * 0.05, side * (0.075 + way.z * 0.034)),
            EYE,
            way.x,
            way.y,
            way.z,
          );
        });
      if (ring) clay.strip(before, row, side > 0);
      before = row;
    }
  }
}
let made: BufferGeometry | null = null;
/** One long fish, a little over 1 from nose to tail. It looks to the left, and its middle is at 0. */
function shape(): BufferGeometry {
  if (made) return made;
  const clay = new Clay();
  addBody(clay);
  addFins(clay);
  addEyes(clay);
  made = new BufferGeometry();
  made.setAttribute('position', new Float32BufferAttribute(clay.places, 3));
  made.setAttribute('kind', new Float32BufferAttribute(clay.kinds, 4));
  made.setIndex(clay.triangles);
  made.computeVertexNormals();
  return made;
}

function skin(): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: {
      ...lightUniforms(),
      uBack: { value: new Color('#e2541c') },
      uFlank: { value: new Color('#ff8a3c') },
      uBelly: { value: new Color('#ffe0b8') },
      uFin: { value: new Color('#f4551f') },
      /** How much the head and the tail hang down, how far both reach back, and where the tail swings. */
      uDroop: { value: new Vector2() },
      uWrap: { value: 0 },
      uFlap: { value: 0 },
      /** 1 while teeth hold its middle, which is dark and squeezed then. */
      uGrip: { value: 0 },
    },
    vertexShader: /* glsl */ `
      attribute vec4 kind;
      uniform vec2 uDroop;
      uniform float uWrap, uFlap, uGrip;
      varying vec3 vNormalAt, vWorld, vRest, vAlong;
      varying vec4 vKind;

      void turnAt(float s, out vec3 along, out vec3 up) {
        float tail = max(0., s - .02);
        float down = (s < 0. ? uDroop.x : uDroop.y) * s, side = uWrap * s + uFlap * tail * tail * 4.;
        along = vec3(cos(side) * cos(down), -sin(down), -sin(side) * cos(down));
        up = vec3(cos(side) * sin(down), cos(down), -sin(side) * sin(down));
      }
      void main() {
        vRest = position;
        vKind = kind;
        // walks along the spine from the middle, turning a little at every step
        vec3 spine = vec3(0.), along, up;
        float stride = position.x / 8.;
        for (float i = .5; i < 8.; i++) {
          turnAt(i * stride, along, up);
          spine += along * stride;
        }
        turnAt(position.x, along, up);
        vec3 side = cross(along, up);
        float high = position.y * (1. - uGrip * (kind.x == 1. ? kind.w : 0.));
        float squeeze = 1. - .14 * uGrip * exp(-position.x * position.x / .012);
        vec4 world = modelMatrix * vec4(spine + (up * high + side * position.z) * squeeze, 1.);
        vWorld = world.xyz;
        vAlong = normalize(mat3(modelMatrix) * along);
        vNormalAt = normalize(mat3(modelMatrix) * (along * normal.x + up * normal.y + side * normal.z));
        gl_Position = projectionMatrix * viewMatrix * world;
      }`,
    fragmentShader: /* glsl */ `
      #include <common>
      uniform vec3 uBack, uFlank, uBelly, uFin, uKey, uKeyDir, uSky, uGround, uRim;
      uniform float uGrip;
      varying vec3 vNormalAt, vWorld, vRest, vAlong;
      varying vec4 vKind;
      ${MIRROR}

      void main() {
        vec3 N = normalize(vNormalAt), view = normalize(cameraPosition - vWorld), color;
        float wet = 1., glow = 0., scales = 0.;
        if (vKind.x > 1.5) { // an eye: a dark pupil with a golden ring in white
          float far = length(vKind.yz - vec2(-.06, .02));
          color = mix(vec3(.012, .012, .02), vec3(1., .72, .2), smoothstep(.56, .6, far));
          color = mix(color, vec3(1., .97, .9), smoothstep(.7, .75, far));
          color = mix(color, vec3(.45, .12, .03), smoothstep(.9, .97, far));
          glow = 1. - smoothstep(.15, .2, length(vKind.yz - vec2(-.24, .26)));
          wet = 1.3;
        } else if (vKind.x > .5) { // a fin: rays, and lighter where it's thin
          float ray = .5 + .5 * cos(vKind.y * 6.2832 * 9.);
          color = mix(uFin, uFlank * vec3(1.05, 1.15, 1.2), smoothstep(.25, 1., vKind.z) * .65);
          color *= mix(1., .7, (1. - ray) * smoothstep(.05, .3, vKind.z));
          wet = .55;
        } else {
          float round = vKind.z, head = smoothstep(-.17, -.21, vRest.x);
          color = mix(uBack, uFlank, smoothstep(.1, .44, round));
          color = mix(color, uBelly, smoothstep(.47, .72, round));

          // scales overlap like roof tiles, each with a dark edge towards the tail
          vec2 grid = vec2(vKind.y * 21., round * 10.);
          grid.x += mod(floor(grid.y), 2.) * .5;
          vec2 cell = fract(grid) - vec2(.12, .5);
          float far = length(cell * vec2(.95, 1.12)), soft = fwidth(far) + .05;
          scales = (1. - head) * smoothstep(.95, .75, vKind.y) * smoothstep(.04, .16, round) * (1. - smoothstep(.72, .95, round) * .7);
          color *= mix(vec3(1.), vec3(.84, .56, .42), smoothstep(.58 - soft, .58 + soft, far) * scales * .95);
          color *= 1. + (.3 - far) * .22 * scales;
          N = normalize(N + vAlong * (far - .32) * .5 * scales);

          // the gill, a rosy cheek and the mouth
          float gill = length((vRest.xy - vec2(-.315, -.01)) * vec2(1., .82));
          color *= 1. - .5 * smoothstep(.014, .003, abs(gill - .122)) * step(-.3, vRest.x) * smoothstep(.12, .07, abs(vRest.y));
          color *= 1. + .12 * head * smoothstep(.122, .1, gill);
          color = mix(color, vec3(1., .33, .22), .4 * smoothstep(.05, .01, length(vRest.xy - vec2(-.262, -.045))));
          float lip = abs(vRest.y + .02 - (vRest.x + .42) * .22);
          color *= 1. - .75 * smoothstep(.008, .002, lip) * smoothstep(-.345, -.36, vRest.x);
        }
        vec3 mirror = mirrored(reflect(-view, N)), sun = normalize(uKeyDir);
        float wrapped = clamp((dot(N, sun) + .35) / 1.35, 0., 1.), edge = pow(1. - max(0., dot(N, view)), 4.);
        vec3 light = uKey * wrapped * .78 + mix(uGround, uSky, N.y * .5 + .5) * .72;
        float shine = pow(max(0., dot(N, normalize(sun + view))), 70.);
        vec3 seen = color * light + mirror * (.045 + .4 * edge) * wet + uKey * shine * .55 * wet + glow;
        // a hint of a rainbow on wet scales
        seen += (.5 + .5 * cos(6.2832 * (dot(N, view) * 1.1 + vec3(0., .33, .62)))) * .07 * scales * light;
        // the lips above it keep the light away
        seen *= 1. - uGrip * .55 * exp(-vRest.x * vRest.x / .035) * smoothstep(.0, .16, vRest.y);
        gl_FragColor = vec4(seen, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}

/** How a fish hangs or swims at this moment. */
export interface Bend {
  head: number;
  tail: number;
  wrap: number;
  flap: number;
}
/** The orange fish, for the mouth of the cat and for the lowest price in the street. The shader bends it along its spine. */
export class FishBody {
  readonly skin = skin();
  readonly mesh = new Mesh(shape(), this.skin);
  constructor(gripped = false) {
    this.mesh.frustumCulled = false; // it reaches further than it knows when it's bent
    this.skin.uniforms['uGrip']!.value = gripped ? 1 : 0;
  }
  bend({ head, tail, wrap, flap }: Bend): void {
    const { uDroop, uWrap, uFlap } = this.skin.uniforms;
    uDroop!.value.set(head, tail);
    uWrap!.value = wrap;
    uFlap!.value = flap;
  }
}
