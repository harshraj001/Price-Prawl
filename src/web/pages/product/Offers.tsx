import { Link } from '@tanstack/react-router';
import { useMemo, useState } from 'react';
import { calendar, rupees, today } from '../../../shared/days';
import { shortName } from '../../../shared/names';
import type { Offer, Product } from '../../../shared/types';
import { isHere, span } from '../../../shared/verdict';
import { ShopLogo } from '../../ui/ShopLogo';

/** The same product at other shops, cheapest first, with this one among them. This shop may have it for less on another page. */
export function Offers({ item }: { item: Product }) {
  const [used, setUsed] = useState(false),
    same = useMemo(
      () =>
        cheapest(
          item.offers.filter(
            (offer) =>
              offer.same && (used || !offer.used) && (offer.used || !isHere(offer, item) || offer.price < item.price),
          ),
        ),
      [item, used],
    ),
    like = useMemo(
      () =>
        cheapest(item.offers.filter((offer) => !offer.same && !offer.used && offer.price > item.price * 0.3)).slice(
          0,
          8,
        ),
      [item],
    ),
    anyUsed = item.offers.some((offer) => offer.used && offer.same);
  const mine: Offer & { mine?: true } = {
      shop: item.shopName,
      name: item.name,
      price: item.price,
      url: item.url,
      used: false,
      same: true,
      known: true,
      mine: true,
    },
    rows = [...same, mine].sort((a, b) => a.price - b.price),
    search = shortName(item.name);
  return (
    <div id="offers">
      <h2>Where else to buy it</h2>
      {same.every((offer) => isHere(offer, item)) && (
        <p className="lead">We don't know another shop with the same one right now.</p>
      )}
      {anyUsed && (
        <label className="sw">
          <input type="checkbox" checked={used} onChange={(event) => setUsed(event.target.checked)} />
          Include refurbished
        </label>
      )}
      <ul className="rows">
        {rows.map((offer) => (
          <Row
            key={offer.url + offer.price}
            offer={offer}
            price={item.price}
            mine={'mine' in offer}
            here={isHere(offer, item)}
          />
        ))}
      </ul>
      {same.length > 0 && <p className="cap">Matched by name, so check the colour and size before you pay.</p>}
      <p className="after">
        <Link className="btn ghost small" to="/find" search={{ q: search }}>
          Search all shops for this
        </Link>
      </p>
      <Facts item={item} />
      {like.length > 0 && (
        <details>
          <summary>Similar, but maybe not the same ({like.length})</summary>
          <ul className="rows">
            {like.map((offer) => (
              <Row key={offer.url} offer={offer} price={item.price} named />
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
/** The numbers behind the answer, for anyone who wants them. */
function Facts({ item }: { item: Product }) {
  const known = calendar(item.history, today())
    .filter((price): price is number => price !== null)
    .sort((a, b) => a - b);
  if (known.length < 2) return null;
  const facts: [string, number][] = [
    [`Lowest in ${span(known.length)}`, known[0]!],
    ['Usual price', known[known.length >> 1]!],
    [`Highest in ${span(known.length)}`, known.at(-1)!],
    ...(item.mrp ? [['Crossed-out price on the page', item.mrp] as [string, number]] : []),
  ];
  return (
    <dl className="facts">
      {facts.map(([label, price]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd className="num">{rupees(price)}</dd>
        </div>
      ))}
    </dl>
  );
}
/** One row per shop and condition, the cheapest. */
const cheapest = (offers: Offer[]): Offer[] => {
  const best = new Map<string, Offer>();
  for (const offer of offers) {
    const key = offer.shop.toLowerCase() + offer.used,
      had = best.get(key);
    if (!had || offer.price < had.price) best.set(key, offer);
  }
  return [...best.values()].sort((a, b) => a.price - b.price);
};
function Row({
  offer,
  price,
  mine = false,
  here = false,
  named = false,
}: {
  offer: Offer;
  price: number;
  mine?: boolean;
  /** At the shop this page is about. */
  here?: boolean;
  named?: boolean;
}) {
  const gap = price - offer.price,
    note = named
      ? offer.name
      : offer.used
        ? 'Refurbished or display piece'
        : here && !mine
          ? 'A separate listing, maybe another colour or seller'
          : !offer.known && "We haven't checked this shop";
  return (
    <li className={mine ? 'me' : ''}>
      <a href={offer.url} target="_blank" rel="noopener noreferrer">
        <ShopLogo of={offer.shop} px={42} />
        <span className="n">
          <b>{offer.shop.charAt(0).toUpperCase() + offer.shop.slice(1)}</b>
          {note && <small>{note}</small>}
        </span>
        <span className="p num">{rupees(offer.price)}</span>
        <span className={`d ${gap > 0 ? 'less' : ''}`}>
          {mine ? 'This one' : gap > 0 ? `${rupees(gap)} less` : gap < 0 ? `${rupees(-gap)} more` : 'Same price'}
        </span>
      </a>
    </li>
  );
}
