-- name: ListSites :many
SELECT s.id, s.feed_url, s.title, s.last_error, s.last_item_at, s.last_fetched_at,
       (s.last_fetched_at IS NULL)::boolean AS pending,
       (s.icon IS NOT NULL)::boolean AS has_icon,
       (SELECT count(*) FROM articles a WHERE a.site_id = s.id AND a.read_at IS NULL AND NOT a.skipped)::bigint AS unread,
       ARRAY(SELECT t.tag FROM site_tags t WHERE t.site_id = s.id ORDER BY t.tag)::text[] AS tags
FROM sites s
WHERE s.deleted_at IS NULL
ORDER BY unread DESC, lower(s.title);

-- name: GetSite :one
SELECT id, feed_url, title,
       (icon_checked_at IS NULL OR icon_checked_at < now() - interval '30 days')::boolean AS needs_icon
FROM sites WHERE id = $1 AND deleted_at IS NULL;

-- name: ListFeeds :many
SELECT id, feed_url, title,
       (icon_checked_at IS NULL OR icon_checked_at < now() - interval '30 days')::boolean AS needs_icon
FROM sites WHERE deleted_at IS NULL ORDER BY last_fetched_at NULLS FIRST;

-- name: UpsertSite :one
INSERT INTO sites (feed_url, title, read_on_first_fetch) VALUES ($1, $2, $3)
ON CONFLICT (feed_url) DO UPDATE SET deleted_at = NULL
RETURNING id;

-- name: SoftDeleteSite :execrows
UPDATE sites SET deleted_at = now() WHERE id = $1 AND deleted_at IS NULL;

-- name: RestoreSite :execrows
UPDATE sites SET deleted_at = NULL WHERE id = $1;

-- name: RecordFetch :exec
UPDATE sites
SET last_fetched_at = now(),
    last_error = @last_error,
    -- A failed fetch keeps the flag for the next attempt.
    read_on_first_fetch = read_on_first_fetch AND @last_error <> '',
    -- An undated article keeps the date it was first seen, so a silent feed does age.
    last_item_at = COALESCE((SELECT max(a.published_at) FROM articles a WHERE a.site_id = sites.id), last_item_at)
WHERE sites.id = @id;

-- name: ClearTags :exec
DELETE FROM site_tags WHERE site_id = $1;

-- name: AddTag :exec
INSERT INTO site_tags (site_id, tag) VALUES ($1, $2) ON CONFLICT DO NOTHING;

-- name: GetIcon :one
SELECT icon, icon_type FROM sites WHERE id = $1 AND icon IS NOT NULL;

-- name: SaveIcon :exec
UPDATE sites SET icon = COALESCE(sqlc.narg('icon'), icon),
    icon_type = CASE WHEN sqlc.narg('icon')::bytea IS NULL THEN icon_type ELSE @icon_type::text END,
    icon_checked_at = now()
WHERE id = @id;
