<h1 align="center">
  <a href="https://priceprawl.project67.qzz.io">
    <picture>
      <source media="(prefers-reduced-motion: reduce)" srcset="docs/images/hero-still.webp" />
      <img src="docs/images/hero.webp" alt="PricePrawl. Buy it now, or wait? A fluffy calico cat, as tall as the buildings behind it, waves hello" width="100%" />
    </picture>
  </a>
</h1>

<p align="center">
  Paste a product link. A cat tells you to buy it now, wait, or get it somewhere else.
</p>

<p align="center">
  <a href="https://priceprawl.project67.qzz.io"><img src="docs/images/try.webp" alt="Ask Prawl about a price" width="330" /></a>
</p>

<p align="center">
  <a href="https://github.com/harshraj001/Price-Prawl/actions/workflows/ci.yml"><img src="https://github.com/harshraj001/Price-Prawl/actions/workflows/ci.yml/badge.svg?branch=main" alt="Whether the checks pass" /></a>
</p>

Online shops in India love a crossed-out price. PricePrawl ignores it and looks at what the product really sold for, day by day, over the last six months. Then it gives one plain answer.

![Three phones, one for each answer. Buy it: AirPods at their lowest price in six months. Wait: Sony headphones that were cheaper on 42 of the last 180 days. Not here: a JBL speaker that costs ₹1,000 less at JioMart](docs/images/answers.webp)

| Answer            | When                                                                                                                                               |
| ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Buy it**        | Today's price is the lowest in six months, or within 2% of it. Also when it is at least 3% below usual and was cheaper on no more than 1 day in 25 |
| **Wait**          | It has been cheaper. You see on how many days, and how low it went                                                                                 |
| **Not here**      | A shop we know sells the same thing, new, for at least 10% less                                                                                    |
| **Can't say yet** | Fewer than 30 days of prices, or nobody has seen a price for two weeks. No guess is made up                                                        |

## The price history is a street

Every product gets its own. Walk the cat along the roofs to read any day of it.

![A street drawn from a price history. Taller buildings are dearer, wider ones lasted longer. Lights mean a sale, a fish hangs at the lowest price, and a half-built house means nobody saw a price](docs/images/street.webp)

## The shops it knows

**16** come with their full price history, **98** are read live from the shop's own page, and **21** are compared with the rest. [The shops page](https://priceprawl.project67.qzz.io/shops) also says plainly which 63 don't work yet.

<a href="https://priceprawl.project67.qzz.io/shops"><img src="docs/images/shops.webp" alt="A shop front with a striped awning and the logos of the shops that work, from Amazon, Flipkart and Myntra to Zepto" width="100%" /></a>

## What else it does

![Four phones: choosing a target price, the list of watched products, the deals page, and the game at night](docs/images/phones.webp)

- **Finds deals by itself.** Every minute it takes one small step: a search, one product's old prices, or one brand's shop. [The deals page](https://priceprawl.project67.qzz.io/deals) then lists what sells for at least 8% below its own usual price. The crossed-out price never counts, and a drop we only heard about stands apart until we've read the price ourselves. Sales that a brand announces in its own shop are kept in a list of their own, because there the brand's word is all we have.
- **Tells you when it drops.** Pick a target from prices the product really had. You hear once, by browser notification, when it gets there.
- **Needs no sign-up.** Saving something creates an anonymous list. Keep it with a passkey, or open it on another device with a QR code that works once.
- **Has a daily game.** Pounce is made of five real price histories. Tap when you think the price is at its lowest.
- **Works like an app.** Install it, and it opens without a connection. Tested in Chrome, Firefox and WebKit, from 320 pixels wide.

## Meet Prawl

Prawl comes in six coats, watches your pointer, purrs when you pet it, and falls asleep when you should wait. There's a calm mode, and everything works by keyboard and screen reader.

![The six cats: Calico, Ginger, Smoke, Midnight, Tuxedo and Siamese](docs/images/cats.webp)

It is all made here. The cat is [sculpted in code](tools/models/sculpt.mjs), its fur is drawn by a shader, and [the sounds](src/web/lib/sounds.ts) are worked out from numbers. There are no downloaded models or recordings.

## How it works

One Cloudflare Worker serves the pages, answers the API, looks at tracked products every five minutes, and hunts for deals every minute. There is no other server.

![Your browser talks to one Cloudflare Worker, which reads today's price from the shops' own pages and old prices from a public price site, keeps products, lists and sessions in a D1 database, and sends alerts by web push](docs/images/how.webp)

The parts I'd read first:

- [`verdict.ts`](src/shared/verdict.ts) is the whole rule for the answer, in one short file, with [its tests](test/shared/verdict.test.ts).
- [`same.ts`](src/shared/same.ts) decides whether two listings are the same product. An iPhone 16 is not a 16e, a 16 Plus, or a case for one.
- [`literal.ts`](src/worker/sources/literal.ts) reads data out of a page's JavaScript with a small parser, because Workers have no `eval` and shouldn't.
- [`watching.ts`](src/worker/watching.ts) finds the targets a price has reached and marks them as told in the same database step, so nobody hears twice.
- [`City.ts`](src/web/scene/city/City.ts) and [`Cat.ts`](src/web/scene/cat/Cat.ts) draw the street and the cat.

[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) explains the choices behind them.

## Run it yourself

You need Node 22 or newer. Nothing has to be set up on Cloudflare to run it locally.

```sh
git clone https://github.com/harshraj001/Price-Prawl.git
cd Price-Prawl
npm install
npm run -s keys > .dev.vars
npm run db:local
npm run dev
```

Then open http://localhost:5173.

`HISTORY_URL` in `.dev.vars` is the site that old prices are read from. It can stay empty. Then only prices from the shops themselves are known, starting on the day you first check a product. Paste a link from boAt, Westside or another shop that is read live to try it. Links from the 16 shops with a full history, the search and the deals need the address.

| Command            | What it does                                                               |
| ------------------ | -------------------------------------------------------------------------- |
| `npm run check`    | Lint, types, build and tests, the same as CI                               |
| `npm test`         | Build and tests. The Worker's run in the real Workers runtime, no internet |
| `npm run preview`  | The built site, as it will be deployed                                     |
| `npm run models`   | Sculpts the cat again                                                      |
| `npm run pictures` | Photographs the cat and the city for icons, first frames and shared links  |
| `npm run readme`   | Draws the pictures on this page, while `npm run dev` is running            |

To put your own copy online, create a D1 database, change its id and the address in `wrangler.jsonc`, store the two keys and `HISTORY_URL` with `npx wrangler secret put`, and run `npm run deploy`.

## Honest limits

- Price histories are read from another site's public pages. If those change or go away, 16 shops lose their past, and PricePrawl falls back on what it has recorded itself.
- Shops without a public history start from the first day someone checks a product.
- A rule about the past is not a prediction. Nobody knows what a shop will charge tomorrow.
- PricePrawl is not connected to any shop and earns nothing when you buy.

## Logo

[`docs/brand`](docs/brand) has it as a vector, a picture, and with its name next to it for light and dark backgrounds. The shape itself lives in [`Logo.tsx`](src/web/ui/Logo.tsx), and every icon is drawn from there.

<p>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/brand/wordmark-light.png" />
    <img src="docs/brand/wordmark-dark.png" alt="PricePrawl, with its logo: a letter P that is a cat" width="300" />
  </picture>
</p>

## License

[MIT](LICENSE), except for the shops' logos in [`public/logos`](public/logos). Those belong to the shops and are only there to name them. The typeface is [Anek Latin](https://github.com/EkType/Anek) by Ek Type, under the [SIL Open Font License](public/fonts/OFL.txt).
