import {
  Bone,
  InstancedBufferGeometry,
  Float32BufferAttribute,
  BufferAttribute,
  Skeleton,
  Vector3,
  Matrix4,
  Euler,
} from 'three';

interface BoneInfo {
  name: string;
  parent: string | null;
  at: [number, number, number];
  rot?: [number, number, number];
}
interface Header {
  scale: number;
  points: number;
  indices: number;
  bones: BoneInfo[];
}
export interface Model {
  geometry: InstancedBufferGeometry;
  makeBones(): { root: Bone; bones: Record<string, Bone>; skeleton: Skeleton };
}

const FILES = import.meta.glob<string>('./models/*.bin', { query: '?url', import: 'default', eager: true }),
  cache = new Map<string, Promise<Model>>();

/** Loads one of the sculpted models made by tools/models. The file layout is described there. */
export function loadModel(name: string): Promise<Model> {
  let m = cache.get(name);
  if (!m) {
    m = read(name).catch((e) => {
      cache.delete(name);
      throw e;
    });
    cache.set(name, m);
  }
  return m;
}

async function read(name: string): Promise<Model> {
  const res = await fetch(FILES[`./models/${name}.bin`]!);
  if (!res.ok || !res.body) throw new Error(`Model ${name}: ${res.status}`);
  const raw = await res.arrayBuffer(),
    first = new Uint8Array(raw, 0, 2);
  const buf =
    first[0] === 0x1f && first[1] === 0x8b
      ? await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
      : raw;
  const view = new DataView(buf),
    size = view.getUint32(0, true),
    head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, size))) as Header;
  const n = head.points,
    S = 32,
    base = 4 + size;
  const pos = new Float32Array(n * 3),
    stripe = new Float32Array(n),
    nor = new Float32Array(n * 3),
    comb = new Float32Array(n * 3),
    body = new Float32Array(n * 2);
  const marks = new Uint8Array(n * 4),
    more = new Uint8Array(n * 4),
    si = new Uint8Array(n * 4),
    sw = new Uint8Array(n * 4);
  for (let i = 0, o = base; i < n; i++, o += S) {
    for (let k = 0; k < 3; k++) {
      pos[i * 3 + k] = view.getInt16(o + k * 2, true) * head.scale;
      nor[i * 3 + k] = view.getInt8(o + 8 + k) / 127;
      comb[i * 3 + k] = view.getInt8(o + 12 + k) / 127;
    }
    stripe[i] = (view.getInt16(o + 6, true) / 32767) * 16;
    body[i * 2] = (view.getUint8(o + 11) / 255) * 0.25;
    body[i * 2 + 1] = view.getUint8(o + 15) / 255;
    for (let k = 0; k < 4; k++) {
      marks[i * 4 + k] = view.getUint8(o + 16 + k);
      more[i * 4 + k] = view.getUint8(o + 20 + k);
      si[i * 4 + k] = view.getUint8(o + 24 + k);
      sw[i * 4 + k] = view.getUint8(o + 28 + k);
    }
  }
  const g = new InstancedBufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new Float32BufferAttribute(nor, 3));
  g.setAttribute('comb', new Float32BufferAttribute(comb, 3));
  g.setAttribute('stripe', new Float32BufferAttribute(stripe, 1));
  g.setAttribute('body', new Float32BufferAttribute(body, 2));
  g.setAttribute('marks', new BufferAttribute(marks, 4, true));
  g.setAttribute('more', new BufferAttribute(more, 4, true));
  g.setAttribute('skinIndex', new BufferAttribute(si, 4));
  g.setAttribute('skinWeight', new BufferAttribute(sw, 4, true));
  g.setIndex(new BufferAttribute(new Uint16Array(buf, base + n * S, head.indices), 1));
  g.instanceCount = 1;

  return {
    geometry: g,
    makeBones() {
      const bones: Record<string, Bone> = {},
        world: Record<string, Matrix4> = {};
      let root!: Bone;
      for (const b of head.bones) {
        const bone = new Bone(),
          m = new Matrix4()
            .makeRotationFromEuler(new Euler(...(b.rot ?? [0, 0, 0]), 'ZYX'))
            .setPosition(new Vector3(...b.at));
        bone.name = b.name;
        const local = b.parent ? world[b.parent]!.clone().invert().multiply(m) : m;
        local.decompose(bone.position, bone.quaternion, bone.scale);
        world[b.name] = m;
        bones[b.name] = bone;
        if (b.parent) bones[b.parent]!.add(bone);
        else root = bone;
      }
      root.updateMatrixWorld(true);
      return { root, bones, skeleton: new Skeleton(head.bones.map((b) => bones[b.name]!)) };
    },
  };
}
