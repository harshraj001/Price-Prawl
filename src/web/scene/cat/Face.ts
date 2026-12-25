import {
  type Bone,
  BufferGeometry,
  CatmullRomCurve3,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  type Material,
  Mesh,
  MeshBasicMaterial,
  SkinnedMesh,
  SphereGeometry,
  TubeGeometry,
  Vector3,
} from 'three';
import type { Coat } from './coats';
import { Eye } from './Eye';
import face from './face.json';
import { gloss } from './gloss';
import { applyLight, type Light } from './light';
import { loadModel } from './model';

const at = ([x, y, z]: number[]) => new Vector3(x, y, z);

/** Whiskers on each side of the face: how far up they point, and how long they are. */
const WHISKERS = [
  { up: 0.2, length: 0.66 },
  { up: 0.02, length: 0.7 },
  { up: -0.16, length: 0.58 },
  { up: 0.38, length: 0.5 },
];

/** Eyes, nose, mouth, whiskers, and sometimes a fish. face.json says where the sculpted head wants them. */
export class Face {
  readonly body = new Group();
  readonly eyes = [new Eye(-1), new Eye(1)] as const;
  /** Lips and dots. The bell borrows it for its slot. */
  readonly ink = new MeshBasicMaterial();
  private readonly nose = gloss('skin', '#ec8a86');
  private readonly fishSkin = gloss('fish', '#ff8a3c');
  private readonly hair = new MeshBasicMaterial({ side: DoubleSide });
  private readonly whiskers: Group[] = [];
  private readonly fish = new Group();
  private fishTail: Bone | null = null;

  constructor() {
    for (const eye of this.eyes) this.body.add(eye.group);
    this.addNose();
    this.addLine(face.lip, 0.0085);
    for (const line of face.mouth) this.addLine(line, 0.0095);
    const dot = new SphereGeometry(0.0085, 8, 6);
    for (const place of face.dots) {
      const mesh = new Mesh(dot, this.ink);
      mesh.position.copy(at(place));
      mesh.scale.setScalar(0.75);
      this.body.add(mesh);
    }
    face.whiskers.forEach((root, i) => {
      const { up, length } = WHISKERS[i % 4]!;
      this.addWhisker(root, new Vector3(root[0]! * 0.95, up, 0.22), length, 0.0065);
    });
    face.brows.forEach((root, i) =>
      this.addWhisker(root, new Vector3(root[0]! * (0.35 + 0.3 * (i % 2)), 0.9, 0.42), 0.3, 0.005),
    );
    this.addFish();
  }
  private addNose(): void {
    const nose = new Group();
    nose.position.copy(at(face.nose));
    nose.rotation.x = -0.12;
    this.body.add(nose);
    void loadModel('nose')
      .then(({ geometry }) => nose.add(new Mesh(geometry.clone(), this.nose)))
      .catch(() => {});
  }
  private addLine(places: number[][], thick: number): void {
    this.body.add(new Mesh(new TubeGeometry(new CatmullRomCurve3(places.map(at)), 20, thick, 6), this.ink));
  }
  /** `root` says which side it's on, and where it grows. */
  private addWhisker(root: number[], way: Vector3, length: number, thick: number): void {
    const group = new Group();
    group.position.set(root[1]!, root[2]!, root[3]!);
    group.add(new Mesh(whisker(way.normalize(), length, thick), this.hair));
    this.body.add(group);
    this.whiskers.push(group);
  }
  private addFish(): void {
    this.fish.position.set(0, -0.265, 0.665);
    this.fish.rotation.set(0.1, 0, 0.08);
    this.fish.visible = false;
    this.body.add(this.fish);
    void loadModel('fish')
      .then((model) => {
        const { root, bones, skeleton } = model.makeBones(),
          mesh = new SkinnedMesh(model.geometry.clone(), this.fishSkin);
        mesh.add(root);
        mesh.bind(skeleton);
        mesh.frustumCulled = false;
        this.fishTail = bones['tail']!;
        this.fish.add(mesh);
      })
      .catch(() => {});
  }

  dress(coat: Coat): void {
    for (const eye of this.eyes) eye.dress(coat);
    this.ink.color.set(coat.ink);
    this.nose.uniforms['uColor']!.value.set(coat.nose);
    this.hair.color.set(coat.id === 'midnight' || coat.id === 'tuxedo' ? '#e9e4ee' : '#fffdf8');
  }
  light(light: Light): void {
    applyLight(this.nose, light);
    applyLight(this.fishSkin, light);
    for (const eye of this.eyes) eye.light(light);
  }
  /** `spread` turns the whiskers forward or back. */
  moveWhiskers(time: number, sway: number, spread: number): void {
    this.whiskers.forEach((group, i) => {
      group.rotation.y = (i % 8 < 4 ? 1 : -1) * (Math.sin(time * 1.7 + i) * 0.03 * sway + spread);
    });
  }
  /** `size` is 0 without a fish, and 1 with one in its mouth. */
  holdFish(size: number, wag: number): void {
    this.fish.visible = size > 0.02;
    this.fish.scale.setScalar(0.62 * Math.max(0.001, size));
    if (this.fishTail) this.fishTail.rotation.y = wag;
  }
  get materials(): Material[] {
    return [this.ink, this.hair, this.nose, this.fishSkin];
  }
}

/** Long and thin, hanging down a little and thinner towards the tip. */
function whisker(way: Vector3, length: number, thick: number): BufferGeometry {
  const RINGS = 14,
    SIDES = 4,
    places: number[] = [],
    triangles: number[] = [];
  for (let ring = 0; ring <= RINGS; ring++) {
    const part = ring / RINGS,
      middle = way
        .clone()
        .multiplyScalar(length * part)
        .add(new Vector3(0, -0.16 * length * part * part, -0.2 * length * part * part)),
      radius = thick * (1 - part * 0.92);
    for (let side = 0; side < SIDES; side++) {
      const angle = (side / SIDES) * Math.PI * 2;
      places.push(middle.x, middle.y + Math.cos(angle) * radius, middle.z + Math.sin(angle) * radius);
      if (ring === RINGS) continue;
      const a = ring * SIDES + side,
        b = ring * SIDES + ((side + 1) % SIDES);
      triangles.push(a, b, a + SIDES, b, b + SIDES, a + SIDES);
    }
  }
  const shape = new BufferGeometry();
  shape.setAttribute('position', new Float32BufferAttribute(places, 3));
  shape.setIndex(triangles);
  return shape;
}
