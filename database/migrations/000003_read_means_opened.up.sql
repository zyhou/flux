-- read_at now means "opened here". Articles dismissed without being opened (imported backlog,
-- "mark as read") are only flagged, so that the stats never count them.
ALTER TABLE articles RENAME COLUMN auto_read TO skipped;
DROP INDEX articles_unread_idx;
CREATE INDEX articles_unread_idx ON articles (site_id) WHERE read_at IS NULL AND NOT skipped;
