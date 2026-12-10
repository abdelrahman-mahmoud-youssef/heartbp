package main

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"
	_ "time/tzdata"

	"github.com/riverqueue/river"

	"github.com/abdelrahman-mahmoud-youssef/heartbp/backend/internal/assistant"
	"github.com/abdelrahman-mahmoud-youssef/heartbp/backend/internal/auth"
	"github.com/abdelrahman-mahmoud-youssef/heartbp/backend/internal/health"
	"github.com/abdelrahman-mahmoud-youssef/heartbp/backend/internal/mcpserver"
	"github.com/abdelrahman-mahmoud-youssef/heartbp/backend/internal/platform/config"
	"github.com/abdelrahman-mahmoud-youssef/heartbp/backend/internal/platform/db"
	"github.com/abdelrahman-mahmoud-youssef/heartbp/backend/internal/platform/httpx"
	"github.com/abdelrahman-mahmoud-youssef/heartbp/backend/internal/platform/jobs"
	"github.com/abdelrahman-mahmoud-youssef/heartbp/backend/internal/platform/logging"
	medsync "github.com/abdelrahman-mahmoud-youssef/heartbp/backend/internal/sync"
)

// Railway sends SIGKILL right after SIGTERM unless RAILWAY_DEPLOYMENT_DRAINING_SECONDS is set.
const shutdownTimeout = 25 * time.Second

func main() {
	logger := logging.New(os.Stdout)
	if err := run(logger); err != nil {
		logger.Error("api stopped", "error", err.Error())
		os.Exit(1)
	}
}

func run(logger *slog.Logger) error {
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	cfg, err := config.Load()
	if err != nil {
		return fmt.Errorf("load config: %w", err)
	}

	pool, err := db.Open(ctx, cfg.Database)
	if err != nil {
		return err
	}
	defer pool.Close()

	if err := db.Migrate(ctx, pool); err != nil {
		return err
	}

	workers := river.NewWorkers()
	auth.RegisterWorkers(workers, auth.NewPurgeWorker(pool, cfg.Auth, time.Now, logger))
	riverClient, err := jobs.New(pool, logger, workers, auth.PeriodicJobs())
	if err != nil {
		return err
	}
	// Cancelling Start's context makes River stop hard; shutdown below stops it gracefully instead.
	if err := riverClient.Start(context.WithoutCancel(ctx)); err != nil {
		return fmt.Errorf("start river: %w", err)
	}

	authService := auth.NewService(pool, cfg.Auth, cfg.AuthKey, time.Now)
	mux := http.NewServeMux()
	health.NewHandler(pool, logger).Register(mux)
	authHandler := auth.NewHandler(authService, httpx.ClientIP(cfg.ClientIPHeader), logger)
	authHandler.Register(mux)
	medsync.NewHandler(medsync.NewService(pool, cfg.Sync, time.Now), authHandler, logger).Register(mux)
	clinical, err := assistant.LoadClinical()
	if err != nil {
		return err
	}
	tools := assistant.NewService(assistant.NewRepository(pool), clinical, time.Now)
	safety, err := assistant.LoadSafety(clinical.Defaults.Severe)
	if err != nil {
		return err
	}
	var agent *assistant.Agent
	if provider := assistant.NewProvider(cfg.Assistant); provider != nil {
		agent = assistant.NewAgent(provider, tools, safety, clinical.Reject, assistant.AgentLimitsFrom(cfg.Assistant))
	}
	assistant.NewHandler(assistant.NewChat(pool, agent, safety, cfg.Assistant, time.Now, logger), authHandler, logger).Register(mux)
	if cfg.MCPEnabled() {
		oauth := auth.NewOAuthServer(authService, cfg.PublicAPIURL, cfg.PublicWebURL, auth.NewMetadataFetcher(time.Now))
		auth.NewOAuthHandler(oauth, authHandler.Require, httpx.ClientIP(cfg.ClientIPHeader), logger).Register(mux)
		mcpserver.NewHandler(oauth, tools, logger).Register(mux)
	}
	server := httpx.NewServer(":"+cfg.Port, httpx.CORS(cfg.CORSOrigins, httpx.NewHandler(mux, logger)), logger)

	listener, err := new(net.ListenConfig).Listen(ctx, "tcp", server.Addr)
	if err != nil {
		return fmt.Errorf("listen: %w", err)
	}
	serveErr := make(chan error, 1)
	go func() {
		serveErr <- server.Serve(listener)
	}()
	logger.Info("api listening", "port", cfg.Port)

	select {
	case err := <-serveErr:
		return fmt.Errorf("serve http: %w", err)
	case <-ctx.Done():
	}
	stop()
	logger.Info("shutting down")

	shutdownCtx, cancel := context.WithTimeout(context.Background(), shutdownTimeout)
	defer cancel()
	var errs []error
	if err := server.Shutdown(shutdownCtx); err != nil {
		// Shutdown does not cancel running handlers. Close drops their connections so the pool can close.
		errs = append(errs, fmt.Errorf("shut down http: %w", err), server.Close())
	}
	if err := riverClient.Stop(shutdownCtx); err != nil {
		errs = append(errs, fmt.Errorf("stop river: %w", err))
	}
	if err := <-serveErr; !errors.Is(err, http.ErrServerClosed) {
		errs = append(errs, fmt.Errorf("serve http: %w", err))
	}
	if err := errors.Join(errs...); err != nil {
		return err
	}
	logger.Info("shutdown complete")
	return nil
}
