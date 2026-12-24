/** What each coat looks like. Amounts run from 0 to 1. Colours are plain sRGB hex. */
export interface Coat {
  id: string;
  label: string;
  base: string;
  under: string;
  white: string;
  whiteAmt: number;
  a: string;
  aAmt: number;
  b: string;
  bAmt: number;
  stripe: string;
  stripeAmt: number;
  points: string;
  pointsAmt: number;
  skin: string;
  nose: string;
  iris: string;
  irisIn: string;
  sheen: number;
  lids: [string, string];
  collar: string;
  ink: string;
}
const coat = (id: string, label: string, c: Partial<Coat>): Coat => ({
  id,
  label,
  base: '#fff6e8',
  under: '#e8d6c0',
  white: '#fffaf2',
  whiteAmt: 1,
  a: '#f0922c',
  aAmt: 0,
  b: '#3b2b2e',
  bAmt: 0,
  stripe: '#c8641a',
  stripeAmt: 0,
  points: '#3a2a26',
  pointsAmt: 0,
  skin: '#f2a7a2',
  nose: '#ec8a86',
  iris: '#4fae72',
  irisIn: '#c9e27a',
  sheen: 0.35,
  lids: ['#fff1de', '#fff1de'],
  collar: '#d3145c',
  ink: '#3a2024',
  ...c,
});
export const COATS: Coat[] = [
  coat('calico', 'Calico', { aAmt: 1, bAmt: 1, stripeAmt: 0.22, lids: ['#ee9a3c', '#4a383a'] }),
  coat('ginger', 'Ginger', {
    base: '#f3a043',
    under: '#d97a22',
    stripe: '#c65d12',
    stripeAmt: 0.95,
    whiteAmt: 0.92,
    iris: '#d59a1e',
    irisIn: '#ffe27a',
    lids: ['#f0a04a', '#f0a04a'],
    collar: '#00796c',
  }),
  coat('smoke', 'Smoke', {
    base: '#8d9aa8',
    under: '#5f6b79',
    white: '#c5ced7',
    whiteAmt: 0.75,
    stripe: '#566270',
    stripeAmt: 0.55,
    skin: '#d79c9f',
    nose: '#8a6d75',
    iris: '#e0982a',
    irisIn: '#ffd66b',
    lids: ['#8f9ba8', '#8f9ba8'],
    collar: '#f5a800',
    ink: '#2b2a33',
  }),
  coat('midnight', 'Midnight', {
    base: '#3a3547',
    under: '#1f1b28',
    white: '#3a3547',
    whiteAmt: 0,
    stripe: '#2b2736',
    stripeAmt: 0.5,
    skin: '#9a6573',
    nose: '#5a434f',
    iris: '#eab308',
    irisIn: '#fff07a',
    sheen: 1,
    lids: ['#3d384a', '#3d384a'],
    collar: '#d3145c',
    ink: '#0d0b12',
  }),
  coat('tuxedo', 'Tuxedo', {
    base: '#363341',
    under: '#1e1c26',
    whiteAmt: 1,
    stripeAmt: 0,
    skin: '#d99a9b',
    nose: '#d98488',
    iris: '#58b06c',
    irisIn: '#d4ea84',
    sheen: 0.9,
    lids: ['#393644', '#393644'],
    collar: '#d3145c',
    ink: '#0d0b12',
  }),
  coat('siamese', 'Siamese', {
    base: '#f3e3c9',
    under: '#d6bd98',
    white: '#fbf1e0',
    whiteAmt: 0.4,
    points: '#4a332b',
    pointsAmt: 1,
    skin: '#a97d78',
    nose: '#5b403a',
    iris: '#3d86d6',
    irisIn: '#a8dcff',
    lids: ['#7b5c4c', '#7b5c4c'],
    collar: '#00796c',
  }),
];
export const coatById = (id: string): Coat => COATS.find((c) => c.id === id) ?? COATS[0]!;
