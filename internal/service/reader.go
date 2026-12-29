// Package service holds the use cases of the reader.
package service

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/xml"
	"fmt"
	"log/slog"
	"net/url"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"flux/internal/feed"
	"flux/internal/model"

	"golang.org/x/net/html/charset"
)

const (
	pageSize      = 50
	maxTags       = 10
	maxImport     = 1000
	workers       = 8
	inactiveAfter = 365 * 24 * time.Hour
)

type repository interface {
	ListSites(ctx context.Context) ([]model.Site, error)
	GetSite(ctx context.Context, id int64) (model.Site, error)
	ListFeeds(ctx context.Context) ([]model.Site, error)
	AddSite(ctx context.Context, feedURL, title string, tags []string, readOnFirstFetch bool) (int64, error)
	SetTags(ctx context.Context, id int64, tags []string) error
	Icon(ctx context.Context, id int64) ([]byte, string, error)
	SaveIcon(ctx context.Context, id int64, data []byte, contentType string) error
	DeleteSite(ctx context.Context, id int64) error
	RestoreSite(ctx context.Context, id int64) error
	SaveFetch(ctx context.Context, siteID int64, items []feed.Item, fetchErr string) error
	ListArticles(ctx context.Context, f model.Filter, after *model.Cursor, limit int) ([]model.Article, error)
	SetRead(ctx context.Context, id int64, read, opened bool) error
	MarkAllRead(ctx context.Context, f model.Filter) (int64, error)
	ReadTimes(ctx context.Context) ([]time.Time, error)
}

type fetcher interface {
	Fetch(ctx context.Context, url string) (*feed.Feed, error)
	Icon(ctx context.Context, pageURL string) ([]byte, string)
}

type Reader struct {
	repo    repository
	fetcher fetcher
	wake    chan struct{}
}

func New(repo repository, f fetcher) *Reader {
	return &Reader{repo: repo, fetcher: f, wake: make(chan struct{}, 1)}
}

func (s *Reader) Sites(ctx context.Context) ([]model.Site, error) {
	sites, err := s.repo.ListSites(ctx)
	for i, site := range sites {
		stale := site.LastItemAt != nil && time.Since(*site.LastItemAt) > inactiveAfter
		sites[i].Inactive = site.LastError != "" || stale
	}
	return sites, err
}

// Add subscribes to the feed found at url.
func (s *Reader) Add(ctx context.Context, address string, tags []string) (int64, error) {
	f, err := s.fetcher.Fetch(ctx, strings.TrimSpace(address))
	if err != nil {
		return 0, fmt.Errorf("%w: %v", model.ErrInvalid, err)
	}
	id, err := s.repo.AddSite(ctx, f.URL, f.Title, cleanTags(tags), false)
	if err != nil {
		return 0, err
	}
	if err := s.repo.SaveFetch(ctx, id, f.Items, ""); err != nil {
		return id, err
	}
	return id, s.fetchIcon(ctx, id, f.SiteURL, true)
}

func (s *Reader) Icon(ctx context.Context, id int64) ([]byte, string, error) {
	return s.repo.Icon(ctx, id)
}

func (s *Reader) fetchIcon(ctx context.Context, id int64, pageURL string, reachable bool) error {
	data, contentType := s.fetcher.Icon(ctx, pageURL)
	if data == nil && !reachable {
		return nil
	}
	return s.repo.SaveIcon(ctx, id, data, contentType)
}

func (s *Reader) SetTags(ctx context.Context, id int64, tags []string) error {
	if _, err := s.repo.GetSite(ctx, id); err != nil {
		return err
	}
	return s.repo.SetTags(ctx, id, cleanTags(tags))
}

func (s *Reader) Delete(ctx context.Context, id int64) error  { return s.repo.DeleteSite(ctx, id) }
func (s *Reader) Restore(ctx context.Context, id int64) error { return s.repo.RestoreSite(ctx, id) }

func (s *Reader) Refresh(ctx context.Context, id int64) error {
	site, err := s.repo.GetSite(ctx, id)
	if err != nil {
		return err
	}
	return s.refresh(ctx, site)
}

func (s *Reader) refresh(ctx context.Context, site model.Site) error {
	f, err := s.fetcher.Fetch(ctx, site.FeedURL)
	// A site whose feed is broken still has an icon: look next to the feed address.
	page, items, failure := site.FeedURL, []feed.Item(nil), ""
	if err != nil {
		failure = err.Error()
		if u, perr := url.Parse(site.FeedURL); perr == nil {
			page = u.ResolveReference(&url.URL{Path: "/"}).String()
		}
	} else {
		page, items = f.SiteURL, f.Items
	}
	if err := s.repo.SaveFetch(ctx, site.ID, items, failure); err != nil || !site.NeedsIcon {
		return err
	}
	// A failed fetch may be the network: finding no icon then proves nothing.
	return s.fetchIcon(ctx, site.ID, page, failure == "")
}

// Run refreshes every feed now, then at each interval and after each import, until ctx ends.
func (s *Reader) Run(ctx context.Context, interval time.Duration) {
	ticker := time.NewTicker(interval)
	defer ticker.Stop()
	for {
		s.refreshAll(ctx)
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
		case <-s.wake:
		}
	}
}

func (s *Reader) refreshAll(ctx context.Context) {
	sites, err := s.repo.ListFeeds(ctx)
	if err != nil {
		slog.ErrorContext(ctx, "list feeds", "error", err)
		return
	}
	start := time.Now()
	var failed atomic.Int64
	var wg sync.WaitGroup
	slots := make(chan struct{}, workers)
	for _, site := range sites {
		slots <- struct{}{}
		wg.Go(func() {
			defer func() { <-slots }()
			if err := s.refresh(ctx, site); err != nil && ctx.Err() == nil {
				failed.Add(1)
				slog.WarnContext(ctx, "refresh feed", "site", site.ID, "error", err)
			}
		})
	}
	wg.Wait()
	if ctx.Err() == nil {
		slog.InfoContext(ctx, "refresh done", "sites", len(sites), "failed", failed.Load(),
			"duration", time.Since(start).Round(time.Millisecond))
	}
}

// Articles returns one page of articles, newest first.
func (s *Reader) Articles(ctx context.Context, f model.Filter, cursor string) (model.Page, error) {
	after, err := decodeCursor(cursor)
	if err != nil {
		return model.Page{}, err
	}
	items, err := s.repo.ListArticles(ctx, f, after, pageSize+1)
	if err != nil {
		return model.Page{}, err
	}
	page := model.Page{Items: items}
	if len(items) > pageSize {
		page.Items = items[:pageSize]
		page.NextCursor = encodeCursor(items[pageSize-1])
	}
	return page, nil
}

func (s *Reader) SetRead(ctx context.Context, id int64, read, opened bool) error {
	return s.repo.SetRead(ctx, id, read || opened, opened)
}

func (s *Reader) MarkAllRead(ctx context.Context, f model.Filter) (int64, error) {
	return s.repo.MarkAllRead(ctx, f)
}

// ReadTimes returns when each opened article was first opened; the front end groups them in its own time zone.
func (s *Reader) ReadTimes(ctx context.Context) ([]time.Time, error) {
	return s.repo.ReadTimes(ctx)
}

func encodeCursor(a model.Article) string {
	return base64.RawURLEncoding.EncodeToString(fmt.Appendf(nil, "%d:%d", a.ListedAt.UnixMicro(), a.ID))
}

func decodeCursor(c string) (*model.Cursor, error) {
	if c == "" {
		return nil, nil
	}
	raw, err := base64.RawURLEncoding.DecodeString(c)
	at, id, ok := strings.Cut(string(raw), ":")
	micro, errAt := strconv.ParseInt(at, 10, 64)
	n, errID := strconv.ParseInt(id, 10, 64)
	if err != nil || !ok || errAt != nil || errID != nil {
		return nil, fmt.Errorf("%w: cursor", model.ErrInvalid)
	}
	return &model.Cursor{At: time.UnixMicro(micro), ID: n}, nil
}

func cleanTags(in []string) []string {
	seen := map[string]bool{}
	out := []string{}
	for _, t := range in {
		t = strings.ToLower(strings.TrimSpace(t))
		if t != "" && len(t) <= 40 && !seen[t] && len(out) < maxTags {
			seen[t] = true
			out = append(out, t)
		}
	}
	return out
}

type outline struct {
	Text     string    `xml:"text,attr"`
	Type     string    `xml:"type,attr,omitempty"`
	XMLURL   string    `xml:"xmlUrl,attr,omitempty"`
	Outlines []outline `xml:"outline,omitempty"`
}

type opml struct {
	XMLName xml.Name  `xml:"opml"`
	Version string    `xml:"version,attr"`
	Body    []outline `xml:"body>outline"`
}

// Import subscribes to every feed of an OPML document; folder names become tags.
// The feeds are fetched in the background, and what they already hold arrives read.
func (s *Reader) Import(ctx context.Context, data []byte) (int, error) {
	var doc opml
	dec := xml.NewDecoder(bytes.NewReader(data))
	dec.CharsetReader = charset.NewReaderLabel
	if err := dec.Decode(&doc); err != nil {
		return 0, fmt.Errorf("%w: not an OPML file", model.ErrInvalid)
	}
	n := 0
	var walk func(list []outline, tags []string) error
	walk = func(list []outline, tags []string) error {
		for _, o := range list {
			if o.XMLURL == "" {
				if err := walk(o.Outlines, append(tags, o.Text)); err != nil {
					return err
				}
				continue
			}
			if !feed.IsWeb(o.XMLURL) || n >= maxImport {
				continue
			}
			title := o.Text
			if title == "" {
				title = o.XMLURL
			}
			if _, err := s.repo.AddSite(ctx, o.XMLURL, title, cleanTags(tags), true); err != nil {
				return err
			}
			n++
		}
		return nil
	}
	if err := walk(doc.Body, nil); err != nil {
		return n, err
	}
	select {
	case s.wake <- struct{}{}:
	default:
	}
	return n, nil
}

// Export writes the subscriptions as OPML, one folder per first tag.
func (s *Reader) Export(ctx context.Context) ([]byte, error) {
	sites, err := s.repo.ListSites(ctx)
	if err != nil {
		return nil, err
	}
	doc := opml{Version: "2.0"}
	folders := map[string]int{}
	for _, site := range sites {
		o := outline{Text: site.Title, Type: "rss", XMLURL: site.FeedURL}
		if len(site.Tags) == 0 {
			doc.Body = append(doc.Body, o)
			continue
		}
		i, ok := folders[site.Tags[0]]
		if !ok {
			i = len(doc.Body)
			folders[site.Tags[0]] = i
			doc.Body = append(doc.Body, outline{Text: site.Tags[0]})
		}
		doc.Body[i].Outlines = append(doc.Body[i].Outlines, o)
	}
	out, err := xml.MarshalIndent(doc, "", "  ")
	return append([]byte(xml.Header), out...), err
}
