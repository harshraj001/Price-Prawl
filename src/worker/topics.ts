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
