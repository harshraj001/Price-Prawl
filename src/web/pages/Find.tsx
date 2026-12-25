import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate, useSearch } from '@tanstack/react-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { tabTitle } from '../../shared/pages';
import { headline, problemOf, searchQuery } from '../lib/api';
import { hasLink } from '../lib/links';
import { useSettings } from '../lib/settings';
import { Card, Waiting } from '../ui/Cards';
import { CatSpot } from '../ui/CatSpot';
import { Page } from '../ui/Shell';
import { ShopLogo } from '../ui/ShopLogo';

/** Shown first. The rest are one tap away, because the best matches come first. */
const FIRST = 24;

export function Find() {
  const { q, shop: asked = 'All', all } = useSearch({ strict: false }) as { q: string; shop?: string; all?: true },
    navigate = useNavigate(),
    { name } = useSettings(),
    { data, isFetching, error, refetch } = useQuery(searchQuery(q)),
    [text, setText] = useState(q),
    grid = useRef<HTMLDivElement>(null),
    opened = useRef(false);
  useEffect(() => setText(q), [q]);
  // Kept in the address, so Back finds it as it was
  const show = (next: string, all?: true) =>
    void navigate({
      to: '/find',
      search: { q, ...(next !== 'All' && { shop: next }), ...(all && { all }) },
      replace: true,
      resetScroll: false,
      viewTransition: false,
    });
  const hits = data?.hits ?? [],
    shop = !data || hits.some((hit) => hit.shopName === asked) ? asked : 'All',
    shops = useMemo(() => {
      const count = new Map<string, number>();
      for (const hit of data?.hits ?? []) count.set(hit.shopName, (count.get(hit.shopName) ?? 0) + 1);
      return [...count].sort((a, b) => b[1] - a[1]);
    }, [data]),
    found = shop === 'All' ? hits : hits.filter((hit) => hit.shopName === shop),
    shown = all || found.length <= FIRST + 4 ? found : found.slice(0, FIRST),
    unasked = q.trim().length < 2,
    failed = error && !data ? problemOf(error) : null,
    none = !unasked && !isFetching && !failed && hits.length === 0,
    lost = none || !!failed;
  // The button is gone after a tap, so the keyboard goes on at the first new card
  useEffect(() => {
    if (all && opened.current) grid.current?.querySelectorAll('a')[FIRST]?.focus({ preventScroll: true });
    opened.current = false;
  }, [all]);
  const go = () => {
    const words = text.trim();
    if (hasLink(words)) void navigate({ to: '/', search: { q: words } });
    else if (words) void navigate({ to: '/find', search: { q: words } });
  };
  return (
    <Page
      title={tabTitle(q)}
      weather={lost ? 'unsure' : 'buy'}
      top={
        <div className="wrap ph seek look">
          <h1 className="big">
            {unasked
              ? 'What are you looking for?'
              : failed
                ? headline(failed, name)
                : none
                  ? 'Nothing by that name'
                  : 'Which one?'}
          </h1>
          <p className="t">
            {unasked
              ? 'Type at least two letters.'
              : failed
                ? failed.error
                : none
                  ? 'Try fewer words, or paste a link from the shop.'
                  : `Pick the exact one and ${name} tells you whether to buy it.`}
          </p>
          {failed && (
            <button type="button" className="btn solid" onClick={() => void refetch()}>
              Try again
            </button>
          )}
          <div className="askw">
            <CatSpot mood={lost ? 'puzzled' : 'listen'} answer={lost ? 'unsure' : 'buy'} />
            <form
              className="ask"
              onSubmit={(event) => {
                event.preventDefault();
                go();
              }}
            >
              <label className="sr" htmlFor="q2">
                Product name or link
              </label>
              <input
                id="q2"
                type="search"
                value={text}
                placeholder="Product name or link"
                enterKeyHint="search"
                autoComplete="off"
                onChange={(event) => setText(event.target.value)}
              />
              <button type="submit" className="btn gold">
                Search
              </button>
            </form>
          </div>
          <div className="gap" />
        </div>
      }
    >
      <section className="s tight">
        <div className="wrap">
          {(shops.length > 1 || (isFetching && !data)) && (
            <div className="chips" role="group" aria-label="Shop">
              <button type="button" aria-pressed={shop === 'All'} onClick={() => show('All')}>
                All shops
              </button>
              {shops.map(([label, count]) => (
                <button type="button" key={label} aria-pressed={shop === label} onClick={() => show(label)}>
                  <ShopLogo of={label} px={24} />
                  {label} <small>{count}</small>
                </button>
              ))}
            </div>
          )}
          <h2 className="sr">Results</h2>
          <div className="grid" ref={grid}>
            {isFetching && !data ? (
              <Waiting />
            ) : (
              shown.map((hit) => <Card hit={hit} key={hit.key} preload={false} exact />)
            )}
          </div>
          {shown.length < found.length && (
            <p className="after">
              <button
                type="button"
                className="btn ghost"
                onClick={() => {
                  opened.current = true;
                  show(shop, true);
                }}
              >
                Show all {found.length}
              </button>
            </p>
          )}
          {(lost || unasked) && (
            <p className="lead">
              Looking for something to buy anyway? <Link to="/deals">See what's cheap today</Link>.
            </p>
          )}
        </div>
      </section>
    </Page>
  );
}
