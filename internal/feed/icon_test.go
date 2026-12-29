package feed

import (
	"net/url"
	"slices"
	"testing"
)

func TestIconLinksAndTypes(t *testing.T) {
	base, err := url.Parse("https://example.com/blog/")
	if err != nil {
		t.Fatal(err)
	}
	page := `<link rel="shortcut icon" href="/a.ico"><link rel="apple-touch-icon" href="/big.png"><link rel=stylesheet href="x.css"><link rel="icon" href="b.svg">`
	if got := iconLinks([]byte(page), base); !slices.Equal(got, []string{"https://example.com/a.ico", "https://example.com/blog/b.svg"}) {
		t.Errorf("links = %v", got)
	}
	for data, want := range map[string]string{
		"<svg xmlns='http://www.w3.org/2000/svg'/>": "image/svg+xml",
		"<html><body>not found</body></html>":       "text/html; charset=utf-8",
		"\x89PNG\r\n\x1a\n":                         "image/png",
	} {
		if got := iconType([]byte(data)); got != want {
			t.Errorf("iconType(%q) = %q, want %q", data, got, want)
		}
	}
}
