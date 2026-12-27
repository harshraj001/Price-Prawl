/** Far more than any real name. Anyone can have a shop page read, and one made to be endless would keep the server busy. */
const LONGEST = 2000;
/** Listings carry shop boilerplate such as "Buy X Online at Best Price | Flipkart.com", and sometimes name the brand twice. */
export function cleanName(name: string): string {
  const text = name
    .slice(0, LONGEST)
    .replace(/&amp;/g, '&')
    .replace(/&#x20;|&nbsp;/g, ' ')
    .replace(/&#0?39;|&#x27;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/\uFFFD/g, '') // letters lost on the way
    .replace(/\*##\*.*$/, '') // Flipkart's own notes
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^(\p{L}{4,}) \1(?= )/iu, '$1');
  const match = /^(.*?)\s*(?:[-|:]\s*Buy .*|Price in India.*|\|\s*[\w. ]+$|Online at (?:Best|Lowest) Price.*)$/i.exec(
    text,
  );
  return (match && match[1]!.length > 12 ? match[1]! : text).slice(0, 240);
}

/** Shops pack whole paragraphs into a product's name. This keeps the part people would say out loud. */
export function shortName(name: string, most = 64): string {
  let depth = 0,
    groups = 0,
    end = name.length,
    opened = 0;
  for (let i = 0; i < name.length; i++) {
    const letter = name[i]!;
    if (letter === '(') {
      if (++groups > 1) {
        end = i;
        break;
      }
      depth++;
      opened = i;
    } else if (letter === ')') depth = 0;
    // A bracket holding a list is a spec sheet. One holding a phrase, like (2nd generation), is part of the name
    else if (letter === ',' && depth) {
      end = opened;
      break;
    } else if (!depth && (letter === ',' || letter === '|' || /^( [-–] |: )/.test(name.slice(i, i + 3)))) {
      end = i;
      break;
    }
  }
  if (depth && end > opened) end = Math.min(end, opened);
  const first = name
      .slice(0, end)
      .trim()
      .replace(/[\s([-]+$/, ''),
    text = first.length > 7 ? first : name.trim();
  return text.length > most ? `${text.slice(0, most - 1).replace(/\s+\S*$/, '')}…` : text;
}

/**
 * What sets one listing apart from the next: "White", "Pack of 2", "256 GB". Shops put it at the very end, where a card cuts
 * the name off. Null when the short name says it already.
 */
export function detailIn(name: string): string | null {
  const short = shortName(name),
    last = /(?:[,;|(]|\s[-–])\s*([^,;|()]{3,28})\)?\s*$/.exec(name)?.[1]?.trim();
  if (!last || short.toLowerCase().includes(last.toLowerCase())) return null;
  return last.split(/\s+/).length <= 4 ? last : null;
}

/** Whether people could tell what it is. Some listings are called "Tech IT", or lost their letters on the way: "???? 5420". */
export const isClear = (name: string): boolean => name.length >= 12 && !name.includes('???');
