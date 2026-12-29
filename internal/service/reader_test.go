package service

import (
	"context"
	"errors"
	"slices"
	"strings"
	"testing"
	"time"

	"flux/internal/feed"
	"flux/internal/model"
)

// fakeRepo implements what the tests use; any other call panics on the nil interface.
type fakeRepo struct {
	repository
	sites    []model.Site
	articles []model.Article
	added    []model.Site
	readOnce []bool
	fetchErr string
}

func (r *fakeRepo) ListSites(context.Context) ([]model.Site, error) { return r.sites, nil }

func (r *fakeRepo) GetSite(context.Context, int64) (model.Site, error) {
	return model.Site{ID: 1, FeedURL: "https://example.com/feed"}, nil
}

func (r *fakeRepo) AddSite(_ context.Context, url, title string, tags []string, readOnce bool) (int64, error) {
	r.readOnce = append(r.readOnce, readOnce)
	r.added = append(r.added, model.Site{FeedURL: url, Title: title, Tags: tags})
	return int64(len(r.added)), nil
}

func (r *fakeRepo) SaveFetch(_ context.Context, _ int64, items []feed.Item, fetchErr string) error {
	r.fetchErr = fetchErr
	return nil
}

func (r *fakeRepo) SaveIcon(context.Context, int64, []byte, string) error { return nil }

func (r *fakeRepo) ListArticles(_ context.Context, _ model.Filter, _ *model.Cursor, limit int) ([]model.Article, error) {
	return r.articles[:min(limit, len(r.articles))], nil
}

type fakeFetcher struct{ err error }

func (fakeFetcher) Icon(context.Context, string) ([]byte, string) { return nil, "" }

func (f fakeFetcher) Fetch(_ context.Context, url string) (*feed.Feed, error) {
	return &feed.Feed{URL: url, Title: "Titre"}, f.err
}

func TestSitesFlagsInactive(t *testing.T) {
	recent, old := time.Now(), time.Now().Add(-2*inactiveAfter)
	repo := &fakeRepo{sites: []model.Site{{LastItemAt: &recent}, {LastItemAt: &old}, {LastError: "HTTP 404"}, {}}}
	sites, err := New(repo, fakeFetcher{}).Sites(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	for i, want := range []bool{false, true, true, false} {
		if sites[i].Inactive != want {
			t.Errorf("site %d: inactive = %v, want %v", i, sites[i].Inactive, want)
		}
	}
}

func TestAdd(t *testing.T) {
	repo := &fakeRepo{}
	if _, err := New(repo, fakeFetcher{}).Add(t.Context(), " https://example.com/feed ", []string{" Go", "go", ""}); err != nil {
		t.Fatal(err)
	}
	got := repo.added[0]
	if got.FeedURL != "https://example.com/feed" || !slices.Equal(got.Tags, []string{"go"}) {
		t.Errorf("added %+v", got)
	}
	if repo.readOnce[0] {
		t.Error("a feed added by address must arrive unread")
	}

	_, err := New(repo, fakeFetcher{err: errors.New("boom")}).Add(t.Context(), "https://example.com", nil)
	if !errors.Is(err, model.ErrInvalid) {
		t.Errorf("got %v, want ErrInvalid", err)
	}
}

func TestRefreshRecordsFetchError(t *testing.T) {
	repo := &fakeRepo{}
	if err := New(repo, fakeFetcher{err: errors.New("HTTP 500")}).Refresh(t.Context(), 1); err != nil {
		t.Fatal(err)
	}
	if repo.fetchErr != "HTTP 500" {
		t.Errorf("recorded %q", repo.fetchErr)
	}
}

func TestArticlesPages(t *testing.T) {
	repo := &fakeRepo{}
	for i := range pageSize + 1 {
		repo.articles = append(repo.articles, model.Article{ID: int64(i + 1), PublishedAt: time.UnixMicro(int64(1000 - i))})
	}
	s := New(repo, fakeFetcher{})
	page, err := s.Articles(t.Context(), model.Filter{}, "")
	if err != nil {
		t.Fatal(err)
	}
	after, err := decodeCursor(page.NextCursor)
	if err != nil || len(page.Items) != pageSize || after.ID != pageSize {
		t.Fatalf("items = %d, cursor = %+v, err = %v", len(page.Items), after, err)
	}

	repo.articles = repo.articles[:pageSize]
	if page, _ = s.Articles(t.Context(), model.Filter{}, ""); page.NextCursor != "" {
		t.Error("a full last page must not have a next cursor")
	}
	if _, err := s.Articles(t.Context(), model.Filter{}, "nonsense"); !errors.Is(err, model.ErrInvalid) {
		t.Errorf("bad cursor: got %v, want ErrInvalid", err)
	}
}

func TestImportAndExport(t *testing.T) {
	const doc = `<opml version="2.0"><body>
		<outline text="Tech"><outline text="Go" type="rss" xmlUrl="https://go.dev/blog/feed.atom"/></outline>
		<outline type="rss" xmlUrl="https://example.com/feed"/>
		<outline text="Local" xmlUrl="file:///etc/passwd"/>
	</body></opml>`
	repo := &fakeRepo{}
	s := New(repo, fakeFetcher{})
	n, err := s.Import(t.Context(), []byte(doc))
	if err != nil || n != 2 {
		t.Fatalf("imported %d, err = %v", n, err)
	}
	if !slices.Equal(repo.added[0].Tags, []string{"tech"}) || repo.added[1].Title != "https://example.com/feed" {
		t.Errorf("added %+v", repo.added)
	}
	if !slices.Equal(repo.readOnce, []bool{true, true}) {
		t.Errorf("imported feeds must arrive read, got %v", repo.readOnce)
	}
	if _, err := s.Import(t.Context(), []byte("not xml")); !errors.Is(err, model.ErrInvalid) {
		t.Errorf("got %v, want ErrInvalid", err)
	}

	repo.sites, repo.added = repo.added, nil
	out, err := s.Export(t.Context())
	if err != nil || !strings.Contains(string(out), `text="tech"`) {
		t.Fatalf("export: %v\n%s", err, out)
	}
	if n, err = s.Import(t.Context(), out); err != nil || n != 2 {
		t.Fatalf("reimported %d, err = %v", n, err)
	}
}
