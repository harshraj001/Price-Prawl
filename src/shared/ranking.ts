import type { Hit } from './types';

/**
 * The price source finds the right products, but doesn't always put them first: a search for "kindle" starts with
 * a hundred cases, and the Kindles come last. This looks at the names and moves up what was asked for.
 */

/** People leave out the maker of a famous name, and the source then goes looking for anything similar. */
const MAKERS: Record<string, string> = {
  airpods: 'apple',
  airdopes: 'boat',
  airwrap: 'dyson',
  bravia: 'sony',
  dualsense: 'sony',
  thinkpad: 'lenovo',
};
/** Words that lead the source somewhere else: a fridge there is a water bottle that fits in one. */
const MEANT = new Map([
  ['fridge', 'refrigerator'],
  ['fridges', 'refrigerators'],
]);
const ALONE = new Map([
  ['cooler', 'room air cooler'],
  ['coolers', 'room air cooler'],
]);
/** Another model of the same thing: someone who asks for an iPhone 17 can type "pro" if they want one. */
const VARIANT = /^(pro|plus|max|mini|ultra|lite|fe|se|neo|prime|turbo)$/;
/** Someone who types only the name of a console wants the console, not one of its games. */
const CONSOLES = /^(sony |microsoft )?(ps ?[345]|play ?station( ?[345])?|xbox( one| series [xs])?|nintendo( switch)?)$/;

const SMALL = new Set('a an and at best buy cheap for from in india new of on online or price the to with'.split(' '));
/** What else can be written on the thing. It only works one way: an iPhone is a phone, but a phone isn't an iPhone. */
const ALSO = new Map(
  (
    [
      [
        ['phone', 'mobile', 'smartphone'],
        ['iphone', '5g', '4g'],
      ],
      [
        ['laptop', 'notebook'],
        ['macbook', 'chromebook', 'ideapad', 'vivobook', 'thinkpad'],
      ],
      [
        ['earbud', 'earphone', 'tws'],
        ['airpods', 'airdopes', 'buds'],
      ],
      [['headphone', 'headset'], []],
      [['tv', 'television'], []],
      [['fridge', 'refrigerator'], []],
      [['ac', 'air conditioner'], []],
      [['shoe', 'sneaker'], []],
      [['tshirt', 't shirt'], ['tee']],
      [['ps5', 'playstation 5'], []],
      [['ps4', 'playstation 4'], []],
    ] as [string[], string[]][]
  ).flatMap(([same, kinds]) => same.map((word) => [word, [...same, ...kinds]] as const)),
);
/** A number with one of these is a size, not a model: the 16 in "16 GB" doesn't make it an iPhone 16. */
const UNIT =
  'kg|g|gm|gram|ml|l|ltr|litre|liter|gb|tb|mp|mah|w|watt|hz|ton|cm|mm|m|km|inch|inches|years?|yrs?|months?|stars?|x|hp|pcs|pieces|pack|people';
/** More that can follow "up to" in a product's own title: "up to 5000 MB/s", "upto 600 nits". */
const MEASURE =
  'kgs|kilos?|grams|liters|litres|watts|tons|cms|met(?:er|re)s?|mins?|minutes?|hours?|hrs?|days?|times|rpm|nits|lumens|mb|mbps|gbps|dpi|db|va|kva|ah|wh|v|volts?|amps?|pages|sheets|sq|sqft|feet|ft|degrees?|persons?|users|devices|keys|speeds?';

const plain = (text: string): string =>
  text
    .toLowerCase()
    .replace(/(\d)\.(\d)/g, '$1p$2')
    .replace(/(\d)[\s-]*(inches|inch|["″”]|'')/g, '$1 inch ')
    .replace(/['’®™]/g, '')
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ')
    .replace(/\bps (?=[1-5]\b)/g, 'ps')
    .trim();
const single = (word: string): string => (word.length > 3 ? word.replace(/s$/, '') : word);

/** Whether a name says this word: on its own, inside a longer one ("phone" in "smartphone"), or split in two. */
function says(name: Name, word: string): boolean {
  if (name.words.has(single(word))) return true;
  if (word.includes(' ')) return ` ${name.text} `.includes(` ${word} `);
  // Numbers have to match exactly, because the 16 in 16e or 5160 is something else. So do "phone", or headphones would count, and "mens"
  return !ALSO.has(single(word)) && single(word).length > 3 && !/^\d/.test(word) && name.text.includes(single(word));
}
const SIZE = new RegExp(`^(?:${UNIT})$`),
  AMOUNT = new RegExp(`^\\d+(?:p\\d+)?(?:${UNIT})$`);
interface Name {
  text: string;
  words: Set<string>;
}
function read(text: string): Name {
  const clean = plain(text),
    words = clean.split(' ');
  return {
    text: clean,
    // "7 kg" is "7kg", and "Note-14" is also "note14"
    words: new Set(
      words.flatMap((word, i) => {
        const next = words[i + 1] ?? '',
          both = single(word + next);
        return /^\d+$/.test(word) && SIZE.test(next) ? [both] : [single(word), both];
      }),
    ),
  };
}

/** An addition to something else, when the name starts by saying so. */
const EXTRA =
  /\b((back |flip |phone )?covers?|(\w+ )?cases?|pouch(es)?|protectors?|(screen|camera|lens) guards?|tempered glass|chargers?|adapters?|cables?|holders?|key ?chains?|watch (straps?|bands?)|stickers?|decals?|dust plugs?|plugs? set|docks?\d*|cooling (fan|station|pad)s?|charging station|accessor(y|ies)|replacement|spares?|(laptop|macbook|notebook|phone|mobile|tablet|ipad) (\w+ )?(stands?|risers?|sleeves?|bags?|backpacks?|tables?|skins?|mounts?|tripods?))\b/i;
/** The part of a name that says what it is, before the colours, the features and the other things in the box. */
const start = (name: string): string =>
  name.replace(/^\W*\([^)]*\)/, '').split(/[,|([:;]| [-–] | with | w\/|\b(?:compatible|suitable|made)\b|\bfor\b/i)[0]!;

/** "Earbuds under 2000", "phone below ₹15k", "laptop up to 1.5 lakh". Not "washing machine up to 8 kg" or "up to 50% off". */
const LIMIT = new RegExp(
  '\\b(?:under|below|within|less than|up ?to)\\s*(?:rs\\.?|inr|₹)?\\s*' +
    '(\\d{1,3}(?:,\\d{2,3})+|\\d{1,3} \\d{3}|\\d+(?:\\.\\d+)?)' +
    `(?![\\d.]*\\d|\\s*[%°]|[\\s-]*(?:(?!l\\b)(?:${UNIT}|${MEASURE}))\\b)` +
    '\\s*(?:(k|thousand)|(l|lakhs?|lacs?)|(cr|crores?)|rs|inr|rupees)?\\b',
  'i',
);
export function limitOf(q: string): number | null {
  const [, amount, thousands, lakhs, crores] = LIMIT.exec(q) ?? [];
  if (!amount) return null;
  const limit = Number(amount.replace(/[, ]/g, '')) * (thousands ? 1e3 : lakhs ? 1e5 : crores ? 1e7 : 1);
  return limit >= 100 ? limit : null; // "under 5" is about something else
}

/** What to ask the source for. */
export function betterWords(asked: string): string {
  // The source takes every number after "up to" for a price, so it only gets to see the ones that are
  const limit = limitOf(asked),
    q = limit
      ? asked.replace(LIMIT, `under ${limit}`)
      : asked.replace(/\b(under|below|within|less than|up ?to)\s+(?=\d)/gi, ''),
    { words, text } = read(q);
  if (ALONE.has(text)) return ALONE.get(text)!;
  for (const [name, maker] of Object.entries(MAKERS))
    if (!EXTRA.test(q) && words.has(single(name)) && !words.has(maker)) return `${maker} ${q}`;
  return q.replace(/[a-z]+/gi, (word) => MEANT.get(word.toLowerCase()) ?? word);
}
/** The same results in a better order. Within a group of equals, the source's own order stays. */
export function bestFirst<T extends Pick<Hit, 'name' | 'price'>>(q: string, hits: T[]): T[] {
  const limit = limitOf(q),
    asked = plain(limit ? q.replace(LIMIT, ' ') : q),
    words = asked
      .replace(new RegExp(`(\\d) (?=(?:${UNIT})\\b)`, 'g'), '$1')
      .split(' ')
      .filter((word) => word && !SMALL.has(word)),
    addition = EXTRA.test(q),
    console = CONSOLES.test(asked);
  if (limit) {
    const within = hits.filter(({ price }) => price <= limit);
    if (within.length) hits = within;
  }
  if (!words.length) return hits;
  const others = words.map((word) => ALSO.get(single(word)) ?? [word]);
  const missing = (text: string): number => {
    const name = read(text);
    // Words that the name writes as one: "play station", "t shirt"
    if (words.length > 1 && name.words.has(single(words.join('')))) return 0;
    return others.filter((group) => !group.some((word) => says(name, word))).length / words.length;
  };
  // "Magnetic Flip for Kindle" and "20W iPhone Compatible Fast Charging" are about one, but aren't one
  const either = `(?:${words.join('|')})`,
    madeFor = new RegExp(`\\b(?:for|suits|supports?|fits|works with|compatible with)\\b.{0,40}\\b${either}`),
    suits = new RegExp(`\\b${either} (?:\\S+ )?compatible\\b`);
  const isAddition = (name: string, lacks: number): boolean => {
    const first = start(name),
      all = plain(name);
    return EXTRA.test(first) || suits.test(all) || (lacks < 1 && madeFor.test(all) && missing(first) === 1);
  };
  // The 24 in "s24 256gb 5g"
  const numbers = words.filter((word) => /\d/.test(word)),
    model = numbers.findLast((word) => !AMOUNT.test(word)) ?? numbers.at(-1);
  // "Pro" has to follow the 16. Further on, it's the AirPods Pro that an iPhone 16 works with
  const after = model ? words.slice(words.indexOf(model) + 1).filter((word) => VARIANT.test(word)) : [];
  const isVariant = (name: string): boolean => {
    const all = plain(name).split(' '),
      at = model ? all.indexOf(model) : -1;
    const next = all.slice(at + 1, at + 3);
    return (
      at >= 0 &&
      (next.some((word) => VARIANT.test(word) && !words.includes(word)) || after.some((word) => !next.includes(word)))
    );
  };
  const distance = ({ name }: T): number => {
    const lacks = missing(name);
    // Whoever asks for a case gets cases, and not the thing that comes in one
    const wrong = isAddition(name, lacks) ? !addition : addition;
    return (
      lacks * 4 + (wrong ? 3 : 0) + (console && !/\bconsoles?\b/i.test(name) ? 1.5 : 0) + (isVariant(name) ? 0.5 : 0)
    );
  };
  return hits
    .map((hit, i) => ({ hit, i, far: distance(hit) }))
    .sort((a, b) => a.far - b.far || a.i - b.i)
    .map(({ hit }) => hit);
}
