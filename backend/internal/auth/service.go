package auth

import (
	"context"
	"errors"
	"fmt"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/abdelrahman-mahmoud-youssef/heartbp/backend/internal/platform/config"
	"github.com/abdelrahman-mahmoud-youssef/heartbp/backend/internal/platform/db/dbgen"
)

const (
	busyRetryAfter   = 5 * time.Second
	lockNotAvailable = "55P03"
)

var (
	ErrDeviceUnknown   = errors.New("device unknown")
	ErrLinkCodeInvalid = errors.New("link code invalid")
	ErrCurrentDevice   = errors.New("the requesting device")
	ErrDeviceNotFound  = errors.New("device not found")
	ErrRefreshInvalid  = errors.New("refresh token invalid")
	ErrUnauthorized    = errors.New("access token invalid")
)

type RateLimitedError struct{ RetryAfter time.Duration }

func (e *RateLimitedError) Error() string { return "rate limited" }

type Session struct {
	PatientID        uuid.UUID
	AccessToken      string
	AccessExpiresAt  time.Time
	RefreshToken     string
	RefreshExpiresAt time.Time
	familyID         uuid.UUID
}

// Audiences keep the app's tokens and the tokens issued to MCP clients apart: neither works on the other's routes.
const (
	AudienceApp = "app"
	AudienceMCP = "mcp"
)

type Principal struct {
	PatientID uuid.UUID
	FamilyID  uuid.UUID
	DeviceID  *uuid.UUID
	Audience  string
}

type Service struct {
	pool   *pgxpool.Pool
	q      *dbgen.Queries
	limits config.AuthLimits
	key    []byte
	now    func() time.Time
}

func NewService(pool *pgxpool.Pool, limits config.AuthLimits, key []byte, now func() time.Time) *Service {
	return &Service{pool: pool, q: dbgen.New(pool), limits: limits, key: key, now: now}
}

type attemptKind string

const (
	attemptRegister attemptKind = "register"
	attemptSession  attemptKind = "session"
	attemptLink     attemptKind = "link"
)

type device struct {
	patientID uuid.UUID
	id        uuid.UUID
}

// Register is idempotent per secret: a phone that lost the response gets its account back by asking again.
func (s *Service) Register(ctx context.Context, secret []byte, kind *string, ip string) (Session, error) {
	if err := s.admit(ctx, attemptRegister, s.limits.RegisterIPMaxRequests, ip); err != nil {
		return Session{}, err
	}
	return s.signIn(ctx, func(q *dbgen.Queries, now time.Time) (device, error) {
		patientID := uuid.NewV7()
		if err := q.InsertPatient(ctx, patientID); err != nil {
			return device{}, fmt.Errorf("insert patient: %w", err)
		}
		row, err := q.UpsertDevice(ctx, dbgen.UpsertDeviceParams{ID: uuid.NewV7(), PatientID: patientID, SecretHash: deviceSecretHash(s.key, secret), Kind: kind, CreatedAt: now})
		if err != nil {
			return device{}, fmt.Errorf("upsert device: %w", err)
		}
		if row.PatientID != patientID {
			if err := q.DeletePatient(ctx, patientID); err != nil {
				return device{}, fmt.Errorf("drop unused patient: %w", err)
			}
		}
		return device{patientID: row.PatientID, id: row.ID}, nil
	})
}

// An unknown account and a wrong secret are the same error, so neither can be told apart.
func (s *Service) StartSession(ctx context.Context, patientID uuid.UUID, secret []byte, ip string) (Session, error) {
	if err := s.admit(ctx, attemptSession, s.limits.SessionIPMaxRequests, ip); err != nil {
		return Session{}, err
	}
	return s.signIn(ctx, func(q *dbgen.Queries, now time.Time) (device, error) {
		id, err := q.TouchDeviceBySecret(ctx, dbgen.TouchDeviceBySecretParams{PatientID: patientID, SecretHash: deviceSecretHash(s.key, secret), LastUsedAt: now})
		if errors.Is(err, pgx.ErrNoRows) {
			return device{}, ErrDeviceUnknown
		}
		if err != nil {
			return device{}, fmt.Errorf("load device: %w", err)
		}
		return device{patientID: patientID, id: id}, nil
	})
}

func (s *Service) signIn(ctx context.Context, find func(*dbgen.Queries, time.Time) (device, error)) (Session, error) {
	now := s.now().UTC().Truncate(time.Microsecond)
	var session Session
	err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		q := s.q.WithTx(tx)
		d, err := find(q, now)
		if err != nil {
			return err
		}
		session, err = s.startFamily(ctx, q, d, AudienceApp, now)
		return err
	})
	return session, err
}

func (s *Service) startFamily(ctx context.Context, q *dbgen.Queries, d device, audience string, now time.Time) (Session, error) {
	familyID := uuid.NewV7()
	if err := q.InsertTokenFamily(ctx, dbgen.InsertTokenFamilyParams{ID: familyID, PatientID: d.patientID, DeviceID: &d.id, Audience: audience}); err != nil {
		return Session{}, fmt.Errorf("insert token family: %w", err)
	}
	return s.issue(ctx, q, d.patientID, familyID, now)
}

// The attempt commits on its own, so a wrong secret still counts against the limit.
func (s *Service) admit(ctx context.Context, kind attemptKind, limit int, ip string) error {
	now := s.now()
	key := ipHash(s.key, rateLimitAddress(ip))
	return pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		q := s.q.WithTx(tx)
		// One lock keeps every count exact; the timeout stops a burst from holding every pooled connection.
		if err := q.SetAuthAttemptLockTimeout(ctx); err != nil {
			return fmt.Errorf("set lock timeout: %w", err)
		}
		if err := q.LockAuthAttempts(ctx); err != nil {
			if pgErr, ok := errors.AsType[*pgconn.PgError](err); ok && pgErr.Code == lockNotAvailable {
				return &RateLimitedError{RetryAfter: busyRetryAfter}
			}
			return fmt.Errorf("lock auth attempts: %w", err)
		}
		count, err := q.CountAuthAttemptsSince(ctx, dbgen.CountAuthAttemptsSinceParams{Kind: string(kind), IpHash: key, CreatedAt: now.Add(-s.limits.IPWindow)})
		if err != nil {
			return fmt.Errorf("count attempts: %w", err)
		}
		if count >= int64(limit) {
			return &RateLimitedError{RetryAfter: s.limits.IPWindow}
		}
		if err := q.InsertAuthAttempt(ctx, dbgen.InsertAuthAttemptParams{Kind: string(kind), IpHash: key, CreatedAt: now}); err != nil {
			return fmt.Errorf("insert attempt: %w", err)
		}
		return nil
	})
}

// A refresh token works once. Presenting a used one outside the grace window means it was copied, so
// the whole family ends.
func (s *Service) Refresh(ctx context.Context, refreshToken string) (Session, error) {
	return s.refresh(ctx, refreshToken, func(row dbgen.GetRefreshTokenForUpdateRow) bool { return row.Audience == AudienceApp })
}

func (s *Service) refresh(ctx context.Context, refreshToken string, accept func(dbgen.GetRefreshTokenForUpdateRow) bool) (Session, error) {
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
	if !accept(row) {
		return Session{}, ErrRefreshInvalid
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
	if row.DeviceID != nil {
		if err := q.TouchDevice(ctx, dbgen.TouchDeviceParams{ID: *row.DeviceID, LastUsedAt: now}); err != nil {
			return Session{}, fmt.Errorf("touch device: %w", err)
		}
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

// Deleting the patient cascades to the device secret, the tokens and all patient data.
func (s *Service) DeleteAccount(ctx context.Context, p Principal) error {
	if err := s.q.DeletePatient(ctx, p.PatientID); err != nil {
		return fmt.Errorf("delete patient: %w", err)
	}
	return nil
}

func (s *Service) Authenticate(ctx context.Context, accessToken string) (Principal, error) {
	row, err := s.q.AuthenticateAccessToken(ctx, dbgen.AuthenticateAccessTokenParams{TokenHash: hashToken(accessToken), ExpiresAt: s.now()})
	if errors.Is(err, pgx.ErrNoRows) {
		return Principal{}, ErrUnauthorized
	}
	if err != nil {
		return Principal{}, fmt.Errorf("authenticate: %w", err)
	}
	return Principal{PatientID: row.PatientID, FamilyID: row.FamilyID, DeviceID: row.DeviceID, Audience: row.Audience}, nil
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
		familyID:         familyID,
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
