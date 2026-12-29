// Package model holds the plain types and errors shared by all layers.
package model

import (
	"errors"
	"time"
)

var (
	ErrNotFound = errors.New("not found")
	ErrInvalid  = errors.New("invalid request")
)

type Site struct {
	ID         int64      `json:"id"`
	FeedURL    string     `json:"feedUrl"`
	Title      string     `json:"title"`
	Tags       []string   `json:"tags"`
	Unread     int64      `json:"unread"`
	LastError  string     `json:"lastError"`
	LastItemAt *time.Time `json:"lastItemAt"`
	Inactive   bool       `json:"inactive"`
	// LastFetchedAt is the last attempt, successful or not.
	LastFetchedAt *time.Time `json:"lastFetchedAt"`
	// Pending is true until the feed has been fetched once.
	Pending   bool `json:"pending"`
	HasIcon   bool `json:"hasIcon"`
	NeedsIcon bool `json:"-"`
}

type Article struct {
	ID          int64     `json:"id"`
	SiteID      int64     `json:"siteId"`
	SiteTitle   string    `json:"siteTitle"`
	URL         string    `json:"url"`
	Title       string    `json:"title"`
	Excerpt     string    `json:"excerpt"`
	PublishedAt time.Time `json:"publishedAt"`
	// ListedAt orders the lists: the arrival of a new article, else its publication date.
	ListedAt time.Time `json:"listedAt"`
	Read     bool      `json:"read"`
	Tags     []string  `json:"tags"`
}

// Filter narrows a list of articles. Zero values mean "no filter".
type Filter struct {
	SiteID     int64
	Tag        string
	Search     string
	Before     time.Time // zero means no limit
	UnreadOnly bool
}

type Cursor struct {
	At time.Time
	ID int64
}

type Page struct {
	Items      []Article `json:"items"`
	NextCursor string    `json:"nextCursor,omitempty"`
}
