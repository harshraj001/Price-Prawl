import { rupees } from '../../shared/days';
import { isCalm, settings } from './settings';

const FISH =
  '<g transform="translate(1 9) scale(.62)"><path d="M44 17c5-9 11-11 16-11-3 7-3 15 0 22-5 0-11-2-16-11z" fill="#f2702a"/><path d="M2 17C8 4 26-1 40 9c4 3 6 6 7 8-1 2-3 5-7 8C26 35 8 30 2 17z" fill="#ff9a4a"/><path d="M6 21c10 8 26 7 36-1-3 5-14 11-24 9-6-1-10-4-12-8z" fill="#ffd3a4"/><path d="M20 6c3-6 11-7 15-3l-3 5z" fill="#f2702a"/><circle cx="13" cy="14" r="3.400" fill="#fff"/><circle cx="12.400" cy="14" r="1.800" fill="#22130c"/></g>';
const PARTS = {
  fish: FISH,
  heart:
    '<path d="M20 35C3 23 5 8 14 8c4 0 6 4 6 5 0-1 2-5 6-5 9 0 11 15-6 27z" fill="#ff4f86"/><path d="M12 12c-3 1-4 5-3 8" stroke="#ffb3cb" stroke-width="3" stroke-linecap="round" fill="none"/>',
  coin: '<circle cx="20" cy="20" r="16" fill="#b97700"/><circle cx="20" cy="18.500" r="16" fill="#ffc933"/><circle cx="20" cy="18.500" r="12" fill="none" stroke="#e39c00" stroke-width="2"/><path d="M14.500 12h11M14.500 16.500h11M15.500 12c8 0 8 8.500 0 8.500l7.500 6.500" fill="none" stroke="#8a5a00" stroke-width="2.600" stroke-linecap="round"/>',
  star: '<path d="m20 4 4.600 10.200 11.100 1.200-8.300 7.500 2.300 11L20 28.300 10.300 34l2.300-11-8.300-7.600 11.100-1.200z" fill="#ffd23f"/>',
};
export type Part = keyof typeof PARTS;

export const middle = (el: Element): [number, number] => {
  const box = el.getBoundingClientRect();
  return [box.left + box.width / 2, box.top + box.height / 2];
};

/** Throws a handful of things into the air from a point on the screen. */
export function burst([x, y]: [number, number], parts: Part[], count = 16, reach = 1): void {
  if (isCalm()) return;
  for (let i = 0; i < count; i++) {
    const bit = document.createElement('i');
    bit.className = 'bit';
    bit.innerHTML = `<svg viewBox="0 0 40 40" width="100%" aria-hidden="true">${PARTS[parts[i % parts.length]!]}</svg>`;
    (document.querySelector('dialog[open]') ?? document.body).append(bit); // a dialog covers everything outside it
    const angle = -Math.PI / 2 + (i / Math.max(1, count - 1) - 0.5) * 2.5,
      far = (90 + ((i * 37) % 90)) * reach,
      dx = Math.cos(angle) * far,
      dy = Math.sin(angle) * far,
      at = (a: number, b: number) => `translate(${x - 17 + a}px,${y - 17 + b}px)`;
    void bit
      .animate(
        [
          { transform: `${at(0, 0)} scale(.3)`, opacity: 1 },
          { transform: `${at(dx, dy)} rotate(${dx * 2}deg)`, opacity: 1, offset: 0.45, easing: 'ease-in' },
          { transform: `${at(dx * 1.4, 110 * reach)} rotate(${dx * 4}deg)`, opacity: 0 },
        ],
        { duration: 1100 + (i % 5) * 90, easing: 'cubic-bezier(.1,.8,.3,1)' },
      )
      .finished.finally(() => bit.remove());
  }
}
export const buzz = (pattern: number | number[]): void => {
  if (!isCalm())
    try {
      navigator.vibrate?.(pattern);
    } catch {
      /* not every phone allows it */
    }
};

/** Counts a price up or down to its final value. */
export function roll(el: HTMLElement | null, from: number, to: number, ms = 900): void {
  if (!el) return;
  if (isCalm() || from === to) {
    el.textContent = rupees(to);
    return;
  }
  let start = 0;
  const frame = (time: number) => {
    if (!el.isConnected) return;
    start ||= time;
    const part = Math.min(1, (time - start) / ms);
    el.textContent = rupees(from + (to - from) * (1 - (1 - part) ** 4));
    if (part < 1) requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

/* Small sounds, made on the spot. They're off until someone turns them on. */
let audio: AudioContext | null = null;
const speaker = (): AudioContext | null => {
  if (!settings().sound) return null;
  audio ??= new AudioContext();
  if (audio.state === 'suspended') void audio.resume();
  return audio;
};
let purr: { gain: GainNode; stop: number } | null = null;
export function purring(): void {
  const ctx = speaker();
  if (!ctx) return;
  if (!purr) {
    const noise = ctx.createBufferSource(),
      buffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate),
      data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++)
      data[i] =
        (Math.random() * 2 - 1) * (0.35 + 0.65 * Math.max(0, Math.sin((i / ctx.sampleRate) * Math.PI * 2 * 24)) ** 2);
    noise.buffer = buffer;
    noise.loop = true;
    const low = ctx.createBiquadFilter(),
      gain = ctx.createGain(),
      breath = ctx.createOscillator(),
      depth = ctx.createGain();
    low.type = 'lowpass';
    low.frequency.value = 190;
    gain.gain.value = 0;
    breath.frequency.value = 0.42;
    depth.gain.value = 60;
    breath.connect(depth).connect(low.frequency);
    noise.connect(low).connect(gain).connect(ctx.destination);
    noise.start();
    breath.start();
    purr = { gain, stop: 0 };
  }
  purr.gain.gain.setTargetAtTime(0.5, ctx.currentTime, 0.2);
  clearTimeout(purr.stop);
  purr.stop = window.setTimeout(() => purr?.gain.gain.setTargetAtTime(0, ctx.currentTime, 0.5), 700);
}
/** A soft tap, a coin or a happy little run of notes. */
export function chime(kind: 'tap' | 'coin' | 'win' | 'miss'): void {
  const ctx = speaker();
  if (!ctx) return;
  const notes = { tap: [520], coin: [1318, 1976], win: [659, 784, 988, 1318], miss: [330, 262] }[kind];
  notes.forEach((hz, i) => {
    const tone = ctx.createOscillator(),
      gain = ctx.createGain(),
      at = ctx.currentTime + i * (kind === 'coin' ? 0.07 : 0.1);
    tone.type = kind === 'tap' ? 'sine' : 'triangle';
    tone.frequency.value = hz;
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(kind === 'tap' ? 0.05 : 0.09, at + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0005, at + (kind === 'tap' ? 0.09 : 0.35));
    tone.connect(gain).connect(ctx.destination);
    tone.start(at);
    tone.stop(at + 0.4);
  });
}
