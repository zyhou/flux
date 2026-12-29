package feed

import (
	"context"
	"fmt"
	"github.com/mmcdole/gofeed"
	"net/http"
	"net/http/httptest"
	"net/netip"
	"net/url"
	"strings"
	"testing"
	"time"
)

const rss = `<?xml version="1.0"?><rss version="2.0"><channel><title>Demo</title>
<item><title>Hello</title><link>/a</link><description>&lt;p&gt;Body &amp;amp; more&lt;/p&gt;</description></item>
<item><title>Bad</title><link>javascript:alert(1)</link></item></channel></rss>`

func server() *httptest.Server {
	return httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/feed.xml" {
			_, _ = w.Write([]byte(rss))
			return
		}
		_, _ = w.Write([]byte(`<html><link rel="alternate" type="application/rss+xml" href="/feed.xml"></html>`))
	}))
}

func TestFetchDiscoversFeed(t *testing.T) {
	s := server()
	defer s.Close()

	got, err := NewFetcher(true).Fetch(context.Background(), s.URL)
	if err != nil {
		t.Fatal(err)
	}
	if got.URL != s.URL+"/feed.xml" || got.Title != "Demo" || len(got.Items) != 1 {
		t.Fatalf("unexpected feed: %+v", got)
	}
	if got.Items[0].URL != s.URL+"/a" || got.Items[0].Excerpt != "Body & more" {
		t.Fatalf("unexpected item: %+v", got.Items[0])
	}
}

func TestFetchRefusesPrivateAddress(t *testing.T) {
	s := server()
	defer s.Close()

	if _, err := NewFetcher(false).Fetch(context.Background(), s.URL); err == nil {
		t.Fatal("expected loopback to be refused")
	}
}

func TestPublishedAtReadsJavaScriptDates(t *testing.T) {
	got, dated := publishedAt(&gofeed.Item{Published: "Thu Feb 26 2026 00:00:00 GMT+0000 (Coordinated Universal Time)"}, time.Now())
	if !dated || !got.Equal(time.Date(2026, 2, 26, 0, 0, 0, 0, time.UTC)) {
		t.Errorf("got %v, dated = %v", got, dated)
	}
	if _, dated := publishedAt(&gofeed.Item{Published: "soon"}, time.Now()); dated {
		t.Error("an unreadable date must not count as a date")
	}
}

func TestConvertKeepsTheNewestEntries(t *testing.T) {
	base, err := url.Parse("https://example.com")
	if err != nil {
		t.Fatal(err)
	}
	in := &gofeed.Feed{}
	for i := range maxItems + 5 {
		at := time.Date(2020, 1, 1+i, 0, 0, 0, 0, time.UTC)
		in.Items = append(in.Items, &gofeed.Item{Link: fmt.Sprintf("/%d", i), PublishedParsed: &at})
	}
	got := convert(base.String(), base, in).Items
	if len(got) != maxItems || got[0].URL != "https://example.com/104" || got[maxItems-1].URL != "https://example.com/5" {
		t.Errorf("kept %d items, from %s to %s", len(got), got[0].URL, got[len(got)-1].URL)
	}
}

func TestItemLinkFallsBackForPodcasts(t *testing.T) {
	audio := []*gofeed.Enclosure{{URL: "https://example.com/e.mp3"}}
	for want, it := range map[string]*gofeed.Item{
		"https://example.com/page":  {Link: " https://example.com/page ", Enclosures: audio},
		"https://example.com/guid":  {GUID: "https://example.com/guid", Enclosures: audio},
		"https://example.com/e.mp3": {GUID: "abc-123", Enclosures: audio},
		"":                          {GUID: "abc-123"},
	} {
		if got := itemLink(it); got != want {
			t.Errorf("itemLink(%+v) = %q, want %q", it, got, want)
		}
	}
}

func TestHostileValues(t *testing.T) {
	now := time.Now()
	zero := time.Date(1, 1, 1, 0, 0, 0, 0, time.UTC)
	if at, dated := publishedAt(&gofeed.Item{PublishedParsed: &zero}, now); dated || !at.Equal(now) {
		t.Errorf("year 1 = %v, dated %v; want the fetch time", at, dated)
	}
	for _, ip := range []string{"100.100.100.200", "198.18.0.1", "64:ff9b::a9fe:a9fe", "2002:a9fe:a9fe::1", "10.0.0.1"} {
		if isPublic(netip.MustParseAddr(ip)) {
			t.Errorf("%s accepted", ip)
		}
	}
	if !isPublic(netip.MustParseAddr("93.184.215.14")) {
		t.Error("public address refused")
	}
	if got := title("Using <dialog> in <em>HTML</em>\x00"); got != "Using <dialog> in HTML" {
		t.Errorf("title = %q", got)
	}
	if got := safeGUID(strings.Repeat("a", 5000)); len(got) > maxGUID {
		t.Errorf("guid of %d bytes kept", len(got))
	}
}

func TestTitleMarkup(t *testing.T) {
	for in, want := range map[string]string{
		`<span title="a>b">Quoted</span> bracket`: "Quoted bracket",
		"The <b-table> element":                   "The <b-table> element",
		"Using <title> in <em>HTML</em>":          "Using <title> in HTML",
		"Using <script> and <code>defer</code>":   "Using <script> and defer",
		"Why a <b":                                "Why a <b",
		"Tom &amp; <i>Jerry</i> &lt;em&gt;":       "Tom & Jerry <em>",
	} {
		if got := title(in); got != want {
			t.Errorf("title(%q) = %q, want %q", in, got, want)
		}
	}
}

func TestExcerptMarkup(t *testing.T) {
	for in, want := range map[string]string{
		`<img alt="a > b" src="x.png">Text`:                 "Text",
		"a <!-- <p>hidden</p> --> b":                        "a b",
		"<style>p{color:red}</style>Hi<script>x()</script>": "Hi",
		"1 < 2 and 3 > 2":                                   "1 < 2 and 3 > 2",
		`Before<iframe src="x"/><p>after</p>`:               "Before after",
		`<script src="x"/>after`:                            "after",
		"Cut off <a href=":                                  "Cut off",
	} {
		if got := excerpt(in); got != want {
			t.Errorf("excerpt(%q) = %q, want %q", in, got, want)
		}
	}
}

func TestDiscoverMarkup(t *testing.T) {
	base, err := url.Parse("https://example.com/")
	if err != nil {
		t.Fatal(err)
	}
	const feed = `rel="alternate" type="application/rss+xml"`
	for page, want := range map[string]string{
		`<link rel=alternate type=application/rss+xml href=/unquoted>`:            "https://example.com/unquoted",
		`<!-- <link ` + feed + ` href="/old"> --><link ` + feed + ` href="/new">`: "https://example.com/new",
		`<script>'<link ` + feed + ` href="/js">'</script>`:                       "",
		`<link title="a>b" ` + feed + ` href="/quoted">`:                          "https://example.com/quoted",
		`<link data-rel="x" ` + feed + ` href="/first" href="/second">`:           "https://example.com/first",
		`<noscript><link ` + feed + ` href="/noscript"></noscript>`:               "https://example.com/noscript",
	} {
		if got := Discover([]byte(page), base); got != want {
			t.Errorf("Discover(%q) = %q, want %q", page, got, want)
		}
	}
}
