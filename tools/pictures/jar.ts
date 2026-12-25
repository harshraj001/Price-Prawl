/**
 * Draws the savings jar at every level. Glass only looks like glass when light really bends in it, so this follows
 * rays of light through the scene, many for each pixel, on the graphics card. It takes a few seconds a picture.
 */
import {
  BufferGeometry,
  CanvasTexture,
  Float32BufferAttribute,
  FloatType,
  GLSL3,
  Mesh,
  NearestFilter,
  OrthographicCamera,
  RawShaderMaterial,
  Quaternion,
  Scene,
  Vector3,
  Vector4,
  WebGLRenderer,
  WebGLRenderTarget,
} from 'three';
import { LEVELS } from '../../src/web/ui/Jar';
import { clean } from './clean';
import { COIN, type Coin, heapUp } from './coins';
import { TRACE } from './trace';

const WIDTH = 576,
  HEIGHT = 672;
const query = new URLSearchParams(location.search),
  RAYS = Number(query.get('rays') ?? 500),
  ASKED = query.get('levels')?.split(',').map(Number);

/** Eye and middle of the picture, in jar units: the jar is 2 wide. */
const EYE = new Vector3(0, 3.95, 9.4),
  AIM = new Vector3(0, 1.2, 0),
  HIGH = 3.04;

function drawing(width: number, height: number, draw: (pen: CanvasRenderingContext2D) => void): CanvasTexture {
  const view = document.createElement('canvas');
  view.width = width;
  view.height = height;
  draw(view.getContext('2d')!);
  const made = new CanvasTexture(view);
  made.anisotropy = 8;
  return made;
}
/** The stamp on a coin, as heights: white stands out. */
const stamp = () =>
  drawing(512, 512, (pen) => {
    pen.fillStyle = '#000';
    pen.fillRect(0, 0, 512, 512);
    pen.filter = 'blur(3px)';
    pen.strokeStyle = pen.fillStyle = '#fff';
    pen.lineWidth = 34;
    pen.beginPath();
    pen.arc(256, 256, 240, 0, 7);
    pen.stroke();
    for (let i = 0; i < 40; i++) {
      pen.beginPath();
      pen.arc(256 + Math.cos((i * Math.PI) / 20) * 198, 256 + Math.sin((i * Math.PI) / 20) * 198, 6.5, 0, 7);
      pen.fill();
    }
    // The rupee sign, drawn as it is on Indian coins: two bars, a bowl and a leg
    pen.lineWidth = 31;
    pen.lineCap = 'butt';
    pen.lineJoin = 'miter';
    pen.beginPath();
    pen.moveTo(158, 146);
    pen.lineTo(354, 146);
    pen.moveTo(158, 210);
    pen.lineTo(354, 210);
    pen.moveTo(166, 146);
    pen.lineTo(216, 146);
    pen.bezierCurveTo(318, 146, 318, 274, 216, 274);
    pen.lineTo(172, 274);
    pen.lineTo(306, 392);
    pen.stroke();
  });
/** The paper tag, with the site's paw. */
const label = () =>
  drawing(320, 400, (pen) => {
    pen.fillStyle = '#fff3dc';
    pen.fillRect(0, 0, 320, 400);
    pen.strokeStyle = '#d9456f';
    pen.lineWidth = 5;
    pen.setLineDash([13, 9]);
    pen.beginPath();
    pen.moveTo(24, 96);
    pen.lineTo(96, 24);
    pen.lineTo(224, 24);
    pen.lineTo(296, 96);
    pen.lineTo(296, 376);
    pen.lineTo(24, 376);
    pen.closePath();
    pen.stroke();
    pen.fillStyle = '#c4155a';
    pen.translate(52, 128);
    pen.scale(5.4, 5.4);
    pen.fill(new Path2D('M20 19c6 0 11 6 11 11 0 4-3 6-6 5-3-1-7-1-10 0-3 1-6-1-6-5 0-5 5-11 11-11z'));
    for (const [x, y, wide, high, turn] of [
      [7, 18, 3.8, 5, -24],
      [14.5, 10.5, 4, 5.5, -8],
      [25.5, 10.5, 4, 5.5, 8],
      [33, 18, 3.8, 5, 24],
    ] as const) {
      pen.beginPath();
      pen.ellipse(x, y, wide, high, (turn * Math.PI) / 180, 0, 7);
      pen.fill();
    }
  });

export async function jar(save: (name: string, data: string) => Promise<void>): Promise<void> {
  await new Promise((done) => setTimeout(done, 50)); // the page counts as loaded first, the heap takes a while
  const view = document.createElement('canvas'),
    renderer = new WebGLRenderer({ canvas: view, powerPreference: 'high-performance' }),
    began = performance.now(),
    ahead = EYE.clone().sub(AIM).normalize(),
    heap: Coin[] = ASKED?.every((l) => l === 0) ? [] : heapUp(ahead);
  console.log(`${heap.length} coins at rest in ${Math.round(performance.now() - began)} ms`);
  const right = new Vector3(0, 1, 0).cross(ahead).normalize(),
    up = ahead.clone().cross(right),
    targets = [0, 1].map(
      () =>
        new WebGLRenderTarget(WIDTH, HEIGHT, {
          type: FloatType,
          minFilter: NearestFilter,
          magFilter: NearestFilter,
          depthBuffer: false,
          count: 2,
        }),
    ),
    geometry = new BufferGeometry().setAttribute(
      'position',
      new Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3),
    ),
    uniforms = {
      uAt: { value: Array.from({ length: 130 }, (_, i) => new Vector4(...(heap[i]?.at.toArray() ?? [0, 0, 0]), 1)) },
      uTurn: {
        value: Array.from({ length: 130 }, (_, i) => new Vector4(...(heap[i]?.turn.toArray() ?? [0, 0, 0, 1]))),
      },
      uCoins: { value: 0 },
      uBare: { value: false },
      uCoin: { value: [COIN.radius, COIN.half] },
      uEye: { value: EYE },
      uRight: { value: right.multiplyScalar((HIGH * WIDTH) / HEIGHT / 2) },
      uUp: { value: up.multiplyScalar(HIGH / 2) },
      uAim: { value: AIM },
      uSize: { value: [WIDTH, HEIGHT] },
      uStamp: { value: stamp() },
      uLabel: { value: label() },
      uLight: { value: null as unknown },
      uThrough: { value: null as unknown },
      uFrame: { value: 0 },
    },
    material = new RawShaderMaterial({ glslVersion: GLSL3, uniforms, ...TRACE, depthTest: false }),
    scene = new Scene().add(new Mesh(geometry, material)),
    camera = new OrthographicCamera(),
    light = new Float32Array(WIDTH * HEIGHT * 4),
    through = new Float32Array(WIDTH * HEIGHT * 4),
    paper = document.createElement('canvas'),
    pen = paper.getContext('2d')!,
    picture = new ImageData(WIDTH, HEIGHT);
  scene.children[0]!.frustumCulled = false;
  paper.width = WIDTH;
  paper.height = HEIGHT;
  /** Follows many rays for each pixel, and saves what they saw. */
  const shoot = async (name: string) => {
    for (let i = 0; i < RAYS; i++) {
      const [from, to] = [targets[i % 2]!, targets[(i + 1) % 2]!];
      uniforms.uFrame.value = i;
      uniforms.uLight.value = from.textures[0];
      uniforms.uThrough.value = from.textures[1];
      renderer.setRenderTarget(to);
      renderer.render(scene, camera);
      if (i % 16 === 15) await renderer.readRenderTargetPixelsAsync(to, 0, 0, 1, 1, new Float32Array(4)); // lets the card catch up
    }
    const last = targets[RAYS % 2]!;
    await renderer.readRenderTargetPixelsAsync(last, 0, 0, WIDTH, HEIGHT, light, undefined, 0);
    await renderer.readRenderTargetPixelsAsync(last, 0, 0, WIDTH, HEIGHT, through, undefined, 1);
    (globalThis as { dump?: (...all: unknown[]) => void }).dump?.(name, light, through);
    picture.data.set(clean(light, through, WIDTH, HEIGHT, RAYS));
    pen.putImageData(picture, 0, 0);
    await save(`art/${name}.webp`, paper.toDataURL('image/png'));
  };
  const spots: number[][][] = [];
  for (const [level, coins] of LEVELS.entries()) {
    if (coins > heap.length) throw new Error(`Only ${heap.length} coins fit`);
    // Where the highest ones lie, in parts of the picture. The page lets coins drop there
    spots.push(
      heap
        .slice(0, coins)
        .sort((a, b) => b.at.y - a.at.y)
        .slice(0, 3)
        .map(({ at }) => {
          const way = at.clone().sub(EYE),
            far = EYE.distanceTo(AIM) / -way.dot(ahead),
            flat = way.multiplyScalar(far).add(EYE).sub(AIM);
          return [flat.dot(right) / right.lengthSq(), -flat.dot(up) / up.lengthSq()].map((v) =>
            Math.round(50 + v * 50),
          );
        }),
    );
    if (ASKED && !ASKED.includes(level)) continue;
    uniforms.uCoins.value = coins;
    await shoot(`jar-${level}`);
    console.log(`jar-${level}: ${coins} coins, ${Math.round(performance.now() - began)} ms`);
  }
  console.log(`SPOTS in Jar.tsx: ${JSON.stringify(spots)}`);
  // One coin by itself, the one that drops
  uniforms.uBare.value = true;
  uniforms.uCoins.value = 1;
  uniforms.uAt.value[0]!.set(0, 0, 0, 1);
  const lean = new Quaternion()
    .setFromUnitVectors(new Vector3(0, 1, 0), new Vector3(-0.25, 0.75, 0.75).normalize())
    .multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.PI));
  uniforms.uTurn.value[0]!.set(...lean.toArray());
  uniforms.uAim.value = new Vector3();
  uniforms.uEye.value = ahead.clone().multiplyScalar(10);
  right.setLength(0.48 * (WIDTH / HEIGHT));
  up.setLength(0.48);
  await shoot('jar-coin');
  renderer.dispose();
}
