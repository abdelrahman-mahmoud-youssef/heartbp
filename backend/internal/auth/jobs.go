package auth

import (
	"context"
	"fmt"
	"log/slog"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/riverqueue/river"

	"github.com/abdelrahman-mahmoud-youssef/heartbp/backend/internal/platform/config"
	"github.com/abdelrahman-mahmoud-youssef/heartbp/backend/internal/platform/db/dbgen"
)

type PurgeSignInRecordsArgs struct{}

func (PurgeSignInRecordsArgs) Kind() string { return "auth.purge_sign_in_records" }

type PurgeWorker struct {
	river.WorkerDefaults[PurgeSignInRecordsArgs]
	q      *dbgen.Queries
	limits config.AuthLimits
	now    func() time.Time
	logger *slog.Logger
}

func NewPurgeWorker(pool *pgxpool.Pool, limits config.AuthLimits, now func() time.Time, logger *slog.Logger) *PurgeWorker {
	return &PurgeWorker{q: dbgen.New(pool), limits: limits, now: now, logger: logger}
}

func (w *PurgeWorker) Work(ctx context.Context, _ *river.Job[PurgeSignInRecordsArgs]) error {
	attempts, err := w.q.DeleteAuthAttemptsBefore(ctx, w.now().Add(-w.limits.IPWindow))
	if err != nil {
		return fmt.Errorf("delete old attempts: %w", err)
	}
	codes, err := w.q.DeleteExpiredLinkCodes(ctx, w.now())
	if err != nil {
		return fmt.Errorf("delete expired link codes: %w", err)
	}
	seeds, err := w.q.ClearSuccessorSeeds(ctx, new(w.now().Add(-w.limits.RefreshReuseGrace)))
	if err != nil {
		return fmt.Errorf("clear successor seeds: %w", err)
	}
	requests, err := w.q.DeleteExpiredOAuthRequests(ctx, w.now())
	if err != nil {
		return fmt.Errorf("delete expired oauth requests: %w", err)
	}
	oauthCodes, err := w.q.DeleteExpiredOAuthCodes(ctx, w.now().Add(-w.limits.RefreshTokenLifetime))
	if err != nil {
		return fmt.Errorf("delete expired oauth codes: %w", err)
	}
	clients, err := w.q.DeleteUnusedOAuthClients(ctx, w.now().Add(-purgeInterval))
	if err != nil {
		return fmt.Errorf("delete unused oauth clients: %w", err)
	}
	usage, err := w.q.DeleteOldAssistantUsage(ctx, w.now().Add(-2*purgeInterval))
	if err != nil {
		return fmt.Errorf("delete old assistant usage: %w", err)
	}
	w.logger.InfoContext(ctx, "purged sign-in records", "assistant_usage", usage, "attempts", attempts, "link_codes", codes, "seeds", seeds,
		"oauth_requests", requests, "oauth_codes", oauthCodes, "oauth_clients", clients)
	return nil
}

const purgeInterval = 24 * time.Hour

// River keeps the periodic schedule in memory, so RunOnStart makes sure frequent deploys still purge.
func PeriodicJobs() []*river.PeriodicJob {
	return []*river.PeriodicJob{
		river.NewPeriodicJob(
			river.PeriodicInterval(purgeInterval),
			func() (river.JobArgs, *river.InsertOpts) { return PurgeSignInRecordsArgs{}, nil },
			&river.PeriodicJobOpts{ID: PurgeSignInRecordsArgs{}.Kind(), RunOnStart: true},
		),
	}
}

func RegisterWorkers(workers *river.Workers, purge *PurgeWorker) {
	river.AddWorker(workers, purge)
}
