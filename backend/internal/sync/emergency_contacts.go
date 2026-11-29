package sync

import (
	"context"
	"errors"
	"fmt"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/nyaruka/phonenumbers/v2"

	"github.com/abdelrahman-mahmoud-youssef/heartbp/backend/internal/platform/db/dbgen"
)

const (
	EntityEmergencyContact = "emergency_contact"

	contactNameMax = 100
)

type EmergencyContactRow struct {
	ID        uuid.UUID  `json:"id"`
	Name      string     `json:"name"`
	PhoneE164 string     `json:"phone_e164"`
	CreatedAt time.Time  `json:"created_at"`
	UpdatedAt time.Time  `json:"updated_at"`
	DeletedAt *time.Time `json:"deleted_at"`
	Version   int64      `json:"version"`
}

func (c *EmergencyContactRow) validate(errs fieldErrors, prefix string) {
	errs.check(c.ID != uuid.UUID{}, prefix+"id", "required")
	text(errs, prefix+"name", c.Name, contactNameMax, true)
	errs.check(canonicalE164(c.PhoneE164), prefix+"phone_e164", "invalid")
	errs.check(!c.CreatedAt.IsZero(), prefix+"created_at", "required")
}

// The device sends the number already normalized; any other spelling would be a second copy of it.
func canonicalE164(value string) bool {
	num, err := phonenumbers.Parse(value, "")
	return err == nil && phonenumbers.IsValidNumber(num) && phonenumbers.Format(num, phonenumbers.E164) == value
}

func pushEmergencyContact(ctx context.Context, q *dbgen.Queries, patientID uuid.UUID, base int64, c *EmergencyContactRow, now time.Time) (PushResult, error) {
	result := PushResult{Entity: EntityEmergencyContact, ID: c.ID}
	stored, err := q.GetEmergencyContactForUpdate(ctx, c.ID)
	switch {
	case errors.Is(err, pgx.ErrNoRows):
		row, err := q.InsertEmergencyContact(ctx, dbgen.InsertEmergencyContactParams{
			ID: c.ID, PatientID: patientID, Name: c.Name, PhoneE164: c.PhoneE164,
			CreatedAt: c.CreatedAt, UpdatedAt: now, DeletedAt: c.DeletedAt,
		})
		if err != nil {
			return result, fmt.Errorf("insert emergency contact: %w", err)
		}
		return applied(result, emergencyContactRow(row)), nil
	case err != nil:
		return result, fmt.Errorf("load emergency contact: %w", err)
	case stored.PatientID != patientID:
		return rejected(result, RejectNotFound), nil
	case !applies(stored.Version, base):
		return conflict(result, emergencyContactRow(stored)), nil
	}
	row, err := q.UpdateEmergencyContact(ctx, dbgen.UpdateEmergencyContactParams{
		ID: c.ID, Name: c.Name, PhoneE164: c.PhoneE164, UpdatedAt: now, DeletedAt: c.DeletedAt,
	})
	if err != nil {
		return result, fmt.Errorf("update emergency contact: %w", err)
	}
	return applied(result, emergencyContactRow(row)), nil
}

func emergencyContactRow(c dbgen.EmergencyContact) *EmergencyContactRow {
	return &EmergencyContactRow{
		ID: c.ID, Name: c.Name, PhoneE164: c.PhoneE164, CreatedAt: c.CreatedAt.UTC(),
		UpdatedAt: c.UpdatedAt.UTC(), DeletedAt: utc(c.DeletedAt), Version: c.Version,
	}
}
