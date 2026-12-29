// Package config reads the configuration from environment variables.
package config

import (
	"cmp"
	"fmt"
	"os"
	"strings"
	"time"
	_ "time/tzdata" // the container image has no time zone database
)

type Config struct {
	Addr            string
	DatabaseURL     string
	StaticDir       string
	AllowedHosts    []string
	RefreshInterval time.Duration
	// AllowPrivateFeeds lets feed URLs point at the local network. Keep off.
	AllowPrivateFeeds bool
	// ShoutrrrURL receives the daily digest; empty turns it off. It is a secret.
	ShoutrrrURL string
	// NotifyAt holds the hour and minute of the digest, in NotifyLocation.
	NotifyAt       time.Time
	NotifyLocation *time.Location
	// AppURL is the link the digest gives.
	AppURL string
}

func Load() (Config, error) {
	interval, err := time.ParseDuration(cmp.Or(os.Getenv("REFRESH_INTERVAL"), "30m"))
	if err != nil {
		return Config{}, err
	}
	at, err := time.Parse("15:04", cmp.Or(os.Getenv("NOTIFY_AT"), "09:00"))
	if err != nil {
		return Config{}, fmt.Errorf("NOTIFY_AT, expected HH:MM: %w", err)
	}
	location, err := time.LoadLocation(cmp.Or(os.Getenv("NOTIFY_TZ"), "Europe/Paris"))
	if err != nil {
		return Config{}, fmt.Errorf("NOTIFY_TZ: %w", err)
	}
	return Config{
		Addr:              cmp.Or(os.Getenv("ADDR"), "127.0.0.1:8080"),
		DatabaseURL:       cmp.Or(os.Getenv("DATABASE_URL"), "postgres://flux:flux@127.0.0.1:5433/flux?sslmode=disable"),
		StaticDir:         os.Getenv("STATIC_DIR"),
		AllowedHosts:      strings.Split(cmp.Or(os.Getenv("ALLOWED_HOSTS"), "localhost,127.0.0.1"), ","),
		RefreshInterval:   max(interval, time.Minute),
		AllowPrivateFeeds: os.Getenv("ALLOW_PRIVATE_FEEDS") == "true",
		ShoutrrrURL:       os.Getenv("SHOUTRRR_URL"),
		NotifyAt:          at,
		NotifyLocation:    location,
		AppURL:            cmp.Or(os.Getenv("APP_URL"), "http://localhost:8080"),
	}, nil
}
