package postgres

import (
	"context"
	"errors"
	"fmt"
	"net/url"
	"os"
	"slices"
	"testing"
	"time"

	"github.com/golang-migrate/migrate/v4"
	_ "github.com/golang-migrate/migrate/v4/database/pgx/v5"
	"github.com/golang-migrate/migrate/v4/source/iofs"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"flux/database/migrations"
	"flux/internal/feed"
	"flux/internal/model"
)

// newRepo gives each test its own migrated database, dropped afterwards.
// TEST_DATABASE_URL must point at a server where the user may create databases.
func newRepo(t *testing.T) *Repo {
	t.Helper()
	base := os.Getenv("TEST_DATABASE_URL")
	if base == "" {
		t.Skip("TEST_DATABASE_URL not set")
	}
	ctx := context.Background()
	admin, err := pgx.Connect(ctx, base)
	if err != nil {
		t.Fatal(err)
	}
	name := fmt.Sprintf("flux_test_%d", time.Now().UnixNano())
	if _, err := admin.Exec(ctx, "CREATE DATABASE "+name); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		_, _ = admin.Exec(ctx, "DROP DATABASE "+name+" WITH (FORCE)")
		_ = admin.Close(ctx)
	})

	u, err := url.Parse(base)
	if err != nil {
		t.Fatal(err)
	}
	u.Path = "/" + name
	dsn := u.String()

	source, err := iofs.New(migrations.FS, ".")
	if err != nil {
		t.Fatal(err)
	}
	u.Scheme = "pgx5"
	m, err := migrate.NewWithSourceInstance("iofs", source, u.String())
	if err != nil {
		t.Fatal(err)
	}
	if err := m.Up(); err != nil {
		t.Fatal(err)
	}
	_, _ = m.Close()

	pool, err := pgxpool.New(ctx, dsn)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(pool.Close)
	return New(pool)
}

func add(t *testing.T, r *Repo, title string, items int, tags ...string) int64 {
	t.Helper()
	id, err := r.AddSite(t.Context(), "https://example.com/"+title, title, tags, false)
	if err != nil {
		t.Fatal(err)
	}
	at := time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC)
	list := []feed.Item{}
	for i := range items {
		// Pairs share a date, so that paging has to break ties on the id.
		list = append(list, feed.Item{
			GUID: fmt.Sprint(i), URL: "https://example.com", Title: fmt.Sprintf("%s %d", title, i),
			Published: at.Add(time.Duration(i/2) * time.Hour),
		})
	}
	if err := r.SaveFetch(t.Context(), id, list, ""); err != nil {
		t.Fatal(err)
	}
	return id
}

func list(t *testing.T, r *Repo, f model.Filter, after *model.Cursor, limit int) []model.Article {
	t.Helper()
	out, err := r.ListArticles(t.Context(), f, after, limit)
	if err != nil {
		t.Fatal(err)
	}
	return out
}

func TestSitesOrderedByUnreadThenTitle(t *testing.T) {
	r := newRepo(t)
	add(t, r, "beta", 1)
	add(t, r, "Alpha", 1)
	add(t, r, "zulu", 3, "go")
	add(t, r, "beta", 1) // fetching again must not duplicate
	sites, err := r.ListSites(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	got := []string{}
	for _, s := range sites {
		got = append(got, fmt.Sprintf("%s:%d", s.Title, s.Unread))
	}
	if want := []string{"zulu:3", "Alpha:1", "beta:1"}; !slices.Equal(got, want) {
		t.Errorf("got %v, want %v", got, want)
	}
}

func TestPagingAndFilters(t *testing.T) {
	r := newRepo(t)
	a := add(t, r, "a", 5, "go")
	add(t, r, "b", 4)

	seen := map[int64]bool{}
	var after *model.Cursor
	for {
		page := list(t, r, model.Filter{}, after, 2)
		if len(page) == 0 {
			break
		}
		for _, art := range page {
			if seen[art.ID] {
				t.Fatalf("article %d returned twice", art.ID)
			}
			seen[art.ID] = true
		}
		last := page[len(page)-1]
		after = &model.Cursor{At: last.PublishedAt, ID: last.ID}
	}
	if len(seen) != 9 {
		t.Errorf("saw %d articles, want 9", len(seen))
	}

	for name, tc := range map[string]struct {
		f    model.Filter
		want int
	}{
		"site":   {model.Filter{SiteID: a}, 5},
		"tag":    {model.Filter{Tag: "go"}, 5},
		"search": {model.Filter{Search: "B 1"}, 1},
	} {
		if got := len(list(t, r, tc.f, nil, 100)); got != tc.want {
			t.Errorf("%s: got %d, want %d", name, got, tc.want)
		}
	}
}

func TestReadState(t *testing.T) {
	r := newRepo(t)
	a := add(t, r, "a", 3)
	add(t, r, "b", 2)

	first := list(t, r, model.Filter{SiteID: a}, nil, 1)[0]
	if err := r.SetRead(t.Context(), first.ID, true, true); err != nil {
		t.Fatal(err)
	}
	if got := len(list(t, r, model.Filter{UnreadOnly: true}, nil, 100)); got != 4 {
		t.Errorf("unread = %d, want 4", got)
	}
	if n, err := r.MarkAllRead(t.Context(), model.Filter{SiteID: a, Before: time.Now().Add(-time.Hour)}); err != nil || n != 0 {
		t.Fatalf("mark all before the fetch = %d, %v", n, err)
	}
	if n, err := r.MarkAllRead(t.Context(), model.Filter{SiteID: a}); err != nil || n != 2 {
		t.Errorf("marked %d, err = %v", n, err)
	}
	times, err := r.ReadTimes(t.Context())
	if err != nil || len(times) != 1 {
		t.Fatalf("read times = %v, err = %v", times, err)
	}
	if err := r.SetRead(t.Context(), first.ID, true, true); err != nil {
		t.Fatal(err)
	}
	if again, _ := r.ReadTimes(t.Context()); !slices.Equal(again, times) {
		t.Errorf("reading again moved the date: %v, want %v", again, times)
	}
	if err := r.SetRead(t.Context(), 999, true, true); !errors.Is(err, model.ErrNotFound) {
		t.Errorf("got %v, want ErrNotFound", err)
	}
}

func TestDeleteAndRestore(t *testing.T) {
	r := newRepo(t)
	id := add(t, r, "a", 2)
	if err := r.DeleteSite(t.Context(), id); err != nil {
		t.Fatal(err)
	}
	if got := len(list(t, r, model.Filter{}, nil, 100)); got != 0 {
		t.Errorf("deleted site still shows %d articles", got)
	}
	if _, err := r.GetSite(t.Context(), id); !errors.Is(err, model.ErrNotFound) {
		t.Errorf("got %v, want ErrNotFound", err)
	}
	if err := r.RestoreSite(t.Context(), id); err != nil {
		t.Fatal(err)
	}
	if got := len(list(t, r, model.Filter{}, nil, 100)); got != 2 {
		t.Errorf("restored site shows %d articles, want 2", got)
	}
}

func TestImportedArticlesArriveRead(t *testing.T) {
	r := newRepo(t)
	id, err := r.AddSite(t.Context(), "https://example.com/imported", "imported", nil, true)
	if err != nil {
		t.Fatal(err)
	}
	save := func(fetchErr string, guids ...string) {
		t.Helper()
		items := []feed.Item{}
		for _, g := range guids {
			items = append(items, feed.Item{GUID: g, URL: "https://example.com", Title: g, Published: time.Now()})
		}
		if err := r.SaveFetch(t.Context(), id, items, fetchErr); err != nil {
			t.Fatal(err)
		}
	}
	unread := func() int { return len(list(t, r, model.Filter{UnreadOnly: true}, nil, 100)) }
	stats := func() int {
		t.Helper()
		times, err := r.ReadTimes(t.Context())
		if err != nil {
			t.Fatal(err)
		}
		return len(times)
	}

	save("HTTP 500") // a failed first fetch must not use up the flag
	save("", "old")
	if unread() != 0 || stats() != 0 {
		t.Errorf("backlog: unread = %d, stats = %d, want 0 and 0", unread(), stats())
	}
	save("", "old", "new")
	if unread() != 1 {
		t.Errorf("later articles: unread = %d, want 1", unread())
	}

	id2 := int64(0)
	for _, a := range list(t, r, model.Filter{}, nil, 100) {
		if a.Title == "new" {
			id2 = a.ID
		} else {
			// Opening an imported article counts, even though it already showed as read.
			if err := r.SetRead(t.Context(), a.ID, true, true); err != nil {
				t.Fatal(err)
			}
		}
	}
	// Marking read without opening does not.
	if err := r.SetRead(t.Context(), id2, true, false); err != nil {
		t.Fatal(err)
	}
	if unread() != 0 {
		t.Errorf("unread = %d, want 0", unread())
	}
	if stats() != 1 {
		t.Errorf("stats = %d, want 1", stats())
	}
}

func TestIcon(t *testing.T) {
	r := newRepo(t)
	id := add(t, r, "a", 1)
	if _, _, err := r.Icon(t.Context(), id); !errors.Is(err, model.ErrNotFound) {
		t.Errorf("got %v, want ErrNotFound", err)
	}
	if err := r.SaveIcon(t.Context(), id, []byte("png"), "image/png"); err != nil {
		t.Fatal(err)
	}
	if err := r.SaveIcon(t.Context(), id, nil, ""); err != nil { // a later failed lookup keeps it
		t.Fatal(err)
	}
	data, kind, err := r.Icon(t.Context(), id)
	if err != nil || string(data) != "png" || kind != "image/png" {
		t.Errorf("icon = %q %q, err = %v", data, kind, err)
	}
	sites, err := r.ListSites(t.Context())
	if err != nil || !sites[0].HasIcon {
		t.Errorf("sites = %+v, err = %v", sites, err)
	}
}

func TestSitesExposeLastFetch(t *testing.T) {
	r := newRepo(t)
	if _, err := r.AddSite(t.Context(), "https://example.com/never", "never", nil, false); err != nil {
		t.Fatal(err)
	}
	add(t, r, "fetched", 1)
	sites, err := r.ListSites(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	for _, s := range sites {
		if got, want := s.LastFetchedAt != nil, s.Title == "fetched"; got != want {
			t.Errorf("%s: fetched = %v, want %v", s.Title, got, want)
		}
	}
}

func TestDigest(t *testing.T) {
	r := newRepo(t)
	add(t, r, "kept", 2)
	gone := add(t, r, "deleted", 3)
	if err := r.DeleteSite(t.Context(), gone); err != nil {
		t.Fatal(err)
	}
	unread, fresh, err := r.DigestCounts(t.Context(), time.Now().Add(-time.Hour))
	if err != nil || unread != 2 || fresh != 2 {
		t.Errorf("counts = %d, %d, %v; want 2, 2", unread, fresh, err)
	}
	if _, fresh, _ = r.DigestCounts(t.Context(), time.Now().Add(time.Hour)); fresh != 0 {
		t.Errorf("fresh = %d, want 0", fresh)
	}
	day := time.Date(2026, 3, 1, 9, 0, 0, 0, time.UTC)
	for _, want := range []bool{true, false} {
		if got, err := r.ClaimDigest(t.Context(), day); err != nil || got != want {
			t.Errorf("claim = %v, %v; want %v", got, err, want)
		}
	}
}

func TestNewArrivalsLeadTheList(t *testing.T) {
	r := newRepo(t)
	id := add(t, r, "site", 1)
	now := time.Now()
	item := func(guid string, published time.Time) feed.Item {
		return feed.Item{GUID: guid, URL: "https://example.com", Title: guid, Published: published, Dated: true}
	}
	other := add(t, r, "other", 0)
	if err := r.SaveFetch(t.Context(), other, []feed.Item{item("an hour ago", now.Add(-time.Hour))}, ""); err != nil {
		t.Fatal(err)
	}
	// Dated this morning, or long ago, but both only show up now.
	late := []feed.Item{item("day only", now.Add(-15*time.Hour)), item("old", now.Add(-30*24*time.Hour))}
	if err := r.SaveFetch(t.Context(), id, late, ""); err != nil {
		t.Fatal(err)
	}
	got := list(t, r, model.Filter{}, nil, 3)
	if got[0].Title != "day only" || got[1].Title != "an hour ago" {
		t.Errorf("order = %q, %q", got[0].Title, got[1].Title)
	}
	for _, a := range list(t, r, model.Filter{}, nil, 100) {
		if a.Title == "old" && !a.ListedAt.Equal(a.PublishedAt) {
			t.Error("an old entry was listed as new")
		}
	}
}
