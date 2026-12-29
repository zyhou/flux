DROP INDEX articles_feed_idx;
DROP INDEX articles_site_idx;
ALTER TABLE articles DROP COLUMN listed_at;
CREATE INDEX articles_feed_idx ON articles (published_at DESC, id DESC);
CREATE INDEX articles_site_idx ON articles (site_id, published_at DESC, id DESC);
