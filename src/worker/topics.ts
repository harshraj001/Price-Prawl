import { shopById } from '../shared/shops';

/** What the cat looks through for deals: for each kind, what to search for and in which shops. */
const KINDS: [kind: string, searches: [shops: string, ...words: string[]][]][] = [
  [
    'Phones',
    [
      ['amazon flipkart', '5g smartphone', 'samsung galaxy phone'],
      ['amazon', 'iphone', 'oneplus phone'],
    ],
  ],
  [
    'Headphones and speakers',
    [
      ['amazon flipkart', 'wireless earbuds', 'bluetooth speaker', 'soundbar'],
      ['amazon', 'over ear headphones', 'party speaker'],
    ],
  ],
  [
    'Laptops and tablets',
    [
      ['amazon flipkart', 'laptop', 'tablet'],
      ['amazon', 'gaming laptop', 'monitor', 'kindle'],
    ],
  ],
  [
    'Watches',
    [
      ['amazon flipkart', 'smartwatch'],
      ['myntra titan', 'men watch', 'women watch'],
      ['amazon', 'men watch'],
    ],
  ],
  [
    'Kitchen',
    [
      ['amazon flipkart', 'air fryer', 'mixer grinder', 'induction cooktop'],
      [
        'amazon',
        'pressure cooker',
        'electric kettle',
        'coffee maker',
        'water bottle',
        'non stick cookware',
        'otg oven',
      ],
    ],
  ],
  [
    'Home',
    [
      ['amazon flipkart', 'vacuum cleaner', 'ceiling fan', 'room heater'],
      ['amazon', 'office chair', 'steam iron', 'air purifier', 'geyser', 'mattress', 'bedsheet', 'water purifier'],
    ],
  ],
  [
    'Big appliances',
    [
      ['amazon flipkart', 'washing machine', 'refrigerator', 'air conditioner', 'smart tv'],
      ['amazon', 'dishwasher', 'microwave oven'],
    ],
  ],
  [
    'Computer gear',
    [
      ['amazon', 'wireless mouse', 'mechanical keyboard', 'portable ssd', 'wifi router', 'printer', 'webcam'],
      ['flipkart', 'wireless mouse', 'wifi router'],
    ],
  ],
  [
    'Beauty',
    [
      ['amazon nykaa', 'face serum', 'sunscreen', 'perfume'],
      ['myntra', 'face serum', 'lipstick', 'perfume'],
      ['amazon', 'shampoo', 'moisturizer'],
    ],
  ],
  [
    'Grooming',
    [
      ['amazon flipkart', 'beard trimmer', 'hair dryer'],
      ['amazon', 'hair straightener', 'electric shaver', 'electric toothbrush'],
    ],
  ],
  [
    "Women's clothes",
    [
      ['myntra ajio amazon', 'kurta women', 'women dress'],
      ['myntra ajio', 'women jeans', 'saree', 'women tops'],
    ],
  ],
  [
    "Men's clothes",
    [
      ['myntra ajio amazon', 'men tshirt', 'men jeans'],
      ['myntra ajio', 'men shirt', 'men jacket', 'men kurta'],
    ],
  ],
  [
    'Shoes',
    [
      ['myntra ajio amazon', 'running shoes men', 'women sneakers'],
      ['flipkart', 'sneakers men'],
      ['myntra amazon', 'sandals'],
    ],
  ],
  [
    'Bags',
    [
      ['amazon flipkart myntra', 'backpack', 'trolley bag'],
      ['myntra ajio', 'handbag'],
      ['amazon', 'men wallet'],
    ],
  ],
  [
    'Sport',
    [
      ['amazon flipkart', 'dumbbells', 'yoga mat', 'treadmill'],
      ['amazon', 'cricket bat', 'badminton racket', 'whey protein', 'cycle'],
    ],
  ],
  [
    'Toys and games',
    [
      ['amazon', 'lego', 'board games', 'remote control car', 'gaming controller', 'ps5 game'],
      ['flipkart', 'remote control car', 'gaming controller'],
      ['firstcry', 'toys'],
    ],
  ],
  [
    'Cameras and gadgets',
    [
      ['amazon flipkart', 'power bank', 'action camera', 'security camera'],
      ['amazon', 'projector', 'mirrorless camera', 'dash cam'],
    ],
  ],
];

export interface Topic {
  kind: string;
  words: string;
  pos: number;
}
const lists = KINDS.map(([kind, searches]) =>
  searches.flatMap(([shops, ...words]) =>
    words.flatMap((word) => shops.split(' ').map((id): Topic => ({ kind, words: word, pos: shopById(id)!.pos! }))),
  ),
);
/** Every search, one of each kind in turn, so that a morning's worth already has something of everything. */
export const TOPICS: Topic[] = Array.from({ length: Math.max(...lists.map((list) => list.length)) }, (_, i) =>
  lists.flatMap((list) => list[i] ?? []),
).flat();

/** The kinds of the source's own short lists. */
export const LISTED: Record<string, string> = {
  smartphones: 'Phones',
  headphones: 'Headphones and speakers',
  'air-fryers': 'Kitchen',
  'washing-machines': 'Big appliances',
  laptops: 'Laptops and tablets',
  refrigerators: 'Big appliances',
  smartwatches: 'Watches',
};

const NAMED: [kind: string, name: RegExp][] = [
  [
    'Headphones and speakers',
    /\b(head|ear)phones?\b|\bear ?buds?\b|\bairdopes\b|\bneckband\b|\bsound ?bars?\b|\bspeakers?\b/,
  ],
  ['Bags', /\b(backpacks?|trolley|suitcase|handbags?|luggage|duffle)\b/],
  ['Watches', /\b(smart ?)?watch\b/],
  ['Phones', /\bsmartphones?\b|\bmobile phones?\b|\biphone \d|\bgalaxy [asmz]\d/],
  ['Laptops and tablets', /\b(laptops?|macbook|ipad|kindle|chromebook)\b|\bgalaxy tab\b/],
  [
    'Kitchen',
    /\b(air fryer|mixer grinder|juicer|induction cooktop|pressure cooker|kettle|coffee maker|cookware|otg)\b/,
  ],
  [
    'Home',
    /\b(vacuum cleaner|ceiling fan|room heater|office chair|steam iron|air purifier|geyser|water heater|mattress|water purifier)\b/,
  ],
  [
    'Big appliances',
    /\b(washing machine|refrigerator|air conditioner|dishwasher|microwave|smart tv|led tv|google tv)\b|\bsplit ac\b/,
  ],
  ['Computer gear', /\b(mouse|keyboard|ssd|router|printer|webcam|gaming monitor)\b/],
  ['Beauty', /\b(serum|sunscreen|perfume|eau de|lipstick|shampoo|moisturi[sz]er)\b/],
  ['Grooming', /\b(trimmer|hair dryer|straightener|shaver|electric toothbrush)\b/],
  ['Shoes', /\b(shoes?|sneakers?|sandals?)\b/],
  ['Sport', /\b(dumbbells?|yoga mat|treadmill|cricket bat|racket|racquet|whey protein)\b/],
  ['Toys and games', /\b(lego|board game|remote control car|controller|playstation|xbox|nintendo)\b/],
  ['Cameras and gadgets', /\b(power ?bank|cam(era)?|projector|tripod|gimbal)\b/],
];
/** What kind of thing it is by its name, or null when that isn't clear. The first match counts: a laptop backpack is a bag. */
export const kindOf = (name: string): string | null =>
  NAMED.find(([, words]) => words.test(name.toLowerCase()))?.[0] ?? null;
