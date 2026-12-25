import { Link } from '@tanstack/react-router';
import { useMemo, useRef, useState } from 'react';
import { PAGES, tabTitle } from '../../shared/pages';
import { levelOf, searchShops, SHOPS } from '../../shared/shops';
import type { Kind, Level, Shop } from '../../shared/types';
import { hasLink } from '../lib/links';
import { useSettings } from '../lib/settings';
import type { Mood } from '../scene/cat/moods';
import { CatSpot, lookTowards } from '../ui/CatSpot';
import { Page } from '../ui/Shell';
import { ShopLogo, siteOf, Stalls } from '../ui/ShopLogo';

const GROUPS: { level: Level; title: string; about: string }[] = [
  {
    level: 'history',
    title: 'Full price history',
    about: 'Months of old prices, ready the first time you ask. Each was checked with a real product.',
  },
  {
    level: 'live',
    title: 'Live price from the shop itself',
    about:
      "These shops publish today's price but no old ones. We keep them from the first day someone checks a product.",
  },
  {
    level: 'compare',
    title: 'Compared with the rest',
    about: "You see their price when they sell the same product. Their own links don't work yet.",
  },
  {
    level: 'new',
    title: 'Not yet',
    about:
      "We know them, but can't read their prices. If they sell the same thing as another shop, search for it by name.",
  },
];
/** What the shops sell, most shops first. */
const KINDS = [...new Set(SHOPS.map((shop) => shop.kind))]
  .map((kind): [Kind, number] => [kind, SHOPS.filter((shop) => shop.kind === kind && levelOf(shop) !== 'new').length])
  .sort((a, b) => b[1] - a[1]);
const has = (level: Level): number => SHOPS.filter((shop) => levelOf(shop) === level).length;

export function Shops() {
  const { name } = useSettings(),
    [text, setText] = useState(''),
    [kind, setKind] = useState<Kind | null>(null),
    box = useRef<HTMLInputElement>(null),
    q = text.trim(),
    { shops: found, exact: only, guess } = useMemo(() => searchShops(q), [q]);
  const answer = !q
    ? `${has('history')} with full history, ${has('live')} with live prices, and ${has('compare')} compared with the rest.`
    : !found.length
      ? `"${q.slice(0, 40)}" isn't on the list.${guess ? '' : ' Paste a product link on the first page anyway: many shops publish prices we can read.'}`
      : only
        ? tellAbout(only)
        : `${found.length} matches.`;
  const mood: Mood = !q
    ? 'listen'
    : !found.length
      ? 'puzzled'
      : only && levelOf(only) !== 'new'
        ? 'happy'
        : only
          ? 'away'
          : 'listen';
  return (
    <Page
      title={tabTitle(PAGES['/shops'].title)}
      weather="buy"
      top={
        <div className="wrap ph seek">
          <h1 className="big">Does {name} know your shop?</h1>
          <div className="askw">
            <CatSpot mood={mood} />
            <div className="ask">
              <label className="sr" htmlFor="shop">
                Shop name
              </label>
              <input
                id="shop"
                ref={box}
                type="search"
                value={text}
                placeholder="Type a shop name"
                autoComplete="off"
                onChange={(event) => {
                  setText(event.target.value);
                  setKind(null); // a filter could hide the very shop they're typing
                  lookTowards(event.target, 0.1 + event.target.value.length / 60);
                }}
              />
            </div>
          </div>
          <p className="t told" role="status">
            {only && <ShopLogo of={only} px={44} />}
            {answer}{' '}
            {guess && (
              <button
                type="button"
                className="txt"
                onClick={() => {
                  setText(guess.name);
                  box.current?.focus();
                }}
              >
                Did you mean {guess.name}?
              </button>
            )}
            {hasLink(text) && (
              <Link to="/" search={{ q: text.trim() }}>
                Check this link
              </Link>
            )}
          </p>
        </div>
      }
    >
      <section className="s tight shelf">
        <div className="wrap">
          <div className="chips" role="group" aria-label="What they sell">
            <button type="button" aria-pressed={!kind} onClick={() => setKind(null)}>
              All kinds
            </button>
            {KINDS.map(([one, count]) => (
              <button type="button" key={one} aria-pressed={kind === one} onClick={() => setKind(one)}>
                {title(one)} <small>{count}</small>
              </button>
            ))}
          </div>
          {GROUPS.map((group) => {
            const shops = found.filter((shop) => levelOf(shop) === group.level && (!kind || shop.kind === kind));
            if (!shops.length) return null;
            const heading = (
              <>
                {group.title} <small>{shops.length}</small>
              </>
            );
            if (group.level === 'new')
              return (
                // Shops that don't work yet are only in the way, until someone looks for one
                <details key={`new ${!!q}`} open={!!q}>
                  <summary>{heading}</summary>
                  <p className="lead">{group.about}</p>
                  <List shops={shops} />
                </details>
              );
            return (
              <div className="level" key={group.level}>
                <h2 className="mid">{heading}</h2>
                <p className="lead">{group.about}</p>
                {group.level === 'history' ? <Stalls shops={shops} link /> : <List shops={shops} />}
              </div>
            );
          })}
          {found.length > 0 && !found.some((shop) => !kind || shop.kind === kind) && (
            <p className="lead">
              None of these are under "{title(kind!)}".{' '}
              <button type="button" className="txt" onClick={() => setKind(null)}>
                Show all kinds
              </button>
            </p>
          )}
          <p className="cap">
            Names and logos belong to the shops. PricePrawl isn't connected to any of them, and earns nothing when you
            buy.
          </p>
        </div>
      </section>
    </Page>
  );
}
function tellAbout(shop: Shop): string {
  return {
    history: `Yes. ${shop.name} works, with full price history.`,
    live: `Yes. ${shop.name} works, with live prices.`,
    compare: `Partly. You'll see ${shop.name}'s price next to other shops.`,
    new: `Not yet. We know ${shop.name}, but can't read its prices.`,
  }[levelOf(shop)];
}
const title = (words: string): string => words.charAt(0).toUpperCase() + words.slice(1);
const List = ({ shops }: { shops: Shop[] }) => (
  <ul className="shops">
    {shops.map((shop) => (
      <li key={shop.id}>
        <a href={siteOf(shop)} target="_blank" rel="noopener noreferrer">
          <ShopLogo of={shop} px={48} />
          <span>
            <b>{shop.name}</b>
            <small>{shop.kind === 'general stores' ? 'General store' : title(shop.kind)}</small>
          </span>
        </a>
      </li>
    ))}
  </ul>
);
