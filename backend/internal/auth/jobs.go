package auth

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/riverqueue/river"

	"github.com/abdelrahman-mahmoud-youssef/heartbp/backend/internal/platform/config"
	"github.com/abdelrahman-mahmoud-youssef/heartbp/backend/internal/platform/db/dbgen"
)

// A code arriving long after it was asked for is useless, so sending is retried only briefly.
const sendCodeMaxAttempts = 3

type SendCodeArgs struct {
	ChallengeID uuid.UUID `json:"challenge_id"`
}

func (SendCodeArgs) Kind() string { return "auth.send_code" }

type SendCodeWorker struct {
	river.WorkerDefaults[SendCodeArgs]
	pool   *pgxpool.Pool
	q      *dbgen.Queries
	sender CodeSender
	limits config.AuthLimits
	key    []byte
	now    func() time.Time
}

func NewSendCodeWorker(pool *pgxpool.Pool, sender CodeSender, limits config.AuthLimits, key []byte, now func() time.Time) *SendCodeWorker {
	return &SendCodeWorker{pool: pool, q: dbgen.New(pool), sender: sender, limits: limits, key: key, now: now}
}

// River schedules on the wall clock, so this must not use the injected clock.
func (w *SendCodeWorker) NextRetry(*river.Job[SendCodeArgs]) time.Time {
	return time.Now().Add(5 * time.Second)
}

var errChallengeClosed = errors.New("challenge closed, stale or scrubbed")

// The code is made here so it never sits in job arguments; a retry sends a fresh code.
func (w *SendCodeWorker) Work(ctx context.Context, job *river.Job[SendCodeArgs]) error {
	now := w.now()
	id := job.Args.ChallengeID
	code, err := newCode()
	if err != nil {
		return err
	}
	expires := now.Add(w.limits.CodeLifetime)
	var phone string
	err = pgx.BeginFunc(ctx, w.pool, func(tx pgx.Tx) error {
		q := w.q.WithTx(tx)
		challenge, err := q.GetChallengeForSend(ctx, id)
		if errors.Is(err, pgx.ErrNoRows) {
			return errChallengeClosed
		}
		if err != nil {
			return fmt.Errorf("load challenge: %w", err)
		}
		if challenge.ConsumedAt != nil || challenge.PhoneE164 == nil || now.Sub(challenge.CreatedAt) > w.limits.CodeLifetime {
			return errChallengeClosed
		}
		stored, err := q.SetChallengeCode(ctx, dbgen.SetChallengeCodeParams{ID: id, CodeHmac: codeMAC(w.key, id, code), ExpiresAt: &expires})
		if err != nil {
			return fmt.Errorf("store code: %w", err)
		}
		if stored == 0 {
			return errChallengeClosed
		}
		// Only older ones: closing a newer challenge would leave the patient with no valid code.
		if err := q.CloseOlderChallenges(ctx, dbgen.CloseOlderChallengesParams{PhoneHash: challenge.PhoneHash, CreatedAt: challenge.CreatedAt, ConsumedAt: &now}); err != nil {
			return fmt.Errorf("close older challenges: %w", err)
		}
		phone = *challenge.PhoneE164
		return nil
	})
	if errors.Is(err, errChallengeClosed) {
		return river.JobCancel(err)
	}
	if err != nil {
		return err
	}

	if err := w.sender.Send(ctx, phone, code, w.limits.CodeLifetime); err != nil {
		var permanent *PermanentSendError
		if errors.As(err, &permanent) {
			return river.JobCancel(err)
		}
		return fmt.Errorf("send code: %w", err)
	}
	return nil
}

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

// A code that was never sent has no expiry; it counts as expiring one code lifetime after creation.
func (w *PurgeWorker) Work(ctx context.Context, _ *river.Job[PurgeSignInRecordsArgs]) error {
	expiredBefore := w.now().Add(-w.limits.CodeRecordRetention)
	codes, err := w.q.DeleteExpiredChallenges(ctx, dbgen.DeleteExpiredChallengesParams{
		ExpiredBefore:       &expiredBefore,
		UnsentCreatedBefore: expiredBefore.Add(-w.limits.CodeLifetime),
	})
	if err != nil {
		return fmt.Errorf("delete expired challenges: %w", err)
	}
	scrubbed, err := w.q.DeleteScrubbedChallenges(ctx, w.now().Add(-w.limits.ScrubbedRetention))
	if err != nil {
		return fmt.Errorf("delete scrubbed challenges: %w", err)
	}
	seeds, err := w.q.ClearSuccessorSeeds(ctx, ptrTime(w.now().Add(-w.limits.RefreshReuseGrace)))
	if err != nil {
		return fmt.Errorf("clear successor seeds: %w", err)
	}
	w.logger.InfoContext(ctx, "purged sign-in records", "codes", codes, "scrubbed", scrubbed, "seeds", seeds)
	return nil
}

func ptrTime(t time.Time) *time.Time { return &t }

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

func RegisterWorkers(workers *river.Workers, send *SendCodeWorker, purge *PurgeWorker) {
	river.AddWorker(workers, send)
	river.AddWorker(workers, purge)
}
