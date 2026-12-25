import { CanvasTexture, type IUniform, MeshLambertMaterial, SRGBColorSpace } from 'three';
import { after, type Shared } from './shaders';

/** What the shops are called. */
export const NAMES = [
  'CHAI',
  'KIRANA',
  'SAREES',
  'BOOKS',
  'MOBILE',
  'SWEETS',
  'TAILOR',
  'FRUIT',
  'PAAN',
  'CHEMIST',
  'SHOES',
  'TOYS',
  'JUICE',
  'SPICES',
  'RADIO',
  'BAKERY',
] as const;
export type Name = (typeof NAMES)[number];
/** What's on posters and old advertisements. */
export const PICTURES = 4;

const WIDE = 1024,
  HIGH = 512;
type Part = [left: number, bottom: number, right: number, top: number];
/** Names stand in two columns on the left half of the sheet, four pictures on the right one. */
export const partOf = (name: Name): Part => {
  const i = NAMES.indexOf(name),
    left = (i % 2) * 0.25,
    top = 1 - (i >> 1) / 8;
  return [left + 0.004, top - 0.12, left + 0.246, top - 0.005];
};
export const pictureOf = (i: number): Part => {
  const left = 0.5 + (i % 2) * 0.25,
    top = 1 - ((i >> 1) % 2) * 0.5;
  return [left + 0.004, top - 0.492, left + 0.246, top - 0.008];
};

/** Everything in white. The signs give it their own colours. */
function draw(sheet: HTMLCanvasElement): void {
  const pen = sheet.getContext('2d')!;
  pen.fillStyle = '#000';
  pen.fillRect(0, 0, WIDE, HIGH);
  pen.fillStyle = pen.strokeStyle = '#fff';
  pen.textAlign = 'center';
  pen.textBaseline = 'middle';
  NAMES.forEach((name, i) => {
    const x = (i % 2) * 256 + 128,
      y = (i >> 1) * 64 + 32;
    pen.font = `800 ${name.length > 6 ? 48 : 54}px 'Anek Latin', sans-serif`;
    pen.fillText(name, x, y + 5, 226);
  });
  pen.lineCap = pen.lineJoin = 'round';
  const at = (i: number, picture: () => void) => {
    pen.save();
    pen.translate(512 + (i % 2) * 256 + 128, (i >> 1) * 256 + 128);
    picture();
    pen.restore();
  };
  const shape = (path: string) => pen.fill(new Path2D(path));
  pen.lineWidth = 12;
  // a glass of tea, a fish, a lotus and a mango
  at(0, () => {
    shape('M-52-34H52L36 78H-36Z');
    for (const x of [-26, 4, 34]) pen.stroke(new Path2D(`M${x - 6}-54q-16-16 0-30t0-28`));
  });
  at(1, () => {
    shape('M-88 0Q-40-62 34-10L86-46Q70 0 86 46L34 10Q-40 62-88 0Z');
    pen.fillStyle = '#000';
    pen.beginPath();
    pen.arc(-50, -8, 7, 0, 7);
    pen.fill();
  });
  at(2, () => {
    for (const turn of [-1.15, 1.15, -0.62, 0.62, 0]) {
      pen.save();
      pen.translate(0, 56);
      pen.rotate(turn);
      pen.strokeStyle = '#000';
      pen.lineWidth = 7;
      const petal = new Path2D('M0 0C-44-44-30-104 0-128C30-104 44-44 0 0Z');
      pen.fill(petal);
      pen.stroke(petal);
      pen.restore();
    }
  });
  at(3, () => {
    shape('M8-62C70-66 84 10 40 54C0 90-66 74-66 18C-66-20-30-24-8-52Z');
    shape('M4-66C10-104 54-108 74-96C62-68 30-60 4-66Z');
  });
}

/** Signs and posters. The letters are the site's own, which may arrive a moment later than the street. */
export function signMaterial(uniforms: Shared): MeshLambertMaterial {
  const sheet = document.createElement('canvas');
  sheet.width = WIDE;
  sheet.height = HIGH;
  draw(sheet);
  const map = new CanvasTexture(sheet);
  map.colorSpace = SRGBColorSpace;
  map.anisotropy = 4;
  void document.fonts.load("800 54px 'Anek Latin'", 'CHAI').then(
    () => {
      draw(sheet);
      map.needsUpdate = true;
    },
    () => {}, // any letters will do
  );
  const material = new MeshLambertMaterial({ vertexColors: true }),
    own: Record<string, IUniform> = { uSheet: { value: map } };
  material.addEventListener('dispose', () => map.dispose());
  material.onBeforeCompile = (program) => {
    Object.assign(program.uniforms, uniforms, own);
    const passedOn = 'varying vec4 vGround; varying vec2 vAt;';
    program.vertexShader = after(program.vertexShader, 'common', `attribute vec4 ground; ${passedOn}`);
    program.vertexShader = after(program.vertexShader, 'begin_vertex', 'vGround = ground; vAt = uv;');
    program.fragmentShader = after(
      program.fragmentShader,
      'common',
      `uniform sampler2D uSheet; uniform float uNight; ${passedOn}`,
    );
    program.fragmentShader = after(
      program.fragmentShader,
      'color_fragment',
      `float ink = texture2D(uSheet, vAt).r;
      diffuseColor.rgb = mix(vGround.rgb, vColor.rgb, ink);`,
    );
    program.fragmentShader = after(
      program.fragmentShader,
      'emissivemap_fragment',
      'totalEmissiveRadiance += diffuseColor.rgb * vGround.a * mix(.35, mix(.7, 1.5, ink), uNight);',
    );
  };
  return material;
}
