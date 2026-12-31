// 로스트아크 오픈 API 중계 서버.
// API 키를 서버에만 두고, 사이트가 쓰는 조회 요청만 대신 보낸다.
package main

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"strings"
	"syscall"
	"time"
)

func env(name, fallback string) string {
	if v := strings.TrimSpace(os.Getenv(name)); v != "" {
		return v
	}
	return fallback
}

func main() {
	slog.SetDefault(slog.New(slog.NewJSONHandler(os.Stdout, nil)))
	if err := run(); err != nil {
		slog.Error("서버를 시작하지 못했습니다", "error", err)
		os.Exit(1)
	}
}

func run() error {
	key := env("LOSTARK_API_KEY", "")
	if key == "" {
		return errors.New("LOSTARK_API_KEY가 비어 있습니다")
	}
	cfg := Config{
		Upstream: env("UPSTREAM", "https://developer-lostark.game.onstove.com"),
		Key:      key,
		Origins:  strings.Split(env("ALLOWED_ORIGINS", "https://dorol2.github.io"), ","),
	}
	if project := env("GCP_PROJECT", ""); project != "" {
		cfg.Store = NewFirestore(project, env("FIRESTORE_DB", "loaup-db"))
		cfg.CollectToken = env("COLLECT_TOKEN", "")
		cfg.CollectKey = env("COLLECT_API_KEY", "")
	}
	srv := &http.Server{
		Addr:              ":" + env("PORT", "8080"),
		Handler:           NewProxy(cfg),
		ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout:       10 * time.Second,
		WriteTimeout:      30 * time.Second,
		IdleTimeout:       60 * time.Second,
	}

	// Cloud Run은 서버를 내릴 때 SIGTERM을 보낸다
	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGTERM, os.Interrupt)
	defer stop()
	failed := make(chan error, 1)
	go func() { failed <- srv.ListenAndServe() }()
	slog.Info("시작", "addr", srv.Addr)

	select {
	case err := <-failed:
		return err
	case <-ctx.Done():
	}
	shutdown, cancel := context.WithTimeout(context.Background(), 8*time.Second)
	defer cancel()
	return srv.Shutdown(shutdown)
}
