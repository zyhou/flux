// Package postgres stores sites and articles.
package postgres

import (
	"context"
	"errors"
	"slices"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"

	"flux/database/sqlc/db"
	"flux/internal/feed"
	"flux/internal/model"
)

type Repo struct {
	pool *pgxpool.Pool
	q    *db.Queries
}

func New(pool *pgxpool.Pool) *Repo { return &Repo{pool: pool, q: db.New(pool)} }

func (r *Repo) Ping(ctx context.Context) error { return r.pool.Ping(ctx) }

func (r *Repo) ListSites(ctx context.Context) ([]model.Site, error) {
	rows, err := r.q.ListSites(ctx)
	if err != nil {
		return nil, err
	}
	out := make([]model.Site, 0, len(rows))
	for _, s := range rows {
		site := model.Site{ID: s.ID, FeedURL: s.FeedUrl, Title: s.Title, Tags: s.Tags, Unread: s.Unread, LastError: s.LastError, Pending: s.Pending, HasIcon: s.HasIcon}
		if s.LastFetchedAt.Valid {
			site.LastFetchedAt = &s.LastFetchedAt.Time
		}
		if s.LastItemAt.Valid {
			site.LastItemAt = &s.LastItemAt.Time
		}
		out = append(out, site)
	}
	return out, nil
}

func (r *Repo) GetSite(ctx context.Context, id int64) (model.Site, error) {
	s, err := r.q.GetSite(ctx, id)
	if errors.Is(err, pgx.ErrNoRows) {
		return model.Site{}, model.ErrNotFound
	}
	return model.Site{ID: s.ID, FeedURL: s.FeedUrl, Title: s.Title, NeedsIcon: s.NeedsIcon}, err
}

func (r *Repo) ListFeeds(ctx context.Context) ([]model.Site, error) {
	rows, err := r.q.ListFeeds(ctx)
	if err != nil {
		return nil, err
	}
	out := make([]model.Site, 0, len(rows))
	for _, s := range rows {
		out = append(out, model.Site{ID: s.ID, FeedURL: s.FeedUrl, Title: s.Title, NeedsIcon: s.NeedsIcon})
	}
	return out, nil
}

// Icon returns the stored favicon of a site and its content type.
func (r *Repo) Icon(ctx context.Context, id int64) ([]byte, string, error) {
	row, err := r.q.GetIcon(ctx, id)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, "", model.ErrNotFound
	}
	return row.Icon, row.IconType, err
}

// SaveIcon records that the icon was looked for; empty data keeps the stored one.
func (r *Repo) SaveIcon(ctx context.Context, id int64, data []byte, contentType string) error {
	return r.q.SaveIcon(ctx, db.SaveIconParams{ID: id, Icon: data, IconType: contentType})
}

// AddSite inserts a site, or brings a deleted one back, and adds the tags. With readOnFirstFetch,
// the articles of a new site's first successful fetch arrive read; an existing site is left as is.
func (r *Repo) AddSite(ctx context.Context, feedURL, title string, tags []string, readOnFirstFetch bool) (int64, error) {
	var id int64
	err := pgx.BeginFunc(ctx, r.pool, func(tx pgx.Tx) error {
		q := r.q.WithTx(tx)
		var err error
		if id, err = q.UpsertSite(ctx, db.UpsertSiteParams{FeedUrl: feedURL, Title: title, ReadOnFirstFetch: readOnFirstFetch}); err != nil {
			return err
		}
		return addTags(ctx, q, id, tags)
	})
	return id, err
}

func (r *Repo) SetTags(ctx context.Context, id int64, tags []string) error {
	return pgx.BeginFunc(ctx, r.pool, func(tx pgx.Tx) error {
		q := r.q.WithTx(tx)
		if err := q.ClearTags(ctx, id); err != nil {
			return err
		}
		return addTags(ctx, q, id, tags)
	})
}

func addTags(ctx context.Context, q *db.Queries, id int64, tags []string) error {
	for _, t := range tags {
		if err := q.AddTag(ctx, db.AddTagParams{SiteID: id, Tag: t}); err != nil {
			return err
		}
	}
	return nil
}

func (r *Repo) DeleteSite(ctx context.Context, id int64) error {
	return affected(r.q.SoftDeleteSite(ctx, id))
}

func (r *Repo) RestoreSite(ctx context.Context, id int64) error {
	return affected(r.q.RestoreSite(ctx, id))
}

// SaveFetch stores the items of a fetched feed, or the error that stopped the fetch.
func (r *Repo) SaveFetch(ctx context.Context, siteID int64, items []feed.Item, fetchErr string) error {
	// Feeds list the newest first: inserting backwards gives it the highest id, which breaks date ties.
	for _, it := range slices.Backward(items) {
		err := r.q.UpsertArticle(ctx, db.UpsertArticleParams{
			SiteID: siteID, Guid: it.GUID, Url: it.URL, Title: it.Title, Excerpt: it.Excerpt,
			PublishedAt: timestamp(it.Published), Dated: it.Dated,
		})
		if err != nil {
			return err
		}
	}
	return r.q.RecordFetch(ctx, db.RecordFetchParams{ID: siteID, LastError: fetchErr})
}

func (r *Repo) ListArticles(ctx context.Context, f model.Filter, after *model.Cursor, limit int) ([]model.Article, error) {
	p := db.ListArticlesParams{
		SiteID: pgtype.Int8{Int64: f.SiteID, Valid: f.SiteID != 0},
		Tag:    text(f.Tag), Search: text(f.Search), UnreadOnly: f.UnreadOnly,
		PageSize: int32(limit),
	}
	if after != nil {
		p.CursorAt = timestamp(after.At)
		p.CursorID = pgtype.Int8{Int64: after.ID, Valid: true}
	}
	rows, err := r.q.ListArticles(ctx, p)
	if err != nil {
		return nil, err
	}
	out := make([]model.Article, 0, len(rows))
	for _, a := range rows {
		out = append(out, model.Article{
			ID: a.ID, SiteID: a.SiteID, SiteTitle: a.SiteTitle, URL: a.Url, Title: a.Title,
			Excerpt: a.Excerpt, PublishedAt: a.PublishedAt.Time, ListedAt: a.ListedAt.Time, Read: a.IsRead, Tags: a.Tags,
		})
	}
	return out, nil
}

// SetRead marks an article read or unread. opened says the user opened it, which is what the stats count.
func (r *Repo) SetRead(ctx context.Context, id int64, read, opened bool) error {
	return affected(r.q.SetRead(ctx, db.SetReadParams{ID: id, IsRead: read, Opened: opened}))
}

// ReadTimes returns when each opened article was first opened, oldest first, including those of deleted sites.
func (r *Repo) ReadTimes(ctx context.Context) ([]time.Time, error) {
	rows, err := r.q.ListReadTimes(ctx)
	if err != nil {
		return nil, err
	}
	out := make([]time.Time, 0, len(rows))
	for _, at := range rows {
		out = append(out, at.Time)
	}
	return out, nil
}

func (r *Repo) MarkAllRead(ctx context.Context, f model.Filter) (int64, error) {
	return r.q.MarkAllRead(ctx, db.MarkAllReadParams{
		SiteID: pgtype.Int8{Int64: f.SiteID, Valid: f.SiteID != 0},
		Tag:    text(f.Tag), Search: text(f.Search), Before: timestamp(f.Before),
	})
}

func affected(n int64, err error) error {
	if err == nil && n == 0 {
		return model.ErrNotFound
	}
	return err
}

func text(s string) pgtype.Text { return pgtype.Text{String: s, Valid: s != ""} }

func timestamp(t time.Time) pgtype.Timestamptz {
	return pgtype.Timestamptz{Time: t, Valid: !t.IsZero()}
}
