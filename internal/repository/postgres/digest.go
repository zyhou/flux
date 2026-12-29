package postgres

import (
	"context"
	"time"

	"github.com/jackc/pgx/v5/pgtype"
)

// DigestCounts returns the unread articles of the subscribed sites, and how many of them arrived after since.
func (r *Repo) DigestCounts(ctx context.Context, since time.Time) (unread, fresh int64, err error) {
	row, err := r.q.CountDigest(ctx, timestamp(since))
	return row.Unread, row.Fresh, err
}

// ClaimDigest records the digest of a calendar day. It reports false when that day was already taken.
func (r *Repo) ClaimDigest(ctx context.Context, day time.Time) (bool, error) {
	y, m, d := day.Date()
	n, err := r.q.ClaimDigest(ctx, pgtype.Date{Time: time.Date(y, m, d, 0, 0, 0, 0, time.UTC), Valid: true})
	return n == 1, err
}
