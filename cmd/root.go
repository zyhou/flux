// Package cmd defines the command line.
package cmd

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"os/signal"
	"strings"
	"syscall"
	"time"

	"github.com/golang-migrate/migrate/v4"
	_ "github.com/golang-migrate/migrate/v4/database/pgx/v5"
	"github.com/golang-migrate/migrate/v4/source/iofs"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/spf13/cobra"

	"flux/config"
	"flux/database/migrations"
	"flux/internal/feed"
	httphandler "flux/internal/handler/http"
	"flux/internal/notify"
	"flux/internal/repository/postgres"
	"flux/internal/service"
)

func Execute() error {
	root := &cobra.Command{Use: "flux", Short: "RSS reader", SilenceUsage: true}
	root.AddCommand(
		&cobra.Command{Use: "serve", Short: "start the API and the feed refresher", RunE: serve},
		&cobra.Command{Use: "migrate [up|down]", Short: "apply database migrations", Args: cobra.ExactArgs(1), RunE: runMigrate},
	)
	return root.Execute()
}

func serve(cmd *cobra.Command, _ []string) error {
	cfg, err := config.Load()
	if err != nil {
		return err
	}
	ctx, stop := signal.NotifyContext(cmd.Context(), syscall.SIGINT, syscall.SIGTERM)
	defer stop()

	pool, err := pgxpool.New(ctx, cfg.DatabaseURL)
	if err != nil {
		return err
	}
	defer pool.Close()

	repo := postgres.New(pool)
	reader := service.New(repo, feed.NewFetcher(cfg.AllowPrivateFeeds))
	go reader.Run(ctx, cfg.RefreshInterval)
	if cfg.ShoutrrrURL != "" {
		// A mistake in the URL must not keep the reader from starting.
		if sender, err := notify.NewSender(cfg.ShoutrrrURL); err != nil {
			slog.Warn("daily digest off", "error", err)
		} else {
			schedule := notify.Schedule{Hour: cfg.NotifyAt.Hour(), Minute: cfg.NotifyAt.Minute(), Location: cfg.NotifyLocation}
			go notify.NewDigest(repo, sender, schedule, cfg.AppURL).Run(ctx)
		}
	}

	srv := &http.Server{
		Addr:              cfg.Addr,
		ReadHeaderTimeout: 5 * time.Second,
		Handler: httphandler.NewRouter(reader, httphandler.Options{
			Ready: repo.Ping, AllowedHosts: cfg.AllowedHosts, StaticDir: cfg.StaticDir,
		}),
	}
	go func() {
		<-ctx.Done()
		shutdown, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		_ = srv.Shutdown(shutdown)
	}()
	slog.Info("server starting", "addr", cfg.Addr, "allowedHosts", cfg.AllowedHosts,
		"refreshInterval", cfg.RefreshInterval, "digest", cfg.ShoutrrrURL != "")
	if err := srv.ListenAndServe(); !errors.Is(err, http.ErrServerClosed) {
		return err
	}
	return nil
}

func runMigrate(_ *cobra.Command, args []string) error {
	cfg, err := config.Load()
	if err != nil {
		return err
	}
	source, err := iofs.New(migrations.FS, ".")
	if err != nil {
		return err
	}
	// postgres:// and postgresql:// are both accepted.
	_, rest, _ := strings.Cut(cfg.DatabaseURL, "://")
	url := "pgx5://" + rest
	m, err := migrate.NewWithSourceInstance("iofs", source, url)
	if err != nil {
		return err
	}
	defer func() { _, _ = m.Close() }()

	switch args[0] {
	case "up":
		err = m.Up()
	case "down":
		err = m.Steps(-1)
	default:
		return errors.New("use up or down")
	}
	if errors.Is(err, migrate.ErrNoChange) {
		return nil
	}
	return err
}
