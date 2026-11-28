package sync

import (
	"context"
	"errors"
	"fmt"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"

	"github.com/abdelrahman-mahmoud-youssef/heartbp/backend/internal/platform/db/dbgen"
)

const RejectDoctorSet = "doctor_set"

func pushReading(ctx context.Context, q *dbgen.Queries, patientID uuid.UUID, base int64, r *ReadingRow, now time.Time) (PushResult, error) {
	result := PushResult{Entity: EntityReading, ID: r.ID}
	stored, err := q.GetReadingForUpdate(ctx, r.ID)
	switch {
	case errors.Is(err, pgx.ErrNoRows):
		row, err := q.InsertReading(ctx, dbgen.InsertReadingParams{
			ID: r.ID, PatientID: patientID, SystolicMmhg: r.SystolicMmhg, DiastolicMmhg: r.DiastolicMmhg,
			PulseBpm: r.PulseBpm, MeasuredAt: r.MeasuredAt, TimeZone: r.TimeZone, Arm: r.Arm, Position: r.Position,
			Source: r.Source, Note: r.Note, CreatedAt: r.CreatedAt, UpdatedAt: now, DeletedAt: r.DeletedAt,
		})
		if err != nil {
			return result, fmt.Errorf("insert reading: %w", err)
		}
		return applied(result, readingRow(row)), nil
	case err != nil:
		return result, fmt.Errorf("load reading: %w", err)
	case stored.PatientID != patientID:
		return rejected(result, RejectNotFound), nil
	case !applies(stored.Version, base):
		return conflict(result, readingRow(stored)), nil
	}
	row, err := q.UpdateReading(ctx, dbgen.UpdateReadingParams{
		ID: r.ID, SystolicMmhg: r.SystolicMmhg, DiastolicMmhg: r.DiastolicMmhg, PulseBpm: r.PulseBpm,
		MeasuredAt: r.MeasuredAt, TimeZone: r.TimeZone, Arm: r.Arm, Position: r.Position, Source: r.Source,
		Note: r.Note, UpdatedAt: now, DeletedAt: r.DeletedAt,
	})
	if err != nil {
		return result, fmt.Errorf("update reading: %w", err)
	}
	return applied(result, readingRow(row)), nil
}

// A doctor-set target outranks the patient's: the patient can neither change nor delete it.
func pushTarget(ctx context.Context, q *dbgen.Queries, patientID uuid.UUID, base int64, t *TargetRow, now time.Time) (PushResult, error) {
	result := PushResult{Entity: EntityTarget, ID: t.ID}
	stored, err := q.GetTargetForUpdate(ctx, t.ID)
	switch {
	case errors.Is(err, pgx.ErrNoRows):
		row, err := q.InsertTarget(ctx, dbgen.InsertTargetParams{
			ID: t.ID, PatientID: patientID, SystolicUpperMmhg: t.SystolicUpperMmhg, SystolicLowerMmhg: t.SystolicLowerMmhg,
			DiastolicUpperMmhg: t.DiastolicUpperMmhg, DiastolicLowerMmhg: t.DiastolicLowerMmhg,
			PulseLowerBpm: t.PulseLowerBpm, PulseUpperBpm: t.PulseUpperBpm, SetBy: t.SetBy, EffectiveFrom: t.EffectiveFrom,
			CreatedAt: t.CreatedAt, UpdatedAt: now, DeletedAt: t.DeletedAt,
		})
		if err != nil {
			return result, fmt.Errorf("insert target: %w", err)
		}
		return applied(result, targetRow(row)), nil
	case err != nil:
		return result, fmt.Errorf("load target: %w", err)
	case stored.PatientID != patientID:
		return rejected(result, RejectNotFound), nil
	case stored.SetBy == setByDoctor:
		return rejected(result, RejectDoctorSet), nil
	case !applies(stored.Version, base):
		return conflict(result, targetRow(stored)), nil
	}
	row, err := q.UpdateTarget(ctx, dbgen.UpdateTargetParams{
		ID: t.ID, SystolicUpperMmhg: t.SystolicUpperMmhg, SystolicLowerMmhg: t.SystolicLowerMmhg,
		DiastolicUpperMmhg: t.DiastolicUpperMmhg, DiastolicLowerMmhg: t.DiastolicLowerMmhg,
		PulseLowerBpm: t.PulseLowerBpm, PulseUpperBpm: t.PulseUpperBpm, EffectiveFrom: t.EffectiveFrom,
		UpdatedAt: now, DeletedAt: t.DeletedAt,
	})
	if err != nil {
		return result, fmt.Errorf("update target: %w", err)
	}
	return applied(result, targetRow(row)), nil
}

// Append-only: a repeated push of a stored row returns it unchanged, so a retry is idempotent.
func pushAuditEvent(ctx context.Context, q *dbgen.Queries, patientID uuid.UUID, a *AuditEventRow) (PushResult, error) {
	result := PushResult{Entity: EntityAuditEvent, ID: a.ID}
	stored, err := q.GetAuditEvent(ctx, a.ID)
	switch {
	case errors.Is(err, pgx.ErrNoRows):
		row, err := q.InsertAuditEvent(ctx, dbgen.InsertAuditEventParams{
			ID: a.ID, PatientID: patientID, Kind: a.Kind, RefID: a.RefID, Actor: a.Actor,
			OccurredAt: a.OccurredAt, CreatedAt: a.CreatedAt,
		})
		if err != nil {
			return result, fmt.Errorf("insert audit event: %w", err)
		}
		return applied(result, auditEventRow(row)), nil
	case err != nil:
		return result, fmt.Errorf("load audit event: %w", err)
	case stored.PatientID != patientID:
		return rejected(result, RejectNotFound), nil
	}
	return applied(result, auditEventRow(stored)), nil
}
