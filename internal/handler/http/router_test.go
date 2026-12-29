package http

import (
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestGuard(t *testing.T) {
	router := NewRouter(nil, Options{AllowedHosts: []string{"localhost"}})
	cases := []struct {
		name, method, path, host, site string
		want                           int
	}{
		{"known host", "GET", "/unknown", "localhost:8080", "", http.StatusNotFound},
		{"unknown host", "GET", "/api/sites", "evil.example", "", http.StatusForbidden},
		{"cross-site write", "POST", "/api/sites", "localhost:8080", "cross-site", http.StatusForbidden},
		{"health answers any host", "GET", "/checks/health", "192.168.1.50:8080", "", http.StatusOK},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			req := httptest.NewRequest(tc.method, tc.path, nil)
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
