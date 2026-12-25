import type { Light } from '../cat/light';
import type { Answer } from '../../../shared/types';
export type { Answer };
/** The weather for each answer. `top` is the page colour behind the headline, so the sky runs on from the page without a seam. */
export interface Sky {
  top: string;
  mid: string;
  low: string;
  haze: string;
  sun: string;
  sunX: number;
  sunY: number;
  sunR: number;
  key: string;
  keyAmt: number;
  fill: string;
  bounce: string;
  lit: number;
  stars: number;
  cloud: string;
  night: boolean;
}
const S = (
  top: string,
  mid: string,
  low: string,
  haze: string,
  sun: string,
  key: string,
  fill: string,
  bounce: string,
  cloud: string,
  o: Partial<Sky> = {},
): Sky => ({
  top,
  mid,
  low,
  haze,
  sun,
  key,
  fill,
  bounce,
  cloud,
  sunX: 0.72,
  sunY: 0.74,
  sunR: 0.85,
  keyAmt: 3,
  lit: 0.3,
  stars: 0,
  night: false,
  ...o,
});
export const SKIES: Record<'light' | 'dark', Record<Answer, Sky>> = {
  light: {
    buy: S('#00695f', '#2ea58d', '#ffe3a1', '#8fcdb0', '#fff0b8', '#ffe9c2', '#d3ece8', '#a88f74', '#d9f3e4', {
      lit: 0.26,
    }),
    wait: S('#ffb71b', '#ff9243', '#ff6b52', '#f59a62', '#fff3c0', '#ffd2a0', '#ffe0cc', '#a8735c', '#ffe2ae', {
      sunY: 0.7,
      sunR: 1.25,
      keyAmt: 2.9,
      lit: 0.42,
    }),
    else: S('#c4155a', '#ee4f6c', '#ffb07c', '#e87a7c', '#ffe2b4', '#ffcdb4', '#ffd0d8', '#9a6474', '#ffb6b0', {
      sunX: 0.3,
      sunY: 0.71,
      sunR: 1.05,
      lit: 0.42,
    }),
    unsure: S('#d3dfdc', '#dfe8e5', '#f2f3ea', '#d9e2de', '#ffffff', '#fff8ec', '#e6eef0', '#a5aea8', '#ffffff', {
      sunY: 0.78,
      sunR: 0.7,
      keyAmt: 1.7,
      lit: 0.12,
    }),
  },
  dark: {
    buy: S('#00443e', '#0a5f5c', '#4b8f7d', '#1c5c58', '#fff4d2', '#b9dcff', '#5f97a6', '#3c5653', '#2a7a72', {
      sunY: 0.8,
      sunR: 0.5,
      keyAmt: 1.35,
      lit: 0.66,
      stars: 1,
      night: true,
    }),
    wait: S('#f0a500', '#c65a1c', '#7c2447', '#8a3a3a', '#ffe9ae', '#ffb27a', '#ae7480', '#5e3a42', '#d9772f', {
      sunY: 0.68,
      sunR: 1.25,
      keyAmt: 1.8,
      lit: 0.62,
      stars: 0.25,
      night: true,
    }),
    else: S('#8f0f42', '#701a52', '#e2706a', '#7a2f58', '#ffdcb0', '#ffb0be', '#93648f', '#52344e', '#a8386a', {
      sunX: 0.3,
      sunY: 0.72,
      sunR: 0.95,
      keyAmt: 1.6,
      lit: 0.62,
      stars: 0.6,
      night: true,
    }),
    unsure: S('#2a3f3a', '#38524c', '#6f8780', '#435a54', '#e6efec', '#c4d6da', '#5a7276', '#2a3835', '#4d6660', {
      sunY: 0.8,
      sunR: 0.5,
      keyAmt: 1.2,
      lit: 0.4,
      stars: 0.15,
      night: true,
    }),
  },
};
/** Light for the big cat, so it belongs to the same evening as the city. */
export const catLight = (s: Sky): Light => ({
  key: s.key,
  keyDir: [s.sunX > 0.5 ? 0.5 : -0.5, 0.75, 0.85],
  keyAmt: s.night ? 1.75 : 1.85,
  sky: s.night ? '#c3d3ee' : '#e3efff',
  ground: '#a68b78',
  rim: s.low,
  rimAmt: s.night ? 1.25 : 0.95,
});
