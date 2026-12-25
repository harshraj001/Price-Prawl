import { make, room, type Sound, SOUNDS, type Track } from './sounds';

/** Works the sounds out beside the page, so that the cat never misses a frame for one. */
export interface Order {
  sound: Sound | 'room';
  kind: number;
  rate: number;
}
export interface Made extends Order {
  ears: Track[];
  kinds: number;
  /** How much of the room is in it, from 0 to 1. */
  room: number;
}
addEventListener('message', ({ data }: MessageEvent<Order>) => {
  const { sound, kind, rate } = data,
    ears = sound === 'room' ? room(rate) : [make(sound, rate, kind)],
    about = sound === 'room' ? { kinds: 1, room: 0 } : { kinds: SOUNDS[sound].kinds, room: SOUNDS[sound].room };
  postMessage({ ...data, ...about, ears } satisfies Made, { transfer: ears.map((ear) => ear.buffer) });
});
