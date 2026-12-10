package auth

import (
	"context"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"errors"
	"fmt"
	"strings"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"

	"github.com/abdelrahman-mahmoud-youssef/heartbp/backend/internal/platform/db/dbgen"
)

// Crockford base32: no I, L, O or U, so a code read aloud or typed from a screen is not misread.
const linkCodeAlphabet = "0123456789ABCDEFGHJKMNPQRSTVWXYZ"

const (
	linkCodeLength   = 8
	selectorLength   = 4
	uniqueViolation  = "23505"
	linkCodeAttempts = 3
)

type LinkCode struct {
	Code      string
	ExpiresAt time.Time
}

type Device struct {
	ID         uuid.UUID
	Kind       *string
	Name       *string
	CreatedAt  time.Time
	LastUsedAt time.Time
	Current    bool
}

func newLinkCode() string {
	b := make([]byte, linkCodeLength)
	_, _ = rand.Read(b)
	for i := range b {
		b[i] = linkCodeAlphabet[b[i]&31]
	}
	return string(b)
}

func normalizeLinkCode(input string) (string, bool) {
	var b strings.Builder
	for _, r := range strings.ToUpper(input) {
		switch r {
		case ' ', '-':
			continue
		case 'I', 'L':
			r = '1'
		case 'O':
			r = '0'
		}
		if !strings.ContainsRune(linkCodeAlphabet, r) {
			return "", false
		}
		b.WriteRune(r)
	}
	if b.Len() != linkCodeLength {
		return "", false
	}
	return b.String(), true
}

// The first half finds the code; the whole code must match. Wrong guesses at a found code count
// against it, so one code cannot be tried more than a few times.
func linkSelectorHash(key []byte, code string) []byte {
	mac := hmac.New(sha256.New, key)
	mac.Write([]byte("link-selector:"))
	mac.Write([]byte(code[:selectorLength]))
	return mac.Sum(nil)
}

func linkCodeHash(key []byte, code string) []byte {
	mac := hmac.New(sha256.New, key)
	mac.Write([]byte("link-code:"))
	mac.Write([]byte(code))
	return mac.Sum(nil)
}

// A new code replaces the account's unused one. Two live codes rarely share a first half; that
// insert fails on the unique index and is tried again with a fresh code.
func (s *Service) IssueLinkCode(ctx context.Context, p Principal) (LinkCode, error) {
	for attempt := 1; ; attempt++ {
		now := s.now().UTC().Truncate(time.Microsecond)
		code := newLinkCode()
		expires := now.Add(s.limits.LinkCodeLifetime)
		err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
			q := s.q.WithTx(tx)
			if err := q.DeleteLinkCodesOf(ctx, dbgen.DeleteLinkCodesOfParams{PatientID: p.PatientID, ExpiresAt: now}); err != nil {
				return fmt.Errorf("drop old link codes: %w", err)
			}
			return q.InsertLinkCode(ctx, dbgen.InsertLinkCodeParams{
				PatientID:    p.PatientID,
				SelectorHash: linkSelectorHash(s.key, code),
				CodeHash:     linkCodeHash(s.key, code),
				ExpiresAt:    expires,
				CreatedAt:    now,
			})
		})
		if pgErr, ok := errors.AsType[*pgconn.PgError](err); ok && pgErr.Code == uniqueViolation && attempt < linkCodeAttempts {
			continue
		}
		if err != nil {
			return LinkCode{}, fmt.Errorf("issue link code: %w", err)
		}
		return LinkCode{Code: code, ExpiresAt: expires}, nil
	}
}

// Every failure is the same error. A wrong guess commits its count before answering.
func (s *Service) Link(ctx context.Context, code string, secret []byte, kind *string, ip string) (Session, error) {
	if err := s.admit(ctx, attemptLink, s.limits.LinkIPMaxRequests, ip); err != nil {
		return Session{}, err
	}
	now := s.now().UTC().Truncate(time.Microsecond)
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return Session{}, fmt.Errorf("begin: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()
	q := s.q.WithTx(tx)

	patientID, err := s.consumeLinkCode(ctx, tx, q, code, now)
	if err != nil {
		return Session{}, err
	}
	d := device{patientID: patientID, id: uuid.NewV7()}
	added, err := q.InsertDevice(ctx, dbgen.InsertDeviceParams{ID: d.id, PatientID: d.patientID, SecretHash: deviceSecretHash(s.key, secret), Kind: kind, CreatedAt: now})
	if err != nil {
		return Session{}, fmt.Errorf("insert device: %w", err)
	}
	if added == 0 {
		return Session{}, ErrLinkCodeInvalid
	}
	session, err := s.startFamily(ctx, q, d, AudienceApp, now)
	if err != nil {
		return Session{}, err
	}
	if err := tx.Commit(ctx); err != nil {
		return Session{}, fmt.Errorf("commit link: %w", err)
	}
	return session, nil
}

// consumeLinkCode checks a code and deletes it inside tx. A wrong guess commits its count before answering.
func (s *Service) consumeLinkCode(ctx context.Context, tx pgx.Tx, q *dbgen.Queries, code string, now time.Time) (uuid.UUID, error) {
	row, err := q.GetLinkCodeForUpdate(ctx, linkSelectorHash(s.key, code))
	if errors.Is(err, pgx.ErrNoRows) {
		return uuid.UUID{}, ErrLinkCodeInvalid
	}
	if err != nil {
		return uuid.UUID{}, fmt.Errorf("load link code: %w", err)
	}
	if !now.Before(row.ExpiresAt) || !hmac.Equal(row.CodeHash, linkCodeHash(s.key, code)) {
		if err := s.failLinkCode(ctx, tx, q, row, now); err != nil {
			return uuid.UUID{}, err
		}
		return uuid.UUID{}, ErrLinkCodeInvalid
	}
	if err := q.DeleteLinkCode(ctx, row.PatientID); err != nil {
		return uuid.UUID{}, fmt.Errorf("consume link code: %w", err)
	}
	return row.PatientID, nil
}

func (s *Service) failLinkCode(ctx context.Context, tx pgx.Tx, q *dbgen.Queries, row dbgen.GetLinkCodeForUpdateRow, now time.Time) error {
	spent := !now.Before(row.ExpiresAt) || int(row.FailedAttempts)+1 >= s.limits.LinkCodeMaxAttempts
	var err error
	if spent {
		err = q.DeleteLinkCode(ctx, row.PatientID)
	} else {
		err = q.CountLinkCodeFailure(ctx, row.PatientID)
	}
	if err != nil {
		return fmt.Errorf("count link code failure: %w", err)
	}
	if err := tx.Commit(ctx); err != nil {
		return fmt.Errorf("commit link code failure: %w", err)
	}
	return nil
}

func (s *Service) ListDevices(ctx context.Context, p Principal) ([]Device, error) {
	rows, err := s.q.ListDevices(ctx, p.PatientID)
	if err != nil {
		return nil, fmt.Errorf("list devices: %w", err)
	}
	devices := make([]Device, len(rows))
	for i, r := range rows {
		devices[i] = Device{ID: r.ID, Kind: r.Kind, Name: r.Name, CreatedAt: r.CreatedAt, LastUsedAt: r.LastUsedAt, Current: p.DeviceID != nil && *p.DeviceID == r.ID}
	}
	return devices, nil
}

// Deleting the device cascades to its token families, so its tokens stop working at once.
func (s *Service) RemoveDevice(ctx context.Context, p Principal, id uuid.UUID) error {
	if p.DeviceID != nil && *p.DeviceID == id {
		return ErrCurrentDevice
	}
	removed, err := s.q.DeleteDevice(ctx, dbgen.DeleteDeviceParams{ID: id, PatientID: p.PatientID})
	if err != nil {
		return fmt.Errorf("delete device: %w", err)
	}
	if removed == 0 {
		return ErrDeviceNotFound
	}
	return nil
}
