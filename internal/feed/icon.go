package feed

import (
	"bytes"
	"context"
	"html"
	"net/http"
	"net/url"
	"slices"
	"strings"
)

const maxIcon = 256 << 10

// Only these are stored: what comes back is served from our own origin.
var iconTypes = []string{"image/x-icon", "image/png", "image/gif", "image/jpeg", "image/webp", "image/svg+xml"}

// Icon returns the favicon of the site that pageURL belongs to, or nothing when there is none.
func (f *Fetcher) Icon(ctx context.Context, pageURL string) ([]byte, string) {
	base, err := url.Parse(pageURL)
	if err != nil {
		return nil, ""
	}
	var candidates []string
	if page, final, err := f.get(ctx, pageURL); err == nil {
		base = final
		candidates = iconLinks(page, final)
	}
	candidates = append(candidates, base.ResolveReference(&url.URL{Path: "/favicon.ico"}).String())
	for _, c := range candidates[:min(len(candidates), 4)] {
		data, _, err := f.get(ctx, c)
		if err != nil || len(data) == 0 || len(data) > maxIcon {
			continue
		}
		if kind := iconType(data); slices.Contains(iconTypes, kind) {
			return data, kind
		}
	}
	return nil, ""
}

func iconLinks(page []byte, base *url.URL) []string {
	var out []string
	for _, tag := range linkTag.FindAll(page, -1) {
		a := map[string]string{}
		for _, m := range attr.FindAllSubmatch(tag, -1) {
			a[strings.ToLower(string(m[1]))] = html.UnescapeString(string(m[2]) + string(m[3]))
		}
		if !slices.Contains(strings.Fields(strings.ToLower(a["rel"])), "icon") || a["href"] == "" {
			continue
		}
		if ref, err := base.Parse(a["href"]); err == nil && IsWeb(ref.String()) {
			out = append(out, ref.String())
		}
	}
	return out
}

func iconType(data []byte) string {
	kind := http.DetectContentType(data)
	head := data[:min(len(data), 512)]
	if (strings.HasPrefix(kind, "text/xml") || strings.HasPrefix(kind, "text/plain")) && bytes.Contains(head, []byte("<svg")) {
		return "image/svg+xml"
	}
	return kind
}
