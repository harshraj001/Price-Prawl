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
const MEANT: Record<string, string> = { fridge: 'refrigerator', fridges: 'refrigerators' };
const ALONE: Record<string, string> = { cooler: 'room air cooler', coolers: 'room air cooler' };
/** Another model of the same thing: someone who asks for an iPhone 17 can type "pro" if they want one. */
const VARIANT = /^(pro|plus|max|mini|ultra|lite|fe|se|neo|prime|turbo)$/;
/** Someone who types only the name of a console wants the console, not one of its games. */
const CONSOLES = /^(sony |microsoft )?(ps ?[345]|play ?station( ?[345])?|xbox( one| series [xs])?|nintendo( switch)?)$/;

const SMALL = new Set('a an and at best buy cheap for from in india new of on online or price the to with'.split(' '));
const SAME = [
  ['tv', 'television'],
  ['fridge', 'refrigerator'],
  ['ac', 'air conditioner', 'split ac', 'window ac'],
  ['mobile', 'phone', 'smartphone', 'iphone', '5g', '4g'],
  ['laptop', 'notebook', 'macbook', 'chromebook', 'ideapad', 'vivobook'],
  ['earbuds', 'tws', 'airpods', 'airdopes', 'buds', 'earphones'],
  ['headphones', 'headset'],
  ['shoes', 'sneakers', 'sneaker'],
  ['ps5', 'playstation 5'],
  ['ps4', 'playstation 4'],
  ['tshirt', 't shirt', 'tee'],
];

const plain = (text: string): string =>
  text
    .toLowerCase()
    .replace(/(\d)\.(\d)/g, '$1p$2')
    .replace(/(\d)[\s-]*(inches|inch|["″”]|'')/g, '$1 inch ')
    .replace(/['’®™]/g, '')
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ')
    .trim();
const single = (word: string): string => (word.length > 3 ? word.replace(/s$/, '') : word);

/** Whether a name says this word: on its own, inside a longer one ("phone" in "smartphone"), or split in two. */
function says(name: Name, word: string): boolean {
  if (name.words.has(single(word))) return true;
  if (word.includes(' ')) return ` ${name.text} `.includes(` ${word} `);
  // Numbers have to match exactly. The 16 in 16e or 5160 is something else
  return word.length > 3 && !/^\d/.test(word) && name.text.includes(single(word));
}
interface Name {
  text: string;
  words: Set<string>;
}
function read(text: string): Name {
  const clean = plain(text),
    words = clean.split(' ');
  return {
    text: clean,
    // "7 kg" is also "7kg", and "Note-14" is also "note14"
    words: new Set(words.flatMap((word, i) => [single(word), single(word + (words[i + 1] ?? ''))])),
  };
}

/** An addition to something else, when the name starts by saying so. */
const EXTRA =
  /\b((back |flip |phone )?covers?|(\w+ )?cases?|pouch(es)?|protectors?|(screen|camera|lens) guards?|tempered glass|chargers?|adapters?|cables?|holders?|key ?chains?|watch (straps?|bands?)|stickers?|decals?|dust plugs?|plugs? set|docks?\d*|cooling (fan|station|pad)s?|charging station|accessor(y|ies)|replacement|spares?)\b/i;
/** The part of a name that says what it is, before the colours, the features and the other things in the box. */
const start = (name: string): string =>
  name.replace(/^\W*\([^)]*\)/, '').split(/[,|([:;]| [-–] | with | w\/|\b(?:compatible|suitable|made)\b|\bfor\b/i)[0]!;

/** What to ask the source for. */
export function betterWords(q: string): string {
  const { words, text } = read(q);
  if (ALONE[text]) return ALONE[text];
  for (const [name, maker] of Object.entries(MAKERS))
    if (!EXTRA.test(q) && words.has(single(name)) && !words.has(maker)) return `${maker} ${q}`;
  return q.replace(/[a-z]+/gi, (word) => MEANT[word.toLowerCase()] ?? word);
}
/** "Earbuds under 2000", "phone below 15k". */
const LIMIT = /\b(?:under|below|within|less than|up ?to)\s*(?:rs\.?|inr|₹)?\s*(\d[\d,]*)\s*(k\b)?/i;
export function limitOf(q: string): number | null {
  const [, amount, thousands] = LIMIT.exec(q) ?? [];
  if (!amount) return null;
  return Number(amount.replace(/,/g, '')) * (thousands ? 1000 : 1) || null;
}

/** The same results in a better order. Within a group of equals, the source's own order stays. */
export function bestFirst<T extends Pick<Hit, 'name' | 'price'>>(q: string, hits: T[]): T[] {
  const limit = limitOf(q),
    asked = plain(q.replace(LIMIT, ' ')),
    words = asked
      .replace(/(\d) (?=(kg|g|l|ml|gb|tb|ton|inch|w|mah)s?\b)/g, '$1')
      .split(' ')
      .filter((word) => word && !SMALL.has(word)),
    addition = EXTRA.test(q),
    console = CONSOLES.test(asked);
  if (limit) hits = hits.filter(({ price }) => price <= limit);
  if (!words.length) return hits;
  const others = words.map((word) => SAME.find((group) => group.includes(word)) ?? [word]);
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
  const model = words.findLast((word) => /\d/.test(word));
  const isVariant = (name: string): boolean => {
    const all = plain(name).split(' '),
      next = model ? all[all.indexOf(model) + 1] : '';
    return !!next && all.includes(model!) && VARIANT.test(next) && !words.includes(next);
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
