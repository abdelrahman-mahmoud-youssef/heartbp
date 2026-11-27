package auth

import (
	"context"
	"errors"
	"fmt"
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

// The code is created here, not in the request, so it never sits in the job's arguments; only its
// HMAC is stored. A retry sends a fresh code.
func (w *SendCodeWorker) Work(ctx context.Context, job *river.Job[SendCodeArgs]) error {
	now := w.now()
	id := job.Args.ChallengeID
	challenge, err := w.q.GetChallengeForSend(ctx, id)
	if errors.Is(err, pgx.ErrNoRows) {
		return river.JobCancel(errors.New("challenge no longer exists"))
	}
	if err != nil {
		return fmt.Errorf("load challenge: %w", err)
	}
	if challenge.ConsumedAt != nil || now.Sub(challenge.CreatedAt) > w.limits.CodeLifetime {
		return river.JobCancel(errors.New("challenge closed or stale"))
	}

	code, err := newCode()
	if err != nil {
		return err
	}
	expires := now.Add(w.limits.CodeLifetime)
	err = pgx.BeginFunc(ctx, w.pool, func(tx pgx.Tx) error {
		q := w.q.WithTx(tx)
		if err := q.SetChallengeCode(ctx, dbgen.SetChallengeCodeParams{ID: id, CodeHmac: codeMAC(w.key, id, code), ExpiresAt: &expires}); err != nil {
			return fmt.Errorf("store code: %w", err)
		}
		if err := q.CloseOtherChallenges(ctx, dbgen.CloseOtherChallengesParams{PhoneE164: challenge.PhoneE164, ID: id, ConsumedAt: &now}); err != nil {
			return fmt.Errorf("close older challenges: %w", err)
		}
		return nil
	})
	if err != nil {
		return err
	}

	if err := w.sender.Send(ctx, challenge.PhoneE164, code, w.limits.CodeLifetime); err != nil {
		var permanent *PermanentSendError
		if errors.As(err, &permanent) {
			return river.JobCancel(err)
		}
		return fmt.Errorf("send code: %w", err)
	}
	return nil
}

func RegisterWorkers(workers *river.Workers, worker *SendCodeWorker) {
	river.AddWorker(workers, worker)
}
