import { Link } from '@tanstack/react-router';
import { useMemo, useRef, useState } from 'react';
import { PAGES, tabTitle } from '../../shared/pages';
import { levelOf, shopForHost, SHOPS } from '../../shared/shops';
import type { Level, Shop } from '../../shared/types';
import { hasLink } from '../lib/links';
import { useSettings } from '../lib/settings';
import type { Mood } from '../scene/cat/moods';
import { Awning } from '../ui/Cards';
import { CatSpot, lookTowards } from '../ui/CatSpot';
import { Page } from '../ui/Shell';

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
    title: 'Compared for you',
    about: "You see their price when they sell the same product. Their own links don't work yet.",
  },
  {
    level: 'new',
    title: 'Not yet',
    about:
      "We know them, but can't read their prices. If they sell the same thing as another shop, search for it by name.",
  },
];
const has = (level: Level): number => SHOPS.filter((shop) => levelOf(shop) === level).length;

export function Shops() {
  const { name } = useSettings(),
    [text, setText] = useState(''),
    box = useRef<HTMLInputElement>(null),
    q = text
      .trim()
      .toLowerCase()
      .replace(/^https?:\/\/(www\.)?/, '')
      .split('/')[0]!,
    found = useMemo(() => {
      const exact = /\.[a-z]{2,}$/.test(q) ? shopForHost(q) : null; // any of its addresses, such as dl.flipkart.com
      return exact
        ? [exact]
        : SHOPS.filter((shop) => shop.name.toLowerCase().includes(q) || shop.hosts.some((host) => host.includes(q)));
    }, [q]),
    only = found.length === 1 ? found[0]! : null;
  const answer = !q
    ? `${has('history')} with full history, ${has('live')} with live prices, and ${has('compare')} compared with the rest.`
    : !found.length
      ? `"${text.trim().slice(0, 40)}" isn't on the list. Paste a product link on the first page anyway: many shops publish prices we can read.`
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
                  lookTowards(event.target, 0.1 + event.target.value.length / 60);
                }}
              />
            </div>
          </div>
          <p className="t told" role="status">
            {answer}{' '}
            {hasLink(text) && (
              <Link to="/" search={{ q: text.trim() }}>
                Check this link
              </Link>
            )}
          </p>
        </div>
      }
    >
      {GROUPS.map(({ level, title, about }, i) => {
        const shops = found.filter((shop) => levelOf(shop) === level);
        return (
          shops.length > 0 && (
            <section className={`s${i ? ' joined' : ''}`} key={level}>
              <div className="wrap">
                <h2 className="mid">{title}</h2>
                <p className="lead">{about}</p>
                {level === 'history' ? (
                  <ul className="stalls">
                    {shops.map((shop, n) => (
                      <li key={shop.id}>
                        <Awning index={n} />
                        <span>{shop.name}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <ul className="shops">
                    {shops.map((shop) => (
                      <li key={shop.id}>{shop.name}</li>
                    ))}
                  </ul>
                )}
              </div>
            </section>
          )
        );
      })}
    </Page>
  );
}
function tellAbout(shop: Shop): string {
  return {
    history: `Yes! ${shop.name} works, with full price history.`,
    live: `Yes. ${shop.name} works, with live prices.`,
    compare: `Partly. You'll see ${shop.name}'s price next to other shops.`,
    new: `Not yet. We know ${shop.name}, but can't read its prices.`,
  }[levelOf(shop)];
}
