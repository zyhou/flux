-- name: CountDigest :one
SELECT count(*)::bigint AS unread, (count(*) FILTER (WHERE a.fetched_at > @since))::bigint AS fresh
FROM articles a
JOIN sites s ON s.id = a.site_id AND s.deleted_at IS NULL
WHERE a.read_at IS NULL AND NOT a.skipped;

-- name: ClaimDigest :execrows
INSERT INTO digests (day) VALUES (@day) ON CONFLICT DO NOTHING;
