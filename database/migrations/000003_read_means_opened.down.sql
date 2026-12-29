DROP INDEX articles_unread_idx;
CREATE INDEX articles_unread_idx ON articles (site_id) WHERE read_at IS NULL;
ALTER TABLE articles RENAME COLUMN skipped TO auto_read;
