-- name: ListArticles :many
SELECT a.id, a.site_id, s.title AS site_title, a.url, a.title, a.excerpt, a.published_at, a.listed_at,
       (a.read_at IS NOT NULL OR a.skipped)::boolean AS is_read,
       ARRAY(SELECT t.tag FROM site_tags t WHERE t.site_id = s.id ORDER BY t.tag)::text[] AS tags
FROM articles a
JOIN sites s ON s.id = a.site_id AND s.deleted_at IS NULL
WHERE (sqlc.narg('site_id')::bigint IS NULL OR a.site_id = sqlc.narg('site_id'))
  AND (sqlc.narg('tag')::text IS NULL OR EXISTS (SELECT 1 FROM site_tags t WHERE t.site_id = a.site_id AND t.tag = sqlc.narg('tag')))
  AND (sqlc.narg('search')::text IS NULL OR strpos(lower(a.title || ' ' || a.excerpt), lower(sqlc.narg('search'))) > 0)
  AND (NOT @unread_only::boolean OR (a.read_at IS NULL AND NOT a.skipped))
  AND (sqlc.narg('cursor_at')::timestamptz IS NULL
       OR (a.listed_at, a.id) < (sqlc.narg('cursor_at'), sqlc.narg('cursor_id')::bigint))
ORDER BY a.listed_at DESC, a.id DESC
LIMIT @page_size;

-- name: SetRead :execrows
-- Only opening dates an article. Marking it read without opening it merely flags it.
UPDATE articles SET
    read_at = CASE WHEN NOT @is_read::boolean THEN NULL
                   WHEN @opened::boolean THEN COALESCE(read_at, now())
                   ELSE read_at END,
    skipped = @is_read::boolean AND NOT @opened::boolean AND read_at IS NULL
WHERE id = @id;

-- name: ListReadTimes :many
SELECT read_at FROM articles WHERE read_at IS NOT NULL ORDER BY read_at, id;

-- name: MarkAllRead :execrows
UPDATE articles a SET skipped = true
FROM sites s
WHERE s.id = a.site_id AND s.deleted_at IS NULL AND a.read_at IS NULL AND NOT a.skipped
  -- What arrived after the user's screen was loaded has not been seen.
  AND (sqlc.narg('before')::timestamptz IS NULL OR a.fetched_at <= sqlc.narg('before'))
  AND (sqlc.narg('site_id')::bigint IS NULL OR a.site_id = sqlc.narg('site_id'))
  AND (sqlc.narg('tag')::text IS NULL OR EXISTS (SELECT 1 FROM site_tags t WHERE t.site_id = a.site_id AND t.tag = sqlc.narg('tag')))
  AND (sqlc.narg('search')::text IS NULL OR strpos(lower(a.title || ' ' || a.excerpt), lower(sqlc.narg('search'))) > 0);

-- name: UpsertArticle :exec
-- Feeds often date an article by the day only, or publish it well after its date: a recent one that
-- appears after the site's first batch is listed when it arrives. last_item_at is null during that batch.
INSERT INTO articles (site_id, guid, url, title, excerpt, published_at, listed_at, skipped)
SELECT s.id, @guid::text, @url::text, @title::text, @excerpt::text, @published_at::timestamptz,
       CASE WHEN s.last_item_at IS NOT NULL AND @published_at::timestamptz > now() - interval '48 hours'
            THEN now() ELSE @published_at::timestamptz END,
       s.read_on_first_fetch
FROM sites s WHERE s.id = @site_id
ON CONFLICT (site_id, guid) DO UPDATE SET url = excluded.url, title = excluded.title, excerpt = excluded.excerpt,
    -- A date from the feed replaces the one stored; a fetch time never does.
    published_at = CASE WHEN @dated::boolean THEN excluded.published_at ELSE articles.published_at END,
    listed_at = CASE WHEN @dated::boolean AND articles.listed_at = articles.published_at
                     THEN excluded.published_at ELSE articles.listed_at END;
