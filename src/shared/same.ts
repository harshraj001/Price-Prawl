/**
 * Decides whether two listings are the same product, from their names alone.
 * Price sites match loosely: ask for an iPhone 16 and they also offer an iPhone 16 Plus. Sending someone there would be wrong.
 */
const FILLER = new Set(
  'a an and at best brand buy by edition for from genuine in india indian is latest mobile model new of official on online original phone price the to unisex warranty with your year'.split(
    ' ',
  ),
);
/** Words that make it a different model when only one of the two names has them. */
const MODEL = [
  'pro',
  'plus',
  'max',
  'mini',
  'ultra',
  'lite',
  'fe',
  'air',
  'se',
  'neo',
  'prime',
  'turbo',
  'kids',
  'men',
  'women',
  'boys',
  'girls',
  'cellular',
];
/** Facts that make it a different model when both names state them and they don't agree. */
const FACTS = [
  /\b(\d)[\s-]*stars?\b/,
  /\b(?:i|core (?:ultra )?)([3579])\b/,
  /\bryzen (?:ai )?([3579])\b/,
  /\b(\d{1,2})(?:st|nd|rd|th) gen/,
  /\b([45])g\b(?! ram)/,
  /\b(front|top)[\s-]*load/,
  /\b(single|double|triple)[\s-]*door/,
];
/** Things made for a product, rather than the product. */
const EXTRA =
  /\b(case|cover|protector|tempered|skin|strap|band|charger|adapter|cable|stand|holder|refill|spare|sticker|mount|pouch|sleeve)\b/;
/** "Snapdragon 8 Gen 2", "i5 12th Gen" and "Gen 4 NVMe" are about a part inside, not about the thing itself. */
const PART_GENERATION =
  /\b(?:intel|core|i[3579]|ryzen|snapdragon|sd|dimensity|usb|pcie|nvme|ssd)\b[^,|()]{0,16}?\bgen(?:eration)?\b[\s-]*\d*|\bgen[\s-]*\d+ (?:nvme|pcie|ssd)\b/g;
/** On a computer, "12th Gen" is the processor's. */
const COMPUTER = /\b(?:intel|core [3579]|i[3579]|ryzen|celeron|pentium|laptop|notebook|desktop)\b/;
/** Which generation a name says it is, and the word before it. */
function generation(name: string): { after: string; number: string } | null {
  const text = name.toLowerCase().replace(PART_GENERATION, ' '),
    found =
      /([a-z0-9]+)[^a-z0-9]+gen(?:eration)?[\s-]*(\d{1,2})\b/.exec(text) ??
      (COMPUTER.test(text) ? null : /([a-z0-9]+)[^a-z0-9]+(\d{1,2})(?:st|nd|rd|th)[\s-]*gen/.exec(text));
  return found && { after: found[1]!, number: found[2]! };
}
/** "Airdopes 141 Gen 2" isn't "Airdopes 141", but "Echo Dot (5th Gen)" is "Echo Dot 5". A name that says nothing means the first one. */
function sameGeneration(one: string, two: string): boolean {
  const a = generation(one),
    b = generation(two);
  if (a && b) return a.number === b.number;
  const said = a ?? b;
  if (!said || said.number === '1') return true;
  return new RegExp(`\\b${said.after}[\\s-]*${said.number}\\b`).test((a ? two : one).toLowerCase());
}
const UNITS =
  'gb|tb|ml|ltr|litres?|liters?|l|kg|gm|grams?|g|cm|mm|inch(?:es)?|in|mah|hz|w|watts?|ton|tablets?|capsules?|sachets?';
const UNIT_NAMES: Record<string, string> = {
  ltr: 'l',
  litre: 'l',
  litres: 'l',
  liter: 'l',
  liters: 'l',
  gm: 'g',
  gram: 'g',
  grams: 'g',
  inch: 'in',
  inches: 'in',
  watt: 'w',
  watts: 'w',
  tablet: 'tablets',
  capsule: 'capsules',
  sachet: 'sachets',
};

interface Name {
  words: string[];
  has: Set<string>;
  tight: string;
  sizes: Map<string, number[]>;
  count: number;
  text: string;
}
function read(name: string): Name {
  let text = name
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/(\d)\.(\d)/g, '$1p$2')
    .replace(/['’]/g, '');
  const sizes = new Map<string, number[]>();
  text = text.replace(
    new RegExp(`\\b(\\d+(?:p\\d+)?)[\\s-]*(${UNITS})\\b`, 'g'),
    (whole: string, amount: string, unit: string) => {
      const kind = UNIT_NAMES[unit] ?? unit,
        value = Number(amount.replace('p', '.'));
      if (kind === 'g' && value < 10) return whole; // 4G and 5G are networks, not weights
      const [base, size] =
        kind === 'tb'
          ? ['gb', value * 1024]
          : kind === 'kg'
            ? ['g', value * 1000]
            : kind === 'l'
              ? ['ml', value * 1000]
              : [kind, value];
      sizes.set(base, [...(sizes.get(base) ?? []), size]);
      return `${amount}${kind}`;
    },
  );
  const pack = /(?:pack|set|combo|box) of (\d+)|\b(\d+)[\s-]*(?:pcs|pieces|pack|packs)\b/.exec(text),
    words = text
      .replace(/\b(\d{1,2})(?:st|nd|rd|th)(?=[\s-]*gen)/g, '$1')
      .replace(/[^a-z0-9]+/g, ' ')
      .trim()
      .split(' ')
      .filter((word) => word && !FILLER.has(word));
  return { words, has: new Set(words), tight: words.join(''), sizes, count: Number(pack?.[1] ?? pack?.[2] ?? 1), text };
}
const holds = (a: Name, i: number, b: Name): boolean => {
  const word = a.words[i]!;
  return (
    b.has.has(word) ||
    b.has.has(word + (a.words[i + 1] ?? '')) ||
    b.has.has((a.words[i - 1] ?? '') + word) ||
    (/\d/.test(word) && word.length > 3 && b.tight.includes(word))
  );
};
export function sameProduct(one: string, two: string): boolean {
  const a = read(one),
    b = read(two);
  if (a.words.length < 2 || b.words.length < 2 || a.count !== b.count) return false;
  for (const [unit, sizes] of a.sizes) {
    const other = b.sizes.get(unit);
    if (!other) continue;
    // A phone lists its memory and its storage. Storage is the bigger number, and the one that sets the price
    if (
      unit === 'gb'
        ? Math.max(...sizes) !== Math.max(...other)
        : !sizes.some((size) => other.some((x) => Math.abs(x - size) <= size * 0.02))
    )
      return false;
  }
  // Two sizes mean memory and storage, and then both have to agree
  const memory = (name: Name) => {
    const sizes = name.sizes.get('gb') ?? [];
    return sizes.length > 1 ? Math.min(...sizes) : null;
  };
  if (memory(a) !== null && memory(b) !== null && memory(a) !== memory(b)) return false;
  for (const fact of FACTS) {
    const x = fact.exec(a.text)?.[1],
      y = fact.exec(b.text)?.[1];
    if (x && y && x !== y) return false;
  }
  if (!sameGeneration(one, two)) return false;
  // "Airdopes 141" and "Airdopes 141 ANC" are two models. In a longer list of features, ANC says nothing new
  if (/\d anc\b/.test(a.text) !== /\d anc\b/.test(b.text)) return false;
  const lead = (name: Name) => name.words.slice(0, 9);
  if (
    MODEL.some(
      (word) => lead(a).includes(word) !== lead(b).includes(word) && !(lead(a).includes(word) ? b : a).has.has(word),
    )
  )
    return false;
  if (EXTRA.test(a.words.slice(0, 12).join(' ')) !== EXTRA.test(b.words.slice(0, 12).join(' '))) return false;
  // The first number is nearly always the model: 16 and 16e are two phones
  const model = (name: Name) =>
      name.words
        .slice(0, 6)
        .findIndex((word) => /\d/.test(word) && !/^\d+(gb|ml|g|kg|l|cm|mm|in|w)$|^[45]g$/.test(word)),
    x = model(a),
    y = model(b);
  if (x >= 0 && y >= 0 && !holds(a, x, b) && !holds(b, y, a)) return false;
  const [short, long] = a.words.length <= b.words.length ? [a, b] : [b, a],
    known = short.words.slice(0, 14),
    shared = known.filter((_, i) => holds(short, i, long)).length;
  return shared / known.length >= 0.74;
}
/** A second-hand, opened or display item isn't the same deal as a new one. */
export const isUsed = (text: string): boolean =>
  /refurb|\brefab|renewed|pre-?owned|unboxed|open[- ]box|display unit|second[- ]hand|\bused\b/i.test(text);
/** Made for a product, rather than the product: "Nano Glass for JBL earbuds". */
export const isExtra = (name: string): boolean =>
  /\b(glass|guard|film|case|cover|protector|skin|strap|charger|adapter|cable|holder|spare|sticker|mount|pouch|sleeve)s?\b.{0,16}\bfor\b/i.test(
    name.split(/[,|(]/)[0]!,
  );
