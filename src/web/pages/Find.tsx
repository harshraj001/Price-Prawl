import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate, useSearch } from '@tanstack/react-router';
import { useEffect, useMemo, useState } from 'react';
import { tabTitle } from '../../shared/pages';
import { problemOf, searchQuery } from '../lib/api';
import { hasLink } from '../lib/links';
import { useSettings } from '../lib/settings';
import { Card, Waiting } from '../ui/Cards';
import { CatSpot } from '../ui/CatSpot';
import { Page } from '../ui/Shell';

export function Find() {
  const { q, shop = 'All' } = useSearch({ strict: false }) as { q: string; shop?: string },
    navigate = useNavigate(),
    { name } = useSettings(),
    { data, isFetching, error } = useQuery(searchQuery(q)),
    [text, setText] = useState(q);
  useEffect(() => setText(q), [q]);
  // Kept in the address, so Back finds it as it was
  const setShop = (next: string) =>
    void navigate({
      to: '/find',
      search: { q, ...(next !== 'All' && { shop: next }) },
      replace: true,
      resetScroll: false,
      viewTransition: false,
    });
  const hits = data?.hits ?? [],
    shops = useMemo(() => {
      const count = new Map<string, number>();
      for (const hit of data?.hits ?? []) count.set(hit.shopName, (count.get(hit.shopName) ?? 0) + 1);
      return [...count].sort((a, b) => b[1] - a[1]);
    }, [data]),
    shown = shop === 'All' ? hits : hits.filter((hit) => hit.shopName === shop),
    none = !isFetching && !error && hits.length === 0;
  const go = () => {
    const words = text.trim();
    if (hasLink(words)) void navigate({ to: '/', search: { q: words } });
    else if (words) void navigate({ to: '/find', search: { q: words } });
  };
  return (
    <Page
      title={tabTitle(q)}
      weather={none || error ? 'unsure' : 'buy'}
      top={
        <div className="wrap ph seek">
          <h1 className="big">{none ? 'Nothing by that name' : 'Which one?'}</h1>
          <p className="t">
            {error
              ? problemOf(error).error
              : none
                ? 'Try fewer words, or paste a link from the shop.'
                : `Pick the exact one and ${name} tells you whether to buy it.`}
          </p>
          <div className="askw">
            <CatSpot mood={none || error ? 'puzzled' : 'listen'} answer={none || error ? 'unsure' : 'buy'} />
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
              <button type="button" aria-pressed={shop === 'All'} onClick={() => setShop('All')}>
                All shops
              </button>
              {shops.map(([label, count]) => (
                <button type="button" key={label} aria-pressed={shop === label} onClick={() => setShop(label)}>
                  {label} <small>{count}</small>
                </button>
              ))}
            </div>
          )}
          <h2 className="sr">Results</h2>
          <div className="grid">
            {isFetching && !data ? <Waiting /> : shown.map((hit) => <Card hit={hit} key={hit.key} />)}
          </div>
          {none && (
            <p className="lead">
              Looking for something to buy anyway? <Link to="/deals">See what's cheap today</Link>.
            </p>
          )}
        </div>
      </section>
    </Page>
  );
}
