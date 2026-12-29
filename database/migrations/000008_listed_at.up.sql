-- Where an article sits in the lists: when it arrived, for one that is news, else its publication date.
ALTER TABLE articles ADD COLUMN listed_at timestamptz;
UPDATE articles a SET listed_at = CASE
    -- Arrived after the site's first batch, and recent: that is news.
    WHEN a.fetched_at > first.at + interval '1 minute' AND a.published_at > a.fetched_at - interval '48 hours'
        THEN a.fetched_at
    ELSE a.published_at END
FROM (SELECT site_id, min(fetched_at) AS at FROM articles GROUP BY site_id) first
WHERE first.site_id = a.site_id;
ALTER TABLE articles ALTER COLUMN listed_at SET NOT NULL;
DROP INDEX articles_feed_idx;
DROP INDEX articles_site_idx;
CREATE INDEX articles_feed_idx ON articles (listed_at DESC, id DESC);
CREATE INDEX articles_site_idx ON articles (site_id, listed_at DESC, id DESC);
