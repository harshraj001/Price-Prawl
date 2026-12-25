import { useQuery } from '@tanstack/react-query';
import { useNavigate, useSearch } from '@tanstack/react-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { shortName } from '../../shared/names';
import { PAGES, tabTitle } from '../../shared/pages';
import type { Deal, Sale } from '../../shared/types';
import type { Filters } from '../app';
import { dealsQuery, salesQuery } from '../lib/api';
import { burst, buzz, middle } from '../lib/joy';
import { useCalm, useSettings } from '../lib/settings';
import { play } from '../lib/speaker';
import { BigDeal, DealCard, isChecked, lowest, SaleCard, Waiting } from '../ui/Cards';
import { CatSpot } from '../ui/CatSpot';
import { Page } from '../ui/Shell';
import { toast } from '../ui/toast';

const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));

const LIMITS = [500, 1000, 2500, 5000, 10_000, 25_000];
const money = (n: number): string => `₹${n.toLocaleString('en-IN')}`;
const isDeal = (one: Deal | Sale): one is Deal => 'usual' in one;
/** A 5 from three people says less than a 4.4 from ten thousand. */
const liked = (one: Deal | Sale): number =>
  isDeal(one) ? (one.rating ?? 0) - 1.5 / Math.log10(10 + (one.ratings ?? 0)) : 0;
const ORDERS: Record<string, { label: string; sort?: (a: Deal | Sale, b: Deal | Sale) => number }> = {
  best: { label: 'Best first' },
  off: { label: 'Biggest drop', sort: (a, b) => b.off - a.off },
  price: { label: 'Lowest price', sort: (a, b) => a.price - b.price },
  liked: { label: 'Top rated', sort: (a, b) => liked(b) - liked(a) },
};
/** Only something plenty of people have bought gets the large card. */
const bestCatch = (deals: Deal[]): Deal | undefined =>
  deals.find((one) => one.trend && (one.ratings ?? 0) >= 100 && (one.rating ?? 0) >= 3.8) ??
  deals.find((one) => one.trend);
const STEP = 24;
/** How far someone had got in each list. Coming back from a product should find the same cards. */
const unrolled = new Map<string, number>();

/** How long ago the oldest of the prices was read. */
function within(at: number): string {
  const hours = Math.ceil((Date.now() - at) / 3_600_000);
  return hours <= 1 ? 'in the last hour' : `in the last ${hours} hours`;
}
/** Each value with how many there are, most first. A reported drop isn't one we found, so it adds a value but doesn't count. */
function count(from: (Deal | Sale)[], of: 'group' | 'shopName'): [string, number][] {
  const all = new Map<string, number>();
  for (const one of from) all.set(one[of], (all.get(one[of]) ?? 0) + Number(!isDeal(one) || isChecked(one)));
  return [...all].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}

export function Deals() {
  const { name } = useSettings(),
    calm = useCalm(),
    navigate = useNavigate(),
    filters = useSearch({ strict: false }) as Filters,
    { at, kind = '', shop = '', under = 0, low, by = 'best' } = filters,
    brands = at === 'brands',
    { data, isPending, error, refetch } = useQuery(dealsQuery),
    { data: sold, isPending: isSalePending, error: saleError, refetch: refetchSales } = useQuery(salesQuery),
    [lit, setLit] = useState<string | null>(null),
    [won, setWon] = useState<string | null>(null),
    picking = useRef(0),
    runs = useRef(0),
    grid = useRef<HTMLDivElement>(null);
  const all: (Deal | Sale)[] = useMemo(() => (brands ? sold?.sales : data?.deals) ?? [], [brands, data, sold]),
    fits = (one: Deal | Sale, except?: keyof Filters) =>
      (except === 'kind' || !kind || one.group === kind) &&
      (except === 'shop' || !shop || one.shopName === shop) &&
      (!under || one.price <= under) &&
      (!low || brands || (isDeal(one) && !!lowest(one))),
    found = all.filter((one) => fits(one)),
    sort = ORDERS[by]?.sort,
    sorted = sort ? [...found].sort(sort) : found,
    // The day's best is shown large, unless someone is looking for something else
    plain = !brands && !kind && !shop && !under && !low && !sort,
    big = plain && sorted.length > 6 ? bestCatch(sorted.filter(isDeal)) : undefined,
    // Others say these have dropped. They have a place of their own until we've read them ourselves
    reported = sorted.filter((one) => isDeal(one) && !isChecked(one)) as Deal[],
    rest = sorted.filter((one) => one !== big && (!isDeal(one) || isChecked(one))),
    list = JSON.stringify(filters),
    [, redraw] = useState(0),
    shown = rest.slice(0, unrolled.get(list) ?? STEP),
    kinds = count(
      all.filter((one) => fits(one, 'kind')),
      'group',
    ),
    brandCount = new Set(sold?.sales.map((sale) => sale.shop)).size,
    checkedCount = data?.deals.filter(isChecked).length ?? 0,
    shops = count(
      all.filter((one) => fits(one, 'shop')),
      'shopName',
    ),
    lowCount = brands ? 0 : (data?.deals ?? []).filter((one) => lowest(one)).length,
    pickFrom = shown.length ? shown : reported,
    waiting = brands ? isSalePending : isPending,
    failed = brands ? saleError && !sold : error && !data;

  // Whatever was running has other cards under it now, or none at all
  const stop = () => {
    picking.current = 0;
    setLit(null);
    setWon(null);
  };
  const arrange = (change: Filters) => {
    stop();
    void navigate({
      to: '/deals',
      search: Object.fromEntries(
        Object.entries({ ...filters, ...change }).filter(
          ([key, value]) => value && !(key === 'by' && value === 'best'),
        ),
      ),
      replace: true,
      resetScroll: false,
      viewTransition: false,
    });
  };
  useEffect(
    () => () => {
      picking.current = 0;
    },
    [],
  );
  /** Runs along the cards like a wheel of fortune, slower and slower, then lands on one. */
  const choose = async () => {
    if (picking.current || !pickFrom.length) return;
    const mine = (picking.current = ++runs.current);
    setWon(null);
    const end = pickFrom[Math.floor(Math.random() * pickFrom.length)]!,
      smooth: ScrollBehavior = calm ? 'auto' : 'smooth';
    grid.current?.scrollIntoView({ behavior: smooth, block: 'start' });
    if (!calm) {
      const around = Math.min(pickFrom.length, 8);
      for (let i = 0; i < 14; i++) {
        setLit(pickFrom[i % around]!.key);
        buzz(5);
        play('tap');
        await pause(70 + i * i * 1.6);
        if (picking.current !== mine) return;
      }
    }
    setLit(null);
    setWon(end.key);
    const card = grid.current?.querySelector(`[data-key="${end.key}"]`);
    card?.scrollIntoView({ behavior: smooth, block: 'center' });
    await pause(calm ? 0 : 450);
    if (picking.current !== mine) return;
    if (card?.isConnected) {
      burst(middle(card), ['fish', 'heart'], 14);
      play('nice');
      toast(`${name} picked ${shortName(end.name, 40)}`);
      (card as HTMLElement).focus({ preventScroll: true });
    }
    picking.current = 0;
  };
  const state = (key: string) => (key === lit ? 'lit' : key === won ? 'won' : '');
  return (
    <Page
      title={tabTitle(brands ? 'On sale at the brands' : PAGES['/deals'].title)}
      weather="buy"
      top={
        <div className="wrap ph">
          <h1 className="big">{brands ? 'On sale at the brands' : 'Cheaper than usual today'}</h1>
          <p className="t">
            {brands
              ? `What ${brandCount || 'the'} brands have marked down in their own shops.`
              : data && !checkedCount
                ? `${name} hasn't checked a drop yet today. Here is what others report.`
                : "Every drop is measured against the product's own usual price."}
            {!brands && data && data.known > data.deals.length * 1.5 && (
              <>
                {' '}
                {name} knows what {data.known.toLocaleString('en-IN')} popular things usually cost.
              </>
            )}
          </p>
          <button type="button" className="btn gold" disabled={!pickFrom.length} onClick={() => void choose()}>
            Let {name} pick
          </button>
          <div className="edge">
            <CatSpot mood={won ? 'happy' : 'listen'} />
          </div>
        </div>
      }
    >
      <section className="s tight">
        <div className="wrap">
          <div className="seg wide" role="group" aria-label="Which list">
            <button
              type="button"
              aria-pressed={!brands}
              onClick={() => arrange({ at: '', kind: '', shop: '', low: '' })}
            >
              Below usual price {checkedCount > 0 && <small>{checkedCount}</small>}
            </button>
            <button
              type="button"
              aria-pressed={brands}
              onClick={() => arrange({ at: 'brands', kind: '', shop: '', low: '', ...(by === 'liked' && { by: '' }) })}
            >
              Brand sales {sold && <small>{sold.sales.length}</small>}
            </button>
          </div>
          {brands && (
            <p className="lead">
              The cut is from the price the brand prints, which is often set high, so it isn't proof of a bargain.{' '}
              {name} writes these prices down every day, and can judge them after a month.
            </p>
          )}
          {big && <BigDeal deal={big} label={`${name}'s best catch today`} />}
          <div className="chips all" role="group" aria-label="Kind">
            <button type="button" aria-pressed={!kind} onClick={() => arrange({ kind: '' })}>
              Everything
            </button>
            {(kind && !kinds.some(([label]) => label === kind) ? [...kinds, [kind, 0] as const] : kinds).map(
              ([label, many]) => (
                <button
                  type="button"
                  key={label}
                  aria-pressed={label === kind}
                  onClick={() => arrange({ kind: label })}
                >
                  {label} {many > 0 && <small>{many}</small>}
                </button>
              ),
            )}
          </div>
          <div className="sift">
            <Pick
              label="Order"
              value={by}
              onPick={(value) => arrange({ by: value })}
              options={Object.entries(ORDERS)
                .filter(([key]) => !brands || key !== 'liked')
                .map(([key, { label }]) => [key, (brands && key === 'off' && 'Biggest cut') || label])}
            />
            <Pick
              label="Shop"
              value={shop}
              onPick={(value) => arrange({ shop: value })}
              options={[
                ['', 'All shops'],
                ...shops.map(([label, many]) => [label, many ? `${label} (${many})` : label] as const),
              ]}
            />
            <Pick
              label="Price"
              value={under ? String(under) : ''}
              onPick={(value) => arrange({ under: Number(value) })}
              options={[['', 'Any price'], ...LIMITS.map((limit) => [String(limit), `Under ${money(limit)}`] as const)]}
            />
            {lowCount > 0 && (
              <button
                type="button"
                className="tick"
                aria-pressed={!!low}
                onClick={() => arrange({ low: low ? '' : 'yes' })}
              >
                At their lowest
              </button>
            )}
          </div>
          <h2 className="sr">{brands ? 'Brand sales' : 'Deals'}</h2>
          <p className="sr" role="status">
            {!waiting &&
              `${sorted.length - reported.length} found${reported.length ? `, and ${reported.length} reported` : ''}`}
          </p>
          {failed ? (
            <div className="empty">
              <p>That list didn't load.</p>
              <button type="button" className="btn ghost" onClick={() => void (brands ? refetchSales() : refetch())}>
                Try again
              </button>
            </div>
          ) : !waiting && !sorted.length ? (
            <div className="empty">
              <p>{all.length ? 'Nothing like that today.' : `${name} is still looking. Come back in a while.`}</p>
              {all.length > 0 && (
                <button
                  type="button"
                  className="btn ghost"
                  onClick={() => arrange({ kind: '', shop: '', under: 0, low: '' })}
                >
                  Show everything
                </button>
              )}
            </div>
          ) : (
            <div className="grid" ref={grid} hidden={!waiting && !shown.length}>
              {waiting ? (
                <Waiting />
              ) : (
                shown.map((one) =>
                  isDeal(one) ? (
                    <DealCard deal={one} key={one.key} className={state(one.key)} />
                  ) : (
                    <SaleCard sale={one} key={one.key} className={state(one.key)} />
                  ),
                )
              )}
            </div>
          )}
          {rest.length > shown.length && (
            <p className="after">
              <button
                type="button"
                className="btn ghost"
                onClick={() => {
                  unrolled.set(list, shown.length + STEP);
                  flushSync(() => redraw((n) => n + 1));
                  // The button may be gone now, and the first new card is where someone reads on
                  (grid.current?.children[shown.length] as HTMLElement | undefined)?.focus({ preventScroll: true });
                }}
              >
                {rest.length - shown.length > STEP
                  ? `Show ${STEP} more of ${rest.length - shown.length}`
                  : `Show the last ${rest.length - shown.length}`}
              </button>
            </p>
          )}
          {shown.length > 0 && !waiting && (
            <p className="cap">
              These prices were read {within(Math.min(...rest.map((one) => one.checkedAt)))}. Open one to see what it
              costs now.
            </p>
          )}
          {!brands && reported.length > 0 && (
            <div className="reported">
              <h2 className="mid">Reported drops, not checked yet</h2>
              <p className="lead">
                These are said to be below their average. {name} hasn't read their prices yet, so some may be over. Open
                one and you'll both know.
              </p>
              <div className="grid" ref={shown.length ? undefined : grid}>
                {reported.map((one) => (
                  <DealCard deal={one} key={one.key} className={state(one.key)} />
                ))}
              </div>
            </div>
          )}
        </div>
      </section>
    </Page>
  );
}

function Pick({
  label,
  value,
  options,
  onPick,
}: {
  label: string;
  value: string;
  options: (readonly [string, string])[];
  onPick: (value: string) => void;
}) {
  return (
    <label className="pick" data-on={value && value !== options[0]![0] ? '' : undefined}>
      <span className="sr">{label}</span>
      <select value={value} onChange={(event) => onPick(event.target.value)}>
        {options.some(([key]) => key === value) || <option value={value}>{value}</option>}
        {options.map(([key, text]) => (
          <option key={key} value={key}>
            {text}
          </option>
        ))}
      </select>
    </label>
  );
}
