// Package feed downloads and parses RSS and Atom feeds.
package feed

import (
	"bytes"
	"context"
	"crypto/sha256"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/netip"
	"net/url"
	"slices"
	"strings"
	"syscall"
	"time"

	"github.com/mmcdole/gofeed"
	"golang.org/x/net/html"
)

const (
	maxBytes   = 10 << 20
	maxItems   = 100
	maxExcerpt = 200
	maxGUID    = 1000
)

type Item struct {
	GUID, URL, Title, Excerpt string
	Published                 time.Time
	// Dated is false when the feed gave no usable date and Published is the fetch time.
	Dated bool
}

type Feed struct {
	URL, Title string
	// SiteURL is the web page the feed belongs to.
	SiteURL string
	Items   []Item
}

type Fetcher struct{ client *http.Client }

// NewFetcher returns a fetcher. Unless allowPrivate is set, it refuses to connect to
// non-public addresses, so that a feed URL cannot reach the local network.
func NewFetcher(allowPrivate bool) *Fetcher {
	dialer := &net.Dialer{Timeout: 10 * time.Second}
	if !allowPrivate {
		dialer.Control = func(_, address string, _ syscall.RawConn) error {
			ap, err := netip.ParseAddrPort(address)
			if err != nil {
				return err
			}
			ip := ap.Addr().Unmap()
			if !isPublic(ip) {
				return errors.New("non-public address")
			}
			return nil
		}
	}
	return &Fetcher{client: &http.Client{
		Timeout:   20 * time.Second,
		Transport: &http.Transport{DialContext: dialer.DialContext, TLSHandshakeTimeout: 10 * time.Second},
	}}
}

// Ranges that pass IsGlobalUnicast yet lead to private networks: "this network", carrier NAT
// (also Tailscale and some cloud metadata), benchmarking, NAT64 and 6to4.
var reserved = []netip.Prefix{
	netip.MustParsePrefix("0.0.0.0/8"),
	netip.MustParsePrefix("100.64.0.0/10"),
	netip.MustParsePrefix("198.18.0.0/15"),
	netip.MustParsePrefix("64:ff9b::/96"),
	netip.MustParsePrefix("64:ff9b:1::/48"),
	netip.MustParsePrefix("2002::/16"),
}

func isPublic(ip netip.Addr) bool {
	return ip.IsGlobalUnicast() && !ip.IsPrivate() &&
		!slices.ContainsFunc(reserved, func(p netip.Prefix) bool { return p.Contains(ip) })
}

// Fetch reads the feed at rawURL. When rawURL is an HTML page, it follows the
// feed the page advertises.
func (f *Fetcher) Fetch(ctx context.Context, rawURL string) (*Feed, error) {
	body, final, err := f.get(ctx, rawURL)
	if err != nil {
		return nil, err
	}
	parsed, err := gofeed.NewParser().Parse(bytes.NewReader(body))
	if err != nil {
		link := Discover(body, final)
		if link == "" {
			return nil, errors.New("no feed found at this address")
		}
		if body, final, err = f.get(ctx, link); err != nil {
			return nil, err
		}
		rawURL = link
		if parsed, err = gofeed.NewParser().Parse(bytes.NewReader(body)); err != nil {
			return nil, fmt.Errorf("unreadable feed: %w", err)
		}
	}
	return convert(rawURL, final, parsed), nil
}

func (f *Fetcher) get(ctx context.Context, rawURL string) ([]byte, *url.URL, error) {
	if !IsWeb(rawURL) {
		return nil, nil, errors.New("the address must start with http:// or https://")
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, rawURL, nil)
	if err != nil {
		return nil, nil, err
	}
	req.Header.Set("User-Agent", "flux-reader/1.0")
	res, err := f.client.Do(req)
	if err != nil {
		return nil, nil, fmt.Errorf("download failed: %w", err)
	}
	defer func() { _ = res.Body.Close() }()
	if res.StatusCode != http.StatusOK {
		return nil, nil, fmt.Errorf("HTTP %d", res.StatusCode)
	}
	body, err := io.ReadAll(io.LimitReader(res.Body, maxBytes))
	if err != nil {
		return nil, nil, fmt.Errorf("read interrupted: %w", err)
	}
	return body, res.Request.URL, nil
}

// IsWeb reports whether s is an absolute http or https URL.
func IsWeb(s string) bool {
	u, err := url.Parse(s)
	return err == nil && (u.Scheme == "http" || u.Scheme == "https") && u.Host != ""
}

// links returns the attributes of every <link> tag of an HTML page. Comments and
// scripts are not tags, and as in browsers the first of a repeated attribute wins.
func links(page []byte) []map[string]string {
	var out []map[string]string
	z := html.NewTokenizer(bytes.NewReader(page))
	for {
		switch z.Next() {
		case html.ErrorToken:
			return out
		case html.StartTagToken, html.SelfClosingTagToken:
			t := z.Token()
			switch t.Data {
			case "noscript":
				// Its links count: we run no scripts.
				z.NextIsNotRawText()
			case "link":
				a := map[string]string{}
				for _, at := range t.Attr {
					if _, ok := a[at.Key]; !ok {
						a[at.Key] = at.Val
					}
				}
				out = append(out, a)
			}
		}
	}
}

// Discover returns the first feed an HTML page links to, or "".
func Discover(page []byte, base *url.URL) string {
	for _, a := range links(page) {
		kind := strings.ToLower(a["type"])
		if !strings.EqualFold(a["rel"], "alternate") || (kind != "application/rss+xml" && kind != "application/atom+xml") {
			continue
		}
		if ref, err := base.Parse(a["href"]); err == nil {
			return ref.String()
		}
	}
	return ""
}

// excerpt is the text of an HTML fragment: tags and comments separate words, scripts and styles are dropped.
func excerpt(s string) string {
	var out strings.Builder
	z := html.NewTokenizer(strings.NewReader(s))
	hidden := false
	for {
		switch tt := z.Next(); tt {
		case html.ErrorToken:
			return shorten(out.String())
		case html.TextToken:
			if !hidden {
				out.Write(z.Text())
			}
		case html.StartTagToken:
			name, _ := z.TagName()
			if hidden = string(name) == "script" || string(name) == "style"; !hidden {
				z.NextIsNotRawText()
			}
			out.WriteByte(' ')
		default:
			// A self-closed <script/> or <iframe/> must not swallow what follows.
			if tt == html.SelfClosingTagToken {
				z.NextIsNotRawText()
			}
			hidden = false
			out.WriteByte(' ')
		}
	}
}

// title keeps angle brackets that are part of the text ("Using <dialog>"): only inline formatting goes.
func title(s string) string {
	var out strings.Builder
	z := html.NewTokenizer(strings.NewReader(s))
	for {
		switch z.Next() {
		case html.ErrorToken:
			// Raw holds an unfinished tag at the end, such as "a <b": it is text.
			out.Write(z.Raw())
			return shorten(html.UnescapeString(out.String()))
		case html.StartTagToken, html.EndTagToken, html.SelfClosingTagToken:
			// A literal <title> or <script> must not hide the formatting after it.
			z.NextIsNotRawText()
			raw := z.Raw()
			name, _ := z.TagName()
			switch string(name) {
			case "em", "strong", "b", "i", "code", "span", "br", "sup", "sub":
			default:
				out.Write(raw)
			}
		default:
			out.Write(z.Raw())
		}
	}
}

// shorten also drops NUL bytes, which Postgres refuses.
func shorten(s string) string {
	s = strings.Join(strings.Fields(strings.ReplaceAll(s, "\x00", "")), " ")
	if r := []rune(s); len(r) > maxExcerpt {
		return strings.TrimSpace(string(r[:maxExcerpt])) + "…"
	}
	return s
}

// itemLink is where an entry leads. Podcasts often give no link, only the episode itself.
func itemLink(it *gofeed.Item) string {
	if link := strings.TrimSpace(it.Link); link != "" {
		return link
	}
	if IsWeb(it.GUID) {
		return it.GUID
	}
	if len(it.Enclosures) > 0 {
		return strings.TrimSpace(it.Enclosures[0].URL)
	}
	return ""
}

// safeGUID fits a feed's identifier in the unique index, whose entries are limited to about 2.7 kB.
func safeGUID(s string) string {
	s = strings.ReplaceAll(s, "\x00", "")
	if len(s) <= maxGUID {
		return s
	}
	return fmt.Sprintf("sha256:%x", sha256.Sum256([]byte(s)))
}

func publishedAt(it *gofeed.Item, now time.Time) (time.Time, bool) {
	// Year 1 is how some generators (Hugo) write "no date".
	if it.PublishedParsed != nil && !it.PublishedParsed.IsZero() {
		return *it.PublishedParsed, true
	}
	if it.UpdatedParsed != nil && !it.UpdatedParsed.IsZero() {
		return *it.UpdatedParsed, true
	}
	// JavaScript's Date.toString, e.g. "Thu Feb 26 2026 00:00:00 GMT+0000 (Coordinated Universal Time)".
	raw, _, _ := strings.Cut(it.Published, " (")
	if t, err := time.Parse("Mon Jan 2 2006 15:04:05 GMT-0700", strings.TrimSpace(raw)); err == nil && !t.IsZero() {
		return t, true
	}
	return now, false
}

func convert(feedURL string, base *url.URL, in *gofeed.Feed) *Feed {
	out := &Feed{URL: feedURL, Title: strings.TrimSpace(in.Title)}
	if out.Title == "" {
		out.Title = base.Host
	}
	out.SiteURL = base.ResolveReference(&url.URL{Path: "/"}).String()
	if link, err := base.Parse(strings.TrimSpace(in.Link)); err == nil && in.Link != "" && IsWeb(link.String()) {
		out.SiteURL = link.String()
	}
	now := time.Now()
	for _, it := range in.Items {
		href := itemLink(it)
		link, err := base.Parse(href)
		if err != nil || href == "" || !IsWeb(link.String()) {
			continue
		}
		published, dated := publishedAt(it, now)
		guid := it.GUID
		if guid == "" {
			guid = link.String()
		}
		guid = safeGUID(guid)
		text := it.Description
		if text == "" {
			text = it.Content
		}
		out.Items = append(out.Items, Item{
			GUID: guid, URL: link.String(), Title: title(it.Title),
			Excerpt: excerpt(text), Published: published, Dated: dated,
		})
	}
	// Some feeds list their oldest entries first: sort before keeping the newest.
	// The sort is stable, so undated entries stay in the order of the feed.
	slices.SortStableFunc(out.Items, func(a, b Item) int { return b.Published.Compare(a.Published) })
	out.Items = out.Items[:min(len(out.Items), maxItems)]
	return out
}
