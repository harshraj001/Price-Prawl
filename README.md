<p align="center">
  <a href="https://priceprawl.project67.qzz.io">
    <img src="docs/images/home.webp" alt="The home page: a fluffy 3D calico cat sits on the search box, above a street of Indian rooftops" width="900" />
  </a>
</p>

<h1 align="center"><img src="public/icons/192.png" alt="" width="64" /><br />Price-Prawl</h1>

<p align="center">
  Paste a product link. A cat tells you to buy it now, wait, or get it somewhere else.<br />
  <a href="https://priceprawl.project67.qzz.io"><b>Try it at priceprawl.project67.qzz.io</b></a>
</p>

Online shops in India love a crossed-out price. Price-Prawl ignores it and looks at what the product really sold for, day by day, over the last six months. Then it gives one plain answer.

| Answer            | When                                                                                        |
| ----------------- | ------------------------------------------------------------------------------------------- |
| **Buy it**        | Today's price is the lowest in six months, or within 2% of it                               |
| **Wait**          | It has been cheaper. You see on how many days, and how low it went                          |
| **Not here**      | A shop we know sells the same thing, new, for at least 10% less                             |
| **Can't say yet** | Fewer than 30 days of prices, or nobody has seen a price for two weeks. No guess is made up |

![A product page that says Wait. The price history is drawn as a street of buildings, with the cat walking on the roofs](docs/images/wait.webp)

## What's in it

- **The price history is a street.** Taller buildings are higher prices, a half-built one is a gap in the record, and the fish hangs at the lowest price. Drag the cat along the roofs to read any day.
- **Tell me when it drops.** Pick a target from prices the product really had. You hear once, by browser notification, when it gets there.
- **No sign-up.** Saving something creates an anonymous list. Keep it with a passkey, or open it on another device with a QR code that works once.
- **198 shops.** 16 with full history, 98 read live from the shop's own page, 21 compared with the rest. [The site](https://priceprawl.project67.qzz.io/shops) says plainly which ones don't work yet.
- **Pounce.** A daily game made of five real price histories. Tap when you think the price is at its lowest.
- **A cat you can pet.** Six coats, 3D fur, and it watches your pointer. There's a calm mode, and everything works by keyboard and screen reader.
- **It works like an app.** Install it, and it opens without a connection. Tested in Chrome, Firefox and WebKit, from 320 pixels wide.

![Four phone screens: another shop is cheaper, choosing a target price, the saved list, and the game at night](docs/images/phones.webp)

## How it works

One Cloudflare Worker serves the pages, answers the API, and goes on a round every five minutes to look at tracked products. There is no other server.

```mermaid
flowchart LR
  B[Browser<br/>React, three.js] -->|/api| W[Worker<br/>Hono]
  T((Every 5 minutes)) --> W
  W --> D[(D1<br/>products, lists, sessions)]
  W --> H[A public price site<br/>price history]
  W --> S[Shops' own pages<br/>today's price]
  W -->|encrypted web push| B
```

The parts I'd read first:

- [`verdict.ts`](src/shared/verdict.ts) is the whole rule for the answer, in one short file, with [its tests](test/shared/verdict.test.ts).
- [`same.ts`](src/shared/same.ts) decides whether two listings are the same product. An iPhone 16 is not a 16e, a 16 Plus, or a case for one.
- [`literal.ts`](src/worker/sources/literal.ts) reads data out of a page's JavaScript with a small parser, because Workers have no `eval` and shouldn't.
- [`watching.ts`](src/worker/watching.ts) finds the targets a price has reached and marks them as told in the same database step, so nobody hears twice.
- [`City.ts`](src/web/scene/city/City.ts) and [`Cat.ts`](src/web/scene/cat/Cat.ts) draw the street and the cat. The cat's body is [sculpted in code](tools/models/sculpt.mjs), and there are no downloaded 3D models.

[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) explains the choices behind them.

## Run it yourself

You need Node 22 or newer. Nothing has to be set up on Cloudflare to run it locally.

```sh
git clone https://github.com/harshraj001/Price-Prawl.git
cd Price-Prawl
npm install
npm run keys > .dev.vars   # then fill in HISTORY_URL, the site to read old prices from
npm run db:local
npm run dev
```

Then open http://localhost:5173.

| Command            | What it does                                                               |
| ------------------ | -------------------------------------------------------------------------- |
| `npm run check`    | Lint, types, build and tests, the same as CI                               |
| `npm test`         | Build and tests. The Worker's run in the real Workers runtime, no internet |
| `npm run preview`  | The built site, as it will be deployed                                     |
| `npm run models`   | Sculpts the cat again                                                      |
| `npm run pictures` | Photographs the cat and the city for icons and first frames                |

To put your own copy online, create a D1 database, change its id and the address in `wrangler.jsonc`, store the two keys with `npx wrangler secret put`, and run `npm run deploy`.

## Honest limits

- Price histories are read from another site's public pages. If those change or go away, 16 shops lose their past, and Price-Prawl falls back on what it has recorded itself.
- Shops without a public history start from the first day someone checks a product.
- A rule about the past is not a prediction. Nobody knows what a shop will charge tomorrow.
- Price-Prawl is not connected to any shop and earns nothing when you buy.

## License

[MIT](LICENSE), except for the shops' logos in [`public/logos`](public/logos). Those belong to the shops and are only there to name them. The typeface is [Anek Latin](https://github.com/EkType/Anek) by Ek Type, under the [SIL Open Font License](public/fonts/OFL.txt).
