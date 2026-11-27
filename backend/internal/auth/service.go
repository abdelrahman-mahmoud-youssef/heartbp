package auth

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/riverqueue/river"

	"github.com/abdelrahman-mahmoud-youssef/heartbp/backend/internal/platform/config"
	"github.com/abdelrahman-mahmoud-youssef/heartbp/backend/internal/platform/db/dbgen"
)

const (
	busyRetryAfter   = 5 * time.Second
	lockNotAvailable = "55P03"
)

var (
	ErrCodeInvalid    = errors.New("code invalid")
	ErrCodeExpired    = errors.New("code expired")
	ErrCodeLocked     = errors.New("code locked")
	ErrRefreshInvalid = errors.New("refresh token invalid")
	ErrUnauthorized   = errors.New("access token invalid")
)

type RateLimitedError struct{ RetryAfter time.Duration }

func (e *RateLimitedError) Error() string { return "rate limited" }

type Session struct {
	PatientID        uuid.UUID
	AccessToken      string
	AccessExpiresAt  time.Time
	RefreshToken     string
	RefreshExpiresAt time.Time
}

type Principal struct {
	PatientID uuid.UUID
	FamilyID  uuid.UUID
}

type Service struct {
	pool   *pgxpool.Pool
	q      *dbgen.Queries
	jobs   *river.Client[pgx.Tx]
	limits config.AuthLimits
	key    []byte
	now    func() time.Time
	logger *slog.Logger
}

func NewService(pool *pgxpool.Pool, jobs *river.Client[pgx.Tx], limits config.AuthLimits, key []byte, now func() time.Time, logger *slog.Logger) *Service {
	return &Service{pool: pool, q: dbgen.New(pool), jobs: jobs, limits: limits, key: key, now: now, logger: logger}
}

// The response is the same whether or not the number belongs to a patient.
func (s *Service) RequestCode(ctx context.Context, phone, ip string) (time.Duration, error) {
	now := s.now()
	ipKey, phoneKey := ipHash(s.key, rateLimitAddress(ip)), phoneHash(s.key, phone)
	err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		q := s.q.WithTx(tx)
		// One lock keeps every count exact; the timeout stops a burst from holding every pooled connection.
		if err := q.SetCodeRequestLockTimeout(ctx); err != nil {
			return fmt.Errorf("set lock timeout: %w", err)
		}
		if err := q.LockCodeRequests(ctx); err != nil {
			if pgErr, ok := errors.AsType[*pgconn.PgError](err); ok && pgErr.Code == lockNotAvailable {
				return &RateLimitedError{RetryAfter: busyRetryAfter}
			}
			return fmt.Errorf("lock code requests: %w", err)
		}
		history, err := s.history(ctx, q, phoneKey, ipKey, now)
		if err != nil {
			return err
		}
		if wait := waitBeforeRequest(history, now, s.limits); wait > 0 {
			return &RateLimitedError{RetryAfter: wait}
		}
		sent, err := q.CountChallengesSince(ctx, now.Add(-s.limits.SendCapWindow))
		if err != nil {
			return fmt.Errorf("count recent sends: %w", err)
		}
		if sent >= int64(s.limits.SendsPerHour) {
			s.logger.WarnContext(ctx, "code send cap reached", "sends_last_hour", sent, "cap", s.limits.SendsPerHour)
			return nil
		}
		id := uuid.NewV7()
		if err := q.InsertChallenge(ctx, dbgen.InsertChallengeParams{ID: id, PhoneE164: &phone, PhoneHash: phoneKey, IpHash: ipKey, CreatedAt: now}); err != nil {
			return fmt.Errorf("insert challenge: %w", err)
		}
		if _, err := s.jobs.InsertTx(ctx, tx, SendCodeArgs{ChallengeID: id}, &river.InsertOpts{MaxAttempts: sendCodeMaxAttempts}); err != nil {
			return fmt.Errorf("enqueue code: %w", err)
		}
		return nil
	})
	if err != nil {
		return 0, err
	}
	return s.limits.ResendCooldown, nil
}

func (s *Service) history(ctx context.Context, q *dbgen.Queries, phoneKey, ipKey []byte, now time.Time) (requestHistory, error) {
	var h requestHistory
	var err error
	if h.PhoneCount, err = q.CountChallengesByPhoneSince(ctx, dbgen.CountChallengesByPhoneSinceParams{PhoneHash: phoneKey, CreatedAt: now.Add(-s.limits.PhoneWindow)}); err != nil {
		return h, fmt.Errorf("count phone requests: %w", err)
	}
	if h.IPCount, err = q.CountChallengesByIPSince(ctx, dbgen.CountChallengesByIPSinceParams{IpHash: ipKey, CreatedAt: now.Add(-s.limits.IPWindow)}); err != nil {
		return h, fmt.Errorf("count ip requests: %w", err)
	}
	last, err := q.LatestChallengeCreatedAt(ctx, phoneKey)
	switch {
	case errors.Is(err, pgx.ErrNoRows):
	case err != nil:
		return h, fmt.Errorf("latest challenge: %w", err)
	default:
		h.LastForPhone = &last
	}
	return h, nil
}

func (s *Service) VerifyCode(ctx context.Context, phone, code string) (Session, error) {
	now := s.now().UTC().Truncate(time.Microsecond)
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return Session{}, fmt.Errorf("begin: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()
	q := s.q.WithTx(tx)

	challenge, err := q.LatestOpenChallengeForUpdate(ctx, phoneHash(s.key, phone))
	if errors.Is(err, pgx.ErrNoRows) {
		return Session{}, ErrCodeExpired
	}
	if err != nil {
		return Session{}, fmt.Errorf("load challenge: %w", err)
	}
	if challenge.ExpiresAt == nil || !now.Before(*challenge.ExpiresAt) {
		return Session{}, ErrCodeExpired
	}
	if int(challenge.Attempts) >= s.limits.CodeMaxAttempts {
		return Session{}, ErrCodeLocked
	}
	if !codeMatches(s.key, challenge.ID, code, challenge.CodeHmac) {
		if err := q.IncrementChallengeAttempts(ctx, challenge.ID); err != nil {
			return Session{}, fmt.Errorf("count attempt: %w", err)
		}
		if err := tx.Commit(ctx); err != nil {
			return Session{}, fmt.Errorf("commit attempt: %w", err)
		}
		if int(challenge.Attempts)+1 >= s.limits.CodeMaxAttempts {
			return Session{}, ErrCodeLocked
		}
		return Session{}, ErrCodeInvalid
	}

	if err := q.ConsumeChallenge(ctx, dbgen.ConsumeChallengeParams{ID: challenge.ID, ConsumedAt: &now}); err != nil {
		return Session{}, fmt.Errorf("consume challenge: %w", err)
	}
	patientID, err := q.UpsertPatient(ctx, dbgen.UpsertPatientParams{ID: uuid.NewV7(), PhoneE164: phone})
	if err != nil {
		return Session{}, fmt.Errorf("upsert patient: %w", err)
	}
	familyID := uuid.NewV7()
	if err := q.InsertTokenFamily(ctx, dbgen.InsertTokenFamilyParams{ID: familyID, PatientID: patientID}); err != nil {
		return Session{}, fmt.Errorf("insert token family: %w", err)
	}
	session, err := s.issue(ctx, q, patientID, familyID, now)
	if err != nil {
		return Session{}, err
	}
	if err := tx.Commit(ctx); err != nil {
		return Session{}, fmt.Errorf("commit sign-in: %w", err)
	}
	return session, nil
}

// A refresh token works once. Presenting a used one outside the grace window means it was copied, so
// the whole family ends.
func (s *Service) Refresh(ctx context.Context, refreshToken string) (Session, error) {
	// Postgres keeps microseconds; a replayed pair must match the first response to the digit.
	now := s.now().UTC().Truncate(time.Microsecond)
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return Session{}, fmt.Errorf("begin: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()
	q := s.q.WithTx(tx)

	hash := hashToken(refreshToken)
	row, err := q.GetRefreshTokenForUpdate(ctx, hash)
	if errors.Is(err, pgx.ErrNoRows) {
		return Session{}, ErrRefreshInvalid
	}
	if err != nil {
		return Session{}, fmt.Errorf("load refresh token: %w", err)
	}
	switch refreshOutcomeFor(row.UsedAt, row.RevokedAt, row.ExpiresAt, now, s.limits.RefreshReuseGrace) {
	case refreshRejected:
		return Session{}, ErrRefreshInvalid
	case refreshReplayed:
		return s.replay(ctx, q, row.PatientID, row.SuccessorSeed, refreshToken)
	case refreshReused:
		if err := s.revoke(ctx, q, row.FamilyID, now); err != nil {
			return Session{}, err
		}
		if err := tx.Commit(ctx); err != nil {
			return Session{}, fmt.Errorf("commit revocation: %w", err)
		}
		return Session{}, ErrRefreshInvalid
	case refreshRotate:
	}
	seed := newSeed()
	if err := q.MarkRefreshTokenUsed(ctx, dbgen.MarkRefreshTokenUsedParams{TokenHash: hash, UsedAt: &now, SuccessorSeed: seed}); err != nil {
		return Session{}, fmt.Errorf("mark refresh token used: %w", err)
	}
	refresh, access := successorTokens(s.key, seed, refreshToken)
	session, err := s.store(ctx, q, row.PatientID, row.FamilyID, refresh, access, now)
	if err != nil {
		return Session{}, err
	}
	if err := tx.Commit(ctx); err != nil {
		return Session{}, fmt.Errorf("commit refresh: %w", err)
	}
	return session, nil
}

// A client that lost the response retries with the same token and gets the same pair, but only while
// that pair is still the newest: handing out an already-rotated successor would let a copy walk the chain.
func (s *Service) replay(ctx context.Context, q *dbgen.Queries, patientID uuid.UUID, seed []byte, refreshToken string) (Session, error) {
	if seed == nil {
		return Session{}, ErrRefreshInvalid
	}
	refresh, access := successorTokens(s.key, seed, refreshToken)
	successor, err := q.GetSuccessorRefreshToken(ctx, hashToken(refresh))
	if errors.Is(err, pgx.ErrNoRows) {
		return Session{}, ErrRefreshInvalid
	}
	if err != nil {
		return Session{}, fmt.Errorf("load successor refresh token: %w", err)
	}
	if successor.UsedAt != nil {
		return Session{}, ErrRefreshInvalid
	}
	refreshExpires := successor.ExpiresAt
	accessExpires, err := q.GetAccessTokenExpiry(ctx, hashToken(access))
	if errors.Is(err, pgx.ErrNoRows) {
		return Session{}, ErrRefreshInvalid
	}
	if err != nil {
		return Session{}, fmt.Errorf("load successor access token: %w", err)
	}
	return Session{
		PatientID:        patientID,
		AccessToken:      access,
		AccessExpiresAt:  accessExpires,
		RefreshToken:     refresh,
		RefreshExpiresAt: refreshExpires,
	}, nil
}

func (s *Service) Logout(ctx context.Context, p Principal) error {
	return pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		return s.revoke(ctx, s.q.WithTx(tx), p.FamilyID, s.now())
	})
}

// Deleting the patient cascades to tokens and patient data; challenges keep only their hashes for the rate limits.
func (s *Service) DeleteAccount(ctx context.Context, p Principal) error {
	now := s.now()
	return pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		q := s.q.WithTx(tx)
		phone, err := q.GetPatientPhone(ctx, p.PatientID)
		if err != nil {
			return fmt.Errorf("load patient: %w", err)
		}
		if err := q.ScrubChallenges(ctx, dbgen.ScrubChallengesParams{PhoneHash: phoneHash(s.key, phone), ConsumedAt: &now}); err != nil {
			return fmt.Errorf("scrub challenges: %w", err)
		}
		if err := q.DeletePatient(ctx, p.PatientID); err != nil {
			return fmt.Errorf("delete patient: %w", err)
		}
		return nil
	})
}

func (s *Service) Authenticate(ctx context.Context, accessToken string) (Principal, error) {
	row, err := s.q.AuthenticateAccessToken(ctx, dbgen.AuthenticateAccessTokenParams{TokenHash: hashToken(accessToken), ExpiresAt: s.now()})
	if errors.Is(err, pgx.ErrNoRows) {
		return Principal{}, ErrUnauthorized
	}
	if err != nil {
		return Principal{}, fmt.Errorf("authenticate: %w", err)
	}
	return Principal{PatientID: row.PatientID, FamilyID: row.FamilyID}, nil
}

func (s *Service) issue(ctx context.Context, q *dbgen.Queries, patientID, familyID uuid.UUID, now time.Time) (Session, error) {
	refresh, _ := newToken()
	access, _ := newToken()
	return s.store(ctx, q, patientID, familyID, refresh, access, now)
}

func (s *Service) store(ctx context.Context, q *dbgen.Queries, patientID, familyID uuid.UUID, refresh, access string, now time.Time) (Session, error) {
	refreshHash, accessHash := hashToken(refresh), hashToken(access)
	session := Session{
		PatientID:        patientID,
		AccessToken:      access,
		AccessExpiresAt:  now.Add(s.limits.AccessTokenLifetime),
		RefreshToken:     refresh,
		RefreshExpiresAt: now.Add(s.limits.RefreshTokenLifetime),
	}
	if err := q.InsertRefreshToken(ctx, dbgen.InsertRefreshTokenParams{TokenHash: refreshHash, FamilyID: familyID, ExpiresAt: session.RefreshExpiresAt}); err != nil {
		return Session{}, fmt.Errorf("insert refresh token: %w", err)
	}
	if err := q.InsertAccessToken(ctx, dbgen.InsertAccessTokenParams{TokenHash: accessHash, FamilyID: familyID, ExpiresAt: session.AccessExpiresAt}); err != nil {
		return Session{}, fmt.Errorf("insert access token: %w", err)
	}
	return session, nil
}

func (s *Service) revoke(ctx context.Context, q *dbgen.Queries, familyID uuid.UUID, now time.Time) error {
	if err := q.RevokeTokenFamily(ctx, dbgen.RevokeTokenFamilyParams{ID: familyID, RevokedAt: &now}); err != nil {
		return fmt.Errorf("revoke family: %w", err)
	}
	if err := q.DeleteFamilyAccessTokens(ctx, familyID); err != nil {
		return fmt.Errorf("delete access tokens: %w", err)
	}
	return nil
}

type refreshOutcome int

const (
	refreshRotate refreshOutcome = iota
	refreshRejected
	refreshReplayed
	refreshReused
)

// Revocation and expiry are checked first: a reused token of an already-ended family needs no action.
func refreshOutcomeFor(usedAt, revokedAt *time.Time, expiresAt, now time.Time, grace time.Duration) refreshOutcome {
	switch {
	case revokedAt != nil, !now.Before(expiresAt):
		return refreshRejected
	case usedAt != nil && now.Sub(*usedAt) <= grace:
		return refreshReplayed
	case usedAt != nil:
		return refreshReused
	default:
		return refreshRotate
	}
}
