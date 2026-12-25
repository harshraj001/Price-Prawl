/** Days are counted from 1 January 1970, so a stretch of prices is three small numbers. */
export type Stretch = [from: number, to: number, price: number];
export type Answer = 'buy' | 'wait' | 'else' | 'unsure';
export type Level = 'history' | 'live' | 'compare' | 'new';

export interface Shop {
  id: string;
  name: string;
  hosts: string[];
  pos: number;
  history?: true;
  read?: 'feed' | 'page';
  compare?: true;
  /** What it mostly sells. */
  kind: Kind;
}
export type Kind =
  | 'general stores'
  | 'fashion'
  | 'shoes and bags'
  | 'electronics'
  | 'beauty'
  | 'health'
  | 'food'
  | 'home'
  | 'kids'
  | 'sports'
  | 'books and gifts'
  | 'jewellery and watches'
  | 'pets';
/**
 * `same` is false when the listing is only similar, and `known` is false when we've never checked the shop.
 * Those offers are shown, but never decide the answer.
 */
export interface Offer {
  shop: string;
  name: string;
  price: number;
  url: string;
  used: boolean;
  same: boolean;
  known: boolean;
}
export interface Festival {
  name: string;
  from: number;
  to: number;
}
export interface Coupon {
  code: string;
  title: string;
  ends: number | null;
}

/** Everything the site knows about one product. */
export interface Product {
  key: string;
  name: string;
  shop: string;
  shopName: string;
  url: string;
  image: string;
  images: string[];
  price: number;
  mrp: number | null;
  inStock: boolean;
  rating: number | null;
  ratings: number | null;
  brand: string | null;
  history: Stretch[];
  offers: Offer[];
  festivals: Festival[];
  coupons: Coupon[];
  checkedAt: number;
  source: 'history' | 'shop';
}
export interface Verdict {
  answer: Answer;
  /** Days with a known price in the last 180. */ days: number;
  /** Whether days are missing since the first one. */ gaps: boolean;
  low: number | null;
  lowDay: number | null;
  usual: number | null;
  high: number | null;
  /** How many of those days were cheaper than today. */ cheaper: number;
  best: Offer | null;
  /** The last day a price was seen. */ seen: number | null;
  /** True when that was more than two weeks ago. */ old: boolean;
}
export interface ProductView {
  product: Product;
  verdict: Verdict;
  stale: boolean;
  /** The price fell so far at once that it may be a mistake, and nobody has seen it twice yet. */
  doubted: boolean;
}
export interface Hit {
  key: string;
  name: string;
  image: string;
  price: number;
  shop: string;
  shopName: string;
}
export interface Deal extends Hit {
  usual: number;
  /** Percent below that. */ off: number;
  group: string;
  // Its range in the days we know, today included, and how many of the last 180 those are. Null until we've read them ourselves
  low: number | null;
  high: number | null;
  days: number | null;
  /** What the shop prints as the full price. */ mrp: number | null;
  rating: number | null;
  ratings: number | null;
  /** See trend.ts. */ trend: string;
  checkedAt: number;
}
/** Something reduced at a brand's own shop. We can't tell yet whether that's a good price. */
export interface Sale extends Hit {
  /** What the brand prints as the full price. */ printed: number;
  /** Percent below that. */ off: number;
  group: string;
  /** The highest price we have seen ourselves, when that's more than today's. */ was: number | null;
  /** Whether the brand itself calls it a best seller. Some shops keep no such list. */ best: boolean;
  checkedAt: number;
}
export interface Watch {
  key: string;
  url: string;
  name: string;
  image: string;
  shopName: string;
  price: number;
  start: number;
  target: number;
  low: number | null;
  usual: number | null;
  answer: Answer;
  paused: boolean;
  caught: boolean;
  inStock: boolean;
  addedAt: number;
  checkedAt: number;
  /** Another shop we know that sells it new for less right now. */
  elsewhere: { shop: string; price: number } | null;
}
export interface Catch {
  id: number;
  key: string;
  name: string;
  image: string;
  price: number;
  target: number;
  at: number;
  unread: boolean;
}
export interface Purchase {
  id: number;
  name: string;
  price: number;
  usual: number;
  saved: number;
  at: number;
}
export interface Me {
  signedIn: boolean;
  passkeys: number;
  devices: number;
  push: boolean;
  unread: number;
  pushKey: string;
}
export interface ListView {
  watches: Watch[];
  catches: Catch[];
  purchases: Purchase[];
  saved: number;
}
export interface DailyRound {
  name: string;
  image: string;
  shopName: string;
  history: Stretch[];
  low: number;
  high: number;
}
export interface Daily {
  day: number;
  number: number;
  rounds: DailyRound[];
  plays: number;
}
export interface Problem {
  error: string;
  code:
    | 'not-a-link'
    | 'unknown-shop'
    | 'not-a-product'
    | 'not-found'
    | 'busy'
    | 'too-fast'
    | 'bad-input'
    | 'signed-out'
    | 'broken';
  shop?: string;
  words?: string;
}
