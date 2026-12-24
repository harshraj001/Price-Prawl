-- What we last read about each product. `data` is the whole Product as JSON; the other columns exist to sort and filter by.
CREATE TABLE products (
  key TEXT PRIMARY KEY,
  url TEXT NOT NULL,
  data TEXT NOT NULL,
  price INTEGER NOT NULL,
  checked_at INTEGER NOT NULL,
  -- A price that fell too far to believe. It has to be seen twice before anyone is told.
  doubt INTEGER,
  failures INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX products_by_check ON products (checked_at);

-- Our own price record, one a day, for shops that publish no history.
CREATE TABLE prices (
  key TEXT NOT NULL,
  day INTEGER NOT NULL,
  price INTEGER NOT NULL,
  PRIMARY KEY (key, day)
) WITHOUT ROWID;

-- Links people pasted, so the same one is never looked up twice.
CREATE TABLE links (
  link TEXT PRIMARY KEY,
  key TEXT NOT NULL,
  found_at INTEGER NOT NULL
) WITHOUT ROWID;

CREATE TABLE users (
  id TEXT PRIMARY KEY,
  created_at INTEGER NOT NULL
) WITHOUT ROWID;

-- Only a hash of each session is stored, so a copy of this table can't be used to sign in.
CREATE TABLE sessions (
  hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  seen_at INTEGER NOT NULL
) WITHOUT ROWID;
CREATE INDEX sessions_by_user ON sessions (user_id);

CREATE TABLE passkeys (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  public_key BLOB NOT NULL,
  counter INTEGER NOT NULL,
  transports TEXT NOT NULL,
  created_at INTEGER NOT NULL
) WITHOUT ROWID;
CREATE INDEX passkeys_by_user ON passkeys (user_id);

-- Short-lived secrets: passkey challenges, and codes that bring a list to another device.
CREATE TABLE tickets (
  hash TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  user_id TEXT REFERENCES users (id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
) WITHOUT ROWID;

CREATE TABLE watches (
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  key TEXT NOT NULL REFERENCES products (key),
  start INTEGER NOT NULL,
  target INTEGER NOT NULL,
  paused INTEGER NOT NULL DEFAULT 0,
  caught_at INTEGER,
  added_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, key)
) WITHOUT ROWID;
CREATE INDEX watches_waiting ON watches (key, target) WHERE paused = 0 AND caught_at IS NULL;

-- Every time a price reached someone's target.
CREATE TABLE catches (
  id INTEGER PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  key TEXT NOT NULL REFERENCES products (key),
  price INTEGER NOT NULL,
  target INTEGER NOT NULL,
  at INTEGER NOT NULL,
  read_at INTEGER,
  sent INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX catches_by_user ON catches (user_id, at DESC);
CREATE INDEX catches_unsent ON catches (at) WHERE sent = 0;

CREATE TABLE purchases (
  id INTEGER PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  key TEXT NOT NULL,
  name TEXT NOT NULL,
  price INTEGER NOT NULL,
  usual INTEGER NOT NULL,
  at INTEGER NOT NULL
);
CREATE INDEX purchases_by_user ON purchases (user_id, at DESC);

-- Browsers that asked to be told.
CREATE TABLE pushes (
  endpoint TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  created_at INTEGER NOT NULL
) WITHOUT ROWID;
CREATE INDEX pushes_by_user ON pushes (user_id);

-- The daily game: five rounds, and how many people got each score.
CREATE TABLE games (
  day INTEGER PRIMARY KEY,
  rounds TEXT NOT NULL
);
CREATE TABLE scores (
  day INTEGER NOT NULL,
  score INTEGER NOT NULL,
  players INTEGER NOT NULL,
  PRIMARY KEY (day, score)
) WITHOUT ROWID;

-- Single things worth keeping between runs: today's deals, and when we last looked.
CREATE TABLE notes (
  name TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  at INTEGER NOT NULL
) WITHOUT ROWID;
