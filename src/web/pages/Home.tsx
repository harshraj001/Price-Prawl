import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { rupees } from '../../shared/days';
import { shortName } from '../../shared/names';
import { levelOf, SHOPS } from '../../shared/shops';
import { WORDS } from '../../shared/verdict';
import { bestDealsQuery, bestSalesQuery, examplesQuery } from '../lib/api';
import { useInstalled } from '../lib/app';
import { sampleStreet } from '../lib/roofs';
import { picture } from '../lib/pictures';
import { useDark, useSettings } from '../lib/settings';
import { Ask } from '../ui/Ask';
import { DealCard, isChecked, SaleCard, Waiting } from '../ui/Cards';
import { catPicture } from '../ui/CatSpot';
import { CityView } from '../ui/CityView';
import { show } from '../ui/Dialog';
import { BellIcon, Paw, ShareIcon } from '../ui/icons';
import { Photo } from '../ui/Photo';
import { Page } from '../ui/Shell';
import { ShopLogo, Stalls } from '../ui/ShopLogo';

/** How many logos are in the row below the street. */
const SHOWN = 9;
/** Shops with only today's price: what their own page says, and no history before that. */
const LIVE = SHOPS.filter((shop) => levelOf(shop) === 'live').length;

/** A row with one or two cards looks like something broke. */
const FULL_ROW = 4;
/** Drops the cat has checked, or what the brands have marked down when it has too few of those. Nothing at all beats an empty shelf. */
function Picks() {
  const { data: best, isPending, isError } = useQuery(bestDealsQuery),
    deals = best?.deals.filter(isChecked) ?? [],
    few = !isPending && deals.length < FULL_ROW,
    { data: sold, isPending: isSalePending } = useQuery({ ...bestSalesQuery, enabled: few || isError }),
    sales = few ? (sold?.sales ?? []) : [];
  if (few && !isSalePending && sales.length < FULL_ROW) return null;
  return (
    <section className="s">
      <div className="wrap">
        <h2>{few ? 'Marked down by the brands' : 'Well below their usual price'}</h2>
        <p className="lead">
          {few
            ? "Straight from their own shops. Each cut is measured against the price the brand prints, which isn't always what people pay."
            : 'Compared with what each one usually sells for, not the crossed-out price on the box.'}
        </p>
        <div className="grid">
          {few
            ? sales.map((sale) => <SaleCard sale={sale} key={sale.key} />)
            : deals.map((deal) => <DealCard deal={deal} key={deal.key} />)}
          {(isPending || (few && isSalePending)) && <Waiting count={8} />}
        </div>
        <p className="after">
          <Link className="btn ghost" to="/deals" search={few ? { at: 'brands' } : {}}>
            {few ? 'See all brand sales' : 'See all deals'}
          </Link>
        </p>
      </div>
    </section>
  );
}

export function Home({ start = '' }: { start?: string }) {
  const { name, coat } = useSettings(),
    dark = useDark(),
    installed = useInstalled(),
    { data: examples } = useQuery(examplesQuery),
    full = SHOPS.filter((shop) => shop.history);
  return (
    <Page
      title="PricePrawl: buy it now, or wait?"
      weather="buy"
      top={
        <>
          <div className="wrap hero">
            <h1>
              Buy it now,
              <br />
              or wait?
            </h1>
            <Ask start={start} />
            <div className="tags">
              {examples?.examples.map((item) => (
                <Link key={item.key} className="tag" to="/p/$key" params={{ key: item.key }}>
                  <Photo src={item.image} px={120} now />
                  <b>{shortName(item.name, 30)}</b>
                  <span className={item.answer}>{WORDS[item.answer].replace('.', '')}</span>
                </Link>
              ))}
            </div>
          </div>
          <CityView data={sampleStreet()} answer="buy" className="home" />
        </>
      }
    >
      <section className="known">
        <div className="wrap">
          <p>Paste a link from</p>
          <ul>
            {full.slice(0, SHOWN).map((shop) => (
              <li key={shop.id}>
                <ShopLogo of={shop} px={48} alt={shop.name} />
              </li>
            ))}
          </ul>
          <Link to="/shops">
            {full.length} shops with full price history, and {LIVE} more with today's price
          </Link>
        </div>
      </section>

      <Picks />

      <section className="s rani-f">
        <div className="wrap two middle">
          <div>
            <h2>Could you catch the lowest price?</h2>
            <p className="lead">
              {name} runs over five real price histories. Tap to pounce when you think it won't get cheaper. A new set
              every day.
            </p>
            <p className="after">
              <Link className="btn solid" to="/play">
                Play Pounce
              </Link>
            </p>
          </div>
          <Link to="/play" className="teaser" tabIndex={-1} aria-hidden="true">
            <img src={picture(`/art/pounce-${coat}.webp`)} alt="" width="900" height="560" loading="lazy" />
          </Link>
        </div>
      </section>

      <section className="s">
        <div className="wrap">
          <h2>How {name} decides</h2>
          <ol className="rules">
            <li className="buy">
              <img src={catPicture(coat, 'happy-small')} alt="" width="400" height="400" loading="lazy" />
              <b>Buy it.</b>
              <p>Today's price is the lowest in six months or close to it, or clearly below usual and rarely beaten.</p>
            </li>
            <li className="wait">
              <img src={catPicture(coat, 'asleep-small')} alt="" width="528" height="400" loading="lazy" />
              <b>Wait.</b>
              <p>It has been cheaper. You'll see how often, and by how much.</p>
            </li>
            <li className="else">
              <img src={catPicture(coat, 'away-small')} alt="" width="400" height="400" loading="lazy" />
              <b>Not here.</b>
              <p>Another shop sells the same thing new for more than 10% less.</p>
            </li>
            <li className="unsure">
              <img src={catPicture(coat, 'puzzled-small')} alt="" width="400" height="400" loading="lazy" />
              <b>Can't say yet.</b>
              <p>There are fewer than 30 days of prices. {name} won't guess.</p>
            </li>
          </ol>
        </div>
      </section>

      {!installed && (
        <section className="s gold-f get-app">
          <div className="wrap two middle">
            <div>
              <h2>Keep {name} on your phone</h2>
              <ul className="reasons">
                <li>
                  <span>
                    <ShareIcon />
                  </span>
                  <div>
                    <b>Share from any shop's app</b>On Android, tap Share on a product, pick PricePrawl, and the answer
                    opens.
                  </div>
                </li>
                <li>
                  <span>
                    <BellIcon />
                  </span>
                  <div>
                    <b>One nudge, at your price</b>You only hear from {name} when something you want gets there.
                  </div>
                </li>
                <li>
                  <span>
                    <Paw />
                  </span>
                  <div>
                    <b>No app store, no sign-up</b>It installs from this page and opens like any other app.
                  </div>
                </li>
              </ul>
              <button type="button" className="btn solid" onClick={() => show('install')}>
                Add to home screen
              </button>
            </div>
            <div className="phone" aria-hidden="true">
              <div className="scr">
                <img
                  className="wall"
                  src={picture(`/art/wall-${dark ? 'dark' : 'light'}.webp`)}
                  alt=""
                  loading="lazy"
                />
                <div className="nudge">
                  <img src={catPicture(coat, 'face')} alt="" loading="lazy" />
                  <div>
                    <b>It's {rupees(12999)} now</b>Sony headphones reached your price.
                  </div>
                </div>
                <div className="apps">
                  {Array.from({ length: 12 }, (_, i) =>
                    i === 5 ? (
                      <i className="me" key={i}>
                        <img src="/icons/192.png" alt="" loading="lazy" />
                      </i>
                    ) : (
                      <i key={i} />
                    ),
                  )}
                </div>
              </div>
            </div>
          </div>
        </section>
      )}

      <section className="s">
        <div className="wrap">
          <h2>Shops {name} already knows</h2>
          <Stalls shops={full.slice(0, 12)} />
          <p className="after">
            <Link className="btn ghost" to="/shops">
              Find your shop
            </Link>
          </p>
        </div>
      </section>
    </Page>
  );
}
