// Package http exposes the REST API and serves the built front end.
package http

import (
	"context"
	"errors"
	"io"
	"log/slog"
	"net/http"
	"os"
	"path"
	"path/filepath"
	"slices"
	"strconv"
	"time"

	"github.com/gin-gonic/gin"

	"flux/internal/model"
	"flux/internal/service"
)

const maxBody = 2 << 20

type handler struct{ reader *service.Reader }

type Options struct {
	Ready        func(context.Context) error
	AllowedHosts []string
	StaticDir    string
}

func NewRouter(reader *service.Reader, opts Options) http.Handler {
	gin.SetMode(gin.ReleaseMode)
	h := handler{reader}
	r := gin.New()
	r.Use(gin.Recovery())

	// Registered before the guard: they reveal nothing and must answer whatever ALLOWED_HOSTS says.
	r.GET("/checks/health", func(c *gin.Context) { c.Status(http.StatusOK) })
	r.GET("/checks/ready", func(c *gin.Context) {
		if err := opts.Ready(c.Request.Context()); err != nil {
			c.Status(http.StatusServiceUnavailable)
			return
		}
		c.Status(http.StatusOK)
	})

	r.Use(guard(opts.AllowedHosts))

	api := r.Group("/api")
	api.GET("/sites", h.listSites)
	api.POST("/sites", h.addSite)
	api.PUT("/sites/:id/tags", h.setTags)
	api.GET("/sites/:id/icon", h.icon)
	api.DELETE("/sites/:id", h.byID(reader.Delete))
	api.POST("/sites/:id/restore", h.byID(reader.Restore))
	api.POST("/sites/:id/refresh", h.byID(reader.Refresh))
	api.GET("/articles", h.listArticles)
	api.PATCH("/articles/:id", h.setRead)
	api.POST("/articles/mark-read", h.markAllRead)
	api.GET("/stats", h.stats)
	api.GET("/opml", h.export)
	api.POST("/opml", h.importOPML)

	if opts.StaticDir != "" {
		r.NoRoute(spa(opts.StaticDir))
	}
	return r
}

// guard limits who can drive the API, which has no login: the Host header must be
// expected (DNS rebinding) and writes must not come from another site (CSRF).
func guard(hosts []string) gin.HandlerFunc {
	return func(c *gin.Context) {
		req := c.Request
		if !slices.Contains(hosts, hostname(req.Host)) {
			c.AbortWithStatusJSON(http.StatusForbidden, gin.H{"error": "host refused, see ALLOWED_HOSTS"})
			return
		}
		if req.Method != http.MethodGet && req.Method != http.MethodHead {
			if err := http.NewCrossOriginProtection().Check(req); err != nil {
				c.AbortWithStatusJSON(http.StatusForbidden, gin.H{"error": "cross-origin request refused"})
				return
			}
		}
		req.Body = http.MaxBytesReader(c.Writer, req.Body, maxBody)
		c.Next()
	}
}

func spa(dir string) gin.HandlerFunc {
	return func(c *gin.Context) {
		file := filepath.Join(dir, filepath.FromSlash(path.Clean("/"+c.Request.URL.Path)))
		if info, err := os.Stat(file); err != nil || info.IsDir() {
			file = filepath.Join(dir, "index.html")
		}
		c.File(file)
	}
}

func (h handler) listSites(c *gin.Context) {
	sites, err := h.reader.Sites(c.Request.Context())
	respond(c, sites, err)
}

func (h handler) icon(c *gin.Context) {
	id, ok := paramID(c)
	if !ok {
		return
	}
	data, contentType, err := h.reader.Icon(c.Request.Context(), id)
	if err != nil {
		respond(c, nil, err)
		return
	}
	// The bytes come from third parties: an SVG opened directly must not be able to run scripts.
	c.Header("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; sandbox")
	c.Header("X-Content-Type-Options", "nosniff")
	c.Header("Cache-Control", "private, max-age=86400")
	c.Data(http.StatusOK, contentType, data)
}

func (h handler) addSite(c *gin.Context) {
	var in struct {
		URL  string   `json:"url" binding:"required"`
		Tags []string `json:"tags"`
	}
	if !bind(c, &in) {
		return
	}
	id, err := h.reader.Add(c.Request.Context(), in.URL, in.Tags)
	respond(c, gin.H{"id": id}, err)
}

func (h handler) setTags(c *gin.Context) {
	var in struct {
		Tags []string `json:"tags"`
	}
	id, ok := paramID(c)
	if ok && bind(c, &in) {
		respond(c, nil, h.reader.SetTags(c.Request.Context(), id, in.Tags))
	}
}

func (h handler) byID(do func(context.Context, int64) error) gin.HandlerFunc {
	return func(c *gin.Context) {
		if id, ok := paramID(c); ok {
			respond(c, nil, do(c.Request.Context(), id))
		}
	}
}

type filterInput struct {
	SiteID int64  `form:"siteId" json:"siteId"`
	Tag    string `form:"tag" json:"tag"`
	Search string `form:"q" json:"q"`
	Unread bool   `form:"unread" json:"unread"`
	// Before, in Unix milliseconds, limits "mark all read" to what the client had loaded.
	Before int64 `json:"before"`
}

func (f filterInput) model() model.Filter {
	m := model.Filter{SiteID: f.SiteID, Tag: f.Tag, Search: f.Search, UnreadOnly: f.Unread}
	if f.Before > 0 {
		m.Before = time.UnixMilli(f.Before)
	}
	return m
}

func (h handler) listArticles(c *gin.Context) {
	var in filterInput
	if err := c.ShouldBindQuery(&in); err != nil {
		respond(c, nil, model.ErrInvalid)
		return
	}
	page, err := h.reader.Articles(c.Request.Context(), in.model(), c.Query("cursor"))
	respond(c, page, err)
}

func (h handler) setRead(c *gin.Context) {
	var in struct {
		Read   *bool `json:"read" binding:"required"`
		Opened bool  `json:"opened"`
	}
	id, ok := paramID(c)
	if ok && bind(c, &in) {
		respond(c, nil, h.reader.SetRead(c.Request.Context(), id, *in.Read, in.Opened))
	}
}

func (h handler) markAllRead(c *gin.Context) {
	var in filterInput
	if bind(c, &in) {
		n, err := h.reader.MarkAllRead(c.Request.Context(), in.model())
		respond(c, gin.H{"count": n}, err)
	}
}

func (h handler) stats(c *gin.Context) {
	reads, err := h.reader.ReadTimes(c.Request.Context())
	respond(c, gin.H{"reads": reads}, err)
}

func (h handler) export(c *gin.Context) {
	data, err := h.reader.Export(c.Request.Context())
	if err != nil {
		respond(c, nil, err)
		return
	}
	c.Header("Content-Disposition", `attachment; filename="flux.opml"`)
	c.Data(http.StatusOK, "text/x-opml", data)
}

func (h handler) importOPML(c *gin.Context) {
	data, err := io.ReadAll(c.Request.Body)
	if err != nil {
		respond(c, nil, model.ErrInvalid)
		return
	}
	n, err := h.reader.Import(c.Request.Context(), data)
	respond(c, gin.H{"count": n}, err)
}

func paramID(c *gin.Context) (int64, bool) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil {
		respond(c, nil, model.ErrInvalid)
	}
	return id, err == nil
}

func bind(c *gin.Context, v any) bool {
	if err := c.ShouldBindJSON(v); err != nil {
		respond(c, nil, model.ErrInvalid)
		return false
	}
	return true
}

func respond(c *gin.Context, body any, err error) {
	switch {
	case errors.Is(err, model.ErrNotFound):
		c.JSON(http.StatusNotFound, gin.H{"error": err.Error()})
	case errors.Is(err, model.ErrInvalid):
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
	case err != nil:
		slog.ErrorContext(c.Request.Context(), "request failed", "path", c.FullPath(), "error", err)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "internal error"})
	case body == nil:
		c.Status(http.StatusNoContent)
	default:
		c.JSON(http.StatusOK, body)
	}
}
