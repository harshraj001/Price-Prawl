-- Well-known products the cat looks at to find deals. Nobody asked for these.
CREATE TABLE finds (
  key TEXT PRIMARY KEY,
  -- Where it belongs on the deals page.
  kind TEXT NOT NULL,
  -- When a search last showed it. What stops turning up isn't well known any more.
  listed INTEGER NOT NULL,
  -- When to read its page next. A small number is a place in the queue, ahead of every real time.
  due INTEGER NOT NULL,
  -- What it normally costs, once we know.
  usual INTEGER,
  -- How far below that it is now, in percent. 0 when it isn't a deal.
  off INTEGER NOT NULL DEFAULT 0,
  deal TEXT,
  failures INTEGER NOT NULL DEFAULT 0
) WITHOUT ROWID;
CREATE INDEX finds_due ON finds (due) WHERE off = 0;
CREATE INDEX finds_deals ON finds (due) WHERE off > 0;

-- The old list was a different shape. A new one is made right away.
DELETE FROM notes WHERE name = 'deals';

-- Best sellers that are reduced at the brands' own shops, by the brand's own printed price.
CREATE TABLE sales (
  key TEXT PRIMARY KEY,
  shop TEXT NOT NULL,
  -- Its place among that shop's best sellers.
  place INTEGER NOT NULL,
  sale TEXT NOT NULL,
  seen_at INTEGER NOT NULL
) WITHOUT ROWID;
CREATE INDEX sales_by_shop ON sales (shop);
CREATE INDEX sales_by_place ON sales (place);
