// Package notify sends the daily digest of unread articles through shoutrrr (Discord).
package notify

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"strings"
	"time"

	"github.com/nicholas-fedor/shoutrrr"
	"github.com/nicholas-fedor/shoutrrr/pkg/types"
)

// The errors carry no detail on purpose: shoutrrr's may quote the service URL, which is a secret.
var (
	errURL  = errors.New("invalid SHOUTRRR_URL")
	errSend = errors.New("could not send the notification")
)

// Sender delivers one message.
type Sender interface {
	Send(message string) error
}

type service struct {
	send func(string, *types.Params) []error
	url  string
}

// NewSender returns a sender for a shoutrrr URL such as discord://token@webhookid.
func NewSender(serviceURL string) (Sender, error) {
	router, err := shoutrrr.CreateSender(serviceURL)
	if err != nil {
		return nil, errURL
	}
	return service{send: router.Send, url: serviceURL}, nil
}

func (s service) Send(message string) error {
	params := types.Params{}
	if strings.HasPrefix(s.url, "discord:") {
		// By default each line becomes its own embed.
		params["splitLines"] = "No"
	}
	for _, err := range s.send(message, &params) {
		if err != nil {
			return errSend
		}
	}
	return nil
}

type repository interface {
	DigestCounts(ctx context.Context, since time.Time) (unread, fresh int64, err error)
	ClaimDigest(ctx context.Context, day time.Time) (bool, error)
}

// Schedule says when the digest leaves: every day at Hour:Minute in Location.
type Schedule struct {
	Hour, Minute int
	Location     *time.Location
}

// Digest sends at most one message a day.
type Digest struct {
	repo     repository
	sender   Sender
	schedule Schedule
	appURL   string
	now      func() time.Time
	done     string // the last day dealt with, to spare the database
}

func NewDigest(repo repository, sender Sender, schedule Schedule, appURL string) *Digest {
	return &Digest{repo: repo, sender: sender, schedule: schedule, appURL: appURL, now: time.Now}
}

// Run checks every minute until ctx ends. A day whose hour passed while the server was down is
// caught up at start. Polling, unlike one long timer, survives a machine that sleeps.
func (d *Digest) Run(ctx context.Context) {
	ticker := time.NewTicker(time.Minute)
	defer ticker.Stop()
	for {
		if err := d.tick(ctx); err != nil && ctx.Err() == nil {
			slog.WarnContext(ctx, "daily digest", "error", err)
		}
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
		}
	}
}

func (d *Digest) tick(ctx context.Context) error {
	now := d.now().In(d.schedule.Location)
	day := now.Format(time.DateOnly)
	y, m, dd := now.Date()
	if d.done == day || now.Before(time.Date(y, m, dd, d.schedule.Hour, d.schedule.Minute, 0, 0, d.schedule.Location)) {
		return nil
	}
	unread, fresh, err := d.repo.DigestCounts(ctx, now.Add(-24*time.Hour))
	if err != nil {
		return err
	}
	// Claimed before sending: a failure or a restart never leads to a second message.
	first, err := d.repo.ClaimDigest(ctx, now)
	if err != nil {
		return err
	}
	d.done = day
	if !first || unread == 0 {
		return nil
	}
	if err := d.sender.Send(message(unread, fresh, d.appURL)); err != nil {
		return err
	}
	slog.InfoContext(ctx, "daily digest sent", "unread", unread, "new", fresh)
	return nil
}

func message(unread, fresh int64, appURL string) string {
	articles := "articles"
	if unread == 1 {
		articles = "article"
	}
	return fmt.Sprintf("%d unread %s (%d new since yesterday)\n%s", unread, articles, fresh, appURL)
}
