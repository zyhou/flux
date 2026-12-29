package http

import (
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestGuard(t *testing.T) {
	router := NewRouter(nil, Options{AllowedHosts: []string{"localhost"}})
	cases := []struct {
		name, method, host, site string
		want                     int
	}{
		{"health", "GET", "localhost:8080", "", http.StatusOK},
		{"unknown host", "GET", "evil.example", "", http.StatusForbidden},
		{"cross-site write", "POST", "localhost:8080", "cross-site", http.StatusForbidden},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			req := httptest.NewRequest(tc.method, "/checks/health", nil)
			req.Host = tc.host
			if tc.site != "" {
				req.Header.Set("Sec-Fetch-Site", tc.site)
			}
			res := httptest.NewRecorder()
			router.ServeHTTP(res, req)
			if res.Code != tc.want {
				t.Fatalf("got %d, want %d", res.Code, tc.want)
			}
		})
	}
}
