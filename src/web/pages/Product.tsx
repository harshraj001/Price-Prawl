import { useQuery } from '@tanstack/react-query';
import { useParams } from '@tanstack/react-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { rupees, showDay, today } from '../../shared/days';
import { shortName } from '../../shared/names';
import { tabTitle } from '../../shared/pages';
import type { ProductView } from '../../shared/types';
import { inShort, otherListing, WORDS } from '../../shared/verdict';
import { call, listQuery, productQuery, useChange } from '../lib/api';
import { burst, middle, roll } from '../lib/joy';
import { plan, seedOf } from '../lib/roofs';
import { useSettings } from '../lib/settings';
import { play } from '../lib/speaker';
import { AskDialog } from '../ui/AskDialog';
import { CatSpot, MOOD } from '../ui/CatSpot';
import { OutIcon } from '../ui/icons';
import { Photo } from '../ui/Photo';
import { PriceCity } from '../ui/PriceCity';
import { Page } from '../ui/Shell';
import { ShopLogo } from '../ui/ShopLogo';
import { toast } from '../ui/toast';
import { Broken } from './Broken';
import { Coupons } from './product/Coupons';
import { Days } from './product/Days';
import { Offers } from './product/Offers';
import { Outline } from './product/Outline';
import { Why } from './product/Why';

const SAYS = { buy: 'chirp', wait: 'sigh', else: 'trill', unsure: 'ask' } as const;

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
        <Outline />
      </Page>
    );
  if (!data) return <Broken error={error} retry={() => void refetch()} />;
  return <Found key={key} view={data} />;
}

function Found({ view: { product: item, verdict, stale, doubted } }: { view: ProductView }) {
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
  // Where we send people, which is also where they most likely bought it
  const best = verdict.answer === 'else' ? verdict.best : null,
    paid = best?.price ?? item.price,
    kept = doubted || verdict.old ? 0 : (verdict.usual ?? 0) - paid,
    other = verdict.answer === 'unsure' ? null : otherListing(item),
    unfinished = useMemo(
      () => plan(item.history, span, now).city.roofs.some((roof) => roof.gap),
      [item.history, span, now],
    );
  const bought = useChange(() =>
      call<{ was: object | null; id: number | null }>('/purchases', {
        body: { key: item.key, name: item.name, price: paid, usual: Math.max(paid, verdict.usual ?? paid) },
      }),
    ),
    // Buying also takes it off the list, so undoing that has to put it back
    unbuy = useChange(({ was, id }: { was: object | null; id: number }) =>
      was ? call('/list/undo', { body: { was, purchase: id } }) : call(`/purchases/${id}`, { method: 'DELETE' }),
    );
  useEffect(() => {
    if (verdict.answer === 'buy' && verdict.usual && verdict.usual > item.price)
      roll(price.current, verdict.usual, item.price, 1100);
  }, [verdict, item.price]);

  useEffect(() => {
    // Once the page has slid in, the cat says what it thinks
    const timer = setTimeout(() => play(SAYS[verdict.answer]), 420);
    return () => clearTimeout(timer);
  }, [verdict.answer]);

  const buy = (
    <a
      className={`btn ${verdict.answer === 'buy' ? 'solid' : 'ghost'}`}
      href={item.url}
      target="_blank"
      rel="noopener noreferrer"
    >
      <ShopLogo of={item.shopName} px={26} />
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
      {watch && !watch.caught && !watch.paused
        ? `Watching for ${rupees(watch.target)}`
        : verdict.answer === 'else'
          ? `Tell me if ${item.shopName} drops`
          : 'Tell me when it drops'}
    </button>
  );
  const share = async () => {
    const text = inShort(item, verdict, shortName(item.name)),
      url = `${location.origin}/p/${item.key}`;
    try {
      if (navigator.share) await navigator.share({ title: 'PricePrawl', text, url });
      else {
        await navigator.clipboard.writeText(`${text} ${url}`);
        play('copy');
        toast('Link copied');
      }
    } catch {
      /* they changed their mind */
    }
  };
  const gotIt = (at: Element) =>
    bought.mutate(undefined, {
      onSuccess: ({ was, id }) => {
        burst(middle(at), ['coin'], 14);
        play(kept >= 1000 ? 'coins' : 'coin');
        toast(
          'Added to your savings jar',
          id === null
            ? undefined
            : { label: 'Undo', run: () => unbuy.mutate({ was, id }, { onSuccess: () => bought.reset() }) },
        );
      },
    });

  return (
    <Page
      title={tabTitle(shortName(item.name))}
      label={`${WORDS[verdict.answer]} ${shortName(item.name)}`}
      weather={verdict.answer}
      top={
        <>
          <div className="wrap">
            <div className="top">
              <div className="lhs">
                <p className="who">
                  {shortName(item.name)}
                  <small>
                    <ShopLogo of={item.shopName} /> {item.shopName}
                  </small>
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
                <p className="why">
                  <Why item={item} verdict={verdict} doubted={doubted} name={name} />
                </p>
                <div className="acts">
                  {verdict.answer === 'else' ? (
                    <>
                      <a className="btn solid" href={verdict.best!.url} target="_blank" rel="noopener noreferrer">
                        <ShopLogo of={verdict.best!.shop} px={26} />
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
                {(verdict.answer === 'wait' || verdict.answer === 'buy') && verdict.best && (
                  <p className="alt">
                    {verdict.answer === 'wait' ? "Can't wait?" : 'Cheaper still:'}{' '}
                    <a href={verdict.best.url} target="_blank" rel="noopener noreferrer">
                      {verdict.best.shop} has it for {rupees(verdict.best.price)}
                    </a>
                    . Check that it's the same one.
                  </p>
                )}
                {other && other.price < (best?.price ?? item.price) && (
                  <p className="alt">
                    {item.shopName} also has{' '}
                    <a href={other.url} target="_blank" rel="noopener noreferrer">
                      a separate listing for {rupees(other.price)}
                    </a>
                    . It may be another colour or seller.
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
        Taller buildings are higher prices, and the fish marks the lowest. The street doesn't start at ₹0, so
        differences look bigger, and a price that didn't last gets more room than its days.
        {unfinished && ' Buildings under scaffolding are days nobody recorded.'}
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
              {kept > 0
                ? best
                  ? `For ${rupees(paid)} at ${best.shop} you keep ${rupees(kept)} compared with the usual price at ${item.shopName}.`
                  : `At this price you keep ${rupees(kept)} compared with the usual one.`
                : 'Keep a note of what you paid and what it usually costs.'}
            </p>
          </div>
          <div className="row">
            <button
              type="button"
              className="btn solid"
              aria-disabled={bought.isPending || bought.isSuccess}
              onClick={(event) => {
                if (!bought.isPending && !bought.isSuccess) gotIt(event.currentTarget);
              }}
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
