package sync

import (
	"cmp"
	"context"
	"errors"
	"fmt"
	"slices"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/abdelrahman-mahmoud-youssef/heartbp/backend/internal/platform/config"
	"github.com/abdelrahman-mahmoud-youssef/heartbp/backend/internal/platform/db/dbgen"
)

const (
	StatusApplied  = "applied"
	StatusConflict = "conflict"
	StatusRejected = "rejected"

	RejectNotFound      = "not_found"
	RejectSlotImmutable = "slot_immutable"
)

type PushResult struct {
	Entity string    `json:"entity"`
	ID     uuid.UUID `json:"id"`
	Status string    `json:"status"`
	Code   string    `json:"code,omitempty"`
	Row    any       `json:"row,omitempty"`
}

type PullChange struct {
	Entity string `json:"entity"`
	Row    any    `json:"row"`
	seq    int64
}

type PullPage struct {
	Changes    []PullChange `json:"changes"`
	NextCursor int64        `json:"next_cursor"`
	HasMore    bool         `json:"has_more"`
}

type Service struct {
	pool   *pgxpool.Pool
	q      *dbgen.Queries
	limits config.SyncLimits
	now    func() time.Time
}

func NewService(pool *pgxpool.Pool, limits config.SyncLimits, now func() time.Time) *Service {
	return &Service{pool: pool, q: dbgen.New(pool), limits: limits, now: now}
}

// The per-patient lock makes change_seq order equal commit order, so a pull cursor never skips a late commit.
func (s *Service) Push(ctx context.Context, patientID uuid.UUID, changes []pushChange) ([]PushResult, error) {
	now := s.now()
	results := make([]PushResult, 0, len(changes))
	err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		q := s.q.WithTx(tx)
		if err := q.LockPatientSync(ctx, patientID); err != nil {
			return fmt.Errorf("lock patient: %w", err)
		}
		for _, c := range changes {
			var res PushResult
			var err error
			switch {
			case c.medication != nil:
				res, err = pushMedication(ctx, q, patientID, c.BaseVersion, c.medication, now)
			case c.schedule != nil:
				res, err = pushSchedule(ctx, q, patientID, c.BaseVersion, c.schedule, now)
			case c.doseEvent != nil:
				res, err = pushDoseEvent(ctx, q, patientID, c.BaseVersion, c.doseEvent, now)
			case c.reading != nil:
				res, err = pushReading(ctx, q, patientID, c.BaseVersion, c.reading, now)
			case c.target != nil:
				res, err = pushTarget(ctx, q, patientID, c.BaseVersion, c.target, now)
			case c.contact != nil:
				res, err = pushEmergencyContact(ctx, q, patientID, c.BaseVersion, c.contact, now)
			default:
				res, err = pushAuditEvent(ctx, q, patientID, c.auditEvent)
			}
			if err != nil {
				return err
			}
			results = append(results, res)
		}
		return nil
	})
	if err != nil {
		return nil, err
	}
	return results, nil
}

func pushMedication(ctx context.Context, q *dbgen.Queries, patientID uuid.UUID, base int64, m *MedicationRow, now time.Time) (PushResult, error) {
	result := PushResult{Entity: EntityMedication, ID: m.ID}
	var endDate *time.Time
	if m.EndDate != nil {
		end := mustDate(*m.EndDate)
		endDate = &end
	}
	stored, err := q.GetMedicationForUpdate(ctx, m.ID)
	switch {
	case errors.Is(err, pgx.ErrNoRows):
		row, err := q.InsertMedication(ctx, dbgen.InsertMedicationParams{
			ID: m.ID, PatientID: patientID, Name: m.Name, DoseText: m.DoseText, Instructions: m.Instructions,
			StartDate: mustDate(m.StartDate), EndDate: endDate, Active: m.Active,
			CreatedAt: m.CreatedAt, UpdatedAt: now, DeletedAt: m.DeletedAt,
		})
		if err != nil {
			return result, fmt.Errorf("insert medication: %w", err)
		}
		return applied(result, medicationRow(row)), nil
	case err != nil:
		return result, fmt.Errorf("load medication: %w", err)
	case stored.PatientID != patientID:
		return rejected(result, RejectNotFound), nil
	case !applies(stored.Version, base):
		return conflict(result, medicationRow(stored)), nil
	}
	row, err := q.UpdateMedication(ctx, dbgen.UpdateMedicationParams{
		ID: m.ID, Name: m.Name, DoseText: m.DoseText, Instructions: m.Instructions,
		StartDate: mustDate(m.StartDate), EndDate: endDate, Active: m.Active, UpdatedAt: now, DeletedAt: m.DeletedAt,
	})
	if err != nil {
		return result, fmt.Errorf("update medication: %w", err)
	}
	return applied(result, medicationRow(row)), nil
}

func pushSchedule(ctx context.Context, q *dbgen.Queries, patientID uuid.UUID, base int64, sc *ScheduleRow, now time.Time) (PushResult, error) {
	result := PushResult{Entity: EntitySchedule, ID: sc.ID}
	stored, err := q.GetScheduleForUpdate(ctx, sc.ID)
	switch {
	case errors.Is(err, pgx.ErrNoRows):
		owned, err := q.MedicationOwnedBy(ctx, dbgen.MedicationOwnedByParams{ID: sc.MedicationID, PatientID: patientID})
		if err != nil {
			return result, fmt.Errorf("check medication: %w", err)
		}
		if !owned {
			return rejected(result, RejectNotFound), nil
		}
		row, err := q.InsertSchedule(ctx, dbgen.InsertScheduleParams{
			ID: sc.ID, PatientID: patientID, MedicationID: sc.MedicationID, TimeOfDay: sc.TimeOfDay, Weekdays: sc.Weekdays,
			CreatedAt: sc.CreatedAt, UpdatedAt: now, DeletedAt: sc.DeletedAt,
		})
		if err != nil {
			return result, fmt.Errorf("insert schedule: %w", err)
		}
		return applied(result, scheduleRow(row)), nil
	case err != nil:
		return result, fmt.Errorf("load schedule: %w", err)
	case stored.PatientID != patientID:
		return rejected(result, RejectNotFound), nil
	case stored.MedicationID != sc.MedicationID:
		return rejected(result, RejectSlotImmutable), nil
	case !applies(stored.Version, base):
		return conflict(result, scheduleRow(stored)), nil
	}
	row, err := q.UpdateSchedule(ctx, dbgen.UpdateScheduleParams{
		ID: sc.ID, TimeOfDay: sc.TimeOfDay, Weekdays: sc.Weekdays, UpdatedAt: now, DeletedAt: sc.DeletedAt,
	})
	if err != nil {
		return result, fmt.Errorf("update schedule: %w", err)
	}
	return applied(result, scheduleRow(row)), nil
}

// Two devices can record one dose under different IDs, so the slot also identifies it.
func pushDoseEvent(ctx context.Context, q *dbgen.Queries, patientID uuid.UUID, base int64, d *DoseEventRow, now time.Time) (PushResult, error) {
	result := PushResult{Entity: EntityDoseEvent, ID: d.ID}
	owned, err := q.ScheduleOwnedBy(ctx, dbgen.ScheduleOwnedByParams{ID: d.ScheduleID, PatientID: patientID, MedicationID: d.MedicationID})
	if err != nil {
		return result, fmt.Errorf("check schedule: %w", err)
	}
	if !owned {
		return rejected(result, RejectNotFound), nil
	}

	stored, err := q.GetDoseEventForUpdate(ctx, d.ID)
	merging := false
	switch {
	case errors.Is(err, pgx.ErrNoRows):
		stored, err = q.GetDoseEventBySlotForUpdate(ctx, dbgen.GetDoseEventBySlotForUpdateParams{
			PatientID: patientID, MedicationID: d.MedicationID, ScheduledLocal: d.ScheduledLocal,
		})
		if errors.Is(err, pgx.ErrNoRows) {
			row, err := q.InsertDoseEvent(ctx, dbgen.InsertDoseEventParams{
				ID: d.ID, PatientID: patientID, MedicationID: d.MedicationID, ScheduleID: d.ScheduleID,
				ScheduledLocal: d.ScheduledLocal, ScheduledAt: d.ScheduledAt, Status: d.Status, ActedAt: d.ActedAt,
				CreatedAt: d.CreatedAt, UpdatedAt: now, DeletedAt: d.DeletedAt,
			})
			if err != nil {
				return result, fmt.Errorf("insert dose event: %w", err)
			}
			return applied(result, doseEventRow(row)), nil
		}
		if err != nil {
			return result, fmt.Errorf("load dose event by slot: %w", err)
		}
		merging = true
	case err != nil:
		return result, fmt.Errorf("load dose event: %w", err)
	case stored.PatientID != patientID:
		return rejected(result, RejectNotFound), nil
	case stored.MedicationID != d.MedicationID || stored.ScheduledLocal != d.ScheduledLocal:
		return rejected(result, RejectSlotImmutable), nil
	}

	wins := doseFactWins(stored.Status, d.Status)
	if !merging {
		wins = doseApplies(stored.Version, base, stored.Status, d.Status)
	}
	if !wins {
		return conflict(result, doseEventRow(stored)), nil
	}
	row, err := q.UpdateDoseEvent(ctx, dbgen.UpdateDoseEventParams{
		ID: stored.ID, Status: d.Status, ActedAt: d.ActedAt, UpdatedAt: now, DeletedAt: d.DeletedAt,
	})
	if err != nil {
		return result, fmt.Errorf("update dose event: %w", err)
	}
	return applied(result, doseEventRow(row)), nil
}

func applied(r PushResult, row any) PushResult {
	r.Status, r.Row = StatusApplied, row
	return r
}

func conflict(r PushResult, row any) PushResult {
	r.Status, r.Row = StatusConflict, row
	return r
}

func rejected(r PushResult, code string) PushResult {
	r.Status, r.Code = StatusRejected, code
	return r
}

// One read-only snapshot, so every table is read at the same point in time.
func (s *Service) Pull(ctx context.Context, patientID uuid.UUID, since int64) (PullPage, error) {
	limit := s.limits.PullPageSize
	var changes []PullChange
	err := pgx.BeginTxFunc(ctx, s.pool, pgx.TxOptions{IsoLevel: pgx.RepeatableRead, AccessMode: pgx.ReadOnly}, func(tx pgx.Tx) error {
		q := s.q.WithTx(tx)
		fetch := limit + 1
		meds, err := q.MedicationsSince(ctx, dbgen.MedicationsSinceParams{PatientID: patientID, ChangeSeq: since, Limit: fetch})
		if err != nil {
			return fmt.Errorf("pull medications: %w", err)
		}
		for _, m := range meds {
			changes = append(changes, PullChange{Entity: EntityMedication, Row: medicationRow(m), seq: m.ChangeSeq})
		}
		schedules, err := q.SchedulesSince(ctx, dbgen.SchedulesSinceParams{PatientID: patientID, ChangeSeq: since, Limit: fetch})
		if err != nil {
			return fmt.Errorf("pull schedules: %w", err)
		}
		for _, sc := range schedules {
			changes = append(changes, PullChange{Entity: EntitySchedule, Row: scheduleRow(sc), seq: sc.ChangeSeq})
		}
		doses, err := q.DoseEventsSince(ctx, dbgen.DoseEventsSinceParams{PatientID: patientID, ChangeSeq: since, Limit: fetch})
		if err != nil {
			return fmt.Errorf("pull dose events: %w", err)
		}
		for _, d := range doses {
			changes = append(changes, PullChange{Entity: EntityDoseEvent, Row: doseEventRow(d), seq: d.ChangeSeq})
		}
		readings, err := q.ReadingsSince(ctx, dbgen.ReadingsSinceParams{PatientID: patientID, ChangeSeq: since, Limit: fetch})
		if err != nil {
			return fmt.Errorf("pull readings: %w", err)
		}
		for _, r := range readings {
			changes = append(changes, PullChange{Entity: EntityReading, Row: readingRow(r), seq: r.ChangeSeq})
		}
		targets, err := q.TargetsSince(ctx, dbgen.TargetsSinceParams{PatientID: patientID, ChangeSeq: since, Limit: fetch})
		if err != nil {
			return fmt.Errorf("pull targets: %w", err)
		}
		for _, t := range targets {
			changes = append(changes, PullChange{Entity: EntityTarget, Row: targetRow(t), seq: t.ChangeSeq})
		}
		audits, err := q.AuditEventsSince(ctx, dbgen.AuditEventsSinceParams{PatientID: patientID, ChangeSeq: since, Limit: fetch})
		if err != nil {
			return fmt.Errorf("pull audit events: %w", err)
		}
		for _, a := range audits {
			changes = append(changes, PullChange{Entity: EntityAuditEvent, Row: auditEventRow(a), seq: a.ChangeSeq})
		}
		contacts, err := q.EmergencyContactsSince(ctx, dbgen.EmergencyContactsSinceParams{PatientID: patientID, ChangeSeq: since, Limit: fetch})
		if err != nil {
			return fmt.Errorf("pull emergency contacts: %w", err)
		}
		for _, c := range contacts {
			changes = append(changes, PullChange{Entity: EntityEmergencyContact, Row: emergencyContactRow(c), seq: c.ChangeSeq})
		}
		return nil
	})
	if err != nil {
		return PullPage{}, err
	}
	return page(changes, since, int(limit)), nil
}

// Each table returned its own lowest limit+1 rows, so the lowest limit of the union are exact.
func page(changes []PullChange, since int64, limit int) PullPage {
	slices.SortFunc(changes, func(a, b PullChange) int { return cmp.Compare(a.seq, b.seq) })
	p := PullPage{Changes: changes, NextCursor: since}
	if len(changes) > limit {
		p.Changes, p.HasMore = changes[:limit], true
	}
	if len(p.Changes) > 0 {
		p.NextCursor = p.Changes[len(p.Changes)-1].seq
	}
	if p.Changes == nil {
		p.Changes = []PullChange{}
	}
	return p
}
