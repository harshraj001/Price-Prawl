# How PricePrawl is put together

This is the reasoning behind the code, for anyone about to change it.

## The shape of it

```
src/shared    Rules both sides use: days, the verdict, matching names, the shop list
src/worker    The API, the page source readers, and the five-minute round
src/web       Pages, the cat and the city
tools         Scripts that sculpt the cat, photograph it, and finish the build
migrations    The database, as plain SQL
```

The browser never talks to a shop or to the site that keeps old prices. It asks the Worker, which reads the source, keeps a copy for 30 minutes and answers. That removes the CORS proxy the first version of this project needed.

## Where prices come from

A product key says where its price lives:

| Key                 | Source                                                                        |
| ------------------- | ----------------------------------------------------------------------------- |
| `63-82304931`       | The history site's page for shop 63 (Amazon), with old prices                 |
| `boat-3f9a0c1b2d4e` | The shop's own page or product feed. The second half is a hash of the address |
| `web-3f9a0c1b2d4e`  | A shop we've never heard of that publishes a product feed and sells in rupees |

[`find.ts`](../src/worker/find.ts) turns whatever was pasted into a key. It accepts a whole shared message, follows short links one hop at a time, drops tracking codes, and remembers each answer so the same link is never looked up twice.

Old prices come from one public site, whose address is a setting (`HISTORY_URL`), so another source can take its place. Its pages are built with SvelteKit, which writes the data into the page as a JavaScript expression rather than JSON. [`literal.ts`](../src/worker/sources/literal.ts) parses the few forms SvelteKit uses. It evaluates nothing, so a hostile page can only produce wrong data, never run code.

Shop pages are read through the structured data they publish for search engines. We send an honest user agent, and a shop that says no is left alone. Nothing longer than a few megabytes is read, and names, pictures and addresses are cut to a sensible length before they are saved.

## Deciding

[`judge`](../src/shared/verdict.ts) is a pure function of a product and a day. Three decisions matter more than they look:

- **Only days with a known price count.** A gap is not a price. With fewer than 30 known days the answer is "can't say yet".
- **"Not here" needs a high bar.** The other listing has to match by name, be new, come from a shop we know, and cost at least 10% less. A price far below the rest is treated as a mistake. Everything else is still listed, just not used as the answer.
- **A price that falls by more than 60% has to be seen twice,** ten minutes apart, before anyone is notified. Pages show wrong prices more often than shops give things away.

## The round

A cron trigger runs every five minutes. Each run checks the three tracked products that have waited longest, and does one of a few small chores in turn: examples for the home page, the daily game, the source's own short list of deals, or clearing out what nobody needs. Free Workers get very little processor time per run, so the work is cut into pieces that each stay small, and one failing piece doesn't stop the others.

A product is marked as tried before it is read, and one that keeps failing waits longer each time, so pages that no longer exist can't hold up the rest.

Every reading goes through [`record.ts`](../src/worker/record.ts), whether the round made it or a visitor did, so a drop is noticed by whoever sees it first. Reaching a target is recorded and marked as reached in one D1 batch.

Notifications go out from the other trigger, the one that runs every minute, because locking each message takes a good part of a run's time. [`push.ts`](../src/worker/push.ts) locks a few messages, marks them as sent, and only then sends them. A run that is stopped halfway can't tell anyone twice. If none of someone's devices answered, theirs is put back and tried again for an hour. One device hearing about it is enough: trying again for a broken one would repeat it on the others. Whatever happens, the drop shows in the list.

Tracked products are kept for as long as someone tracks them. Of all the others, the 8,000 looked at most recently stay, and so does everything whose price we are still writing down each day, because nobody else has that record.

## The hunt for deals

A second trigger runs every minute. If someone waits for a notification, that comes first. Otherwise it does one small thing for the deals page: search for a well-known kind of product, read one product's price record, visit one brand's shop, or publish what was found. Deals are read again before anything else, except that one reading in three is for something new. [`topics.ts`](../src/worker/topics.ts) lists the searches, ordered so that one of each kind comes before the second of any.

Two lists come out of it, and they are never mixed, because they don't say the same thing.

- **Below usual price.** [`deals.ts`](../src/worker/deals.ts) compares today's price with the product's own usual one: the middle price of the days we know in the last half year. Only a drop of 8% or more counts. The crossed-out price a shop prints plays no part. A price from a search is only a hint, so each product's own record is read before it is called a deal. When a visitor opens a well-known product that is cheaper than usual, it goes on the list too, and one that turns out not to be cheaper leaves it. The source also publishes a short list of its own. What it calls the average isn't our usual price, so those come after all the others, marked by `days` being null, and never reach the home page.
- **Brand sales.** 55 brands publish what their shop sells as data. [`brands.ts`](../src/worker/brands.ts) reads their best sellers a few times a day and lists what they have marked down, measured against the price the brand itself prints. That is labelled as what it is. The prices are written down each day, and after 30 days these products are judged like all the others.

Each deal carries its half year of prices as 36 letters, one for every five days, from which the card draws its line. See [`trend.ts`](../src/shared/trend.ts).

**When the price source refuses or is down, we stop asking.** One refusal is enough, or three pages in a row that don't open. [`rest.ts`](../src/worker/rest.ts) then pauses the searches and the product pages the timers want from it, for 15 minutes at first and up to two hours if nothing opens in between. No product is blamed for it, so an outage doesn't empty the list. Two things still ask: a visitor who opens a product, and the round, which reads the source's short list of deals once every half hour. The brands get the free turns, and the daily game is made from products we already have. `/api/health` says when we are resting. A brand's shop that doesn't answer is skipped until its next turn, and doesn't count as trouble of ours.

## Getting pages to people

- **The home page is drawn at build time.** [`first-frame.mjs`](../tools/first-frame.mjs) renders it into `index.html`, so there is something to see and type into before any script has loaded. Text typed that early is kept.
- **Other pages start as the same file, emptied.** [`pages.ts`](../src/worker/pages.ts) gives each its own title, and a product page its own picture, for links people share.
- **The Worker packs pages itself.** They tell Cloudflare not to rewrite them, because a script added on the way would break the content security policy. Cloudflare then leaves them uncompressed too, so [`pages.ts`](../src/worker/pages.ts) does that as they pass through.
- **Answers that are the same for everyone stay near the visitor.** The database is in one place, and a trip there can take 200 ms. [`nearby.ts`](../src/worker/nearby.ts) keeps products, deals and the daily game for a few minutes in the data center that answered. Nothing about a visitor goes in there.
- **An update doesn't break open tabs.** Built files carry a fingerprint in their names, so an old tab may ask for one that is gone. It gets a plain 404, never a page the browser would remember as a script, and reloads itself once.
- **It opens without a connection.** [`offline.mjs`](../tools/offline.mjs) writes the list of built files into the service worker. Prices are never served from that copy.

A merge to `main` puts the new version online: Cloudflare builds it, updates the database and deploys the Worker.

## Accounts without sign-up

Looking at prices stores nothing about anyone. The first save makes a user with a random id and an `HttpOnly` cookie, and the database holds only a hash of that cookie.

- **Passkeys** keep a list for good. The library is loaded only when someone uses one.
- **A code** moves a list to another device. It has eight letters, works once, and lasts ten minutes. The code travels in the part of the address after `#`, which browsers don't send to servers.
- **Requests that change something** must be JSON from our own origin.

## The cat and the city

Both are drawn with three.js, and both are built in code.

- [`tools/models`](../tools/models) sculpts the cat from smooth blended shapes, then turns it into a mesh with fur direction, colour regions and bones. Each pose is one small binary file, loaded when it is needed.
- **Fur** is drawn as shells: the same mesh many times, each a little larger, with a pattern that thins out towards the tips.
- **There is one cat.** Pages ask for it, and its canvas moves to wherever it's needed. A picture of the same cat in the same pose is shown until then, so nothing pops in, and a device without WebGL keeps the picture.
- **Expressions are data.** [`moods.ts`](../src/web/scene/cat/moods.ts) says what each mood does to the head, eyes and ears. [`Cat.ts`](../src/web/scene/cat/Cat.ts) moves towards it on springs, so a change of mood is never a jump.
- **The city is the chart.** [`roofs.ts`](../src/web/lib/roofs.ts) turns price stretches into roofs, and is tested like any other data code. The canvas is decoration for a screen reader. The real control is a slider that announces each day and price.
- **Every house gets room to be one.** A price that lasted two days would be a sliver of wall. On a product's page time stretches a little there, near-equal neighbours share a building, and the lowest price and today's are never mixed with others. In the game every day stays equally wide, so the run is the same on every screen, and only the walls between houses move. The label over the cat always tells the real price of that day.
- **Calm mode** follows the system's reduced motion setting and can be turned on by hand. Things still change, they just don't move.

Buildings don't move, so their shadows are drawn once, and again only while a new street grows. The houses, everything on and in front of them, and the skyline behind are one mesh each. [`build.ts`](../src/web/scene/city/build.ts) puts them together, and a seed made from the product decides everything that isn't a price, so a product always has the same street.

Without WebGL the street is drawn by [`FlatCity.ts`](../src/web/scene/city/FlatCity.ts) on a 2D canvas instead.

Some things are drawn beforehand, with `npm run pictures`. The block of flats on a product's page is made of the street's own parts ([`flats.ts`](../tools/pictures/flats.ts)). The savings jar is traced ray by ray, and its coins fell into it one after the other ([`trace.ts`](../tools/pictures/trace.ts), [`coins.ts`](../tools/pictures/coins.ts)). Browsers keep pictures for a week, so the build gives them a new address whenever one has changed ([`pictures.ts`](../src/web/lib/pictures.ts)).

**Sounds** are off until someone turns them on. [`sounds.ts`](../src/web/lib/sounds.ts) works them out from numbers in a separate thread, and [`speaker.ts`](../src/web/lib/speaker.ts) plays them. Each has a few kinds, so nothing repeats exactly. The purr follows the hand: it breathes in and out, gets fuller with long and gentle strokes, and fades when the hand is gone.

## Tests

`npm test` builds the site, because the Worker hands out its pages, and then runs two projects. `rules` covers the shared logic in Node. `worker` runs the real Worker in the Workers runtime with a real D1 database, and [`world.ts`](../test/worker/world.ts) stands in for the internet: any address a test didn't set up answers 404.
