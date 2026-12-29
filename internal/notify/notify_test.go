package notify

import (
	"context"
	"errors"
	"strings"
	"testing"
	"time"

	"github.com/nicholas-fedor/shoutrrr/pkg/types"
)

type fakeRepo struct {
	unread, fresh int64
	claimed       map[string]bool
}

func (r *fakeRepo) DigestCounts(context.Context, time.Time) (int64, int64, error) {
	return r.unread, r.fresh, nil
}

func (r *fakeRepo) ClaimDigest(_ context.Context, day time.Time) (bool, error) {
	k := day.Format(time.DateOnly)
	first := !r.claimed[k]
	r.claimed[k] = true
	return first, nil
}

type fakeSender struct {
	sent []string
	err  error
}

func (s *fakeSender) Send(m string) error {
	s.sent = append(s.sent, m)
	return s.err
}

func TestDigestOncePerDay(t *testing.T) {
	paris, err := time.LoadLocation("Europe/Paris")
	if err != nil {
		t.Fatal(err)
	}
	repo := &fakeRepo{unread: 12, fresh: 3, claimed: map[string]bool{}}
	sender := &fakeSender{err: errSend}
	var now time.Time
	start := func() *Digest {
		d := NewDigest(repo, sender, Schedule{Hour: 9, Location: paris}, "http://app")
		d.now = func() time.Time { return now }
		return d
	}
	d := start()
	step := func(value string, wantSent int) {
		t.Helper()
		if now, err = time.Parse(time.RFC3339, value); err != nil {
			t.Fatal(err)
		}
		_ = d.tick(t.Context())
		if len(sender.sent) != wantSent {
			t.Fatalf("at %s: %d messages, want %d", value, len(sender.sent), wantSent)
		}
	}

	step("2026-12-29T07:59:00Z", 0) // 08:59 in Paris
	step("2026-12-29T08:00:00Z", 1) // the send fails
	step("2026-12-29T08:01:00Z", 1) // and is not retried
	d = start()
	step("2026-12-29T15:00:00Z", 1) // nor sent again after a restart
	step("2026-12-30T12:00:00Z", 2) // the next day, caught up late
	if want := "12 unread articles (3 new since yesterday)\nhttp://app"; sender.sent[0] != want {
		t.Errorf("message = %q", sender.sent[0])
	}

	repo.unread = 0
	step("2026-12-31T09:00:00Z", 2)
	repo.unread = 1
	step("2026-12-31T10:00:00Z", 2) // the day with nothing to read is over too
}

func TestSenderHidesTheSecret(t *testing.T) {
	s := service{send: func(string, *types.Params) []error {
		return []error{errors.New("Post https://discord.com/api/webhooks/1/secret-token: refused")}
	}}
	if err := s.Send("x"); err == nil || strings.Contains(err.Error(), "secret") {
		t.Errorf("error = %v", err)
	}
	if _, err := NewSender("discord://secret-token"); err == nil || strings.Contains(err.Error(), "secret") {
		t.Errorf("bad URL error = %v", err)
	}
	if _, err := NewSender("discord://token@123456789"); err != nil {
		t.Errorf("valid URL refused: %v", err)
	}
}
