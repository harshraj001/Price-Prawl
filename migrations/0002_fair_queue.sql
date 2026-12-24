-- When the cat last tried to look, whether or not it worked. Without this, a few dead products would be tried forever and hold up the rest.
ALTER TABLE products ADD COLUMN tried_at INTEGER NOT NULL DEFAULT 0;

-- When a price that fell too far to believe was first seen, so the second look is really a second look.
ALTER TABLE products ADD COLUMN doubt_at INTEGER;

-- Everything the queue sorts by, so it never has to open the products themselves.
CREATE INDEX products_queue ON products (key, checked_at, tried_at, failures);
DROP INDEX products_by_check;

-- A browser that keeps refusing is dropped after a while.
ALTER TABLE pushes ADD COLUMN failures INTEGER NOT NULL DEFAULT 0;
