import { Link } from '@tanstack/react-router';
import { PAGES, tabTitle } from '../../shared/pages';
import { levelOf, SHOPS } from '../../shared/shops';
import { useSettings } from '../lib/settings';
import { CatSpot } from '../ui/CatSpot';
import { Page } from '../ui/Shell';

export function About() {
  const { name } = useSettings(),
    full = SHOPS.filter((shop) => levelOf(shop) === 'history').length,
    live = SHOPS.filter((shop) => levelOf(shop) === 'live').length,
    parts = [
      ['answers', `How ${name} decides`],
      ['prices', 'Where prices come from'],
      ['deals', 'What counts as a deal'],
      ['you', 'What we keep about you'],
    ];
  return (
    <Page
      title={tabTitle(PAGES['/about'].title)}
      weather="buy"
      top={
        <div className="wrap ph">
          <h1 className="big">No tricks up its paw</h1>
          <p className="t">
            How {name} decides, where prices come from, what counts as a deal, and what we keep about you.
          </p>
          <div className="edge">
            <CatSpot mood="idle" />
          </div>
        </div>
      }
    >
      <section className="s">
        <div className="wrap about">
          <aside aria-label="On this page">
            <ul>
              {parts.map(([id, title]) => (
                <li key={id}>
                  <Link to="/about" hash={id} activeOptions={{ includeHash: true }}>
                    {title}
                  </Link>
                </li>
              ))}
            </ul>
          </aside>
          <div className="prose">
            <h2 id="answers">{parts[0]![1]}</h2>
            <p>{name} looks at every day of the last six months that has a known price.</p>
            <ul>
              <li>
                <b>Buy it</b> means today's price is the lowest of those days, or within 2% of it. A price that was only
                beaten on a rare few of them, and is clearly below the usual one, counts too.
              </li>
              <li>
                <b>Wait</b> means it has been cheaper, or it's sold out. You see on how many days, and how low it went.
              </li>
              <li>
                <b>Not here</b> means another shop we know sells the same thing new for more than 10% less, or still has
                it when this one is sold out. Refurbished and display pieces never count, and neither do listings that
                only look similar.
              </li>
              <li>
                <b>Can't say yet</b> means there are fewer than 30 days of prices, or nobody has seen a price for two
                weeks.
              </li>
            </ul>
            <p>It's a rule, not a prediction. Nobody knows what a shop will charge tomorrow.</p>

            <h2 id="prices">{parts[1]![1]}</h2>
            <p>
              For {full} shops, including Amazon and Flipkart, old prices come from public price pages. For {live} more,
              we read today's price from the shop itself. Those records start the first time someone checks a product,
              and grow by one price on each day we look. Products on someone's list are checked without anyone asking.
            </p>
            <p>Offers from other shops are matched by name, so check the colour and size before you pay.</p>
            <p>
              Links go straight to the shop. PricePrawl earns nothing when you buy, so it has no reason to say "buy it"
              when you shouldn't.
            </p>

            <h2 id="deals">{parts[2]![1]}</h2>
            <p>
              <Link to="/deals">The deals page</Link> has two lists. They are kept apart, because they don't say the
              same thing.
            </p>
            <ul>
              <li>
                <b>Below usual price</b> has things that cost at least 8% less than they usually do. The usual price is
                the middle one of all the days we know from the last six months. The price a shop crosses out plays no
                part.
              </li>
              <li>
                <b>Brand sales</b> has what brands have marked down in their own shops, measured against the price the
                brand itself prints. That price is often set high, so a big cut there isn't proof of a bargain.
              </li>
            </ul>

            <h2 id="you">{parts[3]![1]}</h2>
            <p>
              Checking prices keeps nothing about you. When you watch a product or note a purchase, we save your list
              under a random number, and your browser holds the key to it. There is no name, email or password.
            </p>
            <ul>
              <li>If you turn on notifications, we store the address your browser gives us for them.</li>
              <li>If you make a passkey, we store its public half. The private half never comes to us.</li>
              <li>The cat's name, coat and other settings stay in your browser.</li>
              <li>Pages load product pictures from the shops' servers. There are no ads and no trackers.</li>
            </ul>
            <p>
              You can delete your list, and everything saved with it, with one button at the bottom of{' '}
              <Link to="/list">your list</Link>.
            </p>
          </div>
        </div>
      </section>
    </Page>
  );
}
