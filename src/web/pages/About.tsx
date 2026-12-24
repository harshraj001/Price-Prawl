import { Link } from '@tanstack/react-router';
import { PAGES, tabTitle } from '../../shared/pages';
import { levelOf, SHOPS } from '../../shared/shops';
import { useSettings } from '../lib/settings';
import { CatSpot } from '../ui/CatSpot';
import { Page } from '../ui/Shell';

export function About() {
  const { name } = useSettings(),
    full = SHOPS.filter((shop) => levelOf(shop) === 'history').length,
    live = SHOPS.filter((shop) => levelOf(shop) === 'live').length;
  return (
    <Page
      title={tabTitle(PAGES['/about'].title)}
      weather="buy"
      top={
        <div className="wrap ph">
          <h1 className="big">No tricks up its paw</h1>
          <p className="t">How {name} decides, where prices come from, and what we keep about you.</p>
          <div className="edge">
            <CatSpot mood="idle" />
          </div>
        </div>
      }
    >
      <section className="s">
        <div className="wrap prose">
          <h2>How {name} decides</h2>
          <p>{name} looks at every day of the last six months that has a known price.</p>
          <ul>
            <li>
              <b>Buy it</b> means today's price is the lowest of those days, or within 2% of it.
            </li>
            <li>
              <b>Wait</b> means it has been cheaper. You see on how many days, and how low it went.
            </li>
            <li>
              <b>Not here</b> means another shop sells the same thing new for at least 10% less. Refurbished and display
              pieces never count, and neither do listings that only look similar.
            </li>
            <li>
              <b>Can't say yet</b> means there are fewer than 30 days of prices, or nobody has seen a price for two
              weeks.
            </li>
          </ul>
          <p>It's a rule, not a prediction. Nobody knows what a shop will charge tomorrow.</p>

          <h2>Where prices come from</h2>
          <p>
            For {full} shops, including Amazon and Flipkart, old prices come from{' '}
            <a href="https://history.example" target="_blank" rel="noopener">
              the price history site
            </a>
            's public pages. For {live} more, we read today's price from the shop's own product page and keep one price
            a day from then on. Offers from other shops are matched by name, so check the colour and size before you
            pay.
          </p>
          <p>
            Links go straight to the shop. Price-Prawl earns nothing when you buy, so it has no reason to say "buy it"
            when you shouldn't.
          </p>

          <h2>What we keep about you</h2>
          <p>
            Checking prices keeps nothing about you. When you track a product or note a purchase, we save your list
            under a random number, and your browser holds the only key to it. There is no name, email or password.
          </p>
          <ul>
            <li>If you turn on notifications, we store the address your browser gives us for them.</li>
            <li>If you make a passkey, we store its public half. The private half never leaves your device.</li>
            <li>The cat's name, coat and other settings stay in your browser.</li>
            <li>Pages load product pictures from the shops' servers. There are no ads and no trackers.</li>
          </ul>
          <p>
            You can delete all of it with one button at the bottom of <Link to="/list">your list</Link>.
          </p>

          <h2>Made by</h2>
          <p>
            Price-Prawl is built by{' '}
            <a href="https://github.com/harshraj001" target="_blank" rel="noopener">
              harshraj001
            </a>
            . The{' '}
            <a href="https://github.com/harshraj001/Price-Prawl" target="_blank" rel="noopener">
              source code
            </a>{' '}
            is open, and that's also the place to report a problem.
          </p>
        </div>
      </section>
    </Page>
  );
}
