import { useQuery } from '@tanstack/react-query';
import { Link, useParams } from '@tanstack/react-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { calendar, DAY, rupees, showDay, today } from '../../shared/days';
import { shortName } from '../../shared/names';
import { tabTitle } from '../../shared/pages';
import type { Offer, Product as Item, ProductView, Verdict } from '../../shared/types';
import { ENOUGH_DAYS, WORDS } from '../../shared/verdict';
import { call, listQuery, problemOf, productQuery, useChange } from '../lib/api';
import { burst, chime, middle, roll } from '../lib/joy';
import { seedOf } from '../lib/roofs';
import { useSettings } from '../lib/settings';
import { AskDialog } from '../ui/AskDialog';
import { Awning } from '../ui/Cards';
import { CatSpot, MOOD } from '../ui/CatSpot';
import { OutIcon } from '../ui/icons';
import { Photo } from '../ui/Photo';
import { PriceCity } from '../ui/PriceCity';
import { Page } from '../ui/Shell';
import { toast } from '../ui/toast';
import { Broken } from './Broken';

export function Product() {
  const { key } = useParams({ strict: false }) as { key: string },
    { data, error, isPending, refetch } = useQuery(productQuery(key));
  if (isPending)
    return (
      <Page
        title={tabTitle('Checking')}
        weather="buy"
        top={
          <div className="wrap ph">
            <h1 className="big">Checking</h1>
            <p className="t working">Going through its old prices</p>
            <div className="edge">
              <CatSpot mood="listen" />
            </div>
          </div>
        }
      >
        <div className="loading" />
      </Page>
    );
  if (!data) return <Broken error={error} retry={() => void refetch()} />;
  return <Found key={key} view={data} />;
}

function why(item: Item, verdict: Verdict, name: string) {
  const { best, days, low, usual, cheaper } = verdict;
  if (verdict.answer === 'unsure')
    return verdict.old && verdict.seen ? (
      <>
        Nobody has recorded its price since {showDay(verdict.seen, true)}, so {name} can't judge today's.
      </>
    ) : item.source === 'shop' ? (
      <>
        {item.shopName} doesn't publish old prices.{' '}
        {days > 1
          ? `${name} has ${days} days of them so far and needs ${ENOUGH_DAYS} to judge. Track it, and none are missed.`
          : `${name} starts keeping them today, so track it and the answer gets better every day.`}
      </>
    ) : (
      <>
        {days === 0
          ? 'Nobody recorded a price in the last six months.'
          : `There ${days === 1 ? 'is only 1 day' : `are only ${days} days`} of prices in the last six months.`}{' '}
        {name} won't guess from that.
      </>
    );
  if (verdict.answer === 'else')
    return (
      <>
        {best!.shop} sells it new for <b>{rupees(best!.price)}</b>. That's {rupees(item.price - best!.price)} less than{' '}
        {item.shopName}.
      </>
    );
  if (verdict.answer === 'buy')
    return usual! > item.price * 1.02 ? (
      <>
        This is{' '}
        {item.price <= low! ? 'the lowest price' : `within ${rupees(item.price - low! + 1)} of the lowest price`} in six
        months. It usually sells for <b>{rupees(usual!)}</b>.
      </>
    ) : (
      <>
        {item.price <= low!
          ? "It hasn't been cheaper in six months."
          : `It's within ${rupees(item.price - low! + 1)} of the lowest price in six months.`}{' '}
        The price hardly moves, so there's little to wait for.
      </>
    );
  if (!item.inStock)
    return (
      <>
        It's sold out at {item.shopName} right now.{' '}
        {cheaper > 0 && (
          <>
            It has been as low as <b>{rupees(low!)}</b> in the last six months.
          </>
        )}
      </>
    );
  return (
    <>
      It was cheaper than this on {cheaper} of the last {days} days, and went as low as <b>{rupees(low!)}</b>.
    </>
  );
}

function Found({ view: { product: item, verdict, stale } }: { view: ProductView }) {
  const { name } = useSettings(),
    now = today(),
    [asking, setAsking] = useState(false),
    price = useRef<HTMLDivElement>(null),
    { data: list } = useQuery(listQuery),
    watch = list?.watches.find((entry) => entry.key === item.key);
  const age = now - (item.history[0]?.[0] ?? now) + 1,
    spans = [
      ...(age > 100 ? [{ days: 92, label: '3 months' }] : []),
      ...(age > 200 ? [{ days: 183, label: '6 months' }] : []),
      { days: Math.min(540, Math.max(age, 14)), label: 'All' },
    ],
    [span, setSpan] = useState((spans.find((option) => option.days === 183) ?? spans.at(-1)!).days);
  const bought = useChange(() =>
    call('/purchases', {
      body: {
        key: item.key,
        name: item.name,
        price: item.price,
        usual: Math.max(item.price, verdict.usual ?? item.price),
      },
    }),
  );
  useEffect(() => {
    if (verdict.answer === 'buy' && verdict.usual && verdict.usual > item.price)
      roll(price.current, verdict.usual, item.price, 1100);
  }, [verdict, item.price]);

  const buy = (
    <a
      className={`btn ${verdict.answer === 'buy' ? 'solid' : 'ghost'}`}
      href={item.url}
      target="_blank"
      rel="noopener noreferrer"
    >
      {verdict.answer === 'buy' ? 'Buy' : 'See it'} at {item.shopName}
      <OutIcon />
    </a>
  );
  const tell = (
    <button
      type="button"
      className={`btn ${verdict.answer === 'wait' || verdict.answer === 'unsure' ? 'solid' : 'ghost'}`}
      onClick={() => setAsking(true)}
    >
      {watch
        ? `Watching for ${rupees(watch.target)}`
        : verdict.answer === 'else'
          ? `Tell me if ${item.shopName} drops`
          : 'Tell me when it drops'}
    </button>
  );
  const share = async () => {
    const text = `${WORDS[verdict.answer]} ${shortName(item.name)} is ${rupees(item.price)} at ${item.shopName}.`,
      url = `${location.origin}/p/${item.key}`;
    try {
      if (navigator.share) await navigator.share({ title: 'Price-Prawl', text, url });
      else {
        await navigator.clipboard.writeText(`${text} ${url}`);
        toast('Link copied');
      }
    } catch {
      /* they changed their mind */
    }
  };
  const gotIt = (at: Element) =>
    bought.mutate(undefined, {
      onSuccess: () => {
        burst(middle(at), ['coin'], 14);
        chime('coin');
        toast('Added to your savings jar');
      },
      onError: (error) => toast(problemOf(error).error),
    });

  return (
    <Page
      title={tabTitle(shortName(item.name))}
      weather={verdict.answer}
      top={
        <>
          <div className="wrap">
            <div className="top">
              <div className="lhs">
                <p className="who">
                  {shortName(item.name)}
                  <small>{item.shopName}</small>
                </p>
                <h1 className={`verdict${WORDS[verdict.answer].length > 10 ? ' long' : ''}`}>
                  {WORDS[verdict.answer]}
                </h1>
              </div>
              <div className="hang">
                <CatSpot mood={MOOD[verdict.answer]} answer={verdict.answer} />
                <div className="shot">
                  <Photo src={item.image} px={640} alt={shortName(item.name)} now />
                </div>
              </div>
              <div className="rest">
                <p className="why">{why(item, verdict, name)}</p>
                <div className="acts">
                  {verdict.answer === 'else' ? (
                    <>
                      <a className="btn solid" href={verdict.best!.url} target="_blank" rel="noopener noreferrer">
                        {rupees(verdict.best!.price)} at {verdict.best!.shop}
                        <OutIcon />
                      </a>
                      {tell}
                    </>
                  ) : verdict.answer === 'buy' ? (
                    <>
                      {buy}
                      {tell}
                    </>
                  ) : (
                    <>
                      {tell}
                      {buy}
                    </>
                  )}
                </div>
                {verdict.answer === 'wait' && verdict.best && (
                  <p className="alt">
                    Can't wait?{' '}
                    <a href={verdict.best.url} target="_blank" rel="noopener noreferrer">
                      {verdict.best.shop} has it for {rupees(verdict.best.price)}
                    </a>
                    .
                  </p>
                )}
              </div>
              <div className="read">
                <div>
                  <div className="now num" ref={price}>
                    {rupees(item.price)}
                  </div>
                  <div className="when">
                    {!item.inStock
                      ? `Out of stock at ${item.shopName}`
                      : verdict.old && verdict.seen
                        ? `Last seen at ${item.shopName} on ${showDay(verdict.seen, true)}`
                        : `Now at ${item.shopName}`}
                    {stale && (
                      <span>
                        . We couldn't reach the source, so this is from{' '}
                        {new Date(item.checkedAt).toLocaleString('en-IN', {
                          day: 'numeric',
                          month: 'short',
                          hour: 'numeric',
                          minute: '2-digit',
                        })}
                      </span>
                    )}
                  </div>
                </div>
                {spans.length > 1 && (
                  <div className="seg" role="group" aria-label="How far back">
                    {spans.map((option) => (
                      <button
                        key={option.label}
                        type="button"
                        aria-pressed={option.days === span}
                        onClick={() => setSpan(option.days)}
                      >
                        {option.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
          <PriceCity
            history={item.history}
            span={span}
            answer={verdict.answer}
            festivals={item.festivals}
            seed={seedOf(item.key)}
            price={item.price}
          />
        </>
      }
    >
      <div className="wrap cap">
        Taller buildings are higher prices, and the fish marks the lowest. The ground isn't zero.
        {verdict.answer === 'unsure' || item.history.length < 3
          ? ' Buildings under scaffolding are days nobody recorded.'
          : ''}
      </div>
      <section className="s first">
        <div className="wrap two">
          <Offers item={item} />
          <Days item={item} verdict={verdict} />
        </div>
      </section>
      {item.coupons.length > 0 && <Coupons item={item} />}
      <section className="s gold-f slim">
        <div className="wrap ends">
          <div>
            <h2>Did you buy it?</h2>
            <p className="lead">
              {verdict.usual && verdict.usual > item.price
                ? `At this price you keep ${rupees(verdict.usual - item.price)} compared with the usual one.`
                : 'Keep a note of what you paid and what it usually costs.'}
            </p>
          </div>
          <div className="row">
            <button
              type="button"
              className="btn solid"
              disabled={bought.isPending || bought.isSuccess}
              onClick={(event) => gotIt(event.currentTarget)}
            >
              {bought.isSuccess ? 'In your jar' : 'I bought it'}
            </button>
            <button type="button" className="btn ghost" onClick={() => void share()}>
              Share this answer
            </button>
          </div>
        </div>
      </section>
      {asking && <AskDialog product={item} onClose={() => setAsking(false)} />}
    </Page>
  );
}

function Offers({ item }: { item: Item }) {
  const [used, setUsed] = useState(false),
    same = useMemo(
      () =>
        cheapest(
          item.offers.filter(
            (offer) => offer.same && offer.shop.toLowerCase() !== item.shopName.toLowerCase() && (used || !offer.used),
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
      {same.length === 0 && <p className="lead">We don't know another shop with the same one right now.</p>}
      {anyUsed && (
        <label className="sw">
          <input type="checkbox" checked={used} onChange={(event) => setUsed(event.target.checked)} />
          Include refurbished
        </label>
      )}
      <ul className="rows">
        {rows.map((offer) => (
          <Row key={offer.url + offer.price} offer={offer} price={item.price} mine={'mine' in offer} />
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
function Facts({ item }: { item: Item }) {
  const known = calendar(item.history, today())
    .filter((price): price is number => price !== null)
    .sort((a, b) => a - b);
  if (known.length < 2) return null;
  const facts: [string, number][] = [
    ['Lowest in six months', known[0]!],
    ['Usual price', known[known.length >> 1]!],
    ['Highest in six months', known.at(-1)!],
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
  named = false,
}: {
  offer: Offer;
  price: number;
  mine?: boolean;
  named?: boolean;
}) {
  const gap = price - offer.price;
  return (
    <li className={mine ? 'me' : ''}>
      <a href={offer.url} target="_blank" rel="noopener noreferrer">
        <Awning index={offer.shop.length} width={80} />
        <span className="n">
          <b>{offer.shop.charAt(0).toUpperCase() + offer.shop.slice(1)}</b>
          {(offer.used || named || !offer.known) && (
            <small>
              {named ? offer.name : offer.used ? 'Refurbished or display piece' : "We haven't checked this shop"}
            </small>
          )}
        </span>
        <span className="p num">{rupees(offer.price)}</span>
        <span className={`d ${gap > 0 ? 'less' : ''}`}>
          {mine ? 'This one' : gap > 0 ? `${rupees(gap)} less` : gap < 0 ? `${rupees(-gap)} more` : 'Same price'}
        </span>
      </a>
    </li>
  );
}

const WIDE = 20;
/** Half a year as a block of flats: one window a day, lit when it was cheaper than today. */
function Days({ item, verdict }: { item: Item; verdict: Verdict }) {
  const now = today(),
    days = useMemo(() => calendar(item.history, now), [item, now]),
    [at, setAt] = useState<number | null>(null),
    kind = (price: number | null) =>
      price === null ? 'none' : price < item.price * 0.98 ? 'less' : price <= item.price * 1.02 ? 'same' : 'more';
  const pick = (event: React.PointerEvent) => {
    const i = (document.elementFromPoint(event.clientX, event.clientY) as HTMLElement | null)?.dataset?.['i'];
    if (i !== undefined) setAt(Number(i));
  };
  const day = at === null ? null : now - days.length + 1 + at,
    price = at === null ? null : days[at]!,
    gap = price === null ? 0 : item.price - price;
  return (
    <div>
      <h2>
        {verdict.days < 30
          ? 'Not enough days yet'
          : verdict.cheaper
            ? `${verdict.cheaper} ${verdict.cheaper === 1 ? 'day was' : 'days were'} cheaper`
            : 'No day was cheaper'}
      </h2>
      <p className="lead">Each window is one day of the last six months. Touch one to see its price.</p>
      <div
        className="flats"
        role="img"
        aria-label={`${verdict.cheaper} of ${verdict.days} days were cheaper than today`}
        onPointerMove={pick}
        onPointerDown={pick}
      >
        <div className="top-floor" aria-hidden="true">
          <i className="tank" />
          <i className="tank two" />
          <i className="mast" />
          <i className="door" />
        </div>
        <div className="wall" style={{ gridTemplateColumns: `repeat(${WIDE},1fr)` }}>
          {days.map((value, i) => (
            <i key={i} data-i={i} className={`${kind(value)}${i === at ? ' on' : ''}`} />
          ))}
        </div>
        <div className="ground" aria-hidden="true">
          <i />
          <i />
          <i className="gate" />
          <i />
          <i />
        </div>
      </div>
      <p className="told" role="status">
        {day === null
          ? `Oldest at the top left, today at the bottom right.`
          : price === null
            ? `${showDay(day, true)}: no record`
            : `${showDay(day, true)}: ${rupees(price)}${gap > 0 ? `, ${rupees(gap)} less than today` : gap < 0 ? `, ${rupees(-gap)} more than today` : ', same as today'}`}
      </p>
      <div className="keys">
        <span>
          <i className="less" />
          Cheaper than today
        </span>
        <span>
          <i className="same" />
          About the same
        </span>
        <span>
          <i className="more" />
          Dearer
        </span>
      </div>
    </div>
  );
}
function Coupons({ item }: { item: Item }) {
  return (
    <section className="s slim soft">
      <div className="wrap">
        <h2 className="mid">Codes for {item.shopName}</h2>
        <p className="lead">Shared by other shoppers. We can't promise they work on this product.</p>
        <ul className="coupons">
          {item.coupons.map((coupon) => (
            <li key={coupon.code}>
              <button
                type="button"
                onClick={() =>
                  void navigator.clipboard.writeText(coupon.code).then(
                    () => {
                      toast(`${coupon.code} copied`);
                      chime('tap');
                    },
                    () => toast(coupon.code),
                  )
                }
              >
                <b className="num">{coupon.code}</b>
                <span>Copy</span>
              </button>
              <p>
                {coupon.title}
                {coupon.ends && coupon.ends - Date.now() < 60 * DAY
                  ? `. Until ${showDay(Math.floor(coupon.ends / DAY))}`
                  : ''}
              </p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
